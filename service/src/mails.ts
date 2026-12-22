// Mails du service, habillés à la charte de la page publique (site/src/styles/global.css, « Type and nothing else ») :
// papier #f4f3f0, encre #141414, accent #ff5b2e, Big Shoulders 800 en capitales pour la marque et le titre, Public Sans
// pour le texte, coins carrés, ni filet, ni ombre, ni dégradé. Tableaux et styles en ligne (Gmail, Outlook), aucune
// image (souvent bloquées) ; police chargée depuis le site quand la messagerie le permet, sinon Arial Narrow ou Impact.
// Chaque mail a aussi sa version texte, que le service envoie avec (et que le mode local garde dans la table mails).
import { DUREE_LIEN_MIN } from "./config";
import type { LangueInterface } from "../../src/i18n/langue";

export type Mail = { objet: string; texte: string; html: string };

const SITE = "https://motionstudio.morain.fr";
const PAPIER = "#f4f3f0";
const ENCRE = "#141414";
const ACCENT = "#ff5b2e";
const ATTENUE = "#7a7873";
const TITRE = `'Big Shoulders','Arial Narrow',Impact,sans-serif`;
const TEXTE = `'Public Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif`;

const echapper = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Contenu = { langue: LangueInterface; avant: string; titre: string; corps: string; bouton: string; url: string; secours: string; pied: string };

/** Gabarit commun : marque, titre, un paragraphe, un bouton, l'adresse à copier, une ligne de pied. */
function gabarit(c: Contenu): string {
  const url = echapper(c.url);
  return `<!doctype html>
<html lang="${c.langue}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${echapper(c.titre)}</title>
<style>
@font-face { font-family: 'Big Shoulders'; font-weight: 800; src: url('${SITE}/polices/big-shoulders-latin-800-normal.woff2') format('woff2'); }
@font-face { font-family: 'Public Sans'; font-weight: 400; src: url('${SITE}/polices/public-sans-latin-400-normal.woff2') format('woff2'); }
@font-face { font-family: 'Public Sans'; font-weight: 600; src: url('${SITE}/polices/public-sans-latin-600-normal.woff2') format('woff2'); }
:root { color-scheme: light; supported-color-schemes: light; }
a.ms-bouton:hover { background: ${ENCRE} !important; color: ${PAPIER} !important; }
@media (max-width: 480px) { .ms-titre { font-size: 44px !important; } .ms-cadre { padding: 32px 20px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background:${PAPIER};color:${ENCRE};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${echapper(c.avant)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPIER};">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td class="ms-cadre" style="padding:48px 32px;font-family:${TEXTE};font-size:17px;line-height:1.55;color:${ENCRE};text-align:left;">
<a href="${SITE}" style="font-family:${TITRE};font-weight:800;font-size:26px;line-height:1;text-transform:uppercase;color:${ENCRE};text-decoration:none;">MotionStudio</a>
<h1 class="ms-titre" style="margin:56px 0 0;font-family:${TITRE};font-weight:800;font-size:56px;line-height:0.95;text-transform:uppercase;color:${ENCRE};">${echapper(c.titre)}</h1>
<p style="margin:24px 0 0;">${echapper(c.corps)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 0;"><tr>
<td style="background:${ACCENT};border-radius:0;">
<a class="ms-bouton" href="${url}" style="display:inline-block;padding:16px 28px;font-family:${TEXTE};font-weight:600;font-size:15px;line-height:1;color:${ENCRE};background:${ACCENT};text-decoration:none;border-radius:0;">${echapper(c.bouton)}</a>
</td></tr></table>
<p style="margin:40px 0 0;font-size:14px;color:${ATTENUE};">${echapper(c.secours)}</p>
<p style="margin:6px 0 0;font-size:14px;word-break:break-all;"><a href="${url}" style="color:${ENCRE};">${url}</a></p>
<p style="margin:56px 0 0;font-size:14px;color:${ATTENUE};">${echapper(c.pied)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

const CONNEXION: Record<LangueInterface, { objet: string; texte: (url: string) => string; contenu: (url: string) => Contenu }> = {
  fr: {
    objet: "Votre lien de connexion à MotionStudio",
    texte: (url) => `Bonjour,\n\nPour vous connecter, ouvrez ce lien dans les ${DUREE_LIEN_MIN} minutes :\n${url}\n\nSi vous n'avez rien demandé, ignorez ce message.\n`,
    contenu: (url) => ({
      langue: "fr", url,
      avant: `Le lien marche ${DUREE_LIEN_MIN} minutes, une seule fois.`,
      titre: "Votre lien de connexion",
      corps: `Ouvrez-le dans les ${DUREE_LIEN_MIN} minutes. Il ne sert qu'une fois.`,
      bouton: "Se connecter",
      secours: "Le bouton ne s'ouvre pas\u202f? Copiez cette adresse dans votre navigateur\u202f:",
      pied: "Si vous n'avez rien demandé, ignorez ce message.",
    }),
  },
  en: {
    objet: "Your MotionStudio sign-in link",
    texte: (url) => `Hello,\n\nTo sign in, open this link within ${DUREE_LIEN_MIN} minutes:\n${url}\n\nIf you didn't ask for it, you can ignore this email.\n`,
    contenu: (url) => ({
      langue: "en", url,
      avant: `The link works for ${DUREE_LIEN_MIN} minutes, once.`,
      titre: "Your sign-in link",
      corps: `Open it within ${DUREE_LIEN_MIN} minutes. It works only once.`,
      bouton: "Sign in",
      secours: "Button not working? Copy this address into your browser:",
      pied: "If you didn't ask for it, you can ignore this email.",
    }),
  },
};

/** Mail de connexion dans la langue de l'interface qui le demande (lot 1.4) ; langue inconnue : français. */
export function mailConnexion(langue: LangueInterface, url: string): Mail {
  const m = CONNEXION[langue] ?? CONNEXION.fr;
  return { objet: m.objet, texte: m.texte(url), html: gabarit(m.contenu(url)) };
}
