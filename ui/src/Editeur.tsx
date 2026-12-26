import { useEffect, useState, type ReactNode } from "react";
import type { Scene } from "../../src/film/schema";
import type { Detail } from "./api";
import { NOMS_ICONES } from "../../src/libre/noms-icones";
import { tx } from "./i18n";
import { fr } from "./i18n/fr";

// Noms des types de scènes dans la langue de l'interface ; l'ordre de la liste vient du français.
export const nomsScenes = () => tx().scenes;
const TYPES = Object.keys(fr.scenes) as Scene["type"][];

// Scènes possibles selon ce dont le projet dispose (captures du site, images, vidéos).
export function typesDisponibles(d: Detail): Scene["type"][] {
  const site = !!d.etude?.captures;
  const images = (d.etude?.images.length ?? 0) > 0;
  return TYPES.filter((t) => {
    if (t === "site" || t === "mobile" || t === "appareils" || t === "sections") return site;
    if (t === "image") return images;
    if (t === "video") return d.videos.length > 0;
    if (t === "facecam") return false; // une prise s'importe (onglet Médias), elle ne s'ajoute pas vide
    return true;
  });
}

// Scène neuve, pré-remplie avec ce que l’étude a trouvé.
export function sceneParDefaut(type: Scene["type"], d: Detail): Scene {
  const t = tx().defauts;
  const marque = (d.etude?.titre ?? d.nom).split(/[–|:]| - /)[0].trim().slice(0, 40) || d.nom;
  const sections = d.etude?.sections ?? [];
  const citation = d.etude?.citations[0];
  const desktop = d.etude?.captures?.desktop ?? "captures/desktop.png";
  const mobile = d.etude?.captures?.mobile ?? "captures/mobile.png";
  switch (type) {
    case "ouverture": return { type, duree: 2, nom: marque };
    case "accroche": return { type, duree: 2.5, lignes: [t.accroche] };
    case "site": return { type, duree: 5, titre: t.site, capture: desktop, defilement: 0.5, etiquettes: [] };
    case "mobile": return { type, duree: 4, titre: t.mobile, capture: mobile, etiquettes: [] };
    case "appareils": return { type, duree: 5, titre: t.appareils, desktop, mobile };
    case "sections": return { type, duree: 4, titre: t.sections, cartes: (sections.length >= 2 ? sections.slice(0, 3) : [{ titre: t.page, image: desktop }, { titre: t.mobileCarte, image: mobile }]).map((x) => ({ image: x.image, legende: x.titre.slice(0, 40) })) };
    case "image": return { type, duree: 4, image: d.etude?.images[0]?.image ?? "images/", titre: t.titreCourt, legende: "" };
    case "video": return { type, duree: 6, titre: t.video, fichier: d.videos[0] ?? "videos/visite.mp4", debut: 0, zoom: 1.15, zoomAuto: true };
    case "points": return { type, duree: 5, points: [{ titre: t.unFait, detail: t.faitDetail }] };
    case "chiffre": return { type, duree: 3, valeur: "100", legende: t.chiffre };
    case "citation": return { type, duree: 5, texte: citation?.texte.slice(0, 220) ?? t.citation, auteur: citation?.auteur.slice(0, 60) ?? "" };
    case "libre": return { type, duree: 5, intention: "", props: {} };
    case "facecam": throw new Error("une scène face caméra vient d’une prise importée");
    case "graphique": return { type, duree: 5, titre: t.titreCourt, forme: "barres", unite: "", series: [{ etiquette: "A", valeur: 10 }, { etiquette: "B", valeur: 20 }] };
    case "etapes": return { type, duree: 5, titre: t.etapes, etapes: [{ titre: t.etape1, icone: "recherche" }, { titre: t.etape2, icone: "coche" }] };
    case "fin": return { type, duree: 5, marque, phrase: t.phrase, cta: d.url ? t.allezSur(d.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "")) : t.appelez };
  }
}

type Maj = (s: Scene) => void;

