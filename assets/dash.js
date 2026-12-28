/* Small stand-in for the Claude dashboard runtime, so the page works in any browser.
   Rows come from data.js; nothing is fetched and nothing is sent anywhere. */
(function () {
  const rows = window.EG_DATA.datasets, calcs = {}, cache = {}, draws = [], listeners = [];
  const failed = (id, e) => { console.error(id, e); return { status: 'error', data: null, message: String(e) }; };

  function data(id) {
    if (cache[id]) return cache[id];
    if (rows[id]) return (cache[id] = { status: 'ok', data: rows[id] });
    const c = calcs[id];
    if (!c) return { status: 'missing', data: [] };
    const inputs = c.inputs.map(data);
    if (inputs.some((d) => d.status !== 'ok')) return (cache[id] = { status: 'error', data: null, message: 'An input is missing.' });
    try { return (cache[id] = { status: 'ok', data: c.fn(...inputs.map((d) => d.data)) }); }
    catch (e) { return (cache[id] = failed(id, e)); }
  }

  function paint(d) {
    try {
      if (typeof d.how === 'function') { d.how(d.el); return; }
      if (!d.made) d.made = d.how.mount(d.el);
      d.how.update(d.el, d.made);
    } catch (e) { console.error(d.name, e); }
  }

  window.dash = {
    data,
    colors: ['var(--eg-series-1)', 'var(--eg-series-2)', 'var(--eg-series-3)'],
    loader() {},
    calc(id, spec) { calcs[id] = spec; },
    draw(name, how) { document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => draws.push({ name, how, el })); },
    onData(fn) { listeners.push(fn); },
    setLink(name) { history.replaceState(null, '', '#' + name); }
  };

  /* Draw once every script has run, then redraw a chart when its width changes (a tab opening, a phone turning). */
  document.addEventListener('DOMContentLoaded', () => {
    listeners.forEach((fn) => fn());
    draws.forEach(paint);
    if (!window.ResizeObserver) return;
    const seen = new ResizeObserver((entries) => entries.forEach(({ target }) => {
      const d = draws.find((q) => q.el === target), w = target.clientWidth;
      if (w && w !== d.width) { d.width = w; paint(d); }
    }));
    draws.filter((d) => d.el.classList.contains('eg-chart')).forEach((d) => { d.width = d.el.clientWidth; seen.observe(d.el); });
  });
})();
