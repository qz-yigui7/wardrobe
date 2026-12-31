importScripts('./vendor/ort.wasm.min.js');

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/', self.location.href).href;
const area = 320 * 320;
const means = [0.485, 0.456, 0.406];
const deviations = [0.229, 0.224, 0.225];
let session;

self.onmessage = async ({data}) => {
  try {
    session ??= ort.InferenceSession.create('./vendor/u2netp.onnx', {executionProviders: ['wasm']});
    const model = await session;
    let brightest = 1;
    for (let offset = 0; offset < data.length; offset += 4) {
      brightest = Math.max(brightest, data[offset], data[offset + 1], data[offset + 2]);
    }
    const channels = new Float32Array(area * 3);
    for (let pixel = 0; pixel < area; pixel++) {
      for (let channel = 0; channel < 3; channel++) {
        channels[channel * area + pixel] = (data[pixel * 4 + channel] / brightest - means[channel]) / deviations[channel];
      }
    }
    const tensor = new ort.Tensor('float32', channels, [1, 3, 320, 320]);
    const name = model.outputNames[0];
    const result = await model.run({[model.inputNames[0]]: tensor}, [name]);
    const scores = result[name].data;
    let min = 1;
    let max = 0;
    for (const score of scores) {
      min = Math.min(min, score);
      max = Math.max(max, score);
    }
    if (max - min < .035) throw new Error('No foreground found');
    const alpha = new Uint8ClampedArray(area);
    let foreground = 0;
    for (let index = 0; index < area; index++) {
      const confidence = (scores[index] - min) / (max - min);
      const blend = Math.max(0, Math.min(1, (confidence - .135) / .75));
      alpha[index] = Math.round(255 * blend * blend * (3 - 2 * blend));
      if (alpha[index] >= 120) foreground++;
    }
    if (foreground < area * .015 || foreground > area * .965) throw new Error('Unclear foreground');
    self.postMessage({alpha}, [alpha.buffer]);
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
