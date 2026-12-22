// Oreille du navigateur (lot W6) : whisper en WebGPU (@remotion/whisper-webgpu, même version que Remotion). Le modèle
// se télécharge une fois (« small » : 81 s mesurées la première fois le 8/12), puis reste dans le cache du navigateur.
// Sans WebGPU (Safari ancien, page non sécurisée), l'oreille se dit indisponible : le repli (Workers AI) prend la main.
import type { WhisperWebGpuModel } from "@remotion/whisper-webgpu";
import { avancerMots, ErreurEcoute, langueWhisper, motsWhisperWeb, type Ecouteur } from "../voix/ecoute";

// Mesuré le 8/12 (essais/w6/whisper.ts, voix Thomas et Samantha, 3 films, 15 voix) : les débuts de mots de
// whisper-webgpu arrivent 0,11 à 0,20 s après ceux de whisper-cli, qui collent aux pauses réelles de la voix. Les
// temps sont avancés d'autant (moyenne arrondie), sans passer sous zéro.
export const AVANCE_WHISPER_WEB = 0.15;

export type ProgresWhisper = { etape: "telechargement" | "transcription"; progression: number };

type ModuleWhisper = typeof import("@remotion/whisper-webgpu");

// `charger` : le module (remplaçable dans les tests).
export function ecouteurWhisperWebGpu(o: { modele?: WhisperWebGpuModel; progres?: (p: ProgresWhisper) => void; avance?: number; charger?: () => Promise<ModuleWhisper> } = {}): Ecouteur {
  const modele = o.modele ?? "small";
  const avance = o.avance ?? AVANCE_WHISPER_WEB;
  // Vraie oreille : le WASM d'onnxruntime vient de la page, jamais d'un CDN (lot W9). Les tests passent `charger` et n'y touchent pas.
  const charger = o.charger ?? (async () => { await (await import("./whisper-wasm")).poserWasmLocal(); return import("@remotion/whisper-webgpu"); });
  return {
    nom: `whisper ${modele} (WebGPU, dans le navigateur)`,
    async ecouter(audio, { langue, signal }) {
      const w = await charger();
      const possible = await w.canUseWhisperWebGpu();
      if (!possible.supported) throw new ErreurEcoute(`WebGPU indisponible (${possible.detailedReason || possible.reason})`, true);
      try {
        await w.downloadWhisperModel({ model: modele, signal, onProgress: (p) => o.progres?.({ etape: "telechargement", progression: p.progress }) });
        o.progres?.({ etape: "transcription", progression: 0 });
        const channelWaveform = await w.resampleTo16Khz({ file: audio });
        const r = await w.transcribe({ channelWaveform, model: modele, language: langueWhisper(langue), signal });
        o.progres?.({ etape: "transcription", progression: 1 });
        return avancerMots(motsWhisperWeb(r.words), avance);
      } catch (e) {
        // Safari 27.2 (13/12) : WebGPU annoncé, puis onnxruntime ne trouve pas son moteur (« no available backend found…
        // webgpuInit is not a function »). L'oreille se dit indisponible : le repli (service) transcrit. Annulation : telle quelle.
        if (signal?.aborted || (e as Error)?.name === "AbortError") throw e;
        throw new ErreurEcoute(`whisper dans le navigateur impossible (${String((e as Error)?.message ?? e).slice(0, 300)})`, true);
      }
    },
  };
}
