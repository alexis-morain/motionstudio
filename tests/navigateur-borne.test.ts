// Rendu web piloté (src/rendu/rendre-web.ts) : aucune étape sans borne. Sous charge (série de tests complète), un Chrome
// sans tête restait parfois muet : page de rendu jamais prête, ou fermeture qui ne rendait pas la main ; le rendu
// attendait sans fin (tests/rendu-web.test.ts à 120 s, scènes piégées). Délai borné, fermeture bornée puis processus
// tué, et ouverture de la page reprise une fois avec un Chrome neuf (avant tout rendu).
import { describe, expect, test } from "bun:test";
import { avecDelai, commandeTuer, fermerBorne, ouvrirAvecReprise } from "../src/rendu/navigateur-borne";

describe("bornes du navigateur de rendu", () => {
  test("avecDelai : la valeur si elle arrive à temps, sinon une erreur qui dit quoi", async () => {
    expect(await avecDelai(Promise.resolve(4), 100, "test")).toBe(4);
    const t = Date.now();
    await expect(avecDelai(new Promise(() => {}), 50, "page de rendu prête")).rejects.toThrow("page de rendu prête : pas de réponse en 0,05 s");
    expect(Date.now() - t).toBeLessThan(1000);
  });

  test("fermerBorne : fermeture qui rend la main, rien de tué ; fermeture muette, processus tué après le délai", async () => {
    let tues = 0;
    expect(await fermerBorne({ fermer: async () => {}, tuer: async () => { tues++; } }, 100)).toBe("fermé");
    expect(tues).toBe(0);
    const t = Date.now();
    expect(await fermerBorne({ fermer: () => new Promise(() => {}), tuer: async () => { tues++; } }, 50)).toBe("tué");
    expect(tues).toBe(1);
    expect(Date.now() - t).toBeLessThan(1000);
    // Une fermeture qui échoue : processus tué aussi.
    expect(await fermerBorne({ fermer: async () => { throw new Error("connexion perdue"); }, tuer: async () => { tues++; } }, 50)).toBe("tué");
    expect(tues).toBe(2);
  });

  test("ouvrirAvecReprise : une seconde ouverture si la première échoue, jamais une troisième ; raisons gardées", async () => {
    const notes: string[] = [];
    let n = 0;
    expect(await ouvrirAvecReprise(async () => { n++; if (n === 1) throw new Error("Chrome muet"); return "page"; }, (r) => notes.push(r))).toBe("page");
    expect(n).toBe(2);
    expect(notes).toEqual(["Chrome muet"]);
    n = 0;
    await expect(ouvrirAvecReprise(async () => { n++; throw new Error(`échec ${n}`); }, () => {})).rejects.toThrow("page de rendu impossible à ouvrir (2 essais) : échec 1 ; échec 2");
    expect(n).toBe(2);
  });

  test("commandeTuer : par la marque de la ligne de commande, pkill sur Mac et Linux, PowerShell sous Windows", () => {
    const m = "--ms-rendu=0f1e2d3c-4b5a-4968-8776-655443322110";
    expect(commandeTuer(m, "darwin")).toEqual(["pkill", "-9", "-f", "--", m]);
    expect(commandeTuer(m, "linux")).toEqual(["pkill", "-9", "-f", "--", m]);
    const w = commandeTuer(m, "win32");
    expect(w.slice(0, 3)).toEqual(["powershell", "-NoProfile", "-Command"]);
    expect(w[3]).toBe(`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${m}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`);
    // Une marque inattendue (guillemet, joker) est refusée plutôt que glissée dans la commande.
    expect(() => commandeTuer("--ms-rendu=x' ; rm", "win32")).toThrow("marque");
    expect(() => commandeTuer("*", "darwin")).toThrow("marque");
  });
});
