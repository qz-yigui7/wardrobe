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