export const Champ = ({ libelle, aide, children }: { libelle: string; aide?: string; children: ReactNode }) => (
  <label className="champ">
    <span className="libelle">{libelle}</span>
    {children}
    {aide ? <span className="aide-champ">{aide}</span> : null}
  </label>
);

/** `champ` : chemin du texte dans la scène, pour y arriver depuis un clic dans l'aperçu (lot B3). */
const Texte = ({ champ, valeur, maj, max, long }: { champ?: string; valeur: string; maj: (v: string) => void; max?: number; long?: boolean }) =>
  long ? <textarea data-champ={champ} value={valeur} maxLength={max} rows={3} onChange={(e) => maj(e.target.value)} />
       : <input data-champ={champ} value={valeur} maxLength={max} onChange={(e) => maj(e.target.value)} />;

const Nombre = ({ valeur, maj, min, max, pas = 0.1 }: { valeur: number; maj: (v: number) => void; min: number; max: number; pas?: number }) => (
  <input type="number" value={valeur} min={min} max={max} step={pas} onChange={(e) => maj(Number(e.target.value))} />
);

function Lignes({ champ, valeurs, maj, max, nbMax, ajout }: { champ: string; valeurs: string[]; maj: (v: string[]) => void; max: number; nbMax: number; ajout: string }) {
  const t = tx();
  return (
    <div className="lignes">
      {valeurs.map((v, i) => (
        <div key={i} className="ligne">
          <input data-champ={`${champ}.${i}`} value={v} maxLength={max} onChange={(e) => maj(valeurs.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" className="lien" onClick={() => maj(valeurs.filter((_, j) => j !== i))}>{t.commun.retirer}</button>
        </div>
      ))}
      {valeurs.length < nbMax ? <button type="button" className="lien" onClick={() => maj([...valeurs, ""])}>{ajout}</button> : null}
    </div>
  );
}

function ChoixImage({ champ, valeur, options, maj }: { champ?: string; valeur: string; options: string[]; maj: (v: string) => void }) {
  return (
    <select data-champ={champ} value={valeur} onChange={(e) => maj(e.target.value)}>
      {[...new Set([valeur, ...options])].map((o) => <option key={o} value={o}>{o.replace(/^(captures|images|videos)\//, "")}</option>)}
    </select>
  );
}

export function ChampsScene({ s, maj, d }: { s: Scene; maj: Maj; d: Detail }) {
  const t = tx().editeur;
  const retirer = tx().commun.retirer;
  const captures = d.etude?.captures ? [d.etude.captures.desktop, d.etude.captures.mobile] : [];
  const images = [...captures, ...(d.etude?.sections ?? []).map((x) => x.image), ...(d.etude?.images ?? []).map((x) => x.image)];
  switch (s.type) {
    case "ouverture":
      return <Champ libelle={t.marque}><Texte champ="nom" valeur={s.nom} max={40} maj={(nom) => maj({ ...s, nom })} /></Champ>;
    case "accroche":
      return (
        <>
          <Champ libelle={t.lignes}><Lignes champ="lignes" valeurs={s.lignes} max={80} nbMax={2} ajout={t.ajouterLigne} maj={(lignes) => maj({ ...s, lignes })} /></Champ>
          <Champ libelle={t.motSurligne} aide={t.motSurligneAide}><Texte valeur={s.motCle ?? ""} max={40} maj={(v) => maj({ ...s, motCle: v || undefined })} /></Champ>
        </>
      );
    case "site":
      return (
        <>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={70} maj={(titre) => maj({ ...s, titre })} /></Champ>
          <Champ libelle={t.defilement} aide={t.defilementAide}>
            <input type="range" min={0} max={0.85} step={0.05} value={s.defilement} onChange={(e) => maj({ ...s, defilement: Number(e.target.value) })} />
          </Champ>
          <Champ libelle={t.etiquettes}><Lignes champ="etiquettes" valeurs={s.etiquettes} max={30} nbMax={3} ajout={t.ajouterEtiquette} maj={(etiquettes) => maj({ ...s, etiquettes })} /></Champ>
        </>
      );
    case "mobile":
      return (
        <>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={70} maj={(titre) => maj({ ...s, titre })} /></Champ>
          <Champ libelle={t.etiquettes}><Lignes champ="etiquettes" valeurs={s.etiquettes} max={30} nbMax={2} ajout={t.ajouterEtiquette} maj={(etiquettes) => maj({ ...s, etiquettes })} /></Champ>
        </>
      );
    case "appareils":
      return <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={70} maj={(titre) => maj({ ...s, titre })} /></Champ>;
    case "image":
      return (
        <>
          <Champ libelle={t.image}><ChoixImage champ="image" valeur={s.image} options={(d.etude?.images ?? []).map((x) => x.image)} maj={(image) => maj({ ...s, image })} /></Champ>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={70} maj={(titre) => maj({ ...s, titre })} /></Champ>
          <Champ libelle={t.legende}><Texte champ="legende" valeur={s.legende} max={90} maj={(legende) => maj({ ...s, legende })} /></Champ>
        </>
      );
    case "sections":
      return (
        <>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={60} maj={(titre) => maj({ ...s, titre })} /></Champ>
          {s.cartes.map((c, i) => (
            <div key={i} className="groupe">
              <Champ libelle={t.carte(i + 1)}><ChoixImage champ={`cartes.${i}.image`} valeur={c.image} options={images} maj={(image) => maj({ ...s, cartes: s.cartes.map((x, j) => (j === i ? { ...x, image } : x)) })} /></Champ>
              <Champ libelle={t.legende}><Texte champ={`cartes.${i}.legende`} valeur={c.legende} max={40} maj={(legende) => maj({ ...s, cartes: s.cartes.map((x, j) => (j === i ? { ...x, legende } : x)) })} /></Champ>
              {s.cartes.length > 2 ? <button type="button" className="lien" onClick={() => maj({ ...s, cartes: s.cartes.filter((_, j) => j !== i) })}>{t.retirerCarte}</button> : null}
            </div>
          ))}
          {s.cartes.length < 4 ? <button type="button" className="lien" onClick={() => maj({ ...s, cartes: [...s.cartes, { image: images[0] ?? "", legende: tx().defauts.legende }] })}>{t.ajouterCarte}</button> : null}
        </>
      );
    case "video":
      return (
        <>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={70} maj={(titre) => maj({ ...s, titre })} /></Champ>
          <Champ libelle={t.enregistrement}><ChoixImage champ="fichier" valeur={s.fichier} options={d.videos} maj={(fichier) => maj({ ...s, fichier })} /></Champ>
          <div className="duo">
            <Champ libelle={t.debut}><Nombre valeur={s.debut} min={0} max={600} pas={0.5} maj={(debut) => maj({ ...s, debut })} /></Champ>
            <Champ libelle={t.zoomFinal}><Nombre valeur={s.zoom} min={1} max={1.8} pas={0.05} maj={(zoom) => maj({ ...s, zoom })} /></Champ>
          </div>
        </>
      );
    case "points":
      return (
        <>
          {s.points.map((p, i) => (
            <div key={i} className="groupe">
              <Champ libelle={t.point(i + 1)}><Texte champ={`points.${i}.titre`} valeur={p.titre} max={40} maj={(titre) => maj({ ...s, points: s.points.map((x, j) => (j === i ? { ...x, titre } : x)) })} /></Champ>
              <Champ libelle={t.detail}><Texte champ={`points.${i}.detail`} valeur={p.detail} max={90} maj={(detail) => maj({ ...s, points: s.points.map((x, j) => (j === i ? { ...x, detail } : x)) })} /></Champ>
              {s.points.length > 1 ? <button type="button" className="lien" onClick={() => maj({ ...s, points: s.points.filter((_, j) => j !== i) })}>{t.retirerPoint}</button> : null}
            </div>
          ))}
          {s.points.length < 3 ? <button type="button" className="lien" onClick={() => maj({ ...s, points: [...s.points, { titre: tx().defauts.unFait, detail: tx().defauts.faitDetailCourt }] })}>{t.ajouterPoint}</button> : null}
        </>
      );
    case "chiffre":
      return (
        <>
          <Champ libelle={t.valeur} aide={t.valeurAide}><Texte champ="valeur" valeur={s.valeur} max={12} maj={(valeur) => maj({ ...s, valeur })} /></Champ>
          <Champ libelle={t.legende}><Texte champ="legende" valeur={s.legende} max={60} maj={(legende) => maj({ ...s, legende })} /></Champ>
        </>
      );
    case "citation":
      return (
        <>
          {d.etude?.citations.length ? (
            <Champ libelle={t.avisReleves}>
              <select value="" onChange={(e) => { const c = d.etude!.citations[Number(e.target.value)]; if (c) maj({ ...s, texte: c.texte.slice(0, 220), auteur: c.auteur.slice(0, 60) }); }}>
                <option value="">{t.choisirAvis}</option>
                {d.etude.citations.map((c, i) => <option key={i} value={i}>{c.texte.slice(0, 70)}…</option>)}
              </select>
            </Champ>
          ) : null}
          <Champ libelle={t.texte} aide={t.motPourMot}><Texte long champ="texte" valeur={s.texte} max={220} maj={(texte) => maj({ ...s, texte })} /></Champ>
          <Champ libelle={t.auteur}><Texte champ="auteur" valeur={s.auteur} max={60} maj={(auteur) => maj({ ...s, auteur })} /></Champ>
        </>
      );
    case "facecam":
      return (
        <>
          <Champ libelle={t.imageInserts} aide={t.imageInsertsAide}>
            <ChoixImage valeur={s.insert ?? ""} options={images} maj={(insert) => maj({ ...s, insert: insert || undefined })} />
          </Champ>
          <p className="aide">{t.facecamResume(s.reperes.filter((r) => r.type === "mot-cle").length, s.reperes.filter((r) => r.type === "insert").length)}</p>
        </>
      );
    case "graphique":
      return (
        <>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={60} maj={(titre) => maj({ ...s, titre })} /></Champ>
          <Champ libelle={t.forme}>
            <select value={s.forme} onChange={(e) => maj({ ...s, forme: e.target.value as typeof s.forme })}>
              {["barres", "courbe", "anneau", "compteurs"].map((f) => <option key={f} value={f}>{t.formes[f]}</option>)}
            </select>
          </Champ>
          <Champ libelle={t.unite} aide={t.uniteAide}><Texte champ="unite" valeur={s.unite} max={6} maj={(unite) => maj({ ...s, unite })} /></Champ>
          <Champ libelle={t.valeurs} aide={t.valeursAide}>
            <div className="lignes">
              {s.series.map((x, i) => (
                <div key={i} className="ligne">
                  <input data-champ={`series.${i}.etiquette`} value={x.etiquette} maxLength={24} aria-label={t.etiquette} onChange={(e) => maj({ ...s, series: s.series.map((y, j) => (j === i ? { ...y, etiquette: e.target.value } : y)) })} />
                  <input type="number" value={x.valeur} aria-label={t.valeur} style={{ width: 90 }} onChange={(e) => maj({ ...s, series: s.series.map((y, j) => (j === i ? { ...y, valeur: Number(e.target.value) } : y)) })} />
                  {s.series.length > 2 ? <button type="button" className="lien" onClick={() => maj({ ...s, series: s.series.filter((_, j) => j !== i) })}>{retirer}</button> : null}
                </div>
              ))}
              {s.series.length < 6 ? <button type="button" className="lien" onClick={() => maj({ ...s, series: [...s.series, { etiquette: "", valeur: 0 }] })}>{t.ajouterValeur}</button> : null}
            </div>
          </Champ>
        </>
      );
    case "etapes":
      return (
        <>
          <Champ libelle={t.titre}><Texte champ="titre" valeur={s.titre} max={60} maj={(titre) => maj({ ...s, titre })} /></Champ>
          <Champ libelle={t.etapes}>
            <div className="lignes">
              {s.etapes.map((x, i) => (
                <div key={i} className="ligne etape">
                  <select value={x.icone} aria-label={t.icone} onChange={(e) => maj({ ...s, etapes: s.etapes.map((y, j) => (j === i ? { ...y, icone: e.target.value as typeof y.icone } : y)) })}>
                    {NOMS_ICONES.map((n) => <option key={n} value={n}>{tx().icones[n] ?? n}</option>)}
                  </select>
                  <input data-champ={`etapes.${i}.titre`} value={x.titre} maxLength={30} aria-label={t.titreEtape} onChange={(e) => maj({ ...s, etapes: s.etapes.map((y, j) => (j === i ? { ...y, titre: e.target.value } : y)) })} />
                  <input data-champ={`etapes.${i}.detail`} value={x.detail ?? ""} maxLength={70} placeholder={t.detailFacultatif} aria-label={t.detail} onChange={(e) => maj({ ...s, etapes: s.etapes.map((y, j) => (j === i ? { ...y, detail: e.target.value || undefined } : y)) })} />
                  {s.etapes.length > 2 ? <button type="button" className="lien" onClick={() => maj({ ...s, etapes: s.etapes.filter((_, j) => j !== i) })}>{retirer}</button> : null}
                </div>
              ))}
              {s.etapes.length < 5 ? <button type="button" className="lien" onClick={() => maj({ ...s, etapes: [...s.etapes, { titre: "", icone: "coche" }] })}>{t.ajouterEtape}</button> : null}
            </div>
          </Champ>
        </>
      );
    case "libre":
      return (
        <>
          <Champ libelle={t.intention} aide={t.intentionAide}>
            <Texte long champ="intention" valeur={s.intention} max={600} maj={(intention) => maj({ ...s, intention })} />
          </Champ>
          {s.fichier ? (
            <Champ libelle={t.textesScene} aide={t.textesSceneAide}><PropsJson valeur={s.props} maj={(props) => maj({ ...s, props })} /></Champ>
          ) : null}
        </>
      );
    case "fin":
      return (
        <>
          <Champ libelle={t.marque}><Texte champ="marque" valeur={s.marque} max={40} maj={(marque) => maj({ ...s, marque })} /></Champ>
          <Champ libelle={t.phrase}><Texte champ="phrase" valeur={s.phrase} max={70} maj={(phrase) => maj({ ...s, phrase })} /></Champ>
          <Champ libelle={t.cta}><Texte champ="cta" valeur={s.cta} max={60} maj={(cta) => maj({ ...s, cta })} /></Champ>
        </>
      );
  }
}

// Premier texte d’une scène, pour la bande des scènes.
export function resumeScene(s: Scene): string {
  switch (s.type) {
    case "ouverture": return s.nom;
    case "accroche": return s.lignes[0] ?? "";
    case "points": return s.points.map((p) => p.titre).join(" · ");
    case "chiffre": return `${s.valeur} ${s.legende}`;
    case "citation": return s.texte;
    case "fin": return s.cta;
    case "libre": return s.fichier ? s.intention : tx().editeur.aEcrire(s.intention);
    case "facecam": return s.mots.slice(0, 12).map((m) => m.texte).join(" ");
    default: return "titre" in s ? s.titre : "";
  }
}

// Props d'une scène libre en JSON : modifiées seulement quand le texte est un objet JSON valide.
function PropsJson({ valeur, maj }: { valeur: Record<string, unknown>; maj: (v: Record<string, unknown>) => void }) {
  const [texte, setTexte] = useState(() => JSON.stringify(valeur, null, 2));
  const [faute, setFaute] = useState<string | null>(null);
  useEffect(() => {
    setTexte((t) => { try { return JSON.stringify(JSON.parse(t)) === JSON.stringify(valeur) ? t : JSON.stringify(valeur, null, 2); } catch { return t; } });
  }, [valeur]);
  return (
    <>
      <textarea className="code" rows={8} spellCheck={false} value={texte} onChange={(e) => {
        setTexte(e.target.value);
        try {
          const v = JSON.parse(e.target.value);
          if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(tx().editeur.objetAttendu);
          setFaute(null);
          maj(v);
        } catch (err) { setFaute((err as Error).message); }
      }} />
      {faute ? <span className="aide-champ erreur">{tx().editeur.jsonInvalide(faute)}</span> : null}
    </>
  );
}
