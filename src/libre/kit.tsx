// Kit des scènes libres, importé sous le nom « ms-kit » par le code qu'écrit Claude (lots 1.2 et 1.3).
// Tout lit la charte du film (useDA, useCharte) : aucune couleur en dur, la scène a l'air de la marque.
// Les temps (`debut`, `duree`) sont en secondes depuis le début de la scène. Doc donnée au modèle : KIT.md.
import type { CSSProperties, ReactNode } from "react";
import { ombres } from "../film/charte";
import { useMedia } from "../film/media";
import { contraste } from "../etude/couleurs";
import {
  alpha, borne, cubicOut, expoOut, useCadre, useCharte, useDA, useProgres, useTemps,
} from "../scenes/commun";
import { Icone, type NomIcone } from "./icones";
import { zoneSure } from "../scenes/placement";
import { positionCurseur, tailleAjustee, texteFrappe, valeurCompteur, type Etape } from "./logique";

export {
  alpha, borne, corps, cubicInOut, cubicOut, ENTREE, Etiquette, expoOut, Fil, Fond, gabarit, Lettres, Logo, Masque, MotAMot,
  MotsMontants, SortDuFlou, titre, useCadre, useCharte, useDA, useProgres, useTemps,
} from "../scenes/commun";
export { Navigateur } from "../scenes/navigateur";
export { inclinaison, Portable, Telephone } from "../scenes/appareils";
export { Icone, ICONES } from "./icones";
export { clicsDuTrajet, finFrappe, tailleAjustee } from "./logique";

// Couleur de texte lisible sur un fond donné, prise dans la charte (fond, texte) ou blanc.
export function useEncre(fond: string): string {
  const da = useDA();
  return [da.fond, da.texte, "#ffffff"].sort((a, b) => contraste(b, fond) - contraste(a, fond))[0];
}

// Taille de texte d'interface par défaut, lisible en vidéo : 34 px en 16:9, 40 px dans les formats de 1080 de large.
export function useTailleUI(): number {
  return useCadre().forme === "paysage" ? 34 : 40;
}

// Entrée standard d'un élément : fondu et montée de quelques pixels à partir de `debut`.
function useEntree(debut: number | undefined, distance = 24): CSSProperties {
  const p = useProgres(debut ?? 0, 0.5, expoOut);
  if (debut === undefined) return {};
  return { opacity: p, transform: `translateY(${(1 - p) * distance}px)` };
}

// Texte à la plus grande taille qui tient dans sa boîte (largeur × hauteur), sans jamais déborder. `style` habille le
// texte (couleur, espacement) mais ne change ni la taille, ni l'interligne, ni la graisse qui ont servi au calcul :
// `style={{ ...titre }}` posait 84 px et faisait déborder la boîte (premier usage, simplification réelle).
export function TexteAjuste({ texte, largeur, hauteur, max, min = 18, lignesMax, poids = 700, style }: {
  texte: string; largeur: number; hauteur: number; max: number; min?: number; lignesMax?: number; poids?: number; style?: CSSProperties;
}) {
  const taille = tailleAjustee(texte, { largeur, hauteur, max, min, lignesMax, chasse: poids >= 600 ? 0.6 : 0.55 });
  return (
    <div style={{ letterSpacing: "-0.015em", overflowWrap: "break-word", ...style, width: largeur, fontSize: taille, fontWeight: poids, lineHeight: 1.1 }}>
      {texte}
    </div>
  );
}

// Frappe au clavier : le texte visible à cet instant, la frappe finie ou non, et le curseur clignotant.
export function useFrappe(texte: string, debut: number, cps = 18) {
  const t = useTemps();
  const visible = texteFrappe(texte, t, debut, cps);
  const fini = visible.length >= texte.length;
  return { texte: visible, fini, caret: !fini || Math.floor(t * 2) % 2 === 0 };
}

