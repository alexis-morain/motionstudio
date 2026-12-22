// Gabarits « graphique » et « étapes » (lot 1.6). Des gabarits et non des scènes libres : les chiffres restent exacts
// et sourcés (chiffresNonSources), la mise en page est contrôlée. Couleurs et icônes viennent de la charte et du kit.
import type { CSSProperties } from "react";
import type { Scene } from "../film/schema";
import { ombres } from "../film/charte";
import { Icone } from "../libre/icones";
import { valeurCompteur } from "../libre/logique";
import { alpha, borne, corps, cubicInOut, cubicOut, expoOut, Fil, Fond, gabarit, Masque, titre, useCadre, useCharte, useDA, useTemps, type Cadre } from "./commun";
import { echelleGraphique, formaterValeur, lignesBarres, orientationBarres, partsAnneau, tailleEtiquettes } from "./graphiques-calcul";
import { tailleTitre } from "./taille";
import { colonneEtapes } from "./placement";
import { contraste } from "../etude/couleurs";

type De<T extends Scene["type"]> = Extract<Scene, { type: T }>;
type Zone = { x: number; y: number; l: number; h: number };

// Titre et zone de la démonstration : titre à gauche en paysage, en haut sinon.
function disposition(c: Cadre): { titre: CSSProperties & { largeur: number; taille: number }; zone: Zone } {
  const g = gabarit(c);
  switch (c.forme) {
    case "paysage": return { titre: { left: c.marge, top: 0, bottom: 0, width: 500, largeur: 500, taille: 64 }, zone: { x: 760, y: 190, l: 1000, h: 700 } };
    case "portrait": return { titre: { left: c.marge, top: g.titreTop, largeur: c.utile, taille: 72 }, zone: { x: c.marge, y: 400, l: c.utile, h: 840 } };
    case "carre": return { titre: { left: c.marge, top: g.titreTop, largeur: c.utile, taille: 60 }, zone: { x: c.marge, y: 270, l: c.utile, h: 720 } };
    case "vertical": return { titre: { left: c.marge, top: g.titreTop, largeur: c.utile, taille: 80 }, zone: { x: c.marge, y: 560, l: c.utile, h: 1080 } };
  }
}

function Titre({ texte }: { texte: string }) {
  const c = useCadre();
  const { titre: t } = disposition(c);
  const { largeur, taille, ...pos } = t;
  return (
    <div style={{ position: "absolute", ...pos, width: largeur, display: "flex", flexDirection: "column", justifyContent: c.vertical ? "flex-start" : "center", zIndex: 5 }}>
      <Fil debut={0.1} style={{ marginBottom: 28 }} />
      <Masque debut={0.2}><h2 style={{ ...titre, fontSize: tailleTitre(texte, taille, largeur) }}>{texte}</h2></Masque>
    </div>
  );
}

// Valeur qui compte depuis zéro, au format français, unité gardée.
const compte = (v: number, unite: string, p: number) => valeurCompteur(formaterValeur(v, unite), p);
const encreSur = (fond: string, da: { fond: string; texte: string }) => [da.fond, da.texte, "#ffffff"].sort((a, b) => contraste(b, fond) - contraste(a, fond))[0];

