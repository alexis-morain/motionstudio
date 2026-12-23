// Réglages de l'app : mode du modèle (abonnement Claude, abonnement ChatGPT, clé API d'un fournisseur, MCP), clé API (gardée par le processus principal, chiffrée par le système), compte du
// service facultatif, modèle whisper. La page ne reçoit jamais la clé ni la session, seulement leur présence.
const $ = (id) => document.getElementById(id);
const message = (texte, genre = "") => { $("message").textContent = texte; $("message").className = `message ${genre}`; };
const erreur = (e) => message(String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "erreur");
let etat;
const claudeCode = window.blocClaudeCode($("bloc-cli-client"));

function montrerMode(mode) {
  for (const m of ["cle", "cli-client", "chatgpt", "mcp"]) $(`bloc-${m}`).classList.toggle("cache", m !== mode);
}

const fournisseurChoisi = () => etat.catalogue.find((f) => f.id === $("fournisseur").value);

// Fournisseur affiché : sa clé, son adresse, ses modèles proposés (les siens si déjà réglés).
function montrerFournisseur(reglage) {
  const f = fournisseurChoisi();
  const r = reglage && reglage.id === f.id ? reglage : {};
  $("bloc-adresse").classList.toggle("cache", !f.adresseLibre);
  $("adresse-libelle").textContent = f.local ? `Adresse du serveur (par défaut ${f.adresse})` : "Adresse du serveur (https://…/v1)";
  $("adresse").placeholder = f.adresse || "https://mon.serveur.exemple/v1";
  $("adresse").value = r.url ?? "";
  $("bloc-cle-saisie").classList.toggle("cache", f.local);
  const a = etat.cles[f.id];
  $("cle-etat").textContent = f.id === "anthropic" && etat.cleIllisible ? etat.cleIllisible : a ? "Une clé est enregistrée (chiffrée par le système)." : etat.chiffrement
    ? "Aucune clé enregistrée. Conseil : crée une clé dédiée avec un plafond de dépense chez le fournisseur."
    : "Le chiffrement du système est indisponible : la clé ne peut pas être gardée.";
  $("oublier-cle").disabled = !a && !(f.id === "anthropic" && etat.cleIllisible);
  $("modele-standard").value = r.standard ?? "";
  $("modele-fort").value = r.fort ?? "";
  $("modele-standard").placeholder = f.standard || "obligatoire : nom exact du modèle";
  $("modele-fort").placeholder = f.fort || "facultatif (sinon le standard)";
  $("modeles-aide").textContent = f.standard
    ? `Modèles proposés par défaut : ${f.standard} (standard), ${f.fort || f.standard} (fort). Laisse vide pour les garder.`
    : "Ce fournisseur n'a pas de modèle par défaut : écris le nom exact du modèle à utiliser.";
  $("test").textContent = "";
}

function remplirModelesChatgpt(liste, r) {
  for (const [id, valeur] of [["chatgpt-standard", r?.standard], ["chatgpt-fort", r?.fort]]) {
    const s = $(id);
    s.replaceChildren(new Option("Le premier de la liste", ""), ...liste.map((m) => new Option(m.display_name === m.slug ? m.slug : `${m.display_name} (${m.slug})`, m.slug)));
    s.value = valeur ?? "";
  }
}

async function montrerChatgpt() {
  const c = etat.chatgpt;
  $("chatgpt-etat").textContent = c.illisible ?? (c.connecte ? `Connecté à ChatGPT${c.email ? ` : ${c.email}` : ""}.` : "Pas connecté. Le navigateur s'ouvre pour te connecter et accepter l'usage de ton abonnement.");
  $("chatgpt-connecter").textContent = c.connecte ? "Changer de compte ChatGPT" : "Continuer avec ChatGPT";
  $("chatgpt-deconnecter").classList.toggle("cache", !c.connecte);
  $("chatgpt-usage").classList.toggle("cache", !c.connecte);
  $("chatgpt-modeles").classList.toggle("cache", !c.connecte);
  $("accueil-chatgpt").classList.toggle("cache", !c.accueil);
  if (c.connecte) {
    try { remplirModelesChatgpt(await window.msApp.modelesChatgpt(), etat.reglages.chatgpt); } catch (e) { remplirModelesChatgpt([], etat.reglages.chatgpt); $("chatgpt-test").textContent = `Liste des modèles indisponible : ${nettoye(e)}`; }
  }
}

const nettoye = (e) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

async function charger() {
  // Recharger (après une clé, une connexion) garde le mode et le fournisseur que l'on est en train de regarder.
  const modeVu = document.querySelector('input[name="mode"]:checked')?.value;
  const fournisseurVu = $("fournisseur").value;
  etat = await window.msApp.lire();
  const r = etat.reglages;
  $("fournisseur").replaceChildren(...etat.catalogue.map((f) => new Option(f.local ? `${f.nom} (sur cet ordinateur)` : f.nom, f.id)));
  $("fournisseur").value = fournisseurVu && etat.catalogue.some((f) => f.id === fournisseurVu) ? fournisseurVu : r.fournisseur?.id ?? "anthropic";
  const mode = modeVu ?? r.mode;
  document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  montrerMode(mode);
  montrerFournisseur(r.fournisseur);
  await montrerChatgpt();
  $("service").value = r.service;
  $("service-etat").textContent = etat.sessionIllisible ? "La connexion au service n'est plus lisible depuis la mise à jour de l'app : reconnecte-toi par un nouveau lien." : etat.session ? "Connecté au service." : r.service
    ? "Reçois un lien de connexion par mail, puis colle le code du lien ici."
    : "Facultatif : pour qui héberge son propre service (dossier service/ du code source). Il sert à la sauvegarde, au partage, à l'étude de site en ligne et aux images, plans et musiques générés. Aucun compte n'est nécessaire pour faire un film.";
  $("bloc-connexion").classList.toggle("cache", !r.service || etat.session);
  $("deconnexion").classList.toggle("cache", !etat.session);
  claudeCode.montrer(etat.claudeCode);
  $("commande-mcp").textContent = etat.mcp;
  $("whisper-etat").textContent = etat.whisper ? "Le modèle de transcription est installé." : "Le modèle de transcription (466 Mo) se télécharge une fois.";
  $("whisper").disabled = etat.whisper;
  $("version").textContent = `MotionStudio ${etat.version}`;
}

