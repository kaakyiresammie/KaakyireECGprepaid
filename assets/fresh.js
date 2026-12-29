/* Keeps an open copy current. An app left open on a phone keeps its old page, so when it is
   shown again, and once a minute while in view, ask whether the website has a newer version. */
(function () {
  const version = (html) => (html.match(/data\.js\?v=(\w+)/) || [])[1];
  const mine = version(document.documentElement.outerHTML);
  let last = 0, busy = false;
  async function check(force) {
    if (busy || document.hidden || (!force && Date.now() - last < 55000)) return;
    busy = true; last = Date.now();
    try {
      const reply = await fetch(location.pathname + '?t=' + last, { cache: 'no-store' });
      const latest = reply.ok && version(await reply.text());
      const working = document.documentElement.classList.contains('paper') || /^(INPUT|SELECT)$/.test(document.activeElement?.tagName);
      if (latest && mine && latest !== mine && !working && sessionStorage.getItem('tried') !== latest) {
        sessionStorage.setItem('tried', latest); /* one reload for each version, never a loop */
        location.reload();
      }
    } catch (e) { /* offline: try again later */ }
    busy = false;
  }
  document.addEventListener('visibilitychange', () => check(true));
  window.addEventListener('pageshow', (e) => { if (e.persisted) check(true); });
  window.addEventListener('online', () => check(true));
  setInterval(check, 60000);
  check(true);
})();
