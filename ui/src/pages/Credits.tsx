// Crédits (24/12) : qui fait MotionStudio, qui le soutient, et ce dont il se sert. Les licences complètes sont dans
// LICENCES-TIERCES.md ; ici, l'essentiel et les mentions qu'on doit citer. Aucune requête : la liste des sponsors part
// avec le studio (src/sponsors.json, écrite par scripts/sponsors.ts).
import { DEPOT_SOURCE, LICENCE, LICENCE_REMOTION, DONS } from "../../../src/libre";
import { SPONSORS } from "../../../src/sponsors";
import voix from "../../../src/voix/modeles-piper.json";
import musiques from "../../../musiques/musiques.json";
import { ta } from "../i18n/aide";
import { langue } from "../i18n";
import { IconeCoeur } from "../icones";

type Brique = { nom: string; role: keyof ReturnType<typeof ta>["credits"]["roles"]; licence: string; lien: string };
const BRIQUES: Brique[] = [
  { nom: "Remotion", role: "rendu", licence: "Remotion License", lien: LICENCE_REMOTION },
  { nom: "Mediabunny", role: "video", licence: "MPL-2.0", lien: "https://mediabunny.dev" },
  { nom: "PDF.js", role: "pdf", licence: "Apache-2.0", lien: "https://mozilla.github.io/pdf.js/" },
  { nom: "Playwright", role: "etude", licence: "Apache-2.0", lien: "https://playwright.dev" },
  { nom: "Piper", role: "voix", licence: "MIT", lien: "https://github.com/rhasspy/piper" },
  { nom: "espeak-ng", role: "phonetique", licence: "GPL-3.0-or-later", lien: "https://github.com/rhasspy/espeak-ng" },
  { nom: "ONNX Runtime Web", role: "inference", licence: "MIT", lien: "https://onnxruntime.ai" },
  { nom: "React", role: "interface", licence: "MIT", lien: "https://react.dev" },
  { nom: "Zod", role: "controle", licence: "MIT", lien: "https://zod.dev" },
  { nom: "Electron", role: "bureau", licence: "MIT", lien: "https://www.electronjs.org" },
  { nom: "Claude Agent SDK", role: "claude", licence: "© Anthropic PBC", lien: "https://code.claude.com/docs/en/legal-and-compliance" },
  { nom: "Figtree", role: "police", licence: "OFL-1.1", lien: "https://github.com/erikdkennedy/figtree" },
];
const externe = { target: "_blank", rel: "noopener noreferrer" } as const;

export function Credits() {
  const t = ta().credits;
  // Mentions à citer telles quelles : elles sont écrites en français dans les données.
  const mentions = [...Object.values(musiques).map((m) => m.credit), ...Object.values(voix.voix).flatMap((v) => (v.credit ? [v.credit] : []))];
  return (
    <div className="page page-credits">
      <header className="barre-accueil"><h1>{t.titre}</h1></header>
      <p className="aide-intro">{t.intro}</p>
      <section className="soutien" aria-labelledby="soutien-titre">
        <div>
          <h2 id="soutien-titre">{t.soutenirTitre}</h2>
          <p>{t.soutenirTexte}</p>
          <ul className="dons" aria-label={t.soutenir}>{DONS.map((d, i) => <li key={d.lien}><a className={i ? "bouton" : "bouton principal"} href={d.lien} translate="no" {...externe}>{i ? null : <IconeCoeur />} {d.nom}</a></li>)}</ul>
          <p className="aide">{t.soutenirAide}</p>
        </div>
        <div>
          <h2>{t.sponsors}</h2>
          {SPONSORS.length ? (
            <ul className="sponsors">{SPONSORS.map((s) => <li key={s.lien}><a href={s.lien} translate="no" {...externe}>{s.nom}</a></li>)}</ul>
          ) : <p>{t.aucunSponsor}</p>}
        </div>
      </section>
      <dl className="aide-sections">
        <div><dt>{t.auteur}</dt><dd><a href="https://github.com/alexis-morain" translate="no" {...externe}>Alexis Morain</a>{t.auteurTexte}</dd></div>
        <div><dt>{t.code}</dt><dd>{t.codeTexte(LICENCE)} <a href={DEPOT_SOURCE} {...externe}>{t.voirCode}</a></dd></div>
        <div>
          <dt>{t.briques}</dt>
          <dd><ul className="briques">{BRIQUES.map((b) => <li key={b.nom}><a href={b.lien} translate="no" {...externe}>{b.nom}</a><span>{t.roles[b.role]}</span><small translate="no">{b.licence}</small></li>)}</ul>
            <p className="aide">{t.briquesAide} <a href={`${DEPOT_SOURCE}/blob/main/LICENCES-TIERCES.md`} {...externe}>{t.voirLicences}</a></p></dd>
        </div>
        <div><dt>{t.musiquesVoix}</dt><dd><ul className="mentions" lang={langue() === "fr" ? undefined : "fr"}>{mentions.map((m) => <li key={m}>{m}</li>)}</ul></dd></div>
      </dl>
      <p className="aide">{t.marques}</p>
    </div>
  );
}