// Curseur de souris qui suit un trajet d'étapes {x, y, t, clic?} (px dans le cadre, s). Un clic presse la flèche
// et lance une onde d'accent. Les clics servent aussi de repères de bruitage (clicsDuTrajet).
export function Curseur({ trajet, taille = 44 }: { trajet: Etape[]; taille?: number }) {
  const da = useDA();
  const t = useTemps();
  const p = positionCurseur(trajet, t);
  const apparition = borne((t - (trajet[0]?.t ?? 0) + 0.3) / 0.3);
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, transform: `translate(${p.x}px, ${p.y}px)`, zIndex: 50, opacity: apparition, willChange: "transform" }}>
      {p.onde > 0 && p.onde < 1 ? (
        <div style={{ position: "absolute", left: -taille, top: -taille, width: taille * 2, height: taille * 2, borderRadius: "50%",
          border: `3px solid ${da.accent}`, opacity: 1 - p.onde, transform: `scale(${0.3 + 0.9 * p.onde})` }} />
      ) : null}
      <svg width={taille} height={taille} viewBox="0 0 24 24" style={{ display: "block", transform: `scale(${1 - 0.15 * p.presse})`, transformOrigin: "10% 10%",
        filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.25))" }}>
        <path d="M3 2.5 19.5 11 12 13 9 20.5z" fill={da.texte} stroke={da.fond} strokeWidth={1.6} strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// Carte d'interface aux couleurs, rayon et ombre du site. `debut` : elle entre à cet instant.
export function Carte({ children, debut, padding = 28, style }: { children: ReactNode; debut?: number; padding?: number; style?: CSSProperties }) {
  const ch = useCharte();
  const da = useDA();
  return (
    <div style={{ background: ch.surface, color: da.texte, borderRadius: ch.rayonCarte, boxShadow: ombres(ch.ombreCarte, ch.anneau), padding,
      ...useEntree(debut), ...style }}>
      {children}
    </div>
  );
}

// Pastille (tag, statut) : « accent » (pâle teinté), « plein » (fond d'accent) ou « neutre ».
export function Pastille({ texte, ton = "accent", icone, debut, taille: t, style }: {
  texte: string; ton?: "accent" | "plein" | "neutre"; icone?: NomIcone; debut?: number; taille?: number; style?: CSSProperties;
}) {
  const da = useDA();
  const ch = useCharte();
  const encre = useEncre(da.accent);
  const ui = useTailleUI();
  const taille = t ?? Math.round(ui * 0.8);
  const couleurs = ton === "plein" ? { background: da.accent, color: encre }
    : ton === "neutre" ? { background: ch.surface, color: da.texte, boxShadow: ch.anneau } : { background: alpha(da.accent, 0.16), color: da.texte };
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: taille * 0.35, padding: `${taille * 0.3}px ${taille * 0.65}px`, borderRadius: 999,
      fontSize: taille, fontWeight: 600, lineHeight: 1.1, whiteSpace: "nowrap", ...couleurs, ...useEntree(debut, 12), ...style }}>
      {icone ? <Icone nom={icone} taille={taille * 0.95} /> : null}
      {texte}
    </div>
  );
}

const initiales = (nom: string) => nom.trim().split(/\s+/).slice(0, 2).map((m) => [...m][0]?.toUpperCase() ?? "").join("");
const hachage = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Avatar rond : initiales sur une couleur de la palette (stable pour un même nom), ou une image du film.
export function Avatar({ nom, taille = 64, image, style }: { nom: string; taille?: number; image?: string; style?: CSSProperties }) {
  const ch = useCharte();
  const media = useMedia();
  const fond = ch.palette[hachage(nom) % ch.palette.length];
  const encre = useEncre(fond);
  return (
    <div style={{ width: taille, height: taille, borderRadius: "50%", flex: "none", background: image ? `center / cover url("${media(image)}")` : fond, color: encre,
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: taille * 0.4, fontWeight: 700, ...style }}>
      {image ? null : initiales(nom)}
    </div>
  );
}

