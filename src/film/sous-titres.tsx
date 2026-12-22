// Sous-titres animés : le carton courant (deux lignes au plus) sur une pastille aux couleurs du film, le mot dit en accent.
// Les temps des cartons sont en secondes, relatifs à la Sequence où le composant est monté.
import { alpha, borne, cubicOut, useCadre, useDA, useTemps } from "../scenes/commun";
import { couleursSousTitres, parametresSousTitres, repartirLignes, type Carton } from "./sous-titres-texte";

const ENTREE_CARTON = 0.18;
const SORTIE_CARTON = 0.1;

export const SousTitres = ({ cartons }: { cartons: Carton[] }) => {
  const da = useDA();
  const cadre = useCadre();
  const t = useTemps();
  const carton = cartons.find((c) => t >= c.debut - 0.02 && t < c.fin);
  if (!carton) return null;
  const { caracteresMax, taille, bas } = parametresSousTitres(cadre.forme, cadre.hauteur);
  const { pastille, texte, accent } = couleursSousTitres(da);
  const textes = carton.mots.map((m) => m.texte);
  const lignes = repartirLignes(textes, caracteresMax);
  // Mot courant : le dernier dont le début est passé.
  let courant = -1;
  carton.mots.forEach((m, i) => { if (t >= m.debut) courant = i; });
  const entree = cubicOut(borne((t - carton.debut) / ENTREE_CARTON));
  const sortie = borne((carton.fin - t) / SORTIE_CARTON);
  const p = Math.min(entree, sortie);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: bas, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
      <div
        data-ms="sous-titres"
        style={{
          maxWidth: cadre.largeur - 2 * cadre.marge, padding: `${taille * 0.3}px ${taille * 0.55}px`, borderRadius: taille * 0.45,
          background: alpha(pastille, 0.86), textAlign: "center", opacity: p, transform: `translateY(${(1 - p) * 18}px)`,
          fontSize: taille, fontWeight: 700, lineHeight: 1.25, color: texte, fontFamily: da.famille,
        }}
      >
        {lignes.map((ligne, k) => (
          <div key={k} style={{ whiteSpace: "nowrap" }}>
            {ligne.map((i, x) => (
              <span key={i} style={{ color: i === courant ? accent : texte }}>
                {textes[i]}
                {x < ligne.length - 1 ? " " : ""}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
