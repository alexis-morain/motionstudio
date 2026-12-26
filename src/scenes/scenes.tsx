import { Img, interpolate } from "remotion";
import { useMedias } from "../film/moteur";
import type { CSSProperties } from "react";
import { useMedia } from "../film/media";
import type { Scene } from "../film/schema";
import { dureeLecture, tempsDesPoints } from "../storyboard/controles";
import {
  alpha, borne, corps, cubicInOut, cubicOut, ENTREE, Etiquette, expoOut, Fil, Fond, gabarit, Lettres, Logo, Masque, MotAMot,
  MotsMontants, SortDuFlou, titre, useCadre, useCharte, useDA, useProgres, useTemps, type Cadre,
} from "./commun";
import { hautEnregistrement, hauteurEnregistrement, poseEtiquettes, type PoseEtiquettes } from "./placement";
import { ombres } from "../film/charte";
import { inclinaison, Portable, Telephone } from "./appareils";
import { tailleTitre } from "./taille";
import { Navigateur } from "./navigateur";
import { useMemo } from "react";
import { cameraA, imagesClesZoom, pointDansCadre, transformCamera } from "../zoom/zoom";
import { Curseur } from "../libre/kit";
import { contraste } from "../etude/couleurs";

type De<T extends Scene["type"]> = Extract<Scene, { type: T }>;

// Colonne de titre : à gauche et centrée verticalement en paysage ; en haut sur toute la largeur sinon.
function useColonne(largeurPaysage: number): { style: CSSProperties; largeur: number; taille: number } {
  const c = useCadre();
  const g = gabarit(c);
  if (c.vertical) return { style: { position: "absolute", left: c.marge, right: c.marge, top: g.titreTop, zIndex: 5 }, largeur: c.utile, taille: g.titre };
  return {
    style: { position: "absolute", left: c.marge, top: 0, bottom: 0, width: largeurPaysage, display: "flex", flexDirection: "column", justifyContent: "center", zIndex: 5 },
    largeur: largeurPaysage,
    taille: g.titre,
  };
}

function usePleinCadre(): CSSProperties {
  const c = useCadre();
  // 9:16 sous-titré : centré entre l'en-tête des réseaux et la pastille, qui mordait sinon sur l'appel à l'action (lot C2).
  const entre = c.forme === "vertical" && c.basLibre < c.hauteur ? { top: Math.round(c.hauteur * 0.11), bottom: c.hauteur - c.basLibre } : { top: 0, bottom: 0 };
  return { position: "absolute", left: c.marge, right: c.marge, ...entre, display: "flex", flexDirection: "column", justifyContent: "center" };
}

// Étiquette rangée sous le titre, dans le flux de la colonne (paysage) : l'écart tient quelle que soit la longueur du titre.
const dansColonne = (i: number): CSSProperties => ({ position: "relative", display: "inline-flex", alignSelf: "flex-start", marginTop: i === 0 ? 40 : 16 });
// En format empilé : étiquettes en rangées dans la bande réservée sous la démonstration, hors de la capture
// (poseEtiquettes, placement.ts).
function Etiquettes({ textes, debut, pose }: { textes: string[]; debut: number; pose: PoseEtiquettes }) {
  const c = useCadre();
  if (!c.vertical || !textes.length) return null;
  const t = pose.taille;
  return (
    <div style={{ position: "absolute", left: c.marge, width: c.utile, top: pose.haut, display: "flex", flexWrap: "wrap", gap: t.ecart }}>
      {textes.map((e, i) => <Etiquette key={i} texte={e} debut={debut + i * 0.7} style={{ position: "relative", fontSize: t.taille, padding: t.padding, gap: t.ecart }} />)}
    </div>
  );
}

// Ouverture : le logo se pose, la marque monte lettre à lettre, le fil se trace dessous. Seul texte centré.
export const Ouverture = ({ s }: { s: De<"ouverture"> }) => {
  const c = useCadre();
  const logo = useProgres(0, 0.6);
  return (
    <Fond dureeScene={s.duree}>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 34 }}>
        <Logo hauteur={140} largeurMax={c.utile * 0.6} style={{ opacity: 0.4 + 0.6 * logo, transform: `scale(${0.8 + 0.2 * logo})` }} />
        <Lettres texte={s.nom} debut={0.12} style={{ ...titre, fontSize: tailleTitre(s.nom, 124, c.utile, true), textAlign: "center" }} />
        <Fil debut={0.5} />
      </div>
    </Fond>
  );
};

