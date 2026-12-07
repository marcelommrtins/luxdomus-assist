// Modo noturno do LD Assist.
// Preferência salva no aparelho: 'system' (segue o celular/computador), 'light' ou 'dark'.
// Este arquivo roda no <head>, antes de pintar a tela, para não piscar branco.
(function () {
  var KEY = 'ld-theme';
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function read() { try { return localStorage.getItem(KEY) || 'system'; } catch (e) { return 'system'; } }
  function resolved(pref) { return pref === 'dark' || (pref === 'system' && media && media.matches) ? 'dark' : 'light'; }
  function apply(pref) {
    var mode = resolved(pref);
    document.documentElement.dataset.theme = mode;
    document.documentElement.dataset.themePref = pref;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#0a1626' : '#ffffff');
    document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
      var label = pref === 'system' ? 'Tema: automático' : mode === 'dark' ? 'Tema: escuro' : 'Tema: claro';
      button.setAttribute('aria-label', label + '. Toque para trocar.');
      button.title = label;
      button.dataset.mode = pref;
    });
  }
  // Ciclo do botão: automático → escuro → claro → automático.
  function next() {
    var order = ['system', 'dark', 'light'];
    var pref = order[(order.indexOf(read()) + 1) % order.length];
    try { localStorage.setItem(KEY, pref); } catch (e) {}
    apply(pref);
  }
  apply(read());
  if (media) {
    var onChange = function () { if (read() === 'system') apply('system'); };
    media.addEventListener ? media.addEventListener('change', onChange) : media.addListener(onChange);
  }
  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-theme-toggle]');
    if (button) { event.preventDefault(); next(); }
  });
  // Botões criados depois (a tela é redesenhada pelo app) recebem o rótulo certo.
  new MutationObserver(function () { apply(read()); }).observe(document.documentElement, { childList: true, subtree: true });
  window.ldTheme = { apply: apply, read: read, next: next };
})();
