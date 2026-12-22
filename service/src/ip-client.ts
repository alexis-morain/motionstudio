// Adresse IP du client pour les limites de débit. Directement : `cf-connecting-ip`, posé par Cloudflare. Derrière le
// relais du studio web (Worker d'un autre compte, lot W9), toutes les requêtes arrivent de lui : il passe l'adresse du
// visiteur dans `x-ms-ip-client`, crue seulement avec `x-ms-relais` égal au secret RELAIS_JETON partagé. Sans ce
// secret côté service, l'en-tête est ignoré (un client direct ne choisit pas son IP).
import type { Env } from "./config";

function egaux(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function ipDuClient(env: Env, req: Request): string {
  const jeton = env.RELAIS_JETON;
  const relais = req.headers.get("x-ms-relais");
  const ip = req.headers.get("x-ms-ip-client")?.trim();
  if (jeton && relais && ip && egaux(relais, jeton) && /^[0-9a-fA-F:.]{3,45}$/.test(ip)) return ip;
  return req.headers.get("cf-connecting-ip") ?? "";
}
