// Options d'une liste de voix off, communes à la création d'un film et aux réglages. Valeur : « moteur:voix ».
import type { Voix } from "./api";
import { tx } from "./i18n";

export function OptionsVoix({ voix }: { voix: Voix | null }) {
  const t = tx();
  const francaises = voix?.mac.filter((v) => v.langue === "fr_FR") ?? [], autres = voix?.mac.filter((v) => v.langue !== "fr_FR") ?? [];
  return (
    <>
      {francaises.length ? <optgroup label={t.nouveau.voixMacFr}>{francaises.map((v) => <option key={v.nom} value={`mac:${v.nom}`} translate="no">{v.nom}</option>)}</optgroup> : null}
      {voix?.elevenlabs.length ? <optgroup label="ElevenLabs">{voix.elevenlabs.map((v) => <option key={v.id} value={`elevenlabs:${v.id}`} translate="no">{v.nom}</option>)}</optgroup> : null}
      {autres.length ? <optgroup label={t.nouveau.autresLangues}>{autres.map((v) => <option key={`${v.nom}${v.langue}`} value={`mac:${v.nom}`} translate="no">{v.nom} ({v.langue})</option>)}</optgroup> : null}
      {voix?.gratuite ? <option value="gratuite:defaut">{t.audio.voixGratuite(true)}</option> : null}
    </>
  );
}
