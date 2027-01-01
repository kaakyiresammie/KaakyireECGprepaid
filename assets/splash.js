/* The opening: runs once each time the app or a new tab is opened, not on a reload. A tap or a key skips it. */
(function () {
  const root = document.documentElement;
  try { if (sessionStorage.getItem('opened')) return; sessionStorage.setItem('opened', '1'); } catch (e) { /* private window: shown each time */ }
  root.classList.add('launch');
  let leaving = false;
  function end() { root.classList.remove('launch', 'launched'); window.removeEventListener('keydown', leave); document.querySelector('.splash')?.remove(); }
  function leave() { if (leaving) return; leaving = true; root.classList.add('launched'); setTimeout(end, 700); }
  window.addEventListener('keydown', leave);
  document.addEventListener('DOMContentLoaded', () => {
    const splash = document.querySelector('.splash');
    splash.addEventListener('click', leave);
    splash.addEventListener('animationend', (e) => { if (e.animationName === 'splash-time') leave(); });
  });
  setTimeout(leave, 6000); /* whatever happens, the dashboard opens */
})();
