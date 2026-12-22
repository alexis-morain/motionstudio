// Famille de police écrite dans une valeur CSS (font-family) : entre guillemets, guillemets et barres obliques inverses
// échappés, sauts de ligne retirés (retour du checker, finitions web : défaut hérité de Film.tsx). Pur.
export const familleCss = (famille: string) => `"${famille.replace(/[\r\n\f]/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