// Accroche : les mots montent, le mot-clé est surligné ; une seconde ligne repousse la première en gris.
export const Accroche = ({ s }: { s: De<"accroche"> }) => {
  const t = useTemps();
  const c = useCadre();
  const plein = usePleinCadre();
  const largeur = Math.min(1500, c.utile);
  const base = c.forme === "paysage" ? 96 : c.forme === "carre" ? 76 : 88;
  let debut = ENTREE;
  return (
    <Fond dureeScene={s.duree}>
      <div style={{ ...plein, gap: 24 }}>
        <Fil debut={0.05} style={{ marginBottom: 20 }} />
        {s.lignes.map((l, i) => {
          const d = debut;
          debut += dureeLecture(l);
          const suivante = i < s.lignes.length - 1 ? debut : 1e6;
          const pale = interpolate(t, [suivante, suivante + 0.3], [1, 0.3], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return t >= d - 0.05 ? (
            <div key={i} style={{ opacity: pale }}>
              <MotsMontants texte={l} debut={d} motCle={s.motCle && l.includes(s.motCle) ? s.motCle : undefined}
                style={{ ...titre, fontSize: tailleTitre(l, base, largeur), maxWidth: largeur }} />
            </div>
          ) : null;
        })}
      </div>
    </Fond>
  );
};

// Site : navigateur à plat (zoom qui recule puis défilement) ou ordinateur portable en 3D.
export const Site = ({ s }: { s: De<"site"> }) => {
  const da = useDA();
  const c = useCadre();
  const media = useMedia();
  const pose = poseEtiquettes(c, gabarit(c), s.etiquettes, "site", da.maquettes === "3d");
  const g = pose.gabarit;
  const col = useColonne(470);
  const entree = useProgres(0, da.maquettes === "3d" ? 1.1 : 0.5, expoOut);
  const recul = useProgres(0.15, 1.3, cubicInOut);
  const defile = useProgres(1.4, Math.max(1, s.duree - 1.9), cubicInOut);
  const derive = useProgres(0.5, s.duree, cubicOut);
  const zoom = 1.45 - 0.45 * recul;
  const d = g.demo;
  return (
    <Fond dureeScene={s.duree}>
      <div style={col.style}>
        <Fil debut={0.15} style={{ marginBottom: 32 }} />
        <Masque debut={0.25}>
          <h2 style={{ ...titre, fontSize: tailleTitre(s.titre, col.taille, col.largeur) }}>{s.titre}</h2>
        </Masque>
        {!c.vertical ? s.etiquettes.map((e, i) => <Etiquette key={i} texte={e} debut={1.1 + i * 0.75} style={dansColonne(i)} />) : null}
      </div>
      {da.maquettes === "3d" ? (
        <div style={{ position: "absolute", left: d.left + d.width * 0.02, top: d.top + 30, perspective: 2400 }}>
          <div style={inclinaison("3d", entree, derive)}>
            {/* 80 % de la largeur : la perspective agrandit le côté proche, la base doit rester dans l'image. */}
            <Portable largeur={pose.portable} capture={s.capture} defilement={s.defilement * defile} />
          </div>
        </div>
      ) : (
        <Navigateur left={d.left} top={d.top} width={d.width} hauteur={d.vitre} entree={entree} fond={da.fond}>
          <Img src={media(s.capture)} style={{ display: "block", width: "100%", transformOrigin: "0% 0%",
            transform: `scale(${zoom}) translateY(calc(max(0px, 100% - ${d.vitre}px) * ${-s.defilement * defile}))` }} />
        </Navigateur>
      )}
      <Etiquettes textes={s.etiquettes} debut={1.1} pose={pose} />
    </Fond>
  );
};

// Mobile : le téléphone monte (ou pivote en 3D), l'écran défile.
export const Mobile = ({ s }: { s: De<"mobile"> }) => {
  const da = useDA();
  const c = useCadre();
  const pose = poseEtiquettes(c, gabarit(c), s.etiquettes, "mobile");
  const g = pose.gabarit;
  const col = useColonne(760);
  const entree = useProgres(0, 0.9, expoOut);
  const defile = useProgres(0.9, Math.max(1, s.duree - 1.3), cubicInOut);
  const derive = useProgres(0.5, s.duree, cubicOut);
  const t = g.tel;
  return (
    <Fond dureeScene={s.duree}>
      <div style={col.style}>
        <Fil debut={0.15} style={{ marginBottom: 32 }} />
        <MotsMontants texte={s.titre} debut={0.25} style={{ ...titre, fontSize: tailleTitre(s.titre, c.vertical ? col.taille : 76, col.largeur) }} />
        {!c.vertical ? s.etiquettes.map((e, i) => <Etiquette key={i} texte={e} debut={1.0 + i * 0.7} style={dansColonne(i)} />) : null}
      </div>
      <div style={{ position: "absolute", left: t.left, top: t.top, perspective: 2000 }}>
        <div style={inclinaison(da.maquettes, entree, derive, -1)}>
          <Telephone largeur={t.width} capture={s.capture} defilement={0.6 * defile} />
        </div>
      </div>
      <Etiquettes textes={s.etiquettes} debut={1.0} pose={pose} />
    </Fond>
  );
};

// Appareils : l'ordinateur et le téléphone ensemble, à plat ou en 3D.
export const Appareils = ({ s }: { s: De<"appareils"> }) => {
  const da = useDA();
  const c = useCadre();
  const g = gabarit(c);
  const col = useColonne(470);
  const e1 = useProgres(0, 1, expoOut);
  const e2 = useProgres(0.35, 1, expoOut);
  const defile = useProgres(1.2, Math.max(1, s.duree - 1.6), cubicInOut);
  const derive = useProgres(0.5, s.duree, cubicOut);
  // En format empilé, le téléphone est calé sur le bas de l'image (50 px de marge), sans jamais en sortir.
  const telLargeur = Math.min(c.utile * 0.28, (c.hauteur - g.demo.top - 110) / 2.05);
  const pose = c.vertical
    ? { portable: { left: c.marge, top: g.demo.top + 40, largeur: c.utile * 0.95 }, tel: { left: c.largeur - c.marge - telLargeur, top: c.hauteur - 50 - telLargeur * 2.05, largeur: telLargeur } }
    : { portable: { left: 720, top: 220, largeur: 900 }, tel: { left: 1500, top: 380, largeur: 250 } };
  return (
    <Fond dureeScene={s.duree}>
      <div style={col.style}>
        <Fil debut={0.15} style={{ marginBottom: 32 }} />
        <MotsMontants texte={s.titre} debut={0.25} style={{ ...titre, fontSize: tailleTitre(s.titre, col.taille, col.largeur) }} />
      </div>
      <div style={{ position: "absolute", left: pose.portable.left, top: pose.portable.top, perspective: 2400 }}>
        <div style={inclinaison(da.maquettes, e1, derive)}>
          <Portable largeur={pose.portable.largeur} capture={s.desktop} defilement={0.5 * defile} />
        </div>
      </div>
      <div style={{ position: "absolute", left: pose.tel.left, top: pose.tel.top, perspective: 2000, zIndex: 2 }}>
        <div style={inclinaison(da.maquettes, e2, derive, -1)}>
          <Telephone largeur={pose.tel.largeur} capture={s.mobile} defilement={0.5 * defile} />
        </div>
      </div>
    </Fond>
  );
};

// Image : une photo du projet, cadrée, avec un lent mouvement de caméra (Ken Burns).
export const ImageScene = ({ s }: { s: De<"image"> }) => {
  const c = useCadre();
  const media = useMedia();
  const g = gabarit(c);
  const col = useColonne(470);
  const entree = useProgres(0, 0.6, expoOut);
  const t = useTemps();
  const zoom = interpolate(t, [0, s.duree], [1.12, 1]);
  const d = g.demo;
  const hauteur = d.vitre + 46;
  return (
    <Fond dureeScene={s.duree}>
      <div style={col.style}>
        <Fil debut={0.15} style={{ marginBottom: 32 }} />
        <Masque debut={0.25}>
          <h2 style={{ ...titre, fontSize: tailleTitre(s.titre, col.taille, col.largeur) }}>{s.titre}</h2>
        </Masque>
        {s.legende ? <SortDuFlou debut={0.7}><p style={{ ...corps, fontSize: c.forme === "paysage" ? 36 : 34, marginTop: 22, opacity: 0.8 }}>{s.legende}</p></SortDuFlou> : null}
      </div>
      <div style={{ position: "absolute", left: d.left, top: d.top, width: d.width, height: hauteur, borderRadius: 14, overflow: "hidden",
        boxShadow: "0 40px 90px -30px rgba(0,0,0,0.3)", opacity: entree, transform: `translateY(${(1 - entree) * 50}px)` }}>
        <Img src={media(s.image)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom})`, transformOrigin: "50% 40%" }} />
      </div>
    </Fond>
  );
};

// Dispositions des cartes, par forme, sans chevauchement du titre.
const DISPOSITIONS: Record<Cadre["forme"], Record<number, { x: number; y: number }[]>> = {
  paysage: {
    2: [{ x: 700, y: 150 }, { x: 1110, y: 520 }],
    3: [{ x: 700, y: 120 }, { x: 1290, y: 300 }, { x: 760, y: 620 }],
    4: [{ x: 700, y: 120 }, { x: 1290, y: 170 }, { x: 760, y: 560 }, { x: 1340, y: 610 }],
  },
  portrait: {
    2: [{ x: 60, y: 380 }, { x: 300, y: 820 }],
    3: [{ x: 60, y: 360 }, { x: 460, y: 680 }, { x: 80, y: 1000 }],
    4: [{ x: 60, y: 360 }, { x: 560, y: 470 }, { x: 80, y: 860 }, { x: 560, y: 980 }],
  },
  carre: {
    2: [{ x: 60, y: 270 }, { x: 360, y: 640 }],
    3: [{ x: 50, y: 260 }, { x: 560, y: 430 }, { x: 90, y: 700 }],
    4: [{ x: 50, y: 260 }, { x: 560, y: 300 }, { x: 70, y: 650 }, { x: 560, y: 700 }],
  },
  vertical: {
    2: [{ x: 60, y: 580 }, { x: 300, y: 1160 }],
    3: [{ x: 60, y: 560 }, { x: 380, y: 980 }, { x: 80, y: 1400 }],
    4: [{ x: 60, y: 560 }, { x: 540, y: 800 }, { x: 60, y: 1200 }, { x: 540, y: 1440 }],
  },
};
const TAILLES_CARTES: Record<Cadre["forme"], (n: number) => { largeur: number; hauteur: number }> = {
  paysage: (n) => (n > 2 ? { largeur: 540, hauteur: 290 } : { largeur: 700, hauteur: 360 }),
  portrait: (n) => (n > 3 ? { largeur: 470, hauteur: 280 } : n > 2 ? { largeur: 560, hauteur: 290 } : { largeur: 720, hauteur: 380 }),
  carre: (n) => (n > 2 ? { largeur: 470, hauteur: 250 } : { largeur: 640, hauteur: 320 }),
  vertical: (n) => (n > 3 ? { largeur: 480, hauteur: 330 } : n > 2 ? { largeur: 640, hauteur: 360 } : { largeur: 720, hauteur: 460 }),
};

// Sections : des morceaux du site arrivent en décalé et dérivent à des vitesses différentes (parallaxe).
export const Sections = ({ s }: { s: De<"sections"> }) => {
  const ch = useCharte();
  const t = useTemps();
  const c = useCadre();
  const media = useMedia();
  const col = useColonne(440);
  const n = s.cartes.length;
  const dispo = DISPOSITIONS[c.forme];
  const positions = dispo[n] ?? dispo[4];
  const { largeur, hauteur } = TAILLES_CARTES[c.forme](n);
  return (
    <Fond dureeScene={s.duree}>
      <div style={col.style}>
        <Fil debut={0.1} style={{ marginBottom: 32 }} />
        <MotsMontants texte={s.titre} debut={0.2} style={{ ...titre, fontSize: tailleTitre(s.titre, col.taille, col.largeur) }} />
      </div>
      {s.cartes.map((carte, i) => {
        const d = 0.3 + i * 0.35;
        const p = expoOut(borne((t - d) / 0.7));
        const derive = (t - d) * (14 + i * 9);
        const pos = positions[i % positions.length];
        return (
          <div key={i} style={{ position: "absolute", left: pos.x - derive, top: Math.min(pos.y, c.basLibre - hauteur - 40), width: largeur, opacity: p, transform: `translateX(${(1 - p) * 220}px)`, zIndex: i }}>
            <div style={{ borderRadius: ch.rayonCarte, overflow: "hidden", boxShadow: ombres(ch.ombreCarte, ch.anneau), background: ch.surface, maxHeight: hauteur }}>
              <Img src={media(carte.image)} style={{ display: "block", width: "100%" }} />
            </div>
            <Etiquette texte={carte.legende} debut={d + 0.45} style={{ position: "relative", display: "inline-flex", marginTop: -28, marginLeft: 24 }} />
          </div>
        );
      })}
    </Fond>
  );
};

// Points : un fait à la fois, qui chasse le précédent vers le haut ; une jauge d'accent suit l'avancée.
export const Points = ({ s }: { s: De<"points"> }) => {
  const ch = useCharte();
  const da = useDA();
  const t = useTemps();
  const c = useCadre();
  const temps = tempsDesPoints(s.points);
  const avance = cubicOut(borne((t - ENTREE) / Math.max(0.5, s.duree - ENTREE - 0.3)));
  const hautJauge = Math.min(560, c.hauteur * 0.45);
  return (
    <Fond dureeScene={s.duree}>
      <div style={{ position: "absolute", left: c.marge, top: (c.hauteur - hautJauge) / 2, width: 6, height: hautJauge, borderRadius: 3, background: alpha(da.texte, 0.1) }}>
        <div style={{ width: 6, height: hautJauge * avance, borderRadius: 3, background: da.accent }} />
      </div>
      {s.points.map((p, i) => {
        const d = temps[i];
        const suivant = i < s.points.length - 1 ? temps[i + 1] : 1e6;
        const e = expoOut(borne((t - d) / 0.55));
        const sortie = cubicInOut(borne((t - suivant + 0.15) / 0.35));
        return (
          <div key={i} style={{ position: "absolute", left: c.marge + 60, right: c.marge, top: 0, bottom: 0, display: "flex", flexDirection: "column", justifyContent: "center",
            opacity: e * (1 - sortie), transform: `translateY(${(1 - e) * 60 - sortie * 80}px)` }}>
            <div style={{ ...titre, fontSize: tailleTitre(p.titre, c.vertical ? 88 : 100, c.utile - 60) }}>{p.titre}</div>
            <div style={{ ...corps, fontSize: c.vertical ? 42 : 46, marginTop: 18, maxWidth: 1400, color: ch.texteSecondaire, opacity: ch.opaciteSecondaire }}>{p.detail}</div>
          </div>
        );
      })}
    </Fond>
  );
};

// Chiffre : compté jusqu'à sa valeur, avec une jauge d'accent qui se remplit en même temps.
export const Chiffre = ({ s }: { s: De<"chiffre"> }) => {
  const da = useDA();
  const c = useCadre();
  const plein = usePleinCadre();
  const p = useProgres(0.15, 1.1, cubicOut);
  const brut = s.valeur.replace(/[\s  ]/g, "");
  const num = /^\d+$/.test(brut) ? Number(brut) : null;
  const affiche = num === null ? s.valeur : Math.round(num * p).toLocaleString("fr-FR").replace(/ /g, " ");
  const jauge = Math.min(900, c.utile);
  return (
    <Fond dureeScene={s.duree}>
      <div style={plein}>
        <div style={{ ...titre, fontSize: tailleTitre(s.valeur, c.vertical ? 230 : 280, c.utile, true), lineHeight: 1, color: da.accent, fontVariantNumeric: "tabular-nums", opacity: Math.min(1, p * 4) }}>{affiche}</div>
        <div style={{ width: jauge, height: 12, borderRadius: 6, background: alpha(da.texte, 0.1), marginTop: 26 }}>
          <div style={{ width: jauge * p, height: 12, borderRadius: 6, background: da.accent }} />
        </div>
        <SortDuFlou debut={0.8}>
          <div style={{ ...corps, fontSize: c.vertical ? 48 : 54, marginTop: 30, maxWidth: 1400 }}>{s.legende}</div>
        </SortDuFlou>
      </div>
    </Fond>
  );
};

// Citation : un grand guillemet d'accent, le texte passe du gris à l'encre, l'auteur signe.
export const Citation = ({ s }: { s: De<"citation"> }) => {
  const da = useDA();
  const c = useCadre();
  const plein = usePleinCadre();
  const g = useProgres(0, 0.5);
  const taille = s.texte.length > 120 ? (c.vertical ? 48 : 52) : c.vertical ? 58 : 64;
  return (
    <Fond dureeScene={s.duree}>
      <div style={{ ...plein, right: c.vertical ? c.marge : c.marge + 100 }}>
        {/* Guillemet dessiné (23/12) : le glyphe « de certaines polices (Fraunces) descend sous sa boîte et mordait la
            première ligne ; le dessin garde la même place quelle que soit la police. */}
        <svg aria-hidden="true" width={132} height={96} viewBox="0 0 132 96" style={{ display: "block", marginBottom: 28, opacity: g, transform: `translateY(${(1 - g) * 30}px)` }}>
          <path d="M52 0h22L38 48l36 48H52L16 48Z M110 0h22L96 48l36 48h-22L74 48Z" fill={da.accent} />
        </svg>
        <MotAMot texte={s.texte} debut={ENTREE} style={{ ...titre, fontSize: taille, fontWeight: 600, lineHeight: 1.2, maxWidth: 1450 }} />
        {s.auteur ? (
          <SortDuFlou debut={ENTREE + dureeLecture(s.texte) * 0.6} style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 40 }}>
            <Fil debut={ENTREE + dureeLecture(s.texte) * 0.6} />
            <span style={{ ...corps, fontSize: 40 }}>{s.auteur}</span>
          </SortDuFlou>
        ) : null}
      </div>
    </Fond>
  );
};

// Vidéo : un enregistrement d'écran posé dans le navigateur à plat, avec un zoom lent vers le haut gauche.
export const Video = ({ s }: { s: De<"video"> }) => {
  const da = useDA();
  const c = useCadre();
  const media = useMedia();
  const { Video: MediaVideo } = useMedias();
  const g = gabarit(c);
  const col = useColonne(470);
  const entree = useProgres(0, 0.5);
  const zoom = 1 + (s.zoom - 1) * useProgres(0.6, Math.max(1, s.duree - 1), cubicInOut);
  const t = useTemps();
  const d = g.demo;
  const hauteur = hauteurEnregistrement(d);
  // Zoom sur les clics (lot 4.1) : la caméra suit les clics de l'enregistrement, un curseur les montre.
  const clics = s.zoomAuto !== false && s.clics?.clics.length ? s.clics : null;
  const taille = clics ? { largeur: clics.largeur, hauteur: clics.hauteur } : null;
  const images = useMemo(() => (clics && taille ? imagesClesZoom(clics.clics.map((c) => ({ ...c, t: c.t - s.debut })).filter((c) => c.t >= 0), taille) : []), [clics, s.debut]);
  // Un enregistrement plus large que la vitre (16:10) est agrandi pour la remplir, centré (lot W6 : une page filmée
  // dans le studio web a les proportions de la fenêtre) ; plus haut, il est coupé en bas comme avant.
  const hautEcran = taille ? (d.width * taille.hauteur) / taille.largeur : 0;
  const k = taille && hautEcran < hauteur ? hauteur / hautEcran : 1;
  const ecran = taille ? { largeur: d.width * k, hauteur: hautEcran * k } : null;
  const gauche = ecran ? (d.width - ecran.largeur) / 2 : 0;
  const camera = taille ? cameraA(images, t, taille) : null;
  const style = camera && taille && ecran ? { ...ecran, width: ecran.largeur, height: ecran.hauteur, ...transformCamera(camera, ecran, taille) }
    : { width: "100%", height: "100%", objectFit: "cover" as const, transformOrigin: "20% 20%", transform: `scale(${zoom})` };
  // Le curseur suit les clics, placé avec la caméra du moment (et non celle du clic : il bouge avec le zoom).
  const trajet = clics && camera && taille && ecran
    ? clics.clics.filter((c) => c.t - s.debut >= 0).map((c) => ({ t: c.t - s.debut, clic: true, ...pointDansCadre(camera, ecran, taille, c.x, c.y) })) : [];
  return (
    <Fond dureeScene={s.duree}>
      <div style={col.style}>
        <Fil debut={0.15} style={{ marginBottom: 32 }} />
        <Masque debut={0.25}>
          <h2 style={{ ...titre, fontSize: tailleTitre(s.titre, col.taille, col.largeur) }}>{s.titre}</h2>
        </Masque>
      </div>
      <Navigateur left={d.left} top={hautEnregistrement(c, d)} width={d.width} hauteur={hauteur} entree={entree} fond={da.texte}>
        <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
          <div style={ecran ? { position: "absolute", left: gauche, top: 0, width: ecran.largeur, height: ecran.hauteur } : { width: "100%", height: "100%" }}>
            <MediaVideo src={media(s.fichier)} debutImage={Math.round(s.debut * 30)} muet style={style} />
            {trajet.length ? <Curseur trajet={[{ ...trajet[0], t: Math.max(0, trajet[0].t - 0.8), clic: false }, ...trajet]} taille={40} /> : null}
          </div>
        </div>
      </Navigateur>
    </Fond>
  );
};

// Fin : la marque monte, la phrase suit, le CTA se pose sur une pastille d'accent qui se déroule.
export const Fin = ({ s }: { s: De<"fin"> }) => {
  const ch = useCharte();
  const da = useDA();
  const c = useCadre();
  const t = useTemps();
  const plein = usePleinCadre();
  const logo = useProgres(0, 0.5);
  const t1 = 0.1;
  const t2 = t1 + dureeLecture(s.marque) * 0.6;
  const t3 = t2 + dureeLecture(s.phrase) * 0.7;
  const pastille = cubicOut(borne((t - t3) / 0.5));
  const encre = [da.fond, da.texte, "#ffffff"].sort((a, b) => contraste(b, da.accent) - contraste(a, da.accent))[0];
  return (
    <Fond dureeScene={s.duree}>
      <div style={{ ...plein, gap: 30 }}>
        <div style={{ display: "flex", flexDirection: c.vertical ? "column" : "row", alignItems: c.vertical ? "flex-start" : "center", gap: 28 }}>
          <Logo hauteur={96} largeurMax={320} style={{ opacity: logo }} />
          <Lettres texte={s.marque} debut={t1} style={{ ...titre, fontSize: tailleTitre(s.marque, 110, da.logo && !c.vertical ? c.utile - 350 : c.utile, true) }} />
        </div>
        <MotsMontants texte={s.phrase} debut={t2} style={{ ...corps, fontSize: c.vertical ? 52 : 58 }} />
        <div style={{ position: "relative", alignSelf: "flex-start", marginTop: 26, padding: "22px 36px", maxWidth: c.utile }}>
          <div style={{ position: "absolute", inset: 0, borderRadius: ch.rayonBouton, background: da.accent, transformOrigin: "left center", transform: `scaleX(${pastille})` }} />
          <div style={{ position: "relative", ...corps, fontSize: c.vertical ? 42 : 46, fontWeight: 700, color: encre, opacity: borne((t - t3 - 0.2) / 0.3) }}>{s.cta}</div>
        </div>
      </div>
    </Fond>
  );
};
