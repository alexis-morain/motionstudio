// Temps forts d'une musique, pour que les coupes du film tombent dessus. Détection par ffmpeg (PCM mono) puis énergie
// par petites fenêtres ; calage des durées de scènes en fonction de ces instants (partie pure : temps-forts-pur.ts).
import { programme } from "../chemins";
import { detecterAttaques, HZ } from "./temps-forts-pur";

export { caler, DECALAGE_MAX, detecterAttaques, fusionnerTempsForts } from "./temps-forts-pur";

export async function tempsFortsDuFichier(fichier: string): Promise<number[]> {
  const p = Bun.spawn([programme("ffmpeg"), "-v", "error", "-i", fichier, "-ac", "1", "-ar", String(HZ), "-f", "f32le", "-"], { stdout: "pipe", stderr: "pipe" });
  const [brut, code] = await Promise.all([new Response(p.stdout).arrayBuffer(), p.exited]);
  if (code !== 0) throw new Error(`ffmpeg ne lit pas ${fichier}`);
  return detecterAttaques(new Float32Array(brut), HZ);
}

