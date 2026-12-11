/* Pre-paint theme (UX-DS-10). Static file (CSP script-src 'self'), loaded with `defer`: parser-blocking cost ~1.2s LCP.
   Reads the mirror App.tsx writes to localStorage 'lingo.theme.v1'. Nothing stored keeps the light default;
   'system' lets the dark-OS media query in tokens.css decide. */
(function () {
  try {
    var theme = localStorage.getItem('lingo.theme.v1');
    if (theme !== 'dark' && theme !== 'light' && theme !== 'system') return;
    document.documentElement.setAttribute('data-theme', theme);
    var dark =
      theme === 'dark' ||
      (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].content = dark ? '#090b10' : '#f6f7fa';
  } catch (e) {
    /* storage blocked: keep the light default */
  }
})();
