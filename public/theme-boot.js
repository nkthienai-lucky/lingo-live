/* Applies the saved theme before the app first renders (UX-DS-10). Loaded with `defer` (never parser-blocking: blocking it cost ~1.2s LCP). Static file: CSP script-src 'self'.
   App.tsx mirrors the user's choice into localStorage 'lingo.theme.v1'; 'system' or unset keeps the OS preference. */
(function () {
  try {
    var theme = localStorage.getItem('lingo.theme.v1');
    if (theme !== 'dark' && theme !== 'light') return;
    document.documentElement.setAttribute('data-theme', theme);
    var color = theme === 'light' ? '#f6f7fa' : '#090b10';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].content = color;
  } catch (e) {
    /* storage blocked: fall back to the OS preference */
  }
})();
