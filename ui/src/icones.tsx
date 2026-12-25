// Icônes maison : trait 1,5 px, 16 px, même famille partout.
import type { SVGProps } from "react";

const Base = ({ children, ...p }: SVGProps<SVGSVGElement>) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const IconeRetour = () => <Base><path d="M10 3 5 8l5 5" /></Base>;
export const IconeCoeur = () => <Base><path d="M8 13 3.2 8.3a2.9 2.9 0 0 1 4.1-4.1l.7.7.7-.7a2.9 2.9 0 0 1 4.1 4.1Z" /></Base>;
export const IconeAnnuler = () => <Base><path d="M5.5 3 2.5 6l3 3M2.5 6H9a3.5 3.5 0 0 1 0 7H6" /></Base>;
export const IconeRetablir = () => <Base><path d="m10.5 3 3 3-3 3M13.5 6H7a3.5 3.5 0 0 0 0 7h3" /></Base>;
export const IconePlus = () => <Base><path d="M8 3v10M3 8h10" /></Base>;
export const IconeCorbeille = () => <Base><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" /></Base>;
export const IconeCopie = () => <Base><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5" /><path d="M3 10.5V4a1 1 0 0 1 1-1h6.5" /></Base>;
export const IconeHaut = () => <Base><path d="M3.5 10 8 5.5l4.5 4.5" /></Base>;
export const IconeBas = () => <Base><path d="M3.5 6 8 10.5 12.5 6" /></Base>;
export const IconeGauche = () => <Base><path d="M10 3.5 5.5 8l4.5 4.5" /></Base>;
export const IconeDroite = () => <Base><path d="M6 3.5 10.5 8 6 12.5" /></Base>;
export const IconeEnvoi = () => <Base><path d="M8 10.5V3M5 6l3-3 3 3M3 10.5v2a.5.5 0 0 0 .5.5h9a.5.5 0 0 0 .5-.5v-2" /></Base>;
export const IconeMicro = () => <Base><rect x="6" y="2.5" width="4" height="7" rx="2" /><path d="M4 8a4 4 0 0 0 8 0M8 12v1.5" /></Base>;
export const IconeExport = () => <Base><path d="M8 2.5v7.5M5 7l3 3 3-3M3 12.5h10" /></Base>;
export const IconePlume = () => <Base><path d="M3 13l1-3.5L10.5 3a1.4 1.4 0 0 1 2 2L6 11.5 3 13Z" /></Base>;
export const IconeEcran = () => <Base><rect x="2" y="3" width="12" height="8" rx="1" /><path d="M6 13.5h4" /></Base>;
export const IconeCamera = () => <Base><rect x="2" y="4.5" width="8.5" height="7" rx="1" /><path d="m10.5 7 3.5-2v6l-3.5-2" /></Base>;
export const IconeGlobe = () => <Base><circle cx="8" cy="8" r="5.5" /><path d="M2.5 8h11M8 2.5c1.6 1.7 2.3 3.5 2.3 5.5S9.6 11.8 8 13.5C6.4 11.8 5.7 10 5.7 8S6.4 4.2 8 2.5Z" /></Base>;
export const IconeImage = () => <Base><rect x="2.5" y="3" width="11" height="10" rx="1" /><path d="m3 11 3-3 2.5 2.5L10 9l3 3" /><circle cx="10.5" cy="6" r="1" /></Base>;
export const IconeMaison = () => <Base><path d="M2.5 7.5 8 3l5.5 4.5" /><path d="M4 6.5V13h8V6.5" /></Base>;
export const IconeExemples = () => <Base><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="m6.75 6 3.5 2-3.5 2Z" /></Base>;
export const IconeFilm = () => <Base><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M5 3v10M11 3v10M2.5 6h2.5M2.5 10h2.5M11 6h2.5M11 10h2.5" /></Base>;
export const IconeLivres = () => <Base><rect x="2.5" y="3" width="3" height="10" rx="0.6" /><rect x="6.5" y="3" width="3" height="10" rx="0.6" /><path d="m10.6 3.6 2.8-.7 1.6 9.6-2.8.6z" /></Base>;
export const IconeEtiquette = () => <Base><path d="M2.5 3h5l6 6-4.5 4.5-6.5-6V3Z" /><circle cx="5.5" cy="6" r="0.9" /></Base>;
export const IconeReglages = () => <Base><path d="M3 4.5h6M12 4.5h1M3 11.5h1M7 11.5h6" /><circle cx="10.5" cy="4.5" r="1.5" /><circle cx="5.5" cy="11.5" r="1.5" /></Base>;
