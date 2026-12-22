// Mail de connexion habillé à la charte du site (papier, encre, accent #ff5b2e, Big Shoulders, coins carrés) : une
// version HTML pour les messageries, une version texte inchangée pour les autres (et pour les tests qui y lisent le jeton).
import { describe, expect, test } from "bun:test";
import { mailConnexion } from "../service/src/mails";
import { DUREE_LIEN_MIN } from "../service/src/config";

const URL_LIEN = "https://motionstudio.morain.fr/connexion?jeton=" + "a".repeat(64) + "&x=1";

describe("mail de connexion", () => {
  test("texte : le message d'avant, au nom du site (MotionStudio)", () => {
    const m = mailConnexion("fr", URL_LIEN);
    expect(m.objet).toBe("Votre lien de connexion à MotionStudio");
    expect(m.texte).toBe(`Bonjour,\n\nPour vous connecter, ouvrez ce lien dans les ${DUREE_LIEN_MIN} minutes :\n${URL_LIEN}\n\nSi vous n'avez rien demandé, ignorez ce message.\n`);
    expect(mailConnexion("en", URL_LIEN).objet).toBe("Your MotionStudio sign-in link");
  });

  test("HTML : bouton et adresse de secours pointent vers le lien, échappé", () => {
    const { html } = mailConnexion("fr", URL_LIEN);
    const echappe = URL_LIEN.replace(/&/g, "&amp;");
    expect(html).toContain(`href="${echappe}"`);
    expect(html.split(echappe).length - 1).toBeGreaterThanOrEqual(2); // bouton + adresse à copier
    expect(html).not.toContain("&x=1");
    expect(html).toContain("Se connecter");
    expect(html).toContain(`${DUREE_LIEN_MIN} minutes`);
  });

  test("HTML : charte du site, sans image distante, lisible en clair seulement", () => {
    const { html } = mailConnexion("fr", URL_LIEN);
    expect(html).toContain("#f4f3f0"); // papier
    expect(html).toContain("#141414"); // encre
    expect(html).toContain("#ff5b2e"); // accent du bouton
    expect(html).toContain("Big Shoulders");
    expect(html).not.toMatch(/border-radius:\s*[1-9]/);
    expect(html).not.toMatch(/box-shadow|gradient/);
    expect(html).not.toMatch(/<img|<script/i);
    expect(html).toContain('name="color-scheme" content="light"');
    expect(html).toContain('lang="fr"');
  });

  test("HTML en anglais", () => {
    const { html } = mailConnexion("en", URL_LIEN);
    expect(html).toContain('lang="en"');
    expect(html).toContain("Sign in");
    expect(html).toContain(`${DUREE_LIEN_MIN} minutes`);
    expect(html).not.toContain("Se connecter");
  });

  test("une adresse piégée ne sort pas de l'attribut", () => {
    const { html } = mailConnexion("fr", 'https://x.fr/?a="><script>alert(1)</script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  test("langue inconnue : français", () => {
    expect(mailConnexion("de" as "fr", URL_LIEN).objet).toBe("Votre lien de connexion à MotionStudio");
  });
});
