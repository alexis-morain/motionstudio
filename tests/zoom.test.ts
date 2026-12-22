import { describe, expect, test } from "bun:test";
import { bornerCentre, cameraA, douceur, imagesClesZoom, transformCamera } from "../src/zoom/zoom";
import { creerJournalClics, lireClicsVisite } from "../src/zoom/clics-visite";
import { lireClicsEcran } from "../src/zoom/clics-ecran";

const T = { largeur: 1440, hauteur: 900 };

describe("images clés", () => {
  test("aucun clic, aucune image", () => expect(imagesClesZoom([], T)).toEqual([]));

  test("un clic : large, zoom, maintien, retour à 1", () => {
    const k = imagesClesZoom([{ t: 5, x: 700, y: 400 }], T);
    expect(k.map((i) => i.echelle)).toEqual([1, 1.8, 1.8, 1]);
    expect(k[1].t).toBeLessThan(5);
    expect(k[2].t).toBeGreaterThan(5);
    for (let i = 1; i < k.length; i++) expect(k[i].t).toBeGreaterThan(k[i - 1].t);
    expect(k[1].cx).toBe(700);
  });

  test("le centre est borné : clic dans un coin", () => {
    const k = imagesClesZoom([{ t: 5, x: 5, y: 5 }], T, { echelle: 2 });
    expect(k[1].cx).toBe(360);
    expect(k[1].cy).toBe(225);
    const c = bornerCentre(2, 1440, 900, T);
    expect(c).toEqual({ cx: 1080, cy: 675 });
  });

  test("clics proches : on glisse sans dézoomer", () => {
    const k = imagesClesZoom([{ t: 5, x: 300, y: 300 }, { t: 6.5, x: 1000, y: 500 }], T);
    expect(k.filter((i) => i.echelle === 1)).toHaveLength(2); // début et fin seulement
    expect(k.filter((i) => i.echelle > 1)).toHaveLength(3);
  });

  test("clics éloignés : retour à 1 entre les deux", () => {
    const k = imagesClesZoom([{ t: 5, x: 300, y: 300 }, { t: 9, x: 1000, y: 500 }], T);
    expect(k.filter((i) => i.echelle === 1)).toHaveLength(4);
    for (let i = 1; i < k.length; i++) expect(k[i].t).toBeGreaterThan(k[i - 1].t);
  });

  test("clic au tout début : temps jamais négatifs", () => {
    const k = imagesClesZoom([{ t: 0.2, x: 700, y: 400 }], T);
    expect(k.every((i) => i.t >= 0)).toBe(true);
    expect(Math.max(...k.map((i) => i.echelle))).toBe(1.8);
  });
});

describe("caméra", () => {
  const k = imagesClesZoom([{ t: 5, x: 700, y: 400 }], T);
  test("avant et après : plan large", () => {
    expect(cameraA(k, 0).echelle).toBe(1);
    expect(cameraA(k, 100).echelle).toBe(1);
  });
  test("pendant le maintien : zoomée", () => expect(cameraA(k, 5.1).echelle).toBeCloseTo(1.8, 5));
  test("interpolation douce, monotone à la montée", () => {
    let prec = 1;
    for (let t = k[0].t; t <= k[1].t; t += 0.05) {
      const e = cameraA(k, t).echelle;
      expect(e).toBeGreaterThanOrEqual(prec - 1e-9);
      prec = e;
    }
    const milieu = cameraA(k, (k[0].t + k[1].t) / 2).echelle;
    expect(milieu).toBeCloseTo(1.4, 5);
  });
  test("la caméra ne sort jamais de l'enregistrement", () => {
    const c = imagesClesZoom([{ t: 3, x: 1430, y: 890 }], T);
    for (let t = 0; t < 8; t += 0.05) {
      const cam = cameraA(c, t, T);
      expect(cam.cx + T.largeur / (2 * cam.echelle)).toBeLessThanOrEqual(T.largeur + 1e-6);
      expect(cam.cy + T.hauteur / (2 * cam.echelle)).toBeLessThanOrEqual(T.hauteur + 1e-6);
    }
  });
  test("douceur finit exactement à 0 et 1", () => {
    expect(douceur(0)).toBe(0);
    expect(douceur(1)).toBe(1);
  });
});

