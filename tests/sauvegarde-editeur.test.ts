import { describe, expect, test } from "bun:test";
import { creerSauvegarde, type EtatSauvegarde } from "../ui/src/sauvegarde";

// Minuterie à la main : `avancer` déclenche ce qui est planifié.
function banc(envoi?: (e: string) => Promise<void>) {
  const envoyes: string[] = [];
  const etats: EtatSauvegarde[] = [];
  let planifie: (() => void) | null = null;
  const s = creerSauvegarde<string>({
    delai: 800,
    envoyer: envoi ?? (async (e) => { envoyes.push(e); }),
    planifier: (f) => { planifie = f; return () => { if (planifie === f) planifie = null; }; },
    change: (e) => etats.push(e),
  });
  return { s, envoyes, etats, avancer: () => { const f = planifie; planifie = null; f?.(); }, planifie: () => !!planifie };
}
const tic = () => new Promise((r) => setTimeout(r, 0));

describe("enregistrement automatique du storyboard", () => {
  test("rien à enregistrer : propre, vider réussit sans envoi", async () => {
    const b = banc();
    expect(b.s.etat()).toBe("propre");
    expect(await b.s.vider()).toBe(true);
    expect(b.envoyes).toEqual([]);
  });
  test("un changement attend le délai, puis part", async () => {
    const b = banc();
    b.s.noter("a");
    expect(b.s.etat()).toBe("attente");
    expect(b.envoyes).toEqual([]);
    b.avancer();
    await tic();
    expect(b.envoyes).toEqual(["a"]);
    expect(b.s.etat()).toBe("propre");
    expect(b.etats).toEqual(["attente", "envoi", "propre"]);
  });
  test("des changements rapprochés ne font qu'un envoi, celui du dernier état", async () => {
    const b = banc();
    b.s.noter("a"); b.s.noter("ab"); b.s.noter("abc");
    b.avancer();
    await tic();
    expect(b.envoyes).toEqual(["abc"]);
  });
  test("vider envoie tout de suite, sans attendre le délai", async () => {
    const b = banc();
    b.s.noter("a");
    expect(await b.s.vider()).toBe(true);
    expect(b.envoyes).toEqual(["a"]);
    expect(b.planifie()).toBe(false);
  });
  test("un changement pendant un envoi part après lui, jamais en même temps", async () => {
    const envoyes: string[] = [];
    let enVol = 0, maxEnVol = 0;
    const liberer: (() => void)[] = [];
    const b = banc((e) => new Promise<void>((r) => { enVol++; maxEnVol = Math.max(maxEnVol, enVol); liberer.push(() => { envoyes.push(e); enVol--; r(); }); }));
    b.s.noter("a");
    b.avancer();
    b.s.noter("b");
    const fini = b.s.vider();
    await tic();
    expect(liberer.length).toBe(1);
    liberer[0]();
    await tic(); await tic();
    liberer[1]();
    expect(await fini).toBe(true);
    expect(envoyes).toEqual(["a", "b"]);
    expect(maxEnVol).toBe(1);
    expect(b.s.etat()).toBe("propre");
  });
  test("un envoi refusé : erreur gardée, vider rend faux, le changement suivant réessaie", async () => {
    let refuser = true;
    const envoyes: string[] = [];
    const b = banc(async (e) => { if (refuser) throw new Error("409"); envoyes.push(e); });
    b.s.noter("a");
    expect(await b.s.vider()).toBe(false);
    expect(b.s.etat()).toBe("erreur");
    expect(b.s.erreur()?.message).toBe("409");
    expect(b.planifie()).toBe(false);
    refuser = false;
    expect(await b.s.vider()).toBe(true);
    expect(envoyes).toEqual(["a"]);
    expect(b.s.erreur()).toBeNull();
  });
  test("oublier : un storyboard devenu invalide ne part pas", async () => {
    const b = banc();
    b.s.noter("a");
    b.s.oublier();
    b.avancer();
    expect(await b.s.vider()).toBe(true);
    expect(b.envoyes).toEqual([]);
    expect(b.s.etat()).toBe("propre");
  });
});
