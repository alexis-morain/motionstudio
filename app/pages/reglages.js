// Réglages de l'app : mode Claude, clé API (gardée par le processus principal, chiffrée par le système), compte du
// service facultatif, modèle whisper. La page ne reçoit jamais la clé ni la session, seulement leur présence.
const $ = (id) => document.getElementById(id);
const message = (texte, genre = "") => { $("message").textContent = texte; $("message").className = `message ${genre}`; };
const erreur = (e) => message(String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "erreur");
let etat;

function montrerMode(mode) {
  for (const m of ["cle", "cli-client", "mcp"]) $(`bloc-${m}`).classList.toggle("cache", m !== mode);
}

async function charger() {
  etat = await window.msApp.lire();
  const r = etat.reglages;
  document.querySelector(`input[name="mode"][value="${r.mode}"]`).checked = true;
  montrerMode(r.mode);
  $("service").value = r.service;
  $("cle-etat").textContent = etat.cleIllisible ? etat.cleIllisible : etat.cle ? "Une clé est enregistrée (chiffrée par le système)." : etat.chiffrement
    ? "Aucune clé enregistrée. Conseil : crée une clé dédiée avec un plafond de dépense dans la console Anthropic."
    : "Le chiffrement du système est indisponible : la clé ne peut pas être gardée.";
  $("oublier-cle").disabled = !etat.cle && !etat.cleIllisible;
  $("service-etat").textContent = etat.sessionIllisible ? "La connexion au service n'est plus lisible depuis la mise à jour de l'app : reconnecte-toi par un nouveau lien." : etat.session ? "Connecté au service." : r.service
    ? "Reçois un lien de connexion par mail, puis colle le code du lien ici."
    : "Facultatif : pour qui héberge son propre service (dossier service/ du code source). Il sert à la sauvegarde, au partage, à l'étude de site en ligne et aux images, plans et musiques générés. Aucun compte n'est nécessaire pour faire un film.";
  $("bloc-connexion").classList.toggle("cache", !r.service || etat.session);
  $("deconnexion").classList.toggle("cache", !etat.session);
  $("detection-claude-code").textContent = etat.claudeCode
    ? "Claude Code est installé sur cet ordinateur : MotionStudio le lance, facturé sur ton abonnement."
    : "MotionStudio lance le Claude Code installé et connecté sur cet ordinateur (non détecté pour l'instant), facturé sur ton abonnement.";
  $("commande-mcp").textContent = etat.mcp;
  $("whisper-etat").textContent = etat.whisper ? "Le modèle de transcription est installé." : "Le modèle de transcription (466 Mo) se télécharge une fois.";
  $("whisper").disabled = etat.whisper;
  $("version").textContent = `MotionStudio ${etat.version}`;
}

$("modes").addEventListener("change", (e) => montrerMode(e.target.value));

$("enregistrer").addEventListener("click", async () => {
  const mode = document.querySelector('input[name="mode"]:checked')?.value;
  message("Enregistrement, le studio redémarre…");
  try { await window.msApp.enregistrer({ mode, service: etat.reglages.service }); await charger(); message("Mode enregistré.", "ok"); } catch (e) { erreur(e); }
});

$("enregistrer-service").addEventListener("click", async () => {
  message("Enregistrement, le studio redémarre…");
  try { await window.msApp.enregistrer({ mode: etat.reglages.mode, service: $("service").value.trim() }); await charger(); message("Adresse enregistrée.", "ok"); } catch (e) { erreur(e); }
});

$("poser-cle").addEventListener("click", async () => {
  try { await window.msApp.poserCle($("cle").value); $("cle").value = ""; await charger(); message("Clé enregistrée.", "ok"); } catch (e) { erreur(e); }
});
$("oublier-cle").addEventListener("click", async () => {
  try { await window.msApp.poserCle(null); await charger(); message("Clé oubliée.", "ok"); } catch (e) { erreur(e); }
});

$("envoyer-lien").addEventListener("click", async () => {
  try { await window.msApp.connexion($("email").value.trim()); message("Si le service connaît cette adresse, un lien part : regarde ta boîte mail.", "ok"); } catch (e) { erreur(e); }
});
$("verifier").addEventListener("click", async () => {
  try { const c = await window.msApp.verifier($("code").value); $("code").value = ""; await charger(); message(`Connecté : ${c.email}.`, "ok"); } catch (e) { erreur(e); }
});
$("deconnexion").addEventListener("click", async () => {
  try { await window.msApp.deconnexion(); await charger(); message("Déconnecté.", "ok"); } catch (e) { erreur(e); }
});

window.msApp.surProgres(({ quoi, part }) => {
  if (quoi !== "whisper") return;
  $("whisper-barre").classList.remove("cache");
  $("whisper-avance").style.width = `${Math.round(part * 100)}%`;
  $("whisper-etat").textContent = `${Math.round(part * 100)} % téléchargés`;
});
$("whisper").addEventListener("click", async () => {
  $("whisper").disabled = true;
  try { await window.msApp.installerWhisper(); await charger(); message("Modèle installé.", "ok"); } catch (e) { $("whisper").disabled = false; erreur(e); }
});
$("journaux").addEventListener("click", () => window.msApp.journaux());

charger().catch(erreur);
