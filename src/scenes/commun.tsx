import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { useMedia } from "../film/media";
import { decouperMots } from "../film/typographie";
import type { DA } from "../film/schema";
import { charte } from "../film/charte";
import { MASQUE_LETTRES } from "./placement";

// Courbes équivalentes à GSAP, qui finissent exactement à 1 (une opacité de 0,999 laisse des restes).
export const expoOut = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
export const cubicOut = (x: number) => 1 - (1 - x) ** 3;
export const cubicInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const borne = (x: number) => Math.min(1, Math.max(0, x));

export const useTemps = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

// Progression 0 → 1 entre debut et debut + duree (secondes), avec une courbe.
export function useProgres(debut: number, duree: number, courbe: (x: number) => number = expoOut) {
  return courbe(borne((useTemps() - debut) / duree));
}

export const DAContexte = createContext<DA & { famille: string; maquettes: "plat" | "3d"; transparent?: boolean }>({
  fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null, logoFond: null, famille: "sans-serif", maquettes: "plat",
});
export const useDA = () => useContext(DAContexte);
// Charte prête à l'emploi (surface, rayons, ombres, palette), avec les valeurs d'avant le lot 0.3 par défaut.
export const useCharte = () => charte(useDA());

// Couleur hexadécimale avec transparence.
export const alpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}`;

// Cadre du film et sa forme : paysage (16:9), portrait (4:5), carré (1:1), vertical (9:16).
// « empile » : tout format qui n'est pas paysage met le titre en haut et la démonstration dessous.
export type Forme = "paysage" | "portrait" | "carre" | "vertical";
// `basLibre` : bas de la zone où les gabarits posent leurs textes ; plus haut que le cadre quand des sous-titres occupent le bas.
export type Cadre = { largeur: number; hauteur: number; forme: Forme; vertical: boolean; marge: number; utile: number; basLibre: number };
export const cadreDe = (largeur: number, hauteur: number, basLibre = hauteur): Cadre => {
  const forme: Forme = largeur > hauteur ? "paysage" : largeur === hauteur ? "carre" : hauteur / largeur > 1.5 ? "vertical" : "portrait";
  const marge = forme === "paysage" ? 160 : forme === "carre" ? 80 : 90;
  return { largeur, hauteur, forme, vertical: forme !== "paysage", marge, utile: largeur - 2 * marge, basLibre };
};

// Gabarit de mise en page par forme : haut du titre, cadre de démonstration (navigateur, vidéo, image), téléphone.
export function gabarit(c: Cadre) {
  const g = gabaritDeBase(c);
  if (c.basLibre >= c.hauteur) return g;
  // Sous-titres (premier usage, défaut 10) : navigateur et téléphone s'arrêtent au-dessus de leur pastille, pour que
  // la capture ne passe pas dessous ; le téléphone rétréci garde son axe.
  const vitre = Math.max(200, Math.min(g.demo.vitre, c.basLibre - g.demo.top - 46));
  const tel = Math.max(160, Math.min(g.tel.width, Math.floor((c.basLibre - g.tel.top) / 2.05)));
  return { ...g, demo: { ...g.demo, vitre }, tel: { ...g.tel, width: tel, left: g.tel.left + (g.tel.width - tel) / 2 } };
}

function gabaritDeBase(c: Cadre) {
  switch (c.forme) {
    case "paysage": return { titreTop: 0, titre: 64, demo: { left: 690, top: 120, width: 1180, vitre: 760 }, tel: { left: 1240, top: 70, width: 420 } };
    case "portrait": return { titreTop: 110, titre: 72, demo: { left: 50, top: 400, width: 980, vitre: 820 }, tel: { left: 340, top: 420, width: 400 } };
    case "carre": return { titreTop: 70, titre: 60, demo: { left: 60, top: 270, width: 960, vitre: 560 }, tel: { left: 390, top: 280, width: 290 } };
    case "vertical": return { titreTop: 200, titre: 80, demo: { left: 50, top: 560, width: 980, vitre: 1100 }, tel: { left: 280, top: 560, width: 520 } };
  }
}
export type Gabarit = ReturnType<typeof gabaritDeBase>;
export const CadreContexte = createContext<Cadre>(cadreDe(1920, 1080));

export const useCadre = () => useContext(CadreContexte);

// Mise en page éditoriale : marge gauche fixe, zone titre de 80 %.
export const MARGE = 160;
export const ENTREE = 0.35;

const TRAME = 44;

// Fond : couleur du site, trame de points qui dérive, et un disque d'accent très pâle qui glisse.
// Avec le travelling (léger zoom continu), aucune image n'est figée.
export const Fond = ({ children, dureeScene = 4 }: { children: ReactNode; dureeScene?: number }) => {
  const da = useDA();
  const t = useTemps();
  const zoom = interpolate(t, [0, dureeScene], [1, 1.035]);
  return (
    <AbsoluteFill style={{ background: da.transparent ? "transparent" : da.fond, color: da.texte, fontFamily: da.famille, overflow: "hidden" }}>
      {/* Trame et disque glissent par transform sur des calques peints une fois : pas de repeinte plein écran
          à chaque image (elle coûte cher sous l'anti-tremblement), et un mouvement sous-pixel régulier. */}
      {/* Export transparent (lot 5.2) : ni trame ni disque, seulement le contenu de la scène. */}
      {da.transparent ? null : <>
      <div
        style={{
          position: "absolute", left: 0, top: 0, right: -TRAME, bottom: -TRAME, willChange: "transform",
          backgroundImage: `radial-gradient(${alpha(da.texte, 0.07)} 1.6px, transparent 1.6px)`,
          backgroundSize: `${TRAME}px ${TRAME}px`,
          transform: `translate(${-((t * 10) % TRAME)}px, ${-((t * 6) % TRAME)}px)`,
        }}
      />
      <div
        style={{
          position: "absolute", width: 900, height: 900, borderRadius: 450, background: alpha(da.accent, 0.06),
          right: -300, top: -380, willChange: "transform", transform: `translate(${-t * 14}px, ${t * 8}px)`,
        }}
      />
      </>}
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: "35% 50%", willChange: "transform" }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

// Le fil graphique : la barre d'accent, introduite à l'ouverture, qui revient à chaque articulation.
export const Fil = ({ debut = 0.1, style }: { debut?: number; style?: CSSProperties }) => {
  const da = useDA();
  const p = useProgres(debut, 0.5);
  return (
    <div style={{ width: 88, height: 10, borderRadius: 5, background: da.accent, transformOrigin: "left center", transform: `scaleX(${p})`, ...style }} />
  );
};

// Une ligne qui sort du flou.
export const SortDuFlou = ({ debut, children, style }: { debut: number; children: ReactNode; style?: CSSProperties }) => {
  const p = useProgres(debut, 0.5);
  return <div style={{ opacity: p, filter: `blur(${(1 - p) * 12}px)`, ...style }}>{children}</div>;
};

// Mots qui montent un à un, avec un surlignage d'accent qui balaie le mot-clé une fois la ligne posée.
export const MotsMontants = ({ texte, debut, motCle, style }: { texte: string; debut: number; motCle?: string; style?: CSSProperties }) => {
  const da = useDA();
  const t = useTemps();
  const mots = decouperMots(texte);
  const pas = Math.min(0.07, 0.6 / mots.length);
  const cle = motCle ? decouperMots(motCle) : [];
  const iCle = cle.length ? mots.findIndex((_, i) => cle.every((c, k) => mots[i + k] === c)) : -1;
  const balayage = cubicOut(borne((t - debut - mots.length * pas - 0.25) / 0.45));
  return (
    <div style={style}>
      {mots.map((m, i) => {
        const p = expoOut(borne((t - debut - i * pas) / 0.5));
        const surligne = iCle >= 0 && i >= iCle && i < iCle + cle.length;
        return (
          <span key={i} style={{ display: "inline-block", whiteSpace: "pre", overflow: "hidden", verticalAlign: "bottom", paddingBottom: "0.08em" }}>
            <span style={{ display: "inline-block", position: "relative", transform: `translateY(${(1 - p) * 70}%)`, opacity: p }}>
              {surligne ? (
                <span
                  style={{
                    position: "absolute", left: "-0.08em", right: i < iCle + cle.length - 1 ? "-0.3em" : "-0.08em", bottom: "0.04em", height: "0.62em",
                    background: alpha(da.accent, 0.3), borderRadius: "0.08em", transformOrigin: "left center", transform: `scaleX(${balayage})`, zIndex: -1,
                  }}
                />
              ) : null}
              {m}
            </span>
            {i < mots.length - 1 ? " " : ""}
          </span>
        );
      })}
    </div>
  );
};

// Lettres qui montent une à une (la marque).
export const Lettres = ({ texte, debut, style }: { texte: string; debut: number; style?: CSSProperties }) => {
  const t = useTemps();
  const pas = Math.min(0.035, 0.5 / texte.length);
  return (
    // Le masque laisse place aux jambages des polices à grands descendants (Cormorant…) ; la marge négative compense.
    <div style={{ ...style, overflow: "hidden", paddingBottom: `${MASQUE_LETTRES.paddingBottom}em`, marginBottom: `${MASQUE_LETTRES.marginBottom}em` }}>
      {[...texte].map((c, i) => {
        const p = expoOut(borne((t - debut - i * pas) / 0.55));
        return (
          <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `translateY(${(1 - p) * 100}%)`, opacity: p }}>
            {c}
          </span>
        );
      })}
    </div>
  );
};

// Mot à mot, du gris à l'encre (citations).
export const MotAMot = ({ texte, debut, style }: { texte: string; debut: number; style?: CSSProperties }) => {
  const t = useTemps();
  const mots = decouperMots(texte);
  const pas = Math.min(0.09, 1.4 / mots.length);
  return (
    <div style={style}>
      {mots.map((m, i) => (
        <span key={i} style={{ opacity: 0.18 + 0.82 * expoOut(borne((t - debut - i * pas) / 0.3)) }}>
          {m}
          {i < mots.length - 1 ? " " : ""}
        </span>
      ))}
    </div>
  );
};

// Révélation par masque, de bas en haut.
export const Masque = ({ debut, children, style }: { debut: number; children: ReactNode; style?: CSSProperties }) => {
  const p = useProgres(debut, 0.6);
  return (
    <div style={{ overflow: "hidden", ...style }}>
      <div style={{ transform: `translateY(${(1 - p) * 105}%)` }}>{children}</div>
    </div>
  );
};

// Étiquette posée sur une image : pastille encre sur fond, entre en glissant de quelques pixels.
export const Etiquette = ({ texte, debut, style }: { texte: string; debut: number; style?: CSSProperties }) => {
  const da = useDA();
  const ch = useCharte();
  const p = useProgres(debut, 0.45);
  return (
    <div
      style={{
        position: "absolute", display: "flex", alignItems: "center", gap: 14, padding: "16px 28px 16px 22px", borderRadius: ch.rayonBouton,
        background: da.texte, color: da.fond, fontSize: 32, fontWeight: 700, whiteSpace: "nowrap",
        boxShadow: ch.ombreEtiquette, opacity: p, transform: `translateY(${(1 - p) * 24}px) scale(${0.92 + 0.08 * p})`,
        ...style,
      }}
    >
      <span style={{ width: 14, height: 14, borderRadius: 7, background: da.accent, flex: "none" }} />
      {texte}
    </div>
  );
};

export const titre: CSSProperties = { fontSize: 84, fontWeight: 700, lineHeight: 1.04, letterSpacing: "-0.025em", margin: 0, overflowWrap: "break-word" };
export const corps: CSSProperties = { fontSize: 38, fontWeight: 400, lineHeight: 1.3, margin: 0 };

// Logo de la marque ; sur une pastille quand il se confond avec le fond (logo blanc sur fond clair).
export const Logo = ({ hauteur, largeurMax, style }: { hauteur: number; largeurMax: number; style?: CSSProperties }) => {
  const da = useDA();
  const media = useMedia();
  if (!da.logo) return null;
  const img = <Img src={media(da.logo)} style={{ display: "block", maxHeight: hauteur, maxWidth: largeurMax, objectFit: "contain" }} />;
  if (!da.logoFond) return <div style={style}>{img}</div>;
  return <div style={{ background: da.logoFond, padding: `${Math.round(hauteur * 0.2)}px ${Math.round(hauteur * 0.32)}px`, borderRadius: 16, ...style }}>{img}</div>;
};
