// Pack de lancement (lot C1) : de quoi publier le film partout, tiré du MP4 déjà rendu. Aucun rendu de plus : ffmpeg
// découpe le film ; seul le texte du post demande un modèle, et son absence ne prive pas du reste. Tout sort dans pack/.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { programme } from "../chemins";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import { imagesDeControle } from "../film/mise-en-page";
import { dimensions, dureeFilmImages, film as schemaFilm, FPS, type Film } from "../film/schema";
import { chiffresNonSources, motsBannis, textesDeScene } from "../storyboard/controles";
import { sourcesDuFilm } from "../storyboard/demande";
import { extraireJson } from "../storyboard/generer";
import { imagesDeScene } from "./exporter";
import { listerVersions } from "./versions";

const SECONDES_GIF = 6;
export type Pack = { date: string; gif: string; images: string[]; post: string | null; raisonPost?: string };

/** Six secondes à partir de l'accroche (une ouverture ne montre qu'un nom), sans dépasser la fin du film. */
export function extraitGif(f: Pick<Film, "scenes">): { debut: number; duree: number } {
  const total = dureeFilmImages(f as Film) / FPS;
  const duree = Math.min(SECONDES_GIF, total);
  const depart = f.scenes[0].type === "ouverture" && f.scenes.length > 1 ? imagesDeScene(f, 1)[0] / FPS : 0;
  return { debut: Math.max(0, Math.min(depart, total - duree)), duree };
}

// Le film rendu fait foi : le storyboard a pu être retouché depuis.
function storyboardRendu(dossier: string): Film {
  const n = listerVersions(dossier)[0]?.n;
  const archive = join(dossier, "rendus", `v${n}`, "storyboard.json");
  return schemaFilm.parse(JSON.parse(readFileSync(n && existsSync(archive) ? archive : join(dossier, "storyboard.json"), "utf8")));
}

function ffmpeg(args: string[], quoi: string) {
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", ...args], { env: process.env });
  if (r.exitCode !== 0) throw new Error(`pack : ${quoi} impossible (${r.stderr.toString().trim().slice(0, 200)})`);
}

export async function ecrirePost(dossier: string, appel?: Claude | AppelTexte): Promise<string> {
  const f = storyboardRendu(dossier);
  const lu = join(dossier, "etude.json");
  const url = existsSync(lu) ? JSON.parse(readFileSync(lu, "utf8")).url : undefined;
  const textes = f.scenes.flatMap((s) => [...textesDeScene(s), ...(s.voix?.texte ? [s.voix.texte] : [])]);
  const sources = sourcesDuFilm(dossier);
  const claude = commeClaude(appel ?? choisirClaude(dossier));
  let refus = "";
  for (let essai = 1; essai <= 2; essai++) {
    try {
      const texte = await appelerEtNoter(claude, "post", { textes, sources, ...(url ? { url } : {}), ...(refus ? { refus } : {}) }, { dossier, quoi: `texte du post (essai ${essai})` });
      const post = String((extraireJson(texte) as { post?: unknown }).post ?? "").trim();
      if (!post) throw new Error("réponse vide");
      const commeFilm = { scenes: [{ type: "accroche", duree: 3, lignes: [post] }] } as unknown as Film;
      const problemes = [
        ...chiffresNonSources(commeFilm, `${sources} ${textes.join(" ")} ${url ?? ""}`).map((n) => `le chiffre « ${n} » n'apparaît pas dans le site ni dans le brief`),
        ...motsBannis(commeFilm).map((m) => `mot banni : « ${m} »`),
      ];
      if (problemes.length) throw new Error(problemes.join(" ; "));
      return post;
    } catch (e) {
      if (estDefinitive(e)) throw e;
      refus = String((e as Error)?.message ?? e);
    }
  }
  throw new Error(refus);
}

