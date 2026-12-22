// WASM d'onnxruntime de whisper-webgpu, livré avec la page (lot W9) : transformers.js va sinon le chercher sur
// cdn.jsdelivr.net, ce qu'une CSP `script-src 'self'` refuse, et ce qu'on ne veut pas de toute façon (aucun code tiers
// chargé à l'exécution). Les mêmes fichiers que ceux de transformers (asyncify hors Safari, version simple pour Safari),
// pris dans onnxruntime-web, la version que transformers utilise. Importé seulement quand la vraie oreille démarre
// (Vite : `?url` ; les tests, qui passent leur propre module, ne le chargent pas).
import asyncifyMjs from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url";
import asyncifyWasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url";
import simpleMjs from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import simpleWasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";

const safari = () => /^((?!chrome|android).)*safari/i.test(globalThis.navigator?.userAgent ?? "");

export async function poserWasmLocal(): Promise<void> {
  const { env } = await import("@huggingface/transformers");
  // Sans cela, transformers.js (hors Chrome : Safari, Firefox) recopie le .mjs dans un blob: avant de l'importer, ce qu'une
  // CSP `script-src 'self'` refuse : le fichier est importé tel quel, depuis la page.
  env.useWasmCache = false;
  const wasm = env.backends.onnx.wasm;
  if (!wasm) return;
  (wasm as { wasmPaths: unknown }).wasmPaths = safari() ? { mjs: simpleMjs, wasm: simpleWasm } : { mjs: asyncifyMjs, wasm: asyncifyWasm };
}
