// Réglages de l'app : mode du modèle (abonnement Claude, abonnement ChatGPT, clé API d'un fournisseur, MCP), clé API (gardée par le processus principal, chiffrée par le système), compte du
// service facultatif, modèle whisper. La page ne reçoit jamais la clé ni la session, seulement leur présence.
const $ = (id) => document.getElementById(id);
const message = (texte, genre = "") => { $("message").textContent = texte; $("message").className = `message ${genre}`; };
const erreur = (e) => message(nettoye(e), "erreur");
// Réglage enregistré pendant un travail : le studio redémarre à la fin de ce travail, pas avant.
const montrerRelance = (enAttente) => $("relance").classList.toggle("cache", !enAttente);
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
  $("adresse-libelle").textContent = f.local ? t("Adresse du serveur (par défaut {a})", { a: f.adresse }) : t("Adresse du serveur (https://…/v1)");
  $("adresse").placeholder = f.adresse || "https://mon.serveur.exemple/v1";
  $("adresse").value = r.url ?? "";
  $("bloc-cle-saisie").classList.toggle("cache", f.local);
  const a = etat.cles[f.id];
  $("cle-etat").textContent = f.id === "anthropic" && etat.cleIllisible ? t(etat.cleIllisible) : a ? t("Une clé est enregistrée (chiffrée par le système).") : etat.chiffrement
    ? t("Aucune clé enregistrée. Conseil : crée une clé dédiée avec un plafond de dépense chez le fournisseur.")
    : t("Le chiffrement du système est indisponible : la clé ne peut pas être gardée.");
  $("oublier-cle").disabled = !a && !(f.id === "anthropic" && etat.cleIllisible);
  $("modele-standard").value = r.standard ?? "";
  $("modele-fort").value = r.fort ?? "";
  $("modele-standard").placeholder = f.standard || t("obligatoire : nom exact du modèle");
  $("modele-fort").placeholder = f.fort || t("facultatif (sinon le standard)");
  $("modeles-aide").textContent = f.standard
    ? t("Modèles proposés par défaut : {s} (standard), {f} (fort). Laisse vide pour les garder.", { s: f.standard, f: f.fort || f.standard })
    : t("Ce fournisseur n'a pas de modèle par défaut : écris le nom exact du modèle à utiliser.");
  $("test").textContent = "";
}

function remplirModelesChatgpt(liste, r) {
  for (const [id, valeur] of [["chatgpt-standard", r?.standard], ["chatgpt-fort", r?.fort]]) {
    const s = $(id);
    s.replaceChildren(new Option(t("Le premier de la liste"), ""), ...liste.map((m) => new Option(m.display_name === m.slug ? m.slug : `${m.display_name} (${m.slug})`, m.slug)));
    s.value = valeur ?? "";
  }
}

const connecteChatgpt = (email) => (email ? t("Connecté à ChatGPT : {e}.", { e: email }) : t("Connecté à ChatGPT."));
async function montrerChatgpt() {
  const c = etat.chatgpt;
  $("chatgpt-etat").textContent = c.illisible ? t(c.illisible) : c.connecte ? connecteChatgpt(c.email) : t("Pas connecté. Le navigateur s'ouvre pour te connecter et accepter l'usage de ton abonnement.");
  $("chatgpt-connecter").textContent = c.connecte ? t("Changer de compte ChatGPT") : t("Continuer avec ChatGPT");
  $("chatgpt-deconnecter").classList.toggle("cache", !c.connecte);
  $("chatgpt-usage").classList.toggle("cache", !c.connecte);
  $("chatgpt-modeles").classList.toggle("cache", !c.connecte);
  $("accueil-chatgpt").classList.toggle("cache", !c.accueil);
  if (c.connecte) {
    try { remplirModelesChatgpt(await window.msApp.modelesChatgpt(), etat.reglages.chatgpt); } catch (e) { remplirModelesChatgpt([], etat.reglages.chatgpt); $("chatgpt-test").textContent = t("Liste des modèles indisponible : {e}", { e: nettoye(e) }); }
  }
}

const nettoye = (e) => t(String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));

