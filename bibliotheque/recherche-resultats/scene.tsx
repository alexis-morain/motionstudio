import React from "react";
import {
  Fond, Carte, Pastille, Avatar, BarreDeRecherche,
  useZone, useCadre, useDA, useTailleUI, finFrappe, tailleAjustee, titre,
} from "ms-kit";

type Resultat = { nom: string; description: string; etiquette: string };

export default function Scene({
  duree,
  props,
}: {
  duree: number;
  props: { indication: string; recherche: string; resultats: Resultat[] };
}) {
  const z = useZone();
  const cadre = useCadre();
  const da = useDA();
  const ui = useTailleUI();

  const paysage = cadre.forme === "paysage";
  const vertical = cadre.forme === "vertical";

  // Bloc centré sur le cadre entier, sans sortir de la zone sûre.
  const margeV = Math.max(z.top, cadre.hauteur - (z.top + z.hauteur));
  const hauteurBloc = cadre.hauteur - margeV * 2;

  const gap = paysage ? 48 : vertical ? 56 : 32;
  const padding = paysage ? 44 : vertical ? 60 : 40;
  const avatar = paysage ? 84 : vertical ? 116 : 76;
  const largeurCarte = paysage ? (z.largeur - gap) / 2 : z.largeur;
  const interne = largeurCarte - padding * 2;
  const largeurNom = interne - avatar - 28;
  const hauteurDesc = paysage ? 140 : vertical ? 290 : 170;
  const maxDesc = paysage ? 40 : vertical ? 58 : 42;
  const maxNom = paysage ? 60 : vertical ? 88 : 60;

  const tailleNom = Math.min(
    ...props.resultats.map((r) =>
      tailleAjustee(r.nom, { largeur: largeurNom, hauteur: 110, max: maxNom, min: 28, lignesMax: 1 })
    )
  );
  const tailleDesc = Math.min(
    ...props.resultats.map((r) =>
      tailleAjustee(r.description, { largeur: interne, hauteur: hauteurDesc, max: maxDesc, min: 24, lignesMax: 3 })
    )
  );

  const debutBarre = 0.4;
  const finBarre = finFrappe(props.recherche, debutBarre, 6);
  const debutCarte = finBarre + 0.4;
  const ecart = 0.55;

  return (
    <Fond dureeScene={duree}>
      <div
        style={{
          position: "absolute",
          left: z.left,
          top: margeV,
          width: z.largeur,
          height: hauteurBloc,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: paysage ? 64 : vertical ? 88 : 52,
          boxSizing: "border-box",
        }}
      >
        <div style={{ width: z.largeur }}>
          <BarreDeRecherche
            texte={props.recherche}
            debut={debutBarre}
            largeur={z.largeur}
            cps={6}
            indication={props.indication}
            taille={vertical ? Math.round(ui * 1.3) : ui}
          />
        </div>

        <div
          style={{
            width: z.largeur,
            display: "flex",
            flexDirection: paysage ? "row" : "column",
            alignItems: "stretch",
            gap,
          }}
        >
          {props.resultats.map((r, i) => {
            const d = debutCarte + i * ecart;
            return (
              <div key={i} style={{ width: largeurCarte, display: "flex" }}>
                <Carte
                  debut={d}
                  padding={padding}
                  style={{ width: largeurCarte, boxSizing: "border-box", flex: 1 }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: vertical ? 32 : 24 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
                      <Avatar nom={r.nom} taille={avatar} />
                      <div
                        style={{
                          ...titre,
                          fontSize: tailleNom,
                          lineHeight: 1.1,
                          color: da.texte,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {r.nom}
                      </div>
                    </div>
                    <div
                      style={{
                        width: interne,
                        fontSize: tailleDesc,
                        lineHeight: 1.3,
                        color: da.texte,
                      }}
                    >
                      {r.description}
                    </div>
                    <div>
                      <Pastille
                        texte={r.etiquette}
                        ton="accent"
                        debut={d + 0.25}
                        taille={vertical ? Math.round(ui * 1.1) : undefined}
                      />
                    </div>
                  </div>
                </Carte>
              </div>
            );
          })}
        </div>
      </div>
    </Fond>
  );
}
