// Finitions web (Safari 27.2, 13/12) : whisper WebGPU se dit disponible (canUseWhisperWebGpu) puis onnxruntime échoue
// au chargement (« no available backend found … webgpuInit is not a function »). L'oreille du navigateur doit alors se
// dire indisponible, pour que le repli (transcription du service) prenne la main ; une annulation reste une annulation.
import { describe, expect, test } from "bun:test";
import { ecouteurWhisperWebGpu } from "../src/web/whisper";
import { ecouteurAvecRepli, ErreurEcoute, type Ecouteur } from "../src/voix/ecoute";

const AUDIO = new Blob([new Uint8Array(8)]);
function moduleFaux(o: { transcrire?: () => Promise<unknown>; supporte?: boolean } = {}) {
  return async () => ({
    canUseWhisperWebGpu: async () => (o.supporte === false ? { supported: false, reason: "webgpu-unavailable", detailedReason: "pas de WebGPU" } : { supported: true }),
    downloadWhisperModel: async () => ({}),
    resampleTo16Khz: async () => new Float32Array(16),
    transcribe: o.transcrire ?? (async () => ({ words: [{ text: " bonjour", startInSeconds: 0.3, endInSeconds: 0.8 }] })),
  }) as never;
}
const repli: Ecouteur = { nom: "service", ecouter: async () => [{ texte: "repli", debut: 0, fin: 1 }] };

describe("whisper du navigateur : repli quand onnxruntime échoue", () => {
  test("échec du moteur après « supported » : indisponible, le repli répond", async () => {
    const w = ecouteurWhisperWebGpu({ charger: moduleFaux({ transcrire: async () => { throw new Error("no available backend found. ERR: [webgpu] TypeError: gt().webgpuInit is not a function."); } }) });
    const e = await w.ecouter(AUDIO, { langue: "fr" }).catch((x) => x);
    expect(e).toBeInstanceOf(ErreurEcoute);
    expect(e.indisponible).toBe(true);
    expect(e.message).toContain("webgpuInit");
    expect(await ecouteurAvecRepli(w, repli).ecouter(AUDIO, { langue: "fr" })).toEqual([{ texte: "repli", debut: 0, fin: 1 }]);
  });

  test("sans WebGPU : indisponible (inchangé) ; transcription normale : les mots", async () => {
    const sans = await ecouteurWhisperWebGpu({ charger: moduleFaux({ supporte: false }) }).ecouter(AUDIO, { langue: "fr" }).catch((x) => x);
    expect(sans).toMatchObject({ indisponible: true });
    const mots = await ecouteurWhisperWebGpu({ charger: moduleFaux(), avance: 0 }).ecouter(AUDIO, { langue: "fr" });
    expect(mots.map((m) => m.texte)).toEqual(["bonjour"]);
  });

  test("annulation : remonte telle quelle, pas de repli", async () => {
    const arret = new AbortController();
    arret.abort();
    const w = ecouteurWhisperWebGpu({ charger: moduleFaux({ transcrire: async () => { throw new DOMException("annulé", "AbortError"); } }) });
    const e = await w.ecouter(AUDIO, { langue: "fr", signal: arret.signal }).catch((x) => x);
    expect(e).not.toBeInstanceOf(ErreurEcoute);
  });
});
