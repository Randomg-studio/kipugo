// KipuGo · aviso de cookies de la primera visita (misma clave en todo FlexGo: solo recuerda que se vio).
(() => {
  const aviso = document.getElementById('aviso-cookies'), ok = document.getElementById('cookies-ok');
  if (!aviso || !ok) return;
  let visto = false;
  try { visto = localStorage.getItem('flexgo-aviso-cookies') === 'v2'; } catch { /* sin almacenamiento */ }
  if (visto) return;
  aviso.classList.remove('oculto');
  ok.addEventListener('click', () => {
    try { localStorage.setItem('flexgo-aviso-cookies', 'v2'); } catch { /* solo se oculta */ }
    aviso.classList.add('oculto');
  });
})();
