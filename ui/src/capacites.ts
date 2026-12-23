// Ce que le studio peut faire ici, sans compte : Claude utilisable ? médias payants (images et plans générés, musique
// générée, voix ElevenLabs) disponibles ? Les médias payants passent par un service facultatif, que l'utilisateur héberge
// lui-même ; hors version publique, par les voies locales (treg, clé ElevenLabs). Sans l'un ni l'autre : absents de l'interface.
import { useEffect, useState } from "react";
import { versionPublique } from "../../src/forfait/cle";
import { api, type Reglages } from "./api";
import { coffreDe, reglageFournisseur } from "./claude-web";
import { fournisseurDe, profilDe } from "../../src/claude/fournisseurs";
import { avertissementCode } from "../../src/claude/capacites";
import { estWeb, lireReglageSauvegarde } from "./web";

// payeALAppel : le modèle choisi se paie à chaque appel (clé API), le plafond de dépense par film s'applique.
export type Capacites = { claudePret: boolean; mediasPayants: boolean; payeALAppel: boolean; avertissementLibre?: "local" | "inconnu" };

/** Pur : à partir des réglages du moteur (studio local, app). */
export function capacitesDuMoteur(r: Pick<Reglages, "service" | "claude" | "outils" | "elevenlabs">, publique: boolean): Capacites {
  const paye = r.claude.branche === "cle" || (r.claude.branche === "fournisseur" && fournisseurDe(r.claude.fournisseur ?? "")?.local === false);
  return { claudePret: r.claude.pret, payeALAppel: paye, mediasPayants: r.service || (!publique && (!!r.outils.treg || r.elevenlabs)), ...(r.claude.avertissementLibre ? { avertissementLibre: r.claude.avertissementLibre } : {}) };
}

export async function lireCapacites(): Promise<Capacites> {
  if (estWeb()) {
    // Le fournisseur choisi dans les réglages : prêt avec sa clé (ou en local), et un modèle (celui du catalogue, sinon saisi).
    const r = reglageFournisseur();
    const f = fournisseurDe(r.id)!;
    const standard = r.standard || r.fort || f.modeles.standard || f.modeles.fort;
    const cle = f.local || (await coffreDe(r.id).etat()) !== "aucune";
    const fort = r.fort || r.standard || f.modeles.fort || standard;
    const avertissement = standard && !(!f.local && fort && profilDe(f, fort).code === true) ? avertissementCode(f.id, profilDe(f, standard)) : null;
    return { claudePret: cle && !!standard, payeALAppel: !f.local, mediasPayants: !!lireReglageSauvegarde(), ...(avertissement ? { avertissementLibre: avertissement } : {}) };
  }
  return capacitesDuMoteur(await api.reglages(), versionPublique());
}

/** Capacités relues au retour dans la page (après un réglage fait dans une autre fenêtre). null : pas encore lues. */
export function useCapacites(): Capacites | null {
  const [c, setC] = useState<Capacites | null>(null);
  useEffect(() => {
    let vivant = true;
    const relire = () => { lireCapacites().then((x) => { if (vivant) setC(x); }).catch(() => {}); };
    relire();
    addEventListener("focus", relire);
    return () => { vivant = false; removeEventListener("focus", relire); };
  }, []);
  return c;
}
