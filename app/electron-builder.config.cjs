// Empaquetage de MotionStudio (lot 0.3) par electron-builder. Signature et notarisation ne s'activent que si leurs
// variables d'environnement existent ; sans elles, l'app est signée ad hoc sur Mac (s'ouvre par clic droit > Ouvrir)
// et non signée sur Windows (bêta : décision d'Alexis du 8/12, quelques testeurs, signature avant l'ouverture publique).
//
// Mac, Developer ID, l'une des deux sources du certificat :
//   CSC_NAME                       identité déjà dans le trousseau du Mac, ex. « Alexis Morain (27VZJ5H6Q9) » (Mac d'Alexis)
//   CSC_LINK, CSC_KEY_PASSWORD     certificat « Developer ID Application » exporté en .p12 (machine de construction)
// Notarisation (puis agrafage du ticket), l'une des trois :
//   APPLE_KEYCHAIN_PROFILE         profil notarytool du trousseau, ex. « colophon-notarytool » (Mac d'Alexis ;
//                                  APPLE_KEYCHAIN si le profil n'est pas dans le trousseau de session)
//   APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER   clé de l'API App Store Connect (.p8)
//   APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID
// Windows, Azure Artifact Signing (ex-Trusted Signing) :
//   AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET   principal de service autorisé à signer
//   MS_AZURE_ENDPOINT              ex. https://weu.codesigning.azure.net
//   MS_AZURE_COMPTE                nom du compte Artifact Signing
//   MS_AZURE_PROFIL                nom du profil de certificat
//   MS_AZURE_EDITEUR               nom de l'éditeur tel qu'il figure sur le certificat (entité d'Alexis)
const env = process.env;
const signatureMac = !!(env.CSC_LINK || env.CSC_NAME);
const notarisation = signatureMac && !!(env.APPLE_KEYCHAIN_PROFILE || env.APPLE_API_KEY || env.APPLE_ID);
if (process.argv.includes("--win") && !signatureWindows()) {
  console.warn("\n  ATTENTION : installeur Windows NON SIGNÉ (variables Azure absentes). SmartScreen affichera « Windows a protégé" +
    " votre ordinateur » : réservé aux testeurs de la bêta, voir app/README.md.\n");
}
function signatureWindows() {
  return !!(env.AZURE_TENANT_ID && env.AZURE_CLIENT_ID && env.AZURE_CLIENT_SECRET && env.MS_AZURE_ENDPOINT && env.MS_AZURE_COMPTE && env.MS_AZURE_PROFIL);
}
const plateforme = env.MS_PLATEFORME || (process.argv.includes("--win") ? "win32-x64" : "darwin-arm64");
// Exécutables Mach-O du moteur (liste écrite par construire.ts) : les seuls fichiers du moteur à signer. Signer et
// horodater tout node_modules (polices, scripts…) fait tomber le service d'horodatage d'Apple (vu deux fois le 9/12).
const fs = require("node:fs");
const fichierMachO = `${__dirname}/construit/${plateforme}/macho.json`;
const machO = fs.existsSync(fichierMachO) ? JSON.parse(fs.readFileSync(fichierMachO, "utf8")) : [];
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => "\\" + c);
const ignorerMoteur = machO.length ? [`/Contents/Resources/moteur/(?!(${machO.map(echapper).join("|")})$)`] : [];

