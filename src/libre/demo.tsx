// Planche du kit : quatre scènes écrites comme Claude les écrirait (tout depuis le kit, textes en props),
// rendues par `bun scripts/kit.ts` dans les formats du film avec la sonde de mise en page. Sert à juger le kit à l'image.
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { CadreContexte, cadreDe, DAContexte } from "../scenes/commun";
import { SondeMiseEnPage } from "../film/lint";
import type { DA } from "../film/schema";
import {
  Avatar, BarreDeRecherche, Bulle, Carte, Colonne, Compteur, Curseur, Fil, Fond, Icone, MotsMontants, Pastille, Tableau, TexteAjuste,
  titre, useCharte, useDA, useZone,
} from "./kit";

export const DUREE_DEMO = 4;

function Kanban() {
  const z = useZone();
  const n = z.vertical ? 2 : 3;
  const largeur = (z.largeur - (n - 1) * 24) / n;
  const colonnes = [
    { titre: "À faire", cartes: [{ titre: "Relancer les devis", etiquette: "Urgent" }, { titre: "Photos du chantier" }] },
    { titre: "En cours", cartes: [{ titre: "Escalier en chêne", etiquette: "Atelier" }] },
    { titre: "Fait", cartes: [{ titre: "Pose de la cuisine" }, { titre: "Facture envoyée", etiquette: "Payé" }] },
  ].slice(0, n);
  const hautTitre = z.vertical ? 300 : 190;
  const haut = z.top + (z.vertical ? 140 : 60);
  return (
    <Fond dureeScene={DUREE_DEMO}>
      <div style={{ position: "absolute", left: z.left, top: haut, width: z.largeur }}>
        <Fil debut={0.1} style={{ marginBottom: 24 }} />
        <TexteAjuste texte="Chaque chantier à sa place" largeur={z.largeur} hauteur={hautTitre - 40} max={84} />
      </div>
      <div style={{ position: "absolute", left: z.left, top: haut + hautTitre, display: "flex", gap: 24, alignItems: "flex-start" }}>
        {colonnes.map((c, i) => <Colonne key={i} titre={c.titre} cartes={c.cartes} debut={0.4 + i * 0.25} largeur={largeur} />)}
      </div>
      <Curseur trajet={[{ x: z.left + largeur * 0.5, y: haut + hautTitre + 500, t: 1.2 }, { x: z.left + largeur * 0.7, y: haut + hautTitre + 150, t: 2, clic: true }, { x: z.left + largeur * 0.9, y: haut + hautTitre + 260, t: 2.8 }]} />
    </Fond>
  );
}

function Recherche() {
  const z = useZone();
  const largeur = Math.min(1100, z.largeur);
  return (
    <Fond dureeScene={DUREE_DEMO}>
      <div style={{ position: "absolute", left: z.left, top: z.top, width: z.largeur, height: z.hauteur, display: "flex", flexDirection: "column", justifyContent: "center", gap: 40 }}>
        <MotsMontants texte="Trouvez le bon outil" debut={0.2} motCle="bon outil" style={{ ...titre, fontSize: 80 }} />
        <BarreDeRecherche texte="logiciel de facturation" debut={0.8} largeur={largeur} />
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <Pastille texte="Facturation" icone="document" debut={2.2} />
          <Pastille texte="Gratuit" ton="plein" debut={2.4} />
          <Pastille texte="France" ton="neutre" icone="lieu" debut={2.6} />
        </div>
      </div>
    </Fond>
  );
}

function Discussion() {
  const z = useZone();
  const ch = useCharte();
  const largeur = Math.min(900, z.largeur);
  return (
    <Fond dureeScene={DUREE_DEMO}>
      <div style={{ position: "absolute", left: z.left, top: z.top, width: largeur, height: z.hauteur, display: "flex", flexDirection: "column", justifyContent: "center", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 12 }}>
          <Avatar nom="Jeanne Martin" taille={80} />
          <div style={{ fontSize: 38, fontWeight: 700 }}>Jeanne Martin</div>
        </div>
        <Bulle texte="Vous pouvez passer jeudi pour le devis ?" cote="gauche" debut={0.3} largeurMax={largeur * 0.8} />
        <Bulle texte="Oui, jeudi 9 h, je vous envoie le plan avant." cote="droite" debut={1.2} frappe largeurMax={largeur * 0.8} />
        <Bulle texte="Parfait, merci !" cote="gauche" debut={2.3} largeurMax={largeur * 0.8} />
      </div>
      <div style={{ position: "absolute", right: z.left, bottom: z.top, color: ch.palette[0] }}><Icone nom="message" taille={64} /></div>
    </Fond>
  );
}

function Donnees() {
  const z = useZone();
  const da = useDA();
  const largeur = z.vertical ? z.largeur : Math.min(1000, z.largeur * 0.62);
  return (
    <Fond dureeScene={DUREE_DEMO}>
      <div style={{ position: "absolute", left: z.left, top: z.top, width: z.largeur, height: z.hauteur, display: "flex",
        flexDirection: z.vertical ? "column" : "row", gap: 40, alignItems: z.vertical ? "stretch" : "center" }}>
        <Carte debut={0.2} style={{ flex: "none", width: z.vertical ? undefined : z.largeur - largeur - 40 }}>
          <div style={{ fontSize: 36, opacity: 0.7 }}>Devis signés</div>
          <Compteur valeur="1 240" debut={0.4} style={{ fontSize: 130, fontWeight: 700, color: da.accent }} />
        </Carte>
        <Tableau colonnes={["Client", "Ville", "Montant"]} lignes={[["Durand", "Tours", "4 200 €"], ["Petit", "Blois", "1 850 €"], ["Moreau", "Amboise", "9 600 €"]]}
          debut={0.6} surligne={2} largeur={largeur} />
      </div>
    </Fond>
  );
}

const SCENES = [Kanban, Recherche, Discussion, Donnees];
export const IMAGES_DEMO = SCENES.length * DUREE_DEMO * 30;

const DA_DEMO: DA = {
  fond: "#f7f3ea", texte: "#1d1a16", accent: "#d9480f", police: null, logo: null, logoFond: null,
  surface: "#ffffff", bordure: "#e4ddd0", rayon: { carte: 14, bouton: 999 }, ombre: "douce", palette: ["#d9480f", "#2a6f97", "#1d1a16"],
};

// Une scène toutes les 4 s ; la sonde mesure chacune aux trois quarts.
export const DemoKit = ({ sombre = false }: { sombre?: boolean }) => {
  const { width, height } = useVideoConfig();
  const da: DA = sombre ? { ...DA_DEMO, fond: "#121417", texte: "#f2f0ea", surface: "#1d2126", bordure: "#2c3138", ombre: "aucune" } : DA_DEMO;
  return (
    <CadreContexte.Provider value={cadreDe(width, height)}>
      <DAContexte.Provider value={{ ...da, famille: "sans-serif", maquettes: "plat" }}>
        <AbsoluteFill>
          {SCENES.map((S, i) => (
            <Sequence key={i} from={i * DUREE_DEMO * 30} durationInFrames={DUREE_DEMO * 30}><S /></Sequence>
          ))}
          <SondeMiseEnPage images={SCENES.map((_, i) => Math.round((i + 0.75) * DUREE_DEMO * 30))} />
        </AbsoluteFill>
      </DAContexte.Provider>
    </CadreContexte.Provider>
  );
};