async function charger() {
  // Recharger (après une clé, une connexion) garde le mode et le fournisseur que l'on est en train de regarder.
  const modeVu = document.querySelector('input[name="mode"]:checked')?.value;
  const fournisseurVu = $("fournisseur").value;
  etat = await window.msApp.lire();
  const r = etat.reglages;
  $("fournisseur").replaceChildren(...etat.catalogue.map((f) => new Option(f.local ? t("{n} (sur cet ordinateur)", { n: f.nom }) : t(f.nom), f.id)));
  $("fournisseur").value = fournisseurVu && etat.catalogue.some((f) => f.id === fournisseurVu) ? fournisseurVu : r.fournisseur?.id ?? "anthropic";
  const mode = modeVu ?? r.mode;
  document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  montrerMode(mode);
  montrerFournisseur(r.fournisseur);
  await montrerChatgpt();
  $("service").value = r.service;
  $("service-etat").textContent = etat.sessionIllisible ? t("La connexion au service n'est plus lisible depuis la mise à jour de l'app : reconnecte-toi par un nouveau lien.") : etat.session ? t("Connecté au service.") : r.service
    ? t("Reçois un lien de connexion par mail, puis colle le code du lien ici.")
    : t("Facultatif : pour qui héberge son propre service (dossier service/ du code source). Il sert à la sauvegarde, au partage, à l'étude de site en ligne et aux images, plans et musiques générés. Aucun compte n'est nécessaire pour faire un film.");
  $("bloc-connexion").classList.toggle("cache", !r.service || etat.session);
  $("deconnexion").classList.toggle("cache", !etat.session);
  const el = etat.elevenlabs;
  $("elevenlabs-etat").textContent = el.illisible ? t("Une clé est enregistrée mais n'est plus lisible depuis la mise à jour de l'app : elle est à ressaisir.") : el.cle ? t("Une clé est enregistrée (chiffrée par le système).") : t("Aucune clé enregistrée.");
  $("elevenlabs-tester").disabled = !el.cle;
  $("elevenlabs-retirer").disabled = !el.cle && !el.illisible;
  $("films-dossier").textContent = etat.films.dossier;
  $("films-defaut").classList.toggle("cache", etat.films.parDefaut && !etat.films.absent);
  $("films-absent").classList.toggle("cache", !etat.films.absent);
  if (etat.films.absent) $("films-absent").textContent = t("Le dossier choisi est introuvable (disque débranché ?) : {d}. En attendant, l'app utilise celui-ci.", { d: etat.films.absent });
  claudeCode.montrer(etat.claudeCode);
  $("commande-mcp").textContent = etat.mcp;
  $("whisper-etat").textContent = etat.whisper ? t("Le modèle de transcription est installé.") : t("Le modèle de transcription (466 Mo) se télécharge une fois.");
  $("whisper").disabled = etat.whisper;
  montrerRelance(etat.relanceEnAttente);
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
  message(t("Enregistrement…"));
  try { await window.msApp.enregistrer(reglagesDeLaPage(mode)); await charger(); message(t("Mode enregistré."), "ok"); } catch (e) { erreur(e); }
});

$("enregistrer-service").addEventListener("click", async () => {
  message(t("Enregistrement…"));
  try { await window.msApp.enregistrer({ ...etat.reglages, service: $("service").value.trim() }); await charger(); message(t("Adresse enregistrée."), "ok"); } catch (e) { erreur(e); }
});

$("poser-cle").addEventListener("click", async () => {
  try { await window.msApp.poserCle($("fournisseur").value, $("cle").value); $("cle").value = ""; await charger(); message(t("Clé enregistrée."), "ok"); } catch (e) { erreur(e); }
});
$("oublier-cle").addEventListener("click", async () => {
  try { await window.msApp.poserCle($("fournisseur").value, null); await charger(); message(t("Clé oubliée."), "ok"); } catch (e) { erreur(e); }
});

const resultatTest = (id, r) => { $(id).textContent = t("Ça marche : {f}, modèle {m}, réponse « {r} ». Coût du test : {c}.", { f: t(r.fournisseur), m: r.modele, r: r.reponse, c: r.abonnement ? t("compris dans l'abonnement") : r.connu ? `${r.cout.toFixed(6)} $` : t("inconnu (pas de prix pour ce modèle)") }); };
$("tester").addEventListener("click", async () => {
  const f = fournisseurChoisi();
  $("test").textContent = t("Test en cours…");
  try {
    resultatTest("test", await window.msApp.tester({ id: f.id, url: $("adresse").value.trim(), standard: $("modele-standard").value.trim(), fort: $("modele-fort").value.trim() }));
  } catch (e) { $("test").textContent = t("Échec : {e}", { e: nettoye(e) }); }
});
$("chatgpt-tester").addEventListener("click", async () => {
  $("chatgpt-test").textContent = t("Test en cours…");
  try { resultatTest("chatgpt-test", await window.msApp.tester({ mode: "chatgpt", standard: $("chatgpt-standard").value, fort: $("chatgpt-fort").value })); } catch (e) { $("chatgpt-test").textContent = t("Échec : {e}", { e: nettoye(e) }); }
});
$("chatgpt-connecter").addEventListener("click", async () => {
  message(t("Le navigateur s'ouvre : connecte-toi à ChatGPT et accepte l'usage de ton abonnement…"));
  $("chatgpt-connecter").disabled = true;
  try { const r = await window.msApp.connecterChatgpt(etat.chatgpt.connecte); await charger(); message(connecteChatgpt(r.email), "ok"); } catch (e) { erreur(e); }
  $("chatgpt-connecter").disabled = false;
});
$("chatgpt-deconnecter").addEventListener("click", async () => {
  try { const r = await window.msApp.deconnecterChatgpt(); await charger(); message(r.revoque ? t("Déconnecté de ChatGPT : session révoquée.") : t("Déconnecté ici, mais la révocation n'a pas pu être confirmée : retire MotionStudio dans les réglages de ChatGPT."), r.revoque ? "ok" : "erreur"); } catch (e) { erreur(e); }
});
$("accueil-compris").addEventListener("click", async () => { await window.msApp.accueilChatgptVu(); $("accueil-chatgpt").classList.add("cache"); });

