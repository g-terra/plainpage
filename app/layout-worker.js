// Runs the layout model beside the page, so the page stays free. One picture of 480 x 480 in, rows of marks out.
import * as ort from './layout/ort.wasm.min.mjs';
const SIDE = 480, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
const file = async name => { const r = await fetch(new URL('./layout/' + name, import.meta.url)); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer(); };
// One thread: more need a special page setting that Android's WebView does not offer.
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('./layout/', import.meta.url).href; ort.env.logLevel = 'error';
const ready = (async () => { const [wasm, model] = await Promise.all([file('ort-wasm-simd-threaded.wasm'), file('pp-doclayout-s.onnx')]); ort.env.wasm.wasmBinary = wasm; return ort.InferenceSession.create(model, { executionProviders: ['wasm'], logSeverityLevel: 3 }); })();
onmessage = async e => {
  try {
    const { pixels, width, height } = e.data, px = new Uint8ClampedArray(pixels), n = SIDE * SIDE, image = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) image[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / SPREAD[c];
    const out = await (await ready).run({ image: new ort.Tensor('float32', image, [1, 3, SIDE, SIDE]), scale_factor: new ort.Tensor('float32', [SIDE / height, SIDE / width], [1, 2]) });
    postMessage({ rows: Array.from(out.fetch_name_0.data), count: Number(out.fetch_name_1.data[0]) });
  } catch (err) { postMessage({ error: `${err?.name}: ${err?.message}` }); }
};
ready.catch(() => {}); // told when the first page asks