// Barre de recherche ou de saisie : le texte se tape à partir de `debut`, avec son curseur de texte.
export function BarreDeRecherche({ texte, debut, largeur, cps = 16, indication = "Rechercher", icone = "recherche", taille: t, style }: {
  texte: string; debut: number; largeur: number; cps?: number; indication?: string; icone?: NomIcone; taille?: number; style?: CSSProperties;
}) {
  const da = useDA();
  const ch = useCharte();
  const f = useFrappe(texte, debut, cps);
  const ui = useTailleUI();
  const taille = t ?? Math.round(ui * 1.1);
  const vide = f.texte.length === 0;
  return (
    <div style={{ width: largeur, display: "flex", alignItems: "center", gap: taille * 0.5, padding: `${taille * 0.6}px ${taille * 0.8}px`,
      borderRadius: Math.min(ch.rayonBouton, taille * 1.2), background: ch.surface, color: da.texte, boxShadow: ombres(ch.ombreCarte, ch.anneau),
      fontSize: taille, lineHeight: 1.2, ...style }}>
      <Icone nom={icone} taille={taille} style={{ opacity: 0.6 }} />
      <div style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden" }}>
        {vide ? <span style={{ opacity: 0.45 }}>{indication}</span> : f.texte}
        <span aria-hidden="true" style={{ display: "inline-block", width: 3, height: "1.1em", marginLeft: 3, verticalAlign: "text-bottom",
          background: da.accent, opacity: f.caret ? 1 : 0 }} />
      </div>
    </div>
  );
}