function Barres({ s, z }: { s: De<"graphique">; z: Zone }) {
  const da = useDA();
  const c = useCadre();
  const t = useTemps();
  const n = s.series.length;
  const ecart = Math.max(18, z.l * 0.03);
  const largeur = Math.min(180, (z.l - ecart * (n - 1)) / n);
  const total = n * largeur + (n - 1) * ecart;
  const { min, max } = echelleGraphique(s.series.map((x) => x.valeur));
  const tailleValeur = c.vertical ? 46 : 42;
  const etiquettes = s.series.map((x) => x.etiquette);
  if (orientationBarres(etiquettes, largeur + ecart * 0.6, c.vertical ? 32 : 30, c.vertical ? 28 : 24) === "lignes") return <BarresLignes s={s} z={z} />;
  const tailleEtiquette = tailleEtiquettes(etiquettes, largeur + ecart * 0.6, c.vertical ? 32 : 30);
  const hautBarres = z.h - 90 - tailleEtiquette * 2.6;
  const plus = s.series.reduce((k, x, i) => (x.valeur > s.series[k].valeur ? i : k), 0);
  return (
    <div style={{ position: "absolute", left: z.x + (z.l - total) / 2, top: z.y, width: total, height: z.h }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 90 + hautBarres, height: 3, borderRadius: 2, background: alpha(da.texte, 0.15) }} />
      {s.series.map((x, i) => {
        const p = cubicOut(borne((t - 0.45 - i * 0.14) / 0.9));
        const h = Math.max(6, (hautBarres * (x.valeur - min)) / (max - min)) * p;
        const left = i * (largeur + ecart);
        return (
          <div key={i}>
            <div style={{ position: "absolute", left, width: largeur, top: 90 + hautBarres - h, height: h, borderRadius: `${Math.min(14, largeur / 6)}px ${Math.min(14, largeur / 6)}px 3px 3px`,
              background: i === plus ? da.accent : alpha(da.texte, 0.2) }} />
            <div style={{ position: "absolute", left: left - ecart / 2, width: largeur + ecart, top: 90 + hautBarres - h - tailleValeur * 1.35, textAlign: "center",
              fontSize: tailleValeur, fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", opacity: borne(p * 3), color: i === plus ? da.accent : da.texte }}>
              {compte(x.valeur, s.unite, p)}
            </div>
            <div style={{ position: "absolute", left: left - ecart * 0.3, width: largeur + ecart * 0.6, top: 90 + hautBarres + 16, textAlign: "center",
              fontSize: tailleEtiquette, lineHeight: 1.15, fontWeight: 500, overflowWrap: "break-word", opacity: borne((t - 0.4 - i * 0.14) / 0.4) }}>
              {x.etiquette}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Barres en lignes (étiquettes trop longues pour des colonnes lisibles) : étiquette à gauche, barre et valeur à droite.
function BarresLignes({ s, z }: { s: De<"graphique">; z: Zone }) {
  const da = useDA();
  const c = useCadre();
  const t = useTemps();
  const tailleValeur = c.vertical ? 40 : 36;
  const d = lignesBarres(s.series.map((x) => x.etiquette), s.series.map((x) => formaterValeur(x.valeur, s.unite)), z,
    { voulue: c.vertical ? 36 : 30, plancher: c.vertical ? 28 : 24, tailleValeur });
  const { min, max } = echelleGraphique(s.series.map((x) => x.valeur));
  const plus = s.series.reduce((k, x, i) => (x.valeur > s.series[k].valeur ? i : k), 0);
  const haut = z.y + (z.h - d.hauteurLigne * s.series.length) / 2;
  const debutBarre = d.colonneEtiquette + d.ecart;
  return (
    <div style={{ position: "absolute", left: z.x, top: haut, width: z.l, height: d.hauteurLigne * s.series.length }}>
      <div style={{ position: "absolute", left: debutBarre - 2, width: 3, top: 0, bottom: 0, borderRadius: 2, background: alpha(da.texte, 0.15) }} />
      {s.series.map((x, i) => {
        const p = cubicOut(borne((t - 0.45 - i * 0.12) / 0.9));
        const l = Math.max(6, (d.barreMax * (x.valeur - min)) / (max - min)) * p;
        const top = i * d.hauteurLigne;
        return (
          <div key={i}>
            <div style={{ position: "absolute", left: 0, width: d.colonneEtiquette, top, height: d.hauteurLigne, display: "flex", alignItems: "center",
              fontSize: d.taille, lineHeight: 1.15, fontWeight: 500, overflowWrap: "break-word", opacity: borne((t - 0.35 - i * 0.12) / 0.4) }}>
              <span style={{ minWidth: 0 }}>{x.etiquette.split(/(\s+)/).map((m, k) => (/\S-\S/.test(m) ? <span key={k} style={{ whiteSpace: "nowrap" }}>{m}</span> : m))}</span>
            </div>
            <div style={{ position: "absolute", left: debutBarre, width: l, top: top + (d.hauteurLigne - d.epaisseur) / 2, height: d.epaisseur,
              borderRadius: `3px ${Math.min(14, d.epaisseur / 4)}px ${Math.min(14, d.epaisseur / 4)}px 3px`, background: i === plus ? da.accent : alpha(da.texte, 0.2) }} />
            <div style={{ position: "absolute", left: debutBarre + l + 16, width: d.largeurValeur, top, height: d.hauteurLigne, display: "flex", alignItems: "center",
              fontSize: tailleValeur, fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", opacity: borne(p * 3), color: i === plus ? da.accent : da.texte }}>
              {compte(x.valeur, s.unite, p)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Courbe({ s, z }: { s: De<"graphique">; z: Zone }) {
  const da = useDA();
  const c = useCadre();
  const t = useTemps();
  const n = s.series.length;
  const { min, max } = echelleGraphique(s.series.map((x) => x.valeur));
  const marge = Math.min(90, z.l / (n * 2));
  const tailleEtiquette = tailleEtiquettes(s.series.map((x) => x.etiquette), (z.l - 2 * marge) / (n - 1), c.vertical ? 30 : 28);
  const haut = 100;
  const bas = z.h - tailleEtiquette * 2.8 - 20;
  const pts = s.series.map((x, i) => ({ x: marge + (i * (z.l - 2 * marge)) / (n - 1), y: bas - ((bas - haut) * (x.valeur - min)) / (max - min) }));
  const trace = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const p = cubicInOut(borne((t - 0.45) / 1.6));
  const atteint = (i: number) => borne((p * (n - 1) - i + 0.3) / 0.3);
  return (
    <div style={{ position: "absolute", left: z.x, top: z.y, width: z.l, height: z.h }}>
      <svg aria-hidden="true" width={z.l} height={z.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <defs><clipPath id="ms-courbe"><rect x={0} y={0} width={z.l * p} height={z.h} /></clipPath></defs>
        <path d={`${trace} L${pts.at(-1)!.x} ${bas} L${pts[0].x} ${bas} Z`} fill={alpha(da.accent, 0.1)} clipPath="url(#ms-courbe)" />
        <line x1={0} x2={z.l} y1={bas} y2={bas} stroke={alpha(da.texte, 0.15)} strokeWidth={3} />
        <path d={trace} fill="none" stroke={da.accent} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
        {pts.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r={11 * atteint(i)} fill={da.fond} stroke={da.accent} strokeWidth={5} />)}
      </svg>
      {s.series.map((x, i) => {
        const largeur = (z.l - 2 * marge) / (n - 1);
        return (
          <div key={i}>
            <div style={{ position: "absolute", left: pts[i].x - largeur / 2, width: largeur, top: pts[i].y - 74, textAlign: "center", fontSize: c.vertical ? 40 : 36,
              fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", opacity: atteint(i) }}>{formaterValeur(x.valeur, s.unite)}</div>
            <div style={{ position: "absolute", left: pts[i].x - largeur / 2, width: largeur, top: bas + 18, textAlign: "center", fontSize: tailleEtiquette, lineHeight: 1.15,
              overflowWrap: "break-word", opacity: borne((t - 0.3) / 0.4) }}>{x.etiquette}</div>
          </div>
        );
      })}
    </div>
  );
}

function Anneau({ s, z }: { s: De<"graphique">; z: Zone }) {
  const da = useDA();
  const ch = useCharte();
  const c = useCadre();
  const t = useTemps();
  const parts = partsAnneau(s.series.map((x) => x.valeur));
  const p = cubicInOut(borne((t - 0.4) / 1.3));
  const cote = c.vertical ? Math.min(z.l * 0.62, z.h * 0.5) : Math.min(z.h, z.l * 0.46);
  const epaisseur = cote * 0.16;
  const r = (cote - epaisseur) / 2;
  const legende: CSSProperties = c.vertical
    ? { position: "absolute", left: z.x, width: z.l, top: z.y + cote + 60 }
    : { position: "absolute", left: z.x + cote + 70, width: z.l - cote - 70, top: z.y, height: z.h, display: "flex", flexDirection: "column", justifyContent: "center" };
  const taille = c.vertical ? 38 : 34;
  return (
    <>
      <svg aria-hidden="true" width={cote} height={cote} style={{ position: "absolute", left: c.vertical ? z.x + (z.l - cote) / 2 : z.x, top: c.vertical ? z.y : z.y + (z.h - cote) / 2, transform: "rotate(-90deg)" }}>
        <circle cx={cote / 2} cy={cote / 2} r={r} fill="none" stroke={alpha(da.texte, 0.08)} strokeWidth={epaisseur} />
        {parts.map((x, i) => {
          const vu = Math.max(0, Math.min(x.part, p - x.debut));
          return vu > 0 ? <circle key={i} cx={cote / 2} cy={cote / 2} r={r} fill="none" stroke={ch.palette[i % ch.palette.length]} strokeWidth={epaisseur}
            pathLength={1} strokeDasharray={`${Math.max(0, vu - 0.004)} 1`} strokeDashoffset={-x.debut} /> : null;
        })}
      </svg>
      <div style={{ ...legende, gap: 22, display: c.vertical ? "grid" : "flex", gridTemplateColumns: c.vertical && s.series.length > 3 ? "1fr 1fr" : "1fr", rowGap: 22 }}>
        {s.series.map((x, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: taille, opacity: expoOut(borne((t - 0.6 - i * 0.18) / 0.5)) }}>
            <span style={{ width: taille * 0.6, height: taille * 0.6, borderRadius: 6, background: ch.palette[i % ch.palette.length], flex: "none" }} />
            <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{formaterValeur(x.valeur, s.unite)}</span>
            <span style={{ ...corps, fontSize: taille, color: ch.texteSecondaire, opacity: ch.opaciteSecondaire, overflowWrap: "break-word", minWidth: 0 }}>{x.etiquette}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Compteurs({ s, z }: { s: De<"graphique">; z: Zone }) {
  const da = useDA();
  const ch = useCharte();
  const c = useCadre();
  const t = useTemps();
  const n = s.series.length;
  // Empilés dans tous les formats : côte à côte en 16:9, trois cartes laissent des chiffres trop petits.
  const empile = true;
  const ecart = 28;
  const l = Math.min(z.l, c.vertical ? z.l : 820);
  const longueur = Math.max(...s.series.map((x) => formaterValeur(x.valeur, s.unite).length));
  const taille = Math.min(empile ? (c.forme === "paysage" ? Math.floor((z.h - ecart * (n - 1)) / n / 1.9) : 130) : 120, Math.floor((l - 60) / (0.62 * longueur)));
  return (
    <div style={{ position: "absolute", left: z.x, top: z.y, width: z.l, height: z.h, display: "flex", flexDirection: empile ? "column" : "row", gap: ecart, alignItems: "center", justifyContent: "center" }}>
      {s.series.map((x, i) => {
        const e = expoOut(borne((t - 0.35 - i * 0.2) / 0.6));
        const p = cubicOut(borne((t - 0.45 - i * 0.2) / 1.2));
        return (
          <div key={i} style={{ width: l, boxSizing: "border-box", padding: "34px 30px", background: ch.surface, borderRadius: ch.rayonCarte, boxShadow: ombres(ch.ombreCarte, ch.anneau),
            opacity: e, transform: `translateY(${(1 - e) * 30}px)` }}>
            <div style={{ fontSize: taille, fontWeight: 700, lineHeight: 1, letterSpacing: "-0.02em", color: da.accent, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{compte(x.valeur, s.unite, p)}</div>
            <div style={{ ...corps, fontSize: c.vertical ? 36 : 32, marginTop: 16, overflowWrap: "break-word" }}>{x.etiquette}</div>
          </div>
        );
      })}
    </div>
  );
}

export const Graphique = ({ s }: { s: De<"graphique"> }) => {
  const c = useCadre();
  const { zone: z } = disposition(c);
  const zone = { ...z, h: Math.min(z.h, c.basLibre - z.y - 20) };
  const Forme = { barres: Barres, courbe: Courbe, anneau: Anneau, compteurs: Compteurs }[s.forme];
  return (
    <Fond dureeScene={s.duree}>
      <Titre texte={s.titre} />
      <Forme s={s} z={zone} />
    </Fond>
  );
};

// Étapes : en rangée reliée par un trait en paysage, en colonne dans les formats empilés.
export const Etapes = ({ s }: { s: De<"etapes"> }) => {
  const da = useDA();
  const ch = useCharte();
  const c = useCadre();
  const t = useTemps();
  const n = s.etapes.length;
  const encre = encreSur(da.accent, da);
  const debut = (i: number) => 0.5 + i * 0.45;
  const trait = cubicInOut(borne((t - 0.5) / (0.45 * (n - 1) + 0.3)));
  if (!c.vertical) {
    const l = c.utile;
    const pas = l / n;
    const rond = 110;
    const haut = 500;
    const titreEtape = Math.min(44, ...s.etapes.map((e) => tailleTitre(e.titre, 44, pas - 30)));
    return (
      <Fond dureeScene={s.duree}>
        <div style={{ position: "absolute", left: c.marge, top: 200, width: l }}>
          <Fil debut={0.1} style={{ marginBottom: 28 }} />
          <Masque debut={0.2}><h2 style={{ ...titre, fontSize: tailleTitre(s.titre, 76, l) }}>{s.titre}</h2></Masque>
        </div>
        <div style={{ position: "absolute", left: c.marge + pas / 2, top: haut + rond / 2 - 2, width: (l - pas) * trait, height: 4, borderRadius: 2, background: alpha(da.accent, 0.5) }} />
        {s.etapes.map((e, i) => {
          const p = expoOut(borne((t - debut(i)) / 0.55));
          return (
            <div key={i} style={{ position: "absolute", left: c.marge + i * pas, top: haut, width: pas, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center",
              opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
              <div style={{ width: rond, height: rond, borderRadius: "50%", background: da.accent, color: encre, display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: `0 0 0 10px ${da.fond}` }}>
                <Icone nom={e.icone} taille={52} epaisseur={2.2} />
              </div>
              <div style={{ fontSize: 26, fontWeight: 700, color: da.accent, marginTop: 26, letterSpacing: "0.08em" }}>{String(i + 1).padStart(2, "0")}</div>
              <div style={{ ...titre, fontSize: titreEtape, marginTop: 8, padding: "0 15px" }}>{e.titre}</div>
              {e.detail ? <div style={{ ...corps, fontSize: 30, marginTop: 12, padding: "0 20px", color: ch.texteSecondaire, opacity: ch.opaciteSecondaire }}>{e.detail}</div> : null}
            </div>
          );
        })}
      </Fond>
    );
  }
  const { zone } = disposition(c);
  const { haut, pas, rond } = colonneEtapes(c, n, s.etapes.some((e) => e.detail));
  return (
    <Fond dureeScene={s.duree}>
      <Titre texte={s.titre} />
      <div style={{ position: "absolute", left: zone.x + rond / 2 - 2, top: haut + rond / 2, width: 4, height: (n - 1) * pas * trait, borderRadius: 2, background: alpha(da.accent, 0.5) }} />
      {s.etapes.map((e, i) => {
        const p = expoOut(borne((t - debut(i)) / 0.55));
        return (
          <div key={i} style={{ position: "absolute", left: zone.x, top: haut + i * pas, width: zone.l, display: "flex", alignItems: "flex-start", gap: 32,
            opacity: p, transform: `translateX(${(1 - p) * 40}px)` }}>
            <div style={{ width: rond, height: rond, flex: "none", borderRadius: "50%", background: da.accent, color: encre, display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: `0 0 0 10px ${da.fond}` }}>
              <Icone nom={e.icone} taille={rond * 0.48} epaisseur={2.2} />
            </div>
            <div style={{ minWidth: 0, paddingTop: e.detail ? 0 : rond * 0.2 }}>
              <div style={{ ...titre, fontSize: tailleTitre(e.titre, c.forme === "carre" ? 46 : 54, zone.l - rond - 32) }}>{e.titre}</div>
              {e.detail ? <div style={{ ...corps, fontSize: c.forme === "carre" ? 30 : 36, marginTop: 8, color: ch.texteSecondaire, opacity: ch.opaciteSecondaire }}>{e.detail}</div> : null}
            </div>
          </div>
        );
      })}
    </Fond>
  );
};