export async function preparerPack(dossier: string, o: { appel?: Claude | AppelTexte } = {}): Promise<Pack> {
  const video = join(dossier, "film.mp4");
  if (!existsSync(video)) throw new Error("pack : rendre le film d'abord");
  const f = storyboardRendu(dossier);
  // Préparé à côté puis mis en place d'un coup : un échec laisse le pack précédent entier.
  const neuf = join(dossier, "pack.neuf");
  rmSync(neuf, { recursive: true, force: true });
  mkdirSync(join(neuf, "images"), { recursive: true });
  try {
    console.log("pack : extrait GIF…");
    const { debut, duree } = extraitGif(f);
    const { largeur, hauteur } = dimensions(f.format);
    const cote = largeur >= hauteur ? "640:-2" : "400:-2";
    ffmpeg(["-ss", debut.toFixed(3), "-t", duree.toFixed(3), "-i", video, "-filter_complex",
      `fps=12,scale=${cote}:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, "-loop", "0", join(neuf, "extrait.gif")], "extrait GIF");
    console.log(`pack : ${f.scenes.length} images…`);
    const images = imagesDeControle(f).map((n, i) => {
      ffmpeg(["-i", video, "-vf", `select='eq(n\\,${n})'`, "-frames:v", "1", join(neuf, "images", `scene-${i + 1}.png`)], `image de la scène ${i + 1}`);
      if (!existsSync(join(neuf, "images", `scene-${i + 1}.png`))) throw new Error(`pack : image de la scène ${i + 1} impossible (film plus court que son storyboard)`);
      return `pack/images/scene-${i + 1}.png`;
    });
    console.log("pack : texte du post…");
    let post: string | null = null;
    let raisonPost: string | undefined;
    try { post = await ecrirePost(dossier, o.appel); } catch (e) { raisonPost = String((e as Error)?.message ?? e).slice(0, 400); }
    if (post) writeFileSync(join(neuf, "post.txt"), `${post}\n`);
    const pack: Pack = { date: new Date().toISOString(), gif: "pack/extrait.gif", images, post, ...(raisonPost ? { raisonPost } : {}) };
    writeFileSync(join(neuf, "pack.json"), JSON.stringify(pack, null, 2));
    rmSync(join(dossier, "pack"), { recursive: true, force: true });
    renameSync(neuf, join(dossier, "pack"));
    console.log("pack de lancement prêt");
    return pack;
  } catch (e) {
    rmSync(neuf, { recursive: true, force: true });
    throw e;
  }
}

export function lirePack(dossier: string): (Pack & { perime: boolean }) | null {
  const fiche = join(dossier, "pack", "pack.json");
  if (!existsSync(fiche)) return null;
  try {
    const p = JSON.parse(readFileSync(fiche, "utf8")) as Pack;
    if (!Array.isArray(p.images)) return null;
    const video = join(dossier, "film.mp4");
    return { ...p, perime: existsSync(video) && statSync(video).mtimeMs > Date.parse(p.date) };
  } catch { return null; }
}

/** Contenu du zip à télécharger : le film et ses formats, puis le pack ; noms parlants, sans les fichiers de travail. */
export function fichiersDuPack(dossier: string): { nom: string; fichier: string }[] {
  const p = lirePack(dossier);
  if (!p) return [];
  const formats = existsSync(join(dossier, "exports")) ? readdirSync(join(dossier, "exports")).filter((x) => /^film-\d+x\d+\.mp4$/.test(x)) : [];
  return [
    { nom: "film.mp4", fichier: "film.mp4" },
    ...formats.map((x) => ({ nom: `formats/${x}`, fichier: `exports/${x}` })),
    ...["film.srt", "film.vtt", "CREDITS.txt"].map((x) => ({ nom: x, fichier: x })),
    { nom: "extrait.gif", fichier: p.gif },
    ...p.images.map((x) => ({ nom: x.replace("pack/", ""), fichier: x })),
    { nom: "post.txt", fichier: "pack/post.txt" },
  ].filter((x) => existsSync(join(dossier, x.fichier)));
}
