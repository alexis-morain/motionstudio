// Pilotage par MCP (branche « client », lot 0.1) : le Claude du client demande la consigne d'une action, écrit la
// réponse, la soumet ; le moteur la contrôle comme une réponse de sa propre branche, sans jamais appeler Claude.
import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { consigneClaude, soumettreReponse } from "../src/claude/pilote";
import { etudeSansSite } from "../src/etude/etudier";
import { lireCouts } from "../src/couts";

beforeAll(() => { process.env.MS_LINT = "0"; });

const CHARTE = { fond: "#f4efe6", texte: "#22201c", accent: "#b5532a", police: "Figtree", ton: "Chaleureux et artisanal, phrases courtes" };
const FIN = { type: "fin", duree: 4, marque: "Atelier Bois", phrase: "Le bois, fait main.", cta: "Passez à l’atelier" };

function projetSansSite(): string {
  const d = mkdtempSync(join(tmpdir(), "ms-pilote-"));
  etudeSansSite(d, "Atelier Bois", "Portes ouvertes");
  writeFileSync(join(d, "projet.json"), JSON.stringify({ sansSite: true, brief: "Portes ouvertes", claude: "mcp" }));
  return d;
}

describe("pilotage par MCP", () => {
  test("sans site : la consigne de la charte d'abord, puis celle du storyboard", async () => {
    const d = projetSansSite();
    const c1 = await consigneClaude(d, "storyboard");
    expect(c1.route).toBe("charte");
    expect(c1.prompt).toContain("Atelier Bois");
    const r1 = await soumettreReponse(d, "storyboard", c1.route, JSON.stringify(CHARTE));
    expect(r1.etat).toBe("suite");
    expect(r1.message).toContain("storyboard");
    const c2 = await consigneClaude(d, "storyboard");
    expect(c2.route).toBe("storyboard");
    expect(c2.prompt).toContain("Tu écris le storyboard");
    const r2 = await soumettreReponse(d, "storyboard", "storyboard", JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Portes ouvertes."] }, FIN] }));
    expect(r2.etat).toBe("fait");
    expect(existsSync(join(d, "storyboard.json"))).toBe(true);
    // Les appels sont tracés, à coût nul pour Alexis.
    expect(lireCouts(d).postes.map((p) => [p.route, p.fournisseur, p.cout])).toEqual([["charte", "Claude du client (MCP)", 0], ["storyboard", "Claude du client (MCP)", 0]]);
  });

  test("une réponse refusée par les contrôles revient avec sa raison, rien n'est écrit", async () => {
    const d = projetSansSite();
    await soumettreReponse(d, "storyboard", "charte", JSON.stringify(CHARTE));
    const r = await soumettreReponse(d, "storyboard", "storyboard", JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["97 % de clients ravis."] }, FIN] }));
    expect(r.etat).toBe("refus");
    expect(r.message).toContain("97");
    expect(existsSync(join(d, "storyboard.json"))).toBe(false);
  });

  test("retouche d'une scène : consigne puis réponse contrôlée", async () => {
    const d = projetSansSite();
    await soumettreReponse(d, "storyboard", "charte", JSON.stringify(CHARTE));
    await soumettreReponse(d, "storyboard", "storyboard", JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Portes ouvertes à l’atelier."] }, FIN] }));
    const c = await consigneClaude(d, "retouche", { position: 1, demande: "plus court" });
    expect(c.route).toBe("retouche");
    expect(c.prompt).toContain("plus court");
    const r = await soumettreReponse(d, "retouche", "retouche", JSON.stringify({ type: "accroche", duree: 3, lignes: ["Portes ouvertes."] }), { position: 1, demande: "plus court" });
    expect(r.etat).toBe("fait");
    expect(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")).scenes[0].lignes).toEqual(["Portes ouvertes."]);
  });

  test("route soumise qui n'est pas celle attendue : refus clair", async () => {
    const d = projetSansSite();
    const r = await soumettreReponse(d, "storyboard", "storyboard", "{}");
    expect(r.etat).toBe("suite");
    expect(r.message).toContain("charte");
  });
});
