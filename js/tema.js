/* ==========================================================
   TEMA - chiaro, scuro o automatico
   ----------------------------------------------------------
   Viene caricato PRIMA di tutto il resto (nell'<head>), così
   la pagina nasce già del colore giusto, senza lampi bianchi.
   La scelta è salvata in localStorage: vale solo per questo
   dispositivo e non finisce nel backup.
   ========================================================== */
(() => {
  const sistemaScuro = window.matchMedia('(prefers-color-scheme: dark)');

  function leggi() {
    try { return localStorage.getItem('tema') || 'auto'; } catch { return 'auto'; }
  }

  function applica() {
    const scelta = leggi();
    const scuro = scelta === 'scuro' || (scelta === 'auto' && sistemaScuro.matches);
    document.documentElement.dataset.tema = scuro ? 'scuro' : 'chiaro';
    // Colore della barra di stato del telefono: uguale allo sfondo
    document.querySelector('meta[name="theme-color"]').content = scuro ? '#0b1412' : '#eef2f0';
  }

  sistemaScuro.addEventListener('change', applica);
  applica();

  window.tema = {
    leggi,
    imposta(scelta) {
      try { localStorage.setItem('tema', scelta); } catch { /* navigazione privata */ }
      applica();
    },
  };
})();
