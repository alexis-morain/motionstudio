// Premier lancement : progression du téléchargement de Chrome, et Claude Code à installer ou à connecter. Le studio s'ouvre
// seul quand les deux sont prêts ; sinon, sur un clic (« Continuer sans… »).
const barre = document.getElementById("barre");
const etat = document.getElementById("etat");
const actions = document.getElementById("actions");

let chromePret = false, claudePret = false, sansClaude = false;
function avancer() {
  for (const id of ["passer", "passer-aide"]) document.getElementById(id).classList.toggle("cache", !chromePret || claudePret);
  if (chromePret && (claudePret || sansClaude)) { etat.textContent = "Chrome est prêt. Ouverture du studio…"; window.msApp.continuer(); }
}
const claudeCode = window.blocClaudeCode(document.getElementById("claude-code"), (e) => { claudePret = e.etat === "pret"; avancer(); });
window.msApp.etatClaudeCode().then(claudeCode.montrer);
document.getElementById("sans-claude").addEventListener("click", () => { sansClaude = true; avancer(); });

window.msApp.surProgres(({ quoi, part }) => {
  if (quoi !== "chrome") return;
  barre.style.width = `${Math.round(part * 100)}%`;
  etat.textContent = part >= 1 ? "Chrome est prêt." : `${Math.round(part * 100)} % téléchargés`;
});

window.msApp.surInstallation((resultat) => {
  if (resultat === "ok") {
    etat.textContent = "Chrome est prêt.";
    chromePret = true;
    avancer();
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
