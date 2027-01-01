/* The round AC button on Home. A push is saved in this browser at once, so it needs no sign-in and a visitor's push changes nothing for anyone else.
   On the owner's phone, which holds a GitHub key, it is then also saved to ac.json in this website's repository.
   Loaded after data.js and before the calculations: it puts this phone's AC times into the "ac" rows, where they win over a published row with the same start. */
(function () {
  const KEY = 'eg-ac', DAY = 864e5, rows = window.EG_DATA.datasets.ac, published = rows.slice(), $ = (id) => document.getElementById(id);
  const ms = (v) => Date.parse(String(v).slice(0, 19) + 'Z'), stamp = (t) => new Date(t).toISOString().slice(0, 19); /* Ghana is on UTC */
  const isTime = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(v) && isFinite(ms(v));
  const when = (v) => new Date(ms(v)).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/[ap]m$/, (s) => s.toUpperCase());
  const span = (t) => { const m = Math.max(0, Math.floor(t / 6e4)), h = Math.floor(m / 60); return h ? h + ' h ' + m % 60 + ' min' : m + ' min'; };
  /* What this phone saved: [{on, off, gone, at}]; gone marks a deleted time, and at is when it was last changed */
  function read() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return clean(v); } catch (e) { return []; } }
  const clean = (v) => Array.isArray(v) ? v.filter((s) => s && isTime(s.on) && (s.off == null || isTime(s.off))).map((s) => ({ on: s.on, off: s.off || null, ...(s.gone ? { gone: true } : {}), at: Number(s.at) || 0 })) : [];
  /* Two lists as one: for each start, the newest change wins */
  const merge = (a, b) => { const all = new Map(); [...a, ...b].forEach((s) => { const had = all.get(s.on); if (!had || s.at >= had.at) all.set(s.on, s); }); return [...all.values()].sort((x, y) => x.on < y.on ? -1 : 1); };
  function load() {
    const mine = read(), own = new Set(mine.map((s) => s.on));
    rows.splice(0, rows.length, ...published.filter((r) => !own.has(r['AC on'])), ...mine.filter((s) => !s.gone).map((s) => ({ 'AC on': s.on, 'AC off': s.off || null })));
    rows.sort((a, b) => a['AC on'] < b['AC on'] ? -1 : 1);
  }
  /* Saves changes and reads them back, so the button only turns red when the time is really kept */
  function save(changes) {
    const keys = new Set(changes.map((c) => c.on)), next = [...read().filter((s) => !keys.has(s.on)), ...changes.map((c) => ({ ...c, at: Date.now() }))];
    return keep(next);
  }
  function keep(list) {
    const text = JSON.stringify(list);
    try { localStorage.setItem(KEY, text); if (localStorage.getItem(KEY) !== text) throw 0; } catch (e) { load(); return false; }
    load(); return true;
  }

  /* Saving to the repository. The key is sent to api.github.com only, and never shown again once saved. */
  const FILE = 'https://api.github.com/repos/kaakyiresammie/KaakyireECGprepaid/contents/ac.json', BRANCH = 'claude/project-thread-7kbtcv', TOKEN = 'eg-ac-key', SENT = 'eg-ac-sent';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const unsent = () => JSON.stringify(read()) !== (get(SENT) || '[]');
  let sending = null, again = false, trouble = '';
  async function github(method, body) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
    try {
      return await fetch(FILE + (body ? '' : '?ref=' + encodeURIComponent(BRANCH)), { method, cache: 'no-store', signal: stop.signal, keepalive: !!body, headers: { Authorization: 'Bearer ' + get(TOKEN), Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body) });
    } finally { clearTimeout(timer); }
  }
  async function once() {
    const reply = await github('GET');
    if (!reply.ok && reply.status !== 404) throw reply.status;
    const file = reply.ok ? await reply.json() : null, there = file ? clean(JSON.parse(atob(file.content.replace(/\s/g, '')))) : [];
    const all = merge(there, read()), text = '[\n' + all.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n', same = JSON.stringify(all) === JSON.stringify(there);
    /* A new key is tried with a write even when nothing changed, because reading a public file proves nothing. */
    if (!same || get('eg-ac-tried') !== 'yes') {
      const saved = await github('PUT', { message: 'AC times', branch: BRANCH, content: btoa(text), ...(file ? { sha: file.sha } : {}) });
      if (!saved.ok) throw saved.status;
      put('eg-ac-tried', 'yes');
    }
    put(SENT, JSON.stringify(all)); keep(merge(all, read())); /* keeps a push made while this was under way */
  }
  /* One at a time. A change that lands in between is sent straight after. */
  function send() {
    if (!get(TOKEN)) return Promise.resolve();
    if (sending) { again = true; return sending; }
    sending = (async () => {
      for (let tries = 0; ; tries++) {
        again = false;
        try { await once(); trouble = ''; if (!again && !unsent()) break; tries = -1; }
        catch (e) {
          if ((e === 409 || e === 422) && tries < 4) { await new Promise((ok) => setTimeout(ok, 400 * (tries + 1))); continue; } /* the file changed in between: read it again */
          trouble = e === 401 ? 'The key has expired or is wrong. Make a new one.' : e === 403 || e === 404 ? 'The key may not save here. It needs this repository, with Contents set to Read and write.' : 'Not sent yet. It will be tried again by itself.';
          break;
        }
      }
      sending = null; draw();
    })();
    draw(); return sending;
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
    const sent = !get(TOKEN) || !state ? '' : trouble ? '. ' + trouble : sending || unsent() ? ' · saving' : ' · saved';
    const words = text || (last && now - ms(last['AC on']) > DAY ? state + '. Forgot to push it off? Only 24 hours are counted.' : state + sent);
    $('key-state').textContent = !get(TOKEN) ? 'AC times are kept on this phone only. Paste a GitHub key to save them to your tracker too.' : trouble || (sending || unsent() ? 'Saving to your tracker…' : 'Every AC tap is saved to your tracker. The key is on this phone only.');
    $('key-form').hidden = !!get(TOKEN); $('key-drop').hidden = !get(TOKEN);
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
    say(done ? '' : FAILED); if (done) send();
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
    const field = (id, old) => { const v = $(id).value; return !v ? null : old && old.slice(0, 16) === v.slice(0, 16) ? old : v.slice(0, 16) + ':00'; };
    const old = editing, on = field('ac-from', old && old['AC on']), off = field('ac-to', old && old['AC off']), now = Date.now();
    if (!on) return say('Give the time the AC went on.');
    if (ms(on) > now || off && ms(off) > now) return say('That time is still to come. Use Ghana time, up to now.');
    if (off && ms(off) <= ms(on)) return say('The off time must be later than the on time. Check the dates too.');
    /* Times that overlap or touch are one stretch: from the earliest on to the latest off, or still on if any of them is. */
    const others = rows.filter((r) => !(old && r['AC on'] === old['AC on'])), openNow = others.some((r) => !r['AC off']);
    if (!off && !openNow && others.some((r) => ms(r['AC off']) > ms(on))) return say('The AC was pushed off after that. Give the time it went off.');
    let from = on, to = off, joined = [], more;
    const end = (v) => v ? ms(v) : Infinity;
    do {
      more = others.filter((r) => !joined.includes(r) && ms(from) <= end(r['AC off']) && ms(r['AC on']) <= end(to));
      more.forEach((r) => { if (r['AC on'] < from) from = r['AC on']; to = !to || !r['AC off'] ? null : r['AC off'] > to ? r['AC off'] : to; });
      joined = joined.concat(more);
    } while (more.length);
    const replaced = [...joined, ...(old ? [old] : [])].map((r) => r['AC on']).filter((v) => v !== from);
    if (!save([...replaced.map((v) => ({ on: v, off: null, gone: true })), { on: from, off: to }])) return say(FAILED);
    send().then(() => location.reload()); /* every figure that uses AC times is worked out again */
  }
  document.addEventListener('DOMContentLoaded', () => {
    b().addEventListener('click', push);
    $('ac-fix').addEventListener('click', () => { if (!$('ac-edit').hidden) return close(); list(); $('ac-edit').hidden = false; $('ac-fix').setAttribute('aria-expanded', true); });
    $('ac-add').addEventListener('click', () => edit(null)); $('ac-cancel').addEventListener('click', close); $('ac-form').addEventListener('submit', submit);
    $('ac-del').addEventListener('click', () => { if ($('ac-del').textContent === 'Delete') { $('ac-del').textContent = 'Tap again'; return; } if (save([{ on: editing['AC on'], off: null, gone: true }])) send().then(() => location.reload()); else say(FAILED); });
    addEventListener('storage', (e) => { if (e.key === KEY) { load(); draw(); } });
    $('key-form').addEventListener('submit', async (e) => {
      e.preventDefault(); const key = $('key').value.trim(); $('key').value = '';
      if (!/^github_pat_\w{20,}$/.test(key)) { trouble = ''; $('key-note').textContent = 'That is not the right kind of key. It starts with github_pat_.'; return; }
      if (!put(TOKEN, key)) return void ($('key-note').textContent = FAILED);
      put('eg-ac-tried', null); $('key-note').textContent = 'Checking the key…'; await send();
      const no = /key/.test(trouble) ? trouble : ''; if (no) { put(TOKEN, null); trouble = ''; }
      $('key-note').textContent = no || (trouble ? 'The key is kept, but GitHub could not be reached. It will be tried again.' : 'Connected.'); draw();
    });
    $('key-drop').addEventListener('click', () => { put(TOKEN, null); put('eg-ac-tried', null); trouble = ''; $('key-note').textContent = 'Key removed from this phone.'; draw(); });
    const retry = () => { if (!document.hidden && !sending && get(TOKEN) && (unsent() || trouble)) send(); };
    addEventListener('online', retry); document.addEventListener('visibilitychange', retry); setInterval(retry, 60000);
    draw(); setInterval(draw, 1000);
    /* On opening, take in what another phone saved. The figures follow if it changed anything. */
    const was = JSON.stringify(read()); send().then(() => { if (JSON.stringify(read()) !== was && !document.querySelector('#ac-edit:not([hidden])')) draw(); });
  });
})();
