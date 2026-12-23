// Textes de la prise en main dans la langue courante (même règle que tx()).
import { langue } from "./index";
import { aideEn } from "./aide-en";
import { aideFr, type TextesAide } from "./aide-fr";

export const ta = (): TextesAide => (langue() === "en" ? aideEn : aideFr);