// Les réglages tels que la page les voit, prêts à enregistrer (les sections de l'autre mode restent celles de l'état).
function reglagesDeLaPage(mode) {
  const f = fournisseurChoisi();
  const texte = (id) => $(id).value.trim();
  const fournisseur = { id: f.id, ...(texte("adresse") && f.adresseLibre ? { url: texte("adresse") } : {}), ...(texte("modele-standard") ? { standard: texte("modele-standard") } : {}), ...(texte("modele-fort") ? { fort: texte("modele-fort") } : {}) };
  const chatgpt = { ...($("chatgpt-standard").value ? { standard: $("chatgpt-standard").value } : {}), ...($("chatgpt-fort").value ? { fort: $("chatgpt-fort").value } : {}) };
  return { mode, service: etat.reglages.service, fournisseur, chatgpt };
}

$("modes").addEventListener("change", (e) => montrerMode(e.target.value));
$("fournisseur").addEventListener("change", () => montrerFournisseur(etat.reglages.fournisseur));

$("enregistrer").addEventListener("click", async () => {
  const mode = document.querySelector('input[name="mode"]:checked')?.value;
  message("Enregistrement, le studio redémarre…");
  try { await window.msApp.enregistrer(reglagesDeLaPage(mode)); await charger(); message("Mode enregistré.", "ok"); } catch (e) { erreur(e); }
});

$("enregistrer-service").addEventListener("click", async () => {
  message("Enregistrement, le studio redémarre…");
  try { await window.msApp.enregistrer({ ...etat.reglages, service: $("service").value.trim() }); await charger(); message("Adresse enregistrée.", "ok"); } catch (e) { erreur(e); }
});

$("poser-cle").addEventListener("click", async () => {
  try { await window.msApp.poserCle($("fournisseur").value, $("cle").value); $("cle").value = ""; await charger(); message("Clé enregistrée.", "ok"); } catch (e) { erreur(e); }
});
$("oublier-cle").addEventListener("click", async () => {
  try { await window.msApp.poserCle($("fournisseur").value, null); await charger(); message("Clé oubliée.", "ok"); } catch (e) { erreur(e); }
});

const resultatTest = (id, r) => { $(id).textContent = `Ça marche : ${r.fournisseur}, modèle ${r.modele}, réponse « ${r.reponse} ». Coût du test : ${r.abonnement ? "compris dans l'abonnement" : r.connu ? `${r.cout.toFixed(6)} $` : "inconnu (pas de prix pour ce modèle)"}.`; };
$("tester").addEventListener("click", async () => {
  const f = fournisseurChoisi();
  $("test").textContent = "Test en cours…";
  try {
    resultatTest("test", await window.msApp.tester({ id: f.id, url: $("adresse").value.trim(), standard: $("modele-standard").value.trim(), fort: $("modele-fort").value.trim() }));
  } catch (e) { $("test").textContent = `Échec : ${nettoye(e)}`; }
});
$("chatgpt-tester").addEventListener("click", async () => {
  $("chatgpt-test").textContent = "Test en cours…";
  try { resultatTest("chatgpt-test", await window.msApp.tester({ mode: "chatgpt", standard: $("chatgpt-standard").value, fort: $("chatgpt-fort").value })); } catch (e) { $("chatgpt-test").textContent = `Échec : ${nettoye(e)}`; }
});
$("chatgpt-connecter").addEventListener("click", async () => {
  message("Le navigateur s'ouvre : connecte-toi à ChatGPT et accepte l'usage de ton abonnement…");
  $("chatgpt-connecter").disabled = true;
  try { const r = await window.msApp.connecterChatgpt(etat.chatgpt.connecte); await charger(); message(`Connecté à ChatGPT${r.email ? ` : ${r.email}` : ""}.`, "ok"); } catch (e) { erreur(e); }
  $("chatgpt-connecter").disabled = false;
});
$("chatgpt-deconnecter").addEventListener("click", async () => {
  try { const r = await window.msApp.deconnecterChatgpt(); await charger(); message(r.revoque ? "Déconnecté de ChatGPT : session révoquée." : "Déconnecté ici, mais la révocation n'a pas pu être confirmée : retire MotionStudio dans les réglages de ChatGPT.", r.revoque ? "ok" : "erreur"); } catch (e) { erreur(e); }
});
$("accueil-compris").addEventListener("click", async () => { await window.msApp.accueilChatgptVu(); $("accueil-chatgpt").classList.add("cache"); });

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
