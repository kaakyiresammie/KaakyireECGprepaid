/* Dark unless the reader has chosen light. The choice is remembered on this device. */
(function () {
  const root = document.documentElement;
  let theme = 'dark';
  try { if (localStorage.getItem('theme') === 'light') theme = 'light'; } catch (e) { /* private window */ }
  function apply() {
    root.dataset.theme = theme;
    const button = document.getElementById('theme');
    if (button) button.setAttribute('aria-label', 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme');
  }
  apply();
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme').addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme', theme); } catch (e) { /* private window: the choice lasts until the page closes */ }
      apply();
    });
  });
})();
