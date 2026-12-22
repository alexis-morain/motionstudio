// Premier lancement : progression du téléchargement de Chrome, puis le studio s'ouvre.
const barre = document.getElementById("barre");
const etat = document.getElementById("etat");
const actions = document.getElementById("actions");

window.msApp.surProgres(({ part }) => {
  barre.style.width = `${Math.round(part * 100)}%`;
  etat.textContent = part >= 1 ? "Chrome est prêt. Ouverture du studio…" : `${Math.round(part * 100)} % téléchargés`;
});

window.msApp.surInstallation((resultat) => {
  if (resultat === "ok") {
    etat.textContent = "Chrome est prêt. Ouverture du studio…";
    window.msApp.continuer();
    return;
  }
  etat.textContent = "Le téléchargement n'a pas abouti (connexion coupée ?). Sans Chrome, le studio s'ouvre, rend tes films, mais n'étudie pas de nouveau site.";
  actions.classList.remove("cache");
});

document.getElementById("reessayer").addEventListener("click", () => {
  actions.classList.add("cache");
  etat.textContent = "Nouvel essai…";
  window.msApp.reessayer();
});
document.getElementById("continuer").addEventListener("click", () => window.msApp.continuer());
