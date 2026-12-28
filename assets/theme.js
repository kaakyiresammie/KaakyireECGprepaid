/* Light or dark: follows the device until the reader presses the switch, then remembers the choice.
   Going back to what the device uses clears the choice, so the page follows the device again. */
(function () {
  const root = document.documentElement, device = matchMedia('(prefers-color-scheme: dark)');
  const deviceTheme = () => device.matches ? 'dark' : 'light';
  const read = () => { try { return localStorage.getItem('theme'); } catch (e) { return null; } };
  let choice = read();
  function apply() {
    root.dataset.theme = choice === 'dark' || choice === 'light' ? choice : deviceTheme();
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = root.dataset.theme === 'dark' ? '#0c1319' : '#0f4c81';
    const button = document.getElementById('theme');
    if (button) button.setAttribute('aria-label', 'Switch to ' + (root.dataset.theme === 'dark' ? 'light' : 'dark') + ' theme');
  }
  apply();
  device.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme').addEventListener('click', () => {
      choice = root.dataset.theme === 'dark' ? 'light' : 'dark';
      if (choice === deviceTheme()) choice = null;
      try { if (choice) localStorage.setItem('theme', choice); else localStorage.removeItem('theme'); } catch (e) { /* private window: the choice lasts until the page closes */ }
      apply();
    });
  });
})();