// Un message par panneau : le résultat s'affiche là où l'on a cliqué.
const dire = (id, texte, genre = "") => { $(id).textContent = texte; $(id).className = `message ${genre}`; };
async function testerElevenLabs() {
  dire("elevenlabs-message", t("Test en cours…"));
  try { const r = await window.msApp.testerElevenLabs(); dire("elevenlabs-message", t("Ça marche : {n} voix disponibles.", { n: r.voix }), "ok"); } catch (e) { dire("elevenlabs-message", nettoye(e), "erreur"); }
}
$("elevenlabs-poser").addEventListener("click", async () => {
  try { await window.msApp.poserCleElevenLabs($("elevenlabs-cle").value); $("elevenlabs-cle").value = ""; await charger(); } catch (e) { dire("elevenlabs-message", nettoye(e), "erreur"); return; }
  await testerElevenLabs();
});
$("elevenlabs-tester").addEventListener("click", testerElevenLabs);
$("elevenlabs-retirer").addEventListener("click", async () => {
  try { await window.msApp.poserCleElevenLabs(null); await charger(); dire("elevenlabs-message", t("Clé oubliée."), "ok"); } catch (e) { dire("elevenlabs-message", nettoye(e), "erreur"); }
});
for (const [id, action] of [["films-choisir", "choisirDossierFilms"], ["films-defaut", "dossierFilmsParDefaut"]]) {
  $(id).addEventListener("click", async () => {
    dire("films-message", "");
    $("films-choisir").disabled = $("films-defaut").disabled = true;
    try { const change = await window.msApp[action](); await charger(); if (change) dire("films-message", t("Dossier changé."), "ok"); } catch (e) { dire("films-message", nettoye(e), "erreur"); }
    $("films-choisir").disabled = $("films-defaut").disabled = false;
  });
}
$("films-ouvrir").addEventListener("click", () => window.msApp.ouvrirDossierFilms());

$("envoyer-lien").addEventListener("click", async () => {
  try { await window.msApp.connexion($("email").value.trim()); message(t("Si le service connaît cette adresse, un lien part : regarde ta boîte mail."), "ok"); } catch (e) { erreur(e); }
});
$("verifier").addEventListener("click", async () => {
  try { const c = await window.msApp.verifier($("code").value); $("code").value = ""; await charger(); message(t("Connecté : {e}.", { e: c.email }), "ok"); } catch (e) { erreur(e); }
});
$("deconnexion").addEventListener("click", async () => {
  try { await window.msApp.deconnexion(); await charger(); message(t("Déconnecté."), "ok"); } catch (e) { erreur(e); }
});

window.msApp.surRelance(montrerRelance);
window.msApp.surProgres(({ quoi, part }) => {
  if (quoi !== "whisper") return;
  $("whisper-barre").classList.remove("cache");
  $("whisper-avance").style.width = `${Math.round(part * 100)}%`;
  $("whisper-etat").textContent = t("{n} % téléchargés", { n: Math.round(part * 100) });
});
$("whisper").addEventListener("click", async () => {
  $("whisper").disabled = true;
  try { await window.msApp.installerWhisper(); await charger(); message(t("Modèle installé."), "ok"); } catch (e) { $("whisper").disabled = false; erreur(e); }
});
$("journaux").addEventListener("click", () => window.msApp.journaux());

// Panneau demandé par un lien du studio (« Ajouter ma clé », « Changer de dossier ») : amené à l'écran.
const ANCRES = { modele: "modele", elevenlabs: "elevenlabs", films: "films", whisper: "bloc-whisper", service: "bloc-service" };
const viser = (panneau) => { if (Object.hasOwn(ANCRES, panneau)) $(ANCRES[panneau]).scrollIntoView({ block: "start" }); };
window.msApp.surPanneau(viser);

charger().then(() => viser(location.hash.slice(1))).catch(erreur);
