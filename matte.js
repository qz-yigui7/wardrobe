function meanWindow(values, width, height, radius) {
  const stride = width + 1;
  const sums = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += values[y * width + x];
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }
  const result = new Float32Array(values.length);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const sum = sums[bottom * stride + right] - sums[bottom * stride + left] -
        sums[top * stride + right] + sums[top * stride + left];
      result[y * width + x] = sum / ((right - left) * (bottom - top));
    }
  }
  return result;
}

function refineMatte(rgb, mask, width, height) {
  const length = width * height;
  const gray = new Float32Array(length);
  const alpha = new Float32Array(length);
  const square = new Float32Array(length);
  const product = new Float32Array(length);
  const radius = Math.max(2, Math.round(Math.max(width, height) * .006));

  for (let i = 0; i < length; i++) {
    const offset = i * 4;
    gray[i] = (.299 * rgb[offset] + .587 * rgb[offset + 1] + .114 * rgb[offset + 2]) / 255;
    alpha[i] = mask[offset + 3] / 255;
    square[i] = gray[i] * gray[i];
    product[i] = alpha[i] * gray[i];
  }

  const meanGray = meanWindow(gray, width, height, radius);
  const meanAlpha = meanWindow(alpha, width, height, radius);
  const meanSquare = meanWindow(square, width, height, radius);
  const meanProduct = meanWindow(product, width, height, radius);
  for (let i = 0; i < length; i++) {
    const variance = meanSquare[i] - meanGray[i] * meanGray[i];
    const covariance = meanProduct[i] - meanGray[i] * meanAlpha[i];
    square[i] = covariance / (Math.max(variance, 0) + .002);
    product[i] = meanAlpha[i] - square[i] * meanGray[i];
  }
  const slope = meanWindow(square, width, height, radius);
  const offset = meanWindow(product, width, height, radius);

  const result = new Uint8ClampedArray(length);
  for (let i = 0; i < length; i++) {
    const refined = slope[i] * gray[i] + offset[i];
    const blended = alpha[i] * .25 + refined * .75;
    result[i] = alpha[i] < .008 ? 0 : alpha[i] > .992 ? 255 : 255 * (blended - .035) / .93;
  }
  return result;
}

function maskDistance(alpha, width, height, isSeed) {
  const steps = new Uint16Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) steps[i] = isSeed(alpha[i]) ? 0 : 255;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x) steps[i] = Math.min(steps[i], steps[i - 1] + 1);
      if (y) steps[i] = Math.min(steps[i], steps[i - width] + 1);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (x < width - 1) steps[i] = Math.min(steps[i], steps[i + 1] + 1);
      if (y < height - 1) steps[i] = Math.min(steps[i], steps[i + width] + 1);
    }
  }
  return steps;
}

function colorBin(rgb, i) {
  return (rgb[i * 4] >> 5) * 64 + (rgb[i * 4 + 1] >> 5) * 8 + (rgb[i * 4 + 2] >> 5);
}

function colorFrequency(histogram, bin) {
  const channelBins = [bin >> 6, (bin >> 3) & 7, bin & 7];
  const offsets = [64, 8, 1];
  let frequency = histogram[bin] * 4;
  for (let channel = 0; channel < 3; channel++) {
    if (channelBins[channel] > 0) frequency += histogram[bin - offsets[channel]];
    if (channelBins[channel] < 7) frequency += histogram[bin + offsets[channel]];
  }
  return frequency;
}

function clearLooseFragments(alpha, width, height) {
  const explored = new Uint8Array(alpha.length);
  const queue = new Int32Array(alpha.length);
  const minimum = Math.max(12, Math.round(alpha.length * .0007));
  for (let seed = 0; seed < alpha.length; seed++) {
    if (explored[seed] || alpha[seed] < 32) continue;
    let end = 0;
    function visit(i) {
      if (explored[i] || alpha[i] < 32) return;
      explored[i] = 1;
      queue[end++] = i;
    }
    visit(seed);
    for (let start = 0; start < end; start++) {
      const pixel = queue[start];
      if (pixel % width > 0) visit(pixel - 1);
      if (pixel % width < width - 1) visit(pixel + 1);
      if (pixel >= width) visit(pixel - width);
      if (pixel < width * (height - 1)) visit(pixel + width);
    }
    if (end < minimum) {
      for (let i = 0; i < end; i++) alpha[queue[i]] = 0;
    }
  }
}

function cleanOutfitMatte(rgb, alpha, width, height, isFootwear) {
  const toForeground = maskDistance(alpha, width, height, opacity => opacity >= 210);
  const toBackground = maskDistance(alpha, width, height, opacity => opacity <= 20);
  const background = new Float32Array(512);
  const foreground = new Float32Array(512);
  const edge = Math.max(3, Math.round(Math.max(width, height) * .012));
  let countBackground = 0;
  let countForeground = 0;
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;

  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < 165) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }

  const inShoeGap = i => {
    const x = (i % width - left) / Math.max(1, right - left);
    const y = (Math.floor(i / width) - top) / Math.max(1, bottom - top);
    return isFootwear && x > .31 && x < .69 && y > .07 && y < .93;
  };

  for (let i = 0; i < alpha.length; i++) {
    const bin = colorBin(rgb, i);
    if (alpha[i] <= 20 && toForeground[i] <= 4 * edge) {
      background[bin]++;
      countBackground++;
    } else if (alpha[i] >= 232 && toBackground[i] > edge && !inShoeGap(i)) {
      foreground[bin]++;
      countForeground++;
    }
  }

  if (countBackground > 50 && countForeground > 50) {
    const likelihood = background.map((_, bin) => {
      const bg = colorFrequency(background, bin);
      const fg = colorFrequency(foreground, bin);
      if (bg < 24) return 0;
      return (bg / countBackground) / ((fg + 4) / countForeground);
    });
    for (let i = 0; i < alpha.length; i++) {
      if (alpha[i] <= 20) continue;
      const evidence = likelihood[colorBin(rgb, i)];
      if (toBackground[i] <= edge && alpha[i] < 236 && evidence >= 3.2) {
        alpha[i] *= Math.max(.08, toBackground[i] / (edge * 1.8));
      } else if (inShoeGap(i) && evidence >= 7) {
        alpha[i] *= Math.max(.02, Math.min(.65, (9 - evidence) / 4));
      }
    }
  }
  clearLooseFragments(alpha, width, height);
  return alpha;
}