describe("transform CSS", () => {
  test("échelle 1 : aucune translation", () => {
    expect(transformCamera({ echelle: 1, cx: 720, cy: 450 }, T).transform).toBe("translate(0px, 0px) scale(1)");
  });
  test("zoom 2 sur le coin : l'origine reste alignée", () => {
    const s = transformCamera({ echelle: 2, cx: 0, cy: 0 }, T);
    expect(s.transform).toBe("translate(0px, 0px) scale(2)"); // centre borné à (360, 225) => translate 0
    expect(s.transformOrigin).toBe("0 0");
  });
  test("cadre plus petit que l'enregistrement", () => {
    const s = transformCamera({ echelle: 2, cx: 720, cy: 450 }, { largeur: 720, hauteur: 450 }, T);
    expect(s.transform).toBe("translate(-360px, -225px) scale(2)");
  });
});

describe("lecture des clics", () => {
  test("visite : journal puis relecture", () => {
    let h = 1000;
    const j = creerJournalClics(1440, 900, () => h);
    j.demarrer();
    h = 3500;
    j.noter(100.4, 200.6);
    const lu = lireClicsVisite(JSON.stringify(j.journal()));
    expect(lu).toEqual({ largeur: 1440, hauteur: 900, clics: [{ t: 2.5, x: 100, y: 201 }] });
    expect(() => lireClicsVisite("{}")).toThrow();
  });

  test("visite : dates recalées sur la vidéo quand elle est plus courte que le temps réel", () => {
    // Playwright n'enregistre rien pendant le chargement : 20 s réelles, 18 s de vidéo, le début manque.
    let h = 0;
    const j = creerJournalClics(1440, 900, () => h);
    j.demarrer();
    h = 9400; j.noter(10, 10);
    h = 14800; j.noter(20, 20);
    h = 20000; j.terminer();
    expect(j.journal(18).clics.map((c) => c.t)).toEqual([7.4, 12.8]);
    // Vidéo inconnue ou plus longue : rien ne bouge ; jamais de temps négatif.
    expect(j.journal().clics.map((c) => c.t)).toEqual([9.4, 14.8]);
    expect(j.journal(25).clics.map((c) => c.t)).toEqual([9.4, 14.8]);
    expect(j.journal(5).clics.map((c) => c.t)).toEqual([0, 0]);
  });

  test("écran : points -> pixels Retina, décalage, lignes parasites ignorées", () => {
    const sortie = [
      '{"ecran":{"largeur":1000,"hauteur":500}}',
      '{"t":0.5,"x":10,"y":10,"clic":false}',
      '{"t":3,"x":500,"y":250,"clic":true}',
      '{"t":1,"x":100,"y":100,"clic":true}', // avant le décalage : écarté
      "pas du json",
      '{"t":5,"x":999,"y":1',
    ].join("\n");
    const r = lireClicsEcran(sortie, { enregistrement: { largeur: 2000, hauteur: 1000 }, decalage: 1.5 });
    expect(r).toEqual({ largeur: 2000, hauteur: 1000, clics: [{ t: 1.5, x: 1000, y: 500 }] });
  });

  test("écran : zone filmée et taille manquante", () => {
    const l = '{"t":2,"x":600,"y":300,"clic":true}';
    const r = lireClicsEcran(l, { enregistrement: { largeur: 800, hauteur: 400 }, zone: { x: 400, y: 200, largeur: 400, hauteur: 200 } });
    expect(r.clics).toEqual([{ t: 2, x: 400, y: 200 }]);
    expect(() => lireClicsEcran(l, { enregistrement: { largeur: 800, hauteur: 400 } })).toThrow();
  });
});

describe("point de l'enregistrement dans le cadre", () => {
  test("au repos, mise à l'échelle simple ; zoomé, le centre de la caméra va au centre du cadre", async () => {
    const { pointDansCadre } = await import("../src/zoom/zoom");
    const t = { largeur: 1440, hauteur: 900 };
    const cadre = { largeur: 720, hauteur: 450 };
    expect(pointDansCadre({ echelle: 1, cx: 720, cy: 450 }, cadre, t, 1440, 900)).toEqual({ x: 720, y: 450 });
    expect(pointDansCadre({ echelle: 2, cx: 720, cy: 450 }, cadre, t, 720, 450)).toEqual({ x: 360, y: 225 });
  });
});
