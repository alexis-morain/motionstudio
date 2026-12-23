// Signe, notarise et agrafe le DMG (lot 0.3) après electron-builder, qui notarise et agrafe l'app mais laisse le DMG
// tel quel : un DMG notarisé passe Gatekeeper dès son ouverture, même hors ligne (ticket agrafé).
//   CSC_NAME="Alexis Morain (27VZJ5H6Q9)" APPLE_KEYCHAIN_PROFILE=colophon-notarytool bun notariser-dmg.ts sortie/MotionStudio-0.3.0-arm64.dmg
import { existsSync } from "node:fs";

const dmg = process.argv[2];
const identite = process.env.CSC_NAME;
const profil = process.env.APPLE_KEYCHAIN_PROFILE;
if (!dmg || !existsSync(dmg)) throw new Error("usage : bun notariser-dmg.ts <fichier.dmg>");
if (!identite || !profil) throw new Error("CSC_NAME et APPLE_KEYCHAIN_PROFILE attendus (voir electron-builder.config.cjs)");

function lancer(cmd: string[]) {
  console.log(`$ ${cmd.join(" ")}`);
  const r = Bun.spawnSync(cmd, { stdout: "inherit", stderr: "inherit" });
  if (r.exitCode !== 0) throw new Error(`échec : ${cmd[0]} ${cmd[1] ?? ""}`);
}

lancer(["codesign", "--force", "--timestamp", "--sign", `Developer ID Application: ${identite}`, dmg]);
lancer(["xcrun", "notarytool", "submit", dmg, "--keychain-profile", profil, "--wait"]);
lancer(["xcrun", "stapler", "staple", dmg]);
lancer(["xcrun", "stapler", "validate", dmg]);
lancer(["spctl", "-a", "-t", "open", "--context", "context:primary-signature", "-vvv", dmg]);