/** @type {import("electron-builder").Configuration} */
module.exports = {
  appId: "fr.morain.motionstudio",
  productName: "MotionStudio",
  copyright: "© 2026 Alexis Morain",
  directories: { output: "sortie", buildResources: "ressources" },
  // uiohook-napi (journal des clics de l'enregistrement d'écran sous Windows, lot 0.6) : module natif, seulement dans l'app
  // Windows et seulement ses fichiers win32-x64 ; le Mac l'écarte entièrement (mac.files), il a son outil Swift, et un
  // .node de plus à signer et notariser n'a rien à y faire.
  files: ["dist/**", "pages/**", "package.json", "!**/*.map", "!**/node_modules/uiohook-napi/prebuilds/{darwin,linux,win32-arm64}*/**", "!**/node_modules/uiohook-napi/{src,libuiohook}/**"],
  // Un .node ne se charge pas depuis l'asar : dépaqueté à côté.
  asarUnpack: ["**/node_modules/uiohook-napi/prebuilds/**"],
  // Le moteur (runtime Bun, moteur regroupé, node_modules, programmes) hors de l'asar : il est lancé comme programme.
  // node_modules déclaré à part : electron-builder l'écarte sinon des ressources (vu le 8/12).
  extraResources: [
    // Licences et crédits des éléments tiers (voix gratuite : siwis CC BY, espeak-ng GPL) : livrés avec l'app.
    { from: "../LICENCES-TIERCES.md", to: "LICENCES-TIERCES.md" },
    { from: `construit/${plateforme}/moteur`, to: "moteur", filter: ["**/*", "!**/.DS_Store", "!.cache/**", "!.remotion/**"] },
    { from: `construit/${plateforme}/moteur/node_modules`, to: "moteur/node_modules", filter: ["**/*", "!.cache/**", "!.remotion/**"] },
  ],
  asar: true,
  // uiohook-napi est en N-API avec ses binaires précompilés (prebuilds/win32-x64) : rien à recompiler pour Electron. Sans
  // ce réglage, electron-builder lancerait node-gyp sur le module (Python, MSVC) pour rien.
  npmRebuild: false,
  // Fusibles d'Electron (retour du checker, 8/12), posés dans le binaire avant la signature : l'app installée ne peut
  // plus servir de Node (ELECTRON_RUN_AS_NODE, NODE_OPTIONS, --inspect) avec ses droits caméra, micro et écran, et ne
  // charge que son app.asar, vérifiée par son empreinte. Conséquence : Playwright `_electron` (qui passe --inspect) ne
  // pilote plus l'app installée ; le parcours s'y branche par le port de débogage de Chromium (app/parcours).
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    enableCookieEncryption: true,
  },
  electronLanguages: ["fr", "en"],
  mac: {
    // Liste complète, pas seulement l'exclusion : une liste de plateforme faite de seules négations reprend « tout
    // le dossier » (cache/ et construit/ partaient dans l'asar : 375 Mo de trop, vu le 22/12).
    files: ["dist/**", "pages/**", "package.json", "!**/*.map", "!**/node_modules/uiohook-napi/**"],
    category: "public.app-category.video",
    target: [{ target: "dmg", arch: ["arm64"] }, { target: "zip", arch: ["arm64"] }],
    icon: "ressources/icone.icns",
    // Avec certificat (CSC_NAME ou CSC_LINK) : Developer ID, runtime renforcé, droits de ressources/droits.mac.plist
    // (allow-jit seul), notarisation et agrafage. Sans : signature ad hoc (« - »), exigée pour lancer un programme
    // arm64 ; Gatekeeper demande alors clic droit > Ouvrir au premier lancement.
    identity: signatureMac ? undefined : "-",
    hardenedRuntime: signatureMac,
    entitlements: "ressources/droits.mac.plist",
    entitlementsInherit: "ressources/droits.mac.plist",
    notarize: notarisation,
    signIgnore: ignorerMoteur,
    // Tous les exécutables du moteur signés avec l'app (Bun, ffmpeg, ffprobe, yt-dlp, whisper-cli, clics, Chrome
    // téléchargé à part n'en fait pas partie : il est rangé dans les données de l'utilisateur).
    binaries: ["moteur/bun", "moteur/binaires/ffmpeg", "moteur/binaires/ffprobe", "moteur/binaires/yt-dlp", "moteur/binaires/whisper-cli", "moteur/outils/clics/bin/clics"]
      .map((b) => `Contents/Resources/${b}`),
    // Caméra et micro : pas de capture dans l'app aujourd'hui (W6 les ajoutera, avec leurs droits).
    extendInfo: {
      NSScreenCaptureUsageDescription: "MotionStudio enregistre l'écran quand vous filmez une démonstration.",
    },
  },
  dmg: { title: "MotionStudio ${version}", artifactName: "MotionStudio-${version}-${arch}.${ext}" },
  win: {
    target: [{ target: "nsis", arch: ["x64"] }],
    icon: "ressources/icone.ico",
    // Signature de l'app et de chaque .exe embarqué (bun.exe, ffmpeg.exe…), sinon SmartScreen et les antivirus bloquent.
    signExts: [".exe", ".dll", ".node"],
    // Sans Azure : installeur NSIS non signé (bêta), jamais d'échec de la construction pour autant.
    forceCodeSigning: false,
    ...(signatureWindows() ? { azureSignOptions: {
      publisherName: env.MS_AZURE_EDITEUR, endpoint: env.MS_AZURE_ENDPOINT, codeSigningAccountName: env.MS_AZURE_COMPTE,
      certificateProfileName: env.MS_AZURE_PROFIL,
    } } : {}),
  },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, artifactName: "MotionStudio-${version}-installation.${ext}",
    shortcutName: "MotionStudio", uninstallDisplayName: "MotionStudio" },
  // Mise à jour par R2 (compatible S3) : adresse à poser au lot de mise en ligne.
  publish: env.MS_MAJ_URL ? [{ provider: "generic", url: env.MS_MAJ_URL }] : null,
};
