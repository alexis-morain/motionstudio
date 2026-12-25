// Aide contextuelle (prise en main, 23/12) : un « ? » qui ouvre une ligne d'explication sous lui, là où un nouveau
// venu bloque. Bouton à état (aria-expanded), texte lu par les lecteurs d'écran, Échap ou un clic ailleurs le ferme.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ta } from "./i18n/aide";

export function AideBulle({ sujet, libelle, children }: { sujet: string; libelle?: string; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const racine = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const clic = (e: MouseEvent) => { if (!racine.current?.contains(e.target as Node)) setOuvert(false); };
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setOuvert(false); racine.current?.querySelector("button")?.focus(); } };
    document.addEventListener("mousedown", clic);
    document.addEventListener("keydown", touche);
    return () => { document.removeEventListener("mousedown", clic); document.removeEventListener("keydown", touche); };
  }, [ouvert]);
  return (
    <span className="aide-bulle" ref={racine}>
      <button type="button" className={libelle ? "lien" : "aide-bouton"} aria-expanded={ouvert} aria-controls={id} aria-label={libelle ? undefined : ta().contexte.ouvrir(sujet)}
        title={ta().contexte.ouvrir(sujet)} onClick={() => setOuvert(!ouvert)}>{libelle ?? "?"}</button>
      <span id={id} role="status" className="aide-texte" hidden={!ouvert}>{ouvert ? children : null}</span>
    </span>
  );
}

// Icône de l'aide (barre latérale), même famille que icones.tsx : trait 1,5 px, 16 px.
export const IconeAide = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="8" r="5.5" /><path d="M6.4 6.3a1.7 1.7 0 0 1 3.2.7c0 1.1-1.6 1.4-1.6 2.4" /><path d="M8 11.3h.01" />
  </svg>
);
