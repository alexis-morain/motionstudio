// Scène libre dans le film : son code est compilé dans la page (rendu ou aperçu), jamais dans le processus Bun.
// Une erreur (compilation ou exécution) s'affiche en clair dans l'image et dans la console (« MS_LIBRE: »), pour
// que la boucle d'écriture la renvoie au modèle.
// Dans le lecteur du studio (Player), la scène tourne dans un cadre à part (iframe sans origine, lot 0.4) : la page
// du studio, qui parle à l'API locale, n'exécute jamais le code d'une scène libre.
import { Component, useMemo, type ReactNode } from "react";
import { getRemotionEnvironment } from "remotion";
import type { Scene } from "../film/schema";
import { CadreBacASable } from "./CadreBacASable";
import { compiler } from "./compilateur";
import { ErreurLibre as Erreur } from "./ErreurLibre";
import { PREFIXE_LIBRE } from "./prefixe";

export { PREFIXE_LIBRE };
type Libre = Extract<Scene, { type: "libre" }>;

class Garde extends Component<{ children: ReactNode; signaler?: (erreur: string) => void }, { erreur: string | null }> {
  state = { erreur: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { erreur: String((e as Error)?.message ?? e) }; }
  componentDidCatch(e: unknown) {
    const erreur = String((e as Error)?.message ?? e);
    console.log(PREFIXE_LIBRE + JSON.stringify({ erreur }));
    this.props.signaler?.(erreur);
  }
  render() { return this.state.erreur ? <Erreur message={this.state.erreur} /> : this.props.children; }
}

// Compile et montre la scène ici même : page de rendu, ou cadre du studio. `signaler` : erreur vers le studio.
export function SceneLibreDirecte({ s, signaler }: { s: Libre; signaler?: (erreur: string) => void }) {
  const resultat = useMemo(() => {
    if (!s.code) return { erreur: "code absent : la scène n'a pas encore été écrite (ms libre)" } as const;
    try {
      return { Composant: compiler(s.code) } as const;
    } catch (e) {
      const erreur = String((e as Error)?.message ?? e);
      console.log(PREFIXE_LIBRE + JSON.stringify({ erreur }));
      signaler?.(erreur);
      return { erreur } as const;
    }
  }, [s.code, signaler]);
  if ("erreur" in resultat) return <Erreur message={resultat.erreur ?? ""} />;
  const C = resultat.Composant;
  return <Garde signaler={signaler}><C duree={s.duree} props={s.props} /></Garde>;
}

export function SceneLibre({ s }: { s: Libre }) {
  const env = getRemotionEnvironment();
  if (env.isPlayer && !env.isRendering && s.code) return <CadreBacASable s={s} />;
  return <SceneLibreDirecte s={s} />;
}
