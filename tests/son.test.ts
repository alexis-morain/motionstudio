import { describe, expect, test } from "bun:test";
import { controlerSon, filtreLoudnorm, lireEbur128 } from "../src/rendu/son";
import { film } from "../src/film/schema";
import { volumeMusique } from "../src/film/musique";

describe("contrôle du son (video-da : -14 à -16 LUFS, crête sous -1 dB)", () => {
  test("un mix dans la cible ne signale rien", () => {
    expect(controlerSon({ integre: -15.1, crete: -1.6 })).toEqual([]);
  });
  test("signale un mix trop faible ou trop fort", () => {
    expect(controlerSon({ integre: -19.2, crete: -4 })).toEqual(["-19.2 LUFS intégrés, hors de -16 à -14"]);
    expect(controlerSon({ integre: -12, crete: -1.5 })).toEqual(["-12 LUFS intégrés, hors de -16 à -14"]);
  });
  test("signale une crête trop haute", () => {
    expect(controlerSon({ integre: -15, crete: -0.3 })).toEqual(["crête à -0.3 dBTP, au-dessus de -1"]);
  });
});

describe("lecture de la sortie ebur128 de ffmpeg", () => {
  test("extrait l'intégré et la crête vraie du résumé", () => {
    const sortie = `[Parsed_ebur128_0 @ 0x1] Summary:

  Integrated loudness:
    I:         -15.3 LUFS
    Threshold: -25.6 LUFS

  Loudness range:
    LRA:         4.2 LU

  True peak:
    Peak:       -1.4 dBFS`;
    expect(lireEbur128(sortie)).toEqual({ integre: -15.3, crete: -1.4 });
  });
  test("rend null sans résumé", () => {
    expect(lireEbur128("rien")).toBeNull();
  });
});

describe("musique dans le film", () => {
  const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
  const fin = { type: "fin", duree: 5, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };

  test("un film sans musique reste valide, la musique est facultative", () => {
    expect(film.parse({ da, scenes: [fin] }).musique).toBeNull();
    expect(film.parse({ da, scenes: [fin], musique: { chemin: "musique.mp3", credit: "« Wallpaper » Kevin MacLeod, CC BY 4.0" } }).musique?.chemin).toBe("musique.mp3");
  });

  test("fondu d'entrée de 0,5 s et de sortie de 1,2 s", () => {
    const total = 300; // 10 s à 30 i/s
    expect(volumeMusique(0, total, 30)).toBe(0);
    expect(volumeMusique(15, total, 30)).toBeCloseTo(1, 5);
    expect(volumeMusique(150, total, 30)).toBe(1);
    expect(volumeMusique(total - 1, total, 30)).toBeLessThan(0.05);
  });
});

test("la normalisation vise -2 dBTP puis limite les crêtes à -3 dB : loudnorm linéaire ne tient pas toujours sa crête, l'AAC la fait remonter", () => {
  expect(filtreLoudnorm()).toBe("loudnorm=I=-15:TP=-2:LRA=11");
  expect(filtreLoudnorm({ input_i: "-20", input_tp: "-3", input_lra: "5", input_thresh: "-30", target_offset: "0.1" }))
    .toBe("loudnorm=I=-15:TP=-2:LRA=11:measured_I=-20:measured_TP=-3:measured_LRA=5:measured_thresh=-30:offset=0.1:linear=true,alimiter=limit=0.7:level=false:attack=1:release=50");
});
