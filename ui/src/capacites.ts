// Ce que le studio peut faire ici, sans compte : Claude utilisable ? médias payants (images et plans générés, musique
// générée, voix ElevenLabs) disponibles ? Les médias payants passent par un service facultatif, que l'utilisateur héberge
// lui-même ; hors version publique, par les voies locales (treg, clé ElevenLabs). Sans l'un ni l'autre : absents de l'interface.
import { useEffect, useState } from "react";
import { versionPublique } from "../../src/forfait/cle";
import { api, type Reglages } from "./api";
import { coffre } from "./claude-web";
import { estWeb, lireReglageSauvegarde } from "./web";

export type Capacites = { claudePret: boolean; mediasPayants: boolean };

/** Pur : à partir des réglages du moteur (studio local, app). */
export function capacitesDuMoteur(r: Pick<Reglages, "service" | "claude" | "outils" | "elevenlabs">, publique: boolean): Capacites {
  return { claudePret: r.claude.pret, mediasPayants: r.service || (!publique && (!!r.outils.treg || r.elevenlabs)) };
}

export async function lireCapacites(): Promise<Capacites> {
  if (estWeb()) return { claudePret: (await coffre.etat()) !== "aucune", mediasPayants: !!lireReglageSauvegarde() };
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