// Tableau de données : en-tête, lignes qui entrent l'une après l'autre, ligne `surligne` (index) mise en avant.
export function Tableau({ colonnes, lignes, debut = 0, surligne, largeur, taille: tt, style }: {
  colonnes: string[]; lignes: string[][]; debut?: number; surligne?: number; largeur: number; taille?: number; style?: CSSProperties;
}) {
  const da = useDA();
  const ch = useCharte();
  const t = useTemps();
  const ui = useTailleUI();
  const taille = tt ?? ui;
  const finLignes = debut + 0.3 + lignes.length * 0.12;
  const accent = cubicOut(borne((t - finLignes) / 0.4));
  const cellule: CSSProperties = { padding: `${taille * 0.55}px ${taille * 0.7}px`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  return (
    <div style={{ width: largeur, background: ch.surface, color: da.texte, borderRadius: ch.rayonCarte, boxShadow: ombres(ch.ombreCarte, ch.anneau),
      overflow: "hidden", fontSize: taille, lineHeight: 1.2, ...style }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${colonnes.length}, 1fr)`, background: ch.barre, fontWeight: 700 }}>
        {colonnes.map((c, i) => <div key={i} style={{ ...cellule, opacity: 0.75 }}>{c}</div>)}
      </div>
      {lignes.map((l, i) => {
        const p = expoOut(borne((t - debut - 0.3 - i * 0.12) / 0.45));
        const mise = i === surligne ? accent : 0;
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: `repeat(${colonnes.length}, 1fr)`, borderTop: `1px solid ${alpha(da.texte, 0.08)}`,
            background: alpha(da.accent, 0.14 * mise), opacity: p, transform: `translateY(${(1 - p) * 16}px)` }}>
            {l.map((v, k) => <div key={k} style={{ ...cellule, fontWeight: k === 0 ? 600 : 400 }}>{v}</div>)}
          </div>
        );
      })}
    </div>
  );
}

// Colonne de kanban : titre, nombre de cartes, cartes qui tombent l'une après l'autre.
export function Colonne({ titre, cartes, debut = 0, largeur, taille: tt, style }: {
  titre: string; cartes: { titre: string; etiquette?: string }[]; debut?: number; largeur: number; taille?: number; style?: CSSProperties;
}) {
  const da = useDA();
  const ch = useCharte();
  const t = useTemps();
  const ui = useTailleUI();
  const taille = tt ?? ui;
  return (
    <div style={{ width: largeur, background: ch.barre, color: da.texte, borderRadius: ch.rayonCarte, padding: taille * 0.6, display: "flex",
      flexDirection: "column", gap: taille * 0.45, fontSize: taille, ...useEntree(debut), ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: taille * 0.4, fontWeight: 700, padding: `0 ${taille * 0.2}px` }}>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titre}</span>
        <span style={{ fontSize: taille * 0.8, opacity: 0.55 }}>{cartes.length}</span>
      </div>
      {cartes.map((c, i) => {
        const p = expoOut(borne((t - debut - 0.25 - i * 0.18) / 0.5));
        return (
          <div key={i} style={{ background: ch.surface, borderRadius: Math.max(6, ch.rayonCarte * 0.7), boxShadow: ombres(ch.ombreCarte === "none" ? "none" : "0 2px 6px rgba(0,0,0,0.08)", ch.anneau),
            padding: taille * 0.55, opacity: p, transform: `translateY(${(1 - p) * -18}px)` }}>
            <div style={{ fontWeight: 600, lineHeight: 1.2 }}>{c.titre}</div>
            {c.etiquette ? <Pastille texte={c.etiquette} taille={taille * 0.7} style={{ marginTop: taille * 0.4 }} /> : null}
          </div>
        );
      })}
    </div>
  );
}

// Bulle de discussion : « droite » (l'utilisateur, fond d'accent) ou « gauche » (l'interlocuteur, surface).
// `frappe` : le texte se tape au lieu d'apparaître d'un bloc.
export function Bulle({ texte, cote = "gauche", debut = 0, frappe = false, largeurMax, taille: tt, style }: {
  texte: string; cote?: "gauche" | "droite"; debut?: number; frappe?: boolean; largeurMax: number; taille?: number; style?: CSSProperties;
}) {
  const da = useDA();
  const ch = useCharte();
  const encre = useEncre(da.accent);
  const ui = useTailleUI();
  const taille = tt ?? ui;
  const f = useFrappe(texte, debut + 0.2, 40);
  const droite = cote === "droite";
  const r = Math.max(12, Math.min(28, ch.rayonCarte * 1.4));
  return (
    <div style={{ alignSelf: droite ? "flex-end" : "flex-start", maxWidth: largeurMax, padding: `${taille * 0.5}px ${taille * 0.75}px`, fontSize: taille, lineHeight: 1.3,
      borderRadius: droite ? `${r}px ${r}px 6px ${r}px` : `${r}px ${r}px ${r}px 6px`,
      background: droite ? da.accent : ch.surface, color: droite ? encre : da.texte, boxShadow: droite ? "none" : ombres(ch.ombreCarte, ch.anneau),
      ...useEntree(debut, 18), ...style }}>
      {/* Le texte complet réserve la place ; la frappe s'écrit par-dessus, sans faire sauter la bulle. */}
      {frappe ? (
        <span style={{ display: "grid" }}>
          <span style={{ gridArea: "1 / 1", visibility: "hidden" }}>{texte}</span>
          <span style={{ gridArea: "1 / 1" }}>{f.texte}</span>
        </span>
      ) : texte}
    </div>
  );
}

// Compteur : le premier nombre de `valeur` compte depuis zéro (préfixe, suffixe et format gardés).
export function Compteur({ valeur, debut = 0, duree = 1.2, style }: { valeur: string; debut?: number; duree?: number; style?: CSSProperties }) {
  const p = useProgres(debut, duree, cubicOut);
  return <span style={{ fontVariantNumeric: "tabular-nums", ...style }}>{valeurCompteur(valeur, p)}</span>;
}

// Zone utile du cadre, marges comprises : là où une scène libre pose son contenu sans sortir de l'image ni passer sous
// les sous-titres (calcul pur dans placement.ts).
export function useZone() {
  return zoneSure(useCadre());
}
