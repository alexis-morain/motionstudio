import { describe, expect, test } from "bun:test";
import { lireLigneMoteur } from "../app/principal/moteur";
import { creerRelance } from "../app/principal/relance";
import { compterTravaux } from "../src/serveur/travaux";

// Enregistrer les réglages relance le moteur, ce qui coupait un rendu en cours : la relance attend la fin des travaux.
function banc(delai = 5) {
  const etats: boolean[] = [];
  let relances = 0;
  const r = creerRelance({ relancer: async () => { relances++; }, surAttente: (a) => etats.push(a), delai });
  return { r, etats, relances: () => relances };
}

describe("relance du moteur après un réglage", () => {
  test("aucun travail : relance immédiate", async () => {
    const b = banc();
    expect(await b.r.demander()).toBe("faite");
    expect(b.relances()).toBe(1);
    expect(b.etats).toEqual([]);
  });

  test("travail en cours : relance différée à la fin du dernier, une seule fois pour plusieurs réglages", async () => {
    const b = banc();
    b.r.travaux(2);
    expect(await b.r.demander()).toBe("differee");
    expect(await b.r.demander()).toBe("differee");
    expect(b.r.enAttente()).toBe(true);
    b.r.travaux(1);
    await Bun.sleep(20);
    expect(b.relances()).toBe(0);
    b.r.travaux(0);
    await Bun.sleep(20);
    expect(b.relances()).toBe(1);
    expect(b.r.enAttente()).toBe(false);
    expect(b.etats).toEqual([true, false]);
  });

  test("un travail enchaîné juste après le premier n'est pas coupé", async () => {
    const b = banc(30);
    b.r.travaux(1);
    await b.r.demander();
    b.r.travaux(0);
    b.r.travaux(1);
    await Bun.sleep(60);
    expect(b.relances()).toBe(0);
    b.r.travaux(0);
    await Bun.sleep(60);
    expect(b.relances()).toBe(1);
  });

  test("fin de travail sans réglage en attente : rien ; app quittée : plus de relance", async () => {
    const b = banc();
    b.r.travaux(1);
    b.r.travaux(0);
    await Bun.sleep(20);
    expect(b.relances()).toBe(0);
    b.r.travaux(1);
    await b.r.demander();
    b.r.travaux(0);
    b.r.abandonner();
    await Bun.sleep(20);
    expect(b.relances()).toBe(0);
  });

  test("relance immédiate en échec : l'erreur remonte à la page des réglages", async () => {
    const r = creerRelance({ relancer: async () => { throw new Error("moteur arrêté"); }, surAttente: () => {}, delai: 1 });
    await expect(r.demander()).rejects.toThrow("moteur arrêté");
  });
});

describe("travaux annoncés par le moteur", () => {
  test("le compte suit les départs et les fins, et un départ impossible ne compte pas", () => {
    const dits: number[] = [];
    const fins: ((code?: number) => void)[] = [];
    const lancer = compterTravaux((args, fin) => { if (args[0] === "casse") throw new Error("non"); fins.push(fin!); }, (n) => dits.push(n));
    let fini = 0;
    lancer(["rendre"], () => { fini++; });
    lancer(["voix"]);
    expect(() => lancer(["casse"])).toThrow("non");
    fins[0](0); fins[0](0); fins[1](1);
    expect(dits).toEqual([1, 2, 3, 2, 1, 0]);
    expect(fini).toBe(1);
  });

  test("ligne MS_TRAVAUX lue par l'app", () => {
    expect(lireLigneMoteur("MS_TRAVAUX=2")).toEqual({ travaux: 2 });
    expect(lireLigneMoteur("MS_TRAVAUX=0")).toEqual({ travaux: 0 });
    expect(lireLigneMoteur("MS_TRAVAUX=x")).toEqual({});
  });
});
