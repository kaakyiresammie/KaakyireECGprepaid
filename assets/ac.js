/* The round AC button on Home. A push is saved in this browser only, so it needs no sign-in and a visitor's push changes nothing for anyone else.
   Loaded after data.js and before the calculations: it puts this phone's AC times into the "ac" rows, where they win over a published row with the same start. */
(function () {
  const KEY = 'eg-ac', DAY = 864e5, rows = window.EG_DATA.datasets.ac, published = rows.slice(), $ = (id) => document.getElementById(id);
  const ms = (v) => Date.parse(String(v).slice(0, 19) + 'Z'), stamp = (t) => new Date(t).toISOString().slice(0, 19); /* Ghana is on UTC */
  const isTime = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(v) && isFinite(ms(v));
  const when = (v) => new Date(ms(v)).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/[ap]m$/, (s) => s.toUpperCase());
  const span = (t) => { const m = Math.max(0, Math.floor(t / 6e4)), h = Math.floor(m / 60); return h ? h + ' h ' + m % 60 + ' min' : m + ' min'; };
  /* What this phone saved: [{on, off, gone}]; gone marks a deleted time */
  function read() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((s) => s && isTime(s.on) && (s.off == null || isTime(s.off))) : []; } catch (e) { return []; } }
  function load() {
    const mine = read(), own = new Set(mine.map((s) => s.on));
    rows.splice(0, rows.length, ...published.filter((r) => !own.has(r['AC on'])), ...mine.filter((s) => !s.gone).map((s) => ({ 'AC on': s.on, 'AC off': s.off || null })));
    rows.sort((a, b) => a['AC on'] < b['AC on'] ? -1 : 1);
  }
  /* Saves changes and reads them back, so the button only turns red when the time is really kept */
  function save(changes) {
    const keys = new Set(changes.map((c) => c.on)), next = [...read().filter((s) => !keys.has(s.on)), ...changes], text = JSON.stringify(next);
    try { localStorage.setItem(KEY, text); if (localStorage.getItem(KEY) !== text) throw 0; } catch (e) { load(); return false; }
    load(); return true;
  }
  const running = () => rows.filter((r) => !r['AC off']), lastOff = () => rows.reduce((a, r) => r['AC off'] && (!a || r['AC off'] > a['AC off']) ? r : a, null);
  load();

  const FAILED = 'Not saved. This browser does not let the website keep data, for example in a private window.';
  let lastPush = -1e9, text = '', editing = null;
  function say(t) { text = t || ''; draw(); }
  function draw() {
    const on = running(), now = Date.now(), last = on[on.length - 1], off = lastOff(), b = $('ac'), line = $('ac-line');
    b.setAttribute('aria-pressed', !!last);
    const state = last ? 'AC on since ' + when(last['AC on']) + ' · ' + span(now - ms(last['AC on'])) : off ? 'AC off since ' + when(off['AC off']) : '';
    const words = text || (last && now - ms(last['AC on']) > DAY ? state + '. Forgot to push it off? Only 24 hours are counted.' : state);
    line.hidden = !words && $('ac-edit').hidden; if ($('ac-text').textContent !== words) $('ac-text').textContent = words;
  }
  function push() {
    const t = performance.now(); if (t - lastPush < 2000) return; /* a double tap counts once */
    lastPush = t;
    const was = b().getAttribute('aria-pressed') === 'true'; load();
    const at = stamp(Date.now()), on = running(), off = lastOff();
    if (was !== on.length > 0) return say(on.length ? 'The AC was already on.' : 'The AC was already off.');
    let done;
    if (on.length) done = save(on.map((r) => ms(at) - ms(r['AC on']) < 6e4 ? { on: r['AC on'], off: null, gone: true } : { on: r['AC on'], off: at })); /* under a minute was a mistake */
    else if (off && ms(off['AC off']) > ms(at)) return say('The last AC time ends later than now. Fix that time first.');
    else if (off && ms(at) - ms(off['AC off']) < 6e4) done = save([{ on: off['AC on'], off: null }]); /* pushed off by mistake: the same time goes on */
    else done = save([{ on: at, off: null }]);
    say(done ? '' : FAILED);
  }
  const b = () => $('ac');
  function list() {
    $('ac-list').replaceChildren(...rows.slice(-5).reverse().map((r) => {
      const x = document.createElement('button'); x.type = 'button'; x.textContent = when(r['AC on']) + ' to ' + (r['AC off'] ? when(r['AC off']) + ' · ' + span(ms(r['AC off']) - ms(r['AC on'])) : 'now'); x.onclick = () => edit(r); return x; }));
  }
  function edit(r) {
    editing = r; $('ac-form').hidden = false; $('ac-from').value = r ? r['AC on'].slice(0, 16) : ''; $('ac-to').value = r && r['AC off'] ? r['AC off'].slice(0, 16) : '';
    $('ac-del').hidden = !r; $('ac-del').textContent = 'Delete'; say('');
  }
  function close() { $('ac-edit').hidden = true; $('ac-form').hidden = true; editing = null; $('ac-fix').setAttribute('aria-expanded', false); draw(); }
  function submit(e) {
    e.preventDefault(); load();
    const get = (id, old) => { const v = $(id).value; return !v ? null : old && old.slice(0, 16) === v.slice(0, 16) ? old : v.slice(0, 16) + ':00'; };
    const old = editing, on = get('ac-from', old && old['AC on']), off = get('ac-to', old && old['AC off']), now = Date.now();
    if (!on) return say('Give the time the AC went on.');
    if (ms(on) > now || off && ms(off) > now) return say('That time is still to come. Use Ghana time, up to now.');
    if (off && ms(off) <= ms(on)) return say('The off time must be later than the on time. Check the dates too.');
    const end = off ? ms(off) : Infinity, hit = rows.find((r) => !(old && r['AC on'] === old['AC on']) && ms(on) < (r['AC off'] ? ms(r['AC off']) : Infinity) && ms(r['AC on']) < end);
    if (hit) return say('This overlaps the AC time that starts ' + when(hit['AC on']) + '. ' + (off ? 'Change that one instead.' : 'Give the time the AC went off.'));
    if (!save([...(old && old['AC on'] !== on ? [{ on: old['AC on'], off: null, gone: true }] : []), { on, off }])) return say(FAILED);
    location.reload(); /* every figure that uses AC times is worked out again */
  }
  document.addEventListener('DOMContentLoaded', () => {
    b().addEventListener('click', push);
    $('ac-fix').addEventListener('click', () => { if (!$('ac-edit').hidden) return close(); list(); $('ac-edit').hidden = false; $('ac-fix').setAttribute('aria-expanded', true); });
    $('ac-add').addEventListener('click', () => edit(null)); $('ac-cancel').addEventListener('click', close); $('ac-form').addEventListener('submit', submit);
    $('ac-del').addEventListener('click', () => { if ($('ac-del').textContent === 'Delete') { $('ac-del').textContent = 'Tap again'; return; } if (save([{ on: editing['AC on'], off: null, gone: true }])) location.reload(); else say(FAILED); });
    addEventListener('storage', (e) => { if (e.key === KEY) { load(); draw(); } });
    draw(); setInterval(draw, 1000);
  });
})();
