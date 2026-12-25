// Bloc « Claude Code » des réglages et du premier lancement : absent (Installer), à connecter (abonnement ou Console), prêt.
// La page ne reçoit que l'état ; la connexion se passe dans le navigateur, sur la page d'Anthropic.
const messageDe = (e) => t(String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));

window.blocClaudeCode = function blocClaudeCode(racine, surEtat) {
  racine.innerHTML = `
    <h2>Fonctionne avec Claude Code</h2>
    <p class="second" id="claude-etat" role="status">Recherche de Claude Code…</p>
    <div class="barre cache" id="claude-barre"><div id="claude-avance"></div></div>
    <div class="ligne">
      <button type="button" class="principal cache" id="claude-installer">Installer Claude Code</button>
      <button type="button" class="principal cache" id="claude-abonnement">Se connecter (abonnement Claude)</button>
      <button type="button" class="cache" id="claude-console">Se connecter (compte Console)</button>
      <button type="button" class="cache" id="claude-annuler">Annuler</button>
    </div>
    <p class="message erreur" id="claude-erreur"></p>
    <p class="second">Claude Code est édité par Anthropic et suit <a href="https://code.claude.com/docs/en/legal-and-compliance" target="_blank" rel="noopener">ses conditions</a>. MotionStudio le lance tel quel : il ne voit ni ne garde tes identifiants.</p>`;
  window.traduirePage(racine);
  const $ = (id) => racine.querySelector(`#claude-${id}`);
  const boutons = (...vus) => { for (const b of ["installer", "abonnement", "console", "annuler"]) $(b).classList.toggle("cache", !vus.includes(b)); };

  function montrer(e) {
    $("barre").classList.add("cache");
    if (e.etat === "absent") {
      $("etat").textContent = t("Claude Code n'est pas sur cet ordinateur. MotionStudio peut l'installer pour toi : environ 170 Mo à télécharger, 340 Mo sur le disque.");
      boutons("installer");
    } else if (e.etat === "a-connecter") {
      $("etat").textContent = t("Claude Code est installé. Il reste à te connecter, dans ton navigateur, sur la page d'Anthropic.");
      boutons("abonnement", "console");
    } else {
      $("etat").textContent = e.illisible ? t("Claude Code est installé. Son état de connexion n'a pas pu être lu : il sera essayé au premier film.")
        : (e.abonnement ? t("Claude Code est prêt : connecté, abonnement {a}.", { a: e.abonnement }) : t("Claude Code est prêt : connecté."));
      boutons();
    }
    surEtat?.(e);
  }
  async function agir(pendant, action) {
    $("erreur").textContent = "";
    pendant();
    try { montrer(await action()); } catch (e) {
      montrer(await window.msApp.etatClaudeCode());
      $("erreur").textContent = messageDe(e);
    }
  }
  $("installer").addEventListener("click", () => agir(() => { boutons(); $("etat").textContent = t("Téléchargement de Claude Code…"); }, () => window.msApp.installerClaudeCode()));
  for (const methode of ["abonnement", "console"]) {
    $(methode).addEventListener("click", () => agir(() => { boutons("annuler"); $("etat").textContent = t("Ton navigateur s'ouvre : termine la connexion sur la page d'Anthropic, puis reviens ici."); },
      () => window.msApp.connecterClaudeCode(methode)));
  }
  $("annuler").addEventListener("click", () => window.msApp.annulerClaudeCode());
  window.msApp.surProgres(({ quoi, part }) => {
    if (quoi !== "claude") return;
    $("barre").classList.remove("cache");
    $("avance").style.width = `${Math.round(part * 100)}%`;
    $("etat").textContent = part >= 0.97 ? t("Vérification et installation…") : t("Claude Code : {n} % téléchargés", { n: Math.round(part * 100) });
  });
  return { montrer };
};
