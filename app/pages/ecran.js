// Page cachée de l'enregistrement de l'écran sous Windows (lot 0.6) : getDisplayMedia (l'écran principal est donné par
// le processus principal, sans fenêtre de choix), MediaRecorder en WebM, puis les octets repartent par le preload.
(async () => {
  const secondes = Number(new URLSearchParams(location.search).get("secondes")) || 10;
  try {
    const flux = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    const enregistreur = new MediaRecorder(flux, { mimeType: type, videoBitsPerSecond: 8_000_000 });
    const morceaux = [];
    enregistreur.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
    enregistreur.onstart = () => window.msEcran.demarre();
    enregistreur.onstop = async () => {
      flux.getTracks().forEach((p) => p.stop());
      window.msEcran.termine(new Uint8Array(await new Blob(morceaux, { type: "video/webm" }).arrayBuffer()));
    };
    enregistreur.start(1000);
    setTimeout(() => enregistreur.stop(), secondes * 1000);
  } catch (e) {
    window.msEcran.termine({ erreur: `enregistrement de l'écran impossible : ${e && e.message ? e.message : e}` });
  }
})();
