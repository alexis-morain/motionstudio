// Ce que l'app de bureau installe au premier lancement, dans son dossier de données (lot 0.3) :
// - le chrome-headless-shell de Remotion (140 Mo, archive épinglée par SHA-256) : moteur serveur (secours), contrôle de mise en page, aperçus des
//   scènes libres, et étude du site par Playwright (le même Chrome, `optionsChromium`) ;
// - le modèle whisper (466 Mo, SHA-256 épinglé), au premier besoin (sous-titres, face caméra), depuis l'écran des réglages.
// `ms installer chrome|whisper` écrit des lignes « PROGRES <quoi> <0 à 1> » que l'app montre dans sa fenêtre.
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, join } from "node:path";

// Modèle whisper « small » (whisper.cpp). SHA-256 calculé le 8/12/2026 sur le fichier en service sur le Mac d'Alexis,
// dont le SHA-1 (55356645…) est celui que publie models/README.md de whisper.cpp.
export const MODELE_WHISPER = {
  url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
  sha256: "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b",
  octets: 487_601_967,
};

// chrome-headless-shell de Remotion (version testée par @remotion/renderer 4.0.549), archive épinglée par plateforme
// (adresse et SHA-256 relevés le 8/12/2026) : l'app le télécharge elle-même et le vérifie, au lieu de laisser
// ensureBrowser de Remotion installer une archive qu'il ne vérifie pas. Mise à jour de Remotion : réépingler (test).
export const CHROME = {
  version: "158.0.8127.2",
  archives: {
    "darwin-arm64": { url: "https://remotion.media/chromium-headless-shell-mac-arm64-158.0.8127.2.zip?clear", sha256: "8b7c8d0c0a04a7d32ade612b51ac9ae1aa7d674d9eb0bb6f794eee253b835a04" },
    "win32-x64": { url: "https://remotion.media/chromium-headless-shell-win-x64-158.0.8127.2.zip?clear", sha256: "58afb19b136b32c36a9b879cedde3d8a05d0f5cfb2e60b6f17b7c0301e10299a" },
  } as Record<string, { url: string; sha256: string }>,
};
export function archiveChrome(plateforme = `${process.platform}-${process.arch}`) {
  const a = CHROME.archives[plateforme];
  if (!a) throw new Error(`pas de Chrome épinglé pour ${plateforme} : le rendu serveur, le contrôle de mise en page et l'étude des sites n'y sont pas encore pris en charge`);
  return a;
}

// chrome-headless-shell installé sous le dossier de travail (.remotion, comme Remotion le range, ou node_modules/.remotion).
export function trouverChrome(travail: string, plateforme: string = process.platform): string | null {
  const nom = plateforme === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell";
  for (const base of [join(travail, "node_modules/.remotion/chrome-headless-shell"), join(travail, ".remotion/chrome-headless-shell")]) {
    if (!existsSync(base)) continue;
    for (const f of readdirSync(base, { recursive: true }) as string[]) {
      const chemin = join(base, f);
      if (f.split(/[\\/]/).at(-1) === nom && statSync(chemin).isFile()) return chemin;
    }
  }
  return null;
}

const sha256Fichier = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

// GET en HTTPS jusqu'au bout : redirections suivies à la main (5 au plus), chacune refusée si elle quitte HTTPS.
async function obtenir(url: string, f: typeof fetch, entetes: Record<string, string>): Promise<Response> {
  let u = url;
  for (let i = 0; i <= 5; i++) {
    if (!u.startsWith("https://")) throw new Error(`téléchargement refusé hors HTTPS : ${u}`);
    const r = await f(u, { redirect: "manual", headers: entetes });
    if (r.status < 300 || r.status >= 400) return r;
    const suite = r.headers.get("location");
    if (!suite) throw new Error(`redirection sans adresse (${r.status}) : ${u}`);
    u = new URL(suite, u).href;
  }
  throw new Error(`trop de redirections : ${url}`);
}

// Téléchargement écrit dans <sortie>.part (repris par Range s'il existe et que le serveur l'accepte), renommé si le
// SHA-256 est juste ; rien n'est gardé sinon.
export async function telechargerVerifie(o: { url: string; sortie: string; sha256: string; fetch?: typeof fetch; progres?: (p: number) => void }): Promise<void> {
  if (existsSync(o.sortie) && sha256Fichier(o.sortie) === o.sha256) { o.progres?.(1); return; }
  mkdirSync(dirname(o.sortie), { recursive: true });
  const partiel = `${o.sortie}.part`;
  const deja = existsSync(partiel) ? statSync(partiel).size : 0;
  const reponse = await obtenir(o.url, o.fetch ?? fetch, deja ? { range: `bytes=${deja}-` } : {});
  if (!reponse.ok || !reponse.body) throw new Error(`téléchargement impossible (${reponse.status}) : ${o.url}`);
  const reprise = deja > 0 && reponse.status === 206;
  const hash = createHash("sha256");
  if (reprise) hash.update(readFileSync(partiel));
  const total = Number(reponse.headers.get("content-length") ?? 0) + (reprise ? deja : 0);
  const fichier = await open(partiel, reprise ? "a" : "w");
  let recu = reprise ? deja : 0, dernier = -1;
  try {
    for await (const morceau of reponse.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(morceau);
      await fichier.write(morceau);
      recu += morceau.length;
      const p = total ? Math.min(0.99, recu / total) : 0;
      if (p - dernier >= 0.01) { dernier = p; o.progres?.(Number(p.toFixed(2))); }
    }
  } finally {
    await fichier.close();
  }
  if (hash.digest("hex") !== o.sha256) {
    rmSync(partiel, { force: true });
    throw new Error(`empreinte fausse pour ${o.url} : fichier refusé et supprimé`);
  }
  renameSync(partiel, o.sortie);
  o.progres?.(1);
}

// Chrome de l'app : archive épinglée téléchargée et vérifiée, décompressée sous <travail>/.remotion (là où Remotion
// le chercherait), archive supprimée. Le moteur le reçoit ensuite par MS_CHROME.
export async function installerChrome(progres: (p: number) => void, travail = process.cwd(), plateforme = `${process.platform}-${process.arch}`): Promise<string> {
  const deja = trouverChrome(travail, plateforme.split("-")[0]);
  if (deja) { progres(1); return deja; }
  const a = archiveChrome(plateforme);
  const dossier = join(travail, ".remotion/chrome-headless-shell", `${CHROME.version}-remotion-v3`, plateforme);
  const archive = join(dossier, "archive.zip");
  await telechargerVerifie({ url: a.url, sortie: archive, sha256: a.sha256, progres: (p) => progres(Math.min(0.97, p)) });
  const r = Bun.spawnSync(plateforme.startsWith("win32") ? ["tar", "-xf", archive, "-C", dossier] : ["unzip", "-o", "-q", archive, "-d", dossier], { stdout: "pipe", stderr: "pipe" });
  rmSync(archive, { force: true });
  if (r.exitCode !== 0) throw new Error(`archive de Chrome illisible : ${r.stderr.toString().slice(0, 300)}`);
  const chemin = trouverChrome(travail, plateforme.split("-")[0]);
  if (!chemin) throw new Error(`Chrome décompressé mais introuvable sous ${dossier}`);
  if (!plateforme.startsWith("win32")) chmodSync(chemin, 0o755);
  progres(1);
  return chemin;
}
