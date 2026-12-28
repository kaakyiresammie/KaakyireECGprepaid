/* Draws the page. Times in the tracker are Ghana time, which is UTC, so all dates are read and shown as UTC. */
(function () {
  const $ = (id) => document.getElementById(id), rows = (id) => window.dash.data(id), DAY = 864e5;
  const num = window.egNum, at = (v) => { const t = Date.parse(String(v) + 'Z'); return isNaN(t) ? null : t; };
  const f2 = d3.format(',.2f'), f1 = d3.format(',.1f'), f0 = d3.format(',.0f');
  const when = d3.utcFormat('%-d %b, %-I:%M %p'), whenDay = d3.utcFormat('%a %-d %b, %-I:%M %p'), day = d3.utcFormat('%-d %b');
  const dash = (v, f) => v == null ? '–' : f(v);

  /* el('li.small', 'text', child, …): text always goes in as text, never as HTML */
  function el(spec, ...kids) {
    const [tag, ...cls] = spec.split('.'), node = document.createElement(tag);
    if (cls.length) node.className = cls.join(' ');
    node.append(...kids.filter((k) => k != null));
    return node;
  }
  const colour = (node, c) => { node.style.setProperty('--c', c); return node; };

  const readings = rows('readings').map((r) => ({
    t: at(r['Reading date & time']), credit: num(r['Credit of record (GHS)']), total: num(r['TOTAL (kWh)']), days: num(r['Days since previous']),
    kwh: num(r['kWh used since previous']), ghs: num(r['Credit used since previous (GHS)']), added: num(r['Top-ups since previous (GHS)']),
    kwhDay: num(r['kWh per day']), ghsDay: num(r['Credit used per 24h (GHS)']), status: r.Status, source: sourceName(r['Time source'])
  }));
  function sourceName(v) { return /^upload/i.test(v) ? 'Upload' : /filename/i.test(v) ? 'File name' : 'Photo'; }
  const kpi = { ...rows('kpis')[0], ...rows('kpis2')[0] }, live = rows('live')[0], latest = rows('latest')[0], last = readings[readings.length - 1];
  const levels = rows('warnings').map((w) => ({ name: w.Level.split(':')[0], value: num(w['Credit threshold (GHS)']), t: at(w['Est. date reached']), reached: w['Status now'] === 'Reached' }))
    .sort((a, b) => b.value - a.value);
  const amber = levels[0], red = levels[levels.length - 1], zeroAt = at(kpi['Est. next top-up']);
  const topups = rows('purchases').map((p) => ({ t: at(p['Purchase date & time']), paid: num(p['Amount paid (GHS)']), after: num(p['Credit after (GHS)']), units: num(p['Units (kWh)']), ref: p['Receipt ref'], status: p.Status })).reverse();

  /* Live balance */
  const start = live.Credit + live['Top-ups since'], readAt = live['Read at (ms, Ghana time)'], rate = live['Estimate GHS per day'];
  const daysOn = (now) => Math.max(0, now - readAt) / DAY;
  const left = (r, now) => start - r * daysOn(now);
  const set = (id, text) => { $(id).textContent = text; };
  function tick() {
    const now = Date.now(), s = Math.floor(daysOn(now) * 86400), d = Math.floor(s / 86400);
    const balance = rate > 0 ? left(rate, now) : null;
    const margin = live['One-day margin (GHS)'] == null ? null : Math.max(live['Smallest margin (GHS)'], live['One-day margin (GHS)'] * Math.sqrt(daysOn(now)));
    const money = (v) => v == null ? '—' : f2(Math.max(0, v));
    const edge = (sign) => balance == null || margin == null ? null : Math.min(balance + sign * margin, start);
    set('live-now', money(balance)); set('live-margin', money(margin)); set('live-low', money(edge(-1))); set('live-high', money(edge(1)));
    set('live-latest', money(live['Latest GHS per day'] > 0 ? left(live['Latest GHS per day'], now) : null));
    set('live-age', (d ? d + ' d ' : '') + Math.floor(s % 86400 / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min ' + s % 60 + ' s');
    status(balance);
    gauge(balance);
  }
  function status(balance) {
    const now = rows('topup')[0].Status, box = $('status');
    const low = (l) => 'GH₵' + f0(l.value);
    let [cls, pill, text] = ['', 'OK', 'Credit is above your ' + low(amber) + ' warning level.'];
    if (now === 'RED') [cls, pill, text] = ['bad', 'Red', 'Credit is at or below ' + low(red) + '. Top up now.'];
    else if (balance != null && balance <= red.value) [cls, pill, text] = ['bad', 'Red', 'Credit is probably below ' + low(red) + ' by now. Check the meter and top up.'];
    else if (now === 'AMBER') [cls, pill, text] = ['warn', 'Amber', 'Credit is at or below ' + low(amber) + '. Top up soon.'];
    else if (balance != null && balance <= amber.value) [cls, pill, text] = ['warn', 'Amber', 'Credit is probably below ' + low(amber) + ' by now. Top up soon.'];
    else if (now === 'WATCH') [cls, pill, text] = ['warn', 'Watch', 'Credit is close to your ' + low(amber) + ' warning level. Plan a top-up.'];
    if (box.dataset.text === text) return;
    box.dataset.text = text; box.className = 'status ' + cls;
    set('status-pill', pill); set('status-text', text);
  }
  /* How full the meter is, against the credit right after the last top-up, with a mark at each warning level */
  const full = Math.max(start, topups[0] ? topups[0].after : 0);
  $('gauge').append(...levels.map((l) => { const mark = colour(el('u'), l === red ? 'var(--bad)' : 'var(--warn)'); mark.style.left = l.value / full * 100 + '%'; return mark; }));
  function gauge(balance) {
    if (balance == null) return;
    const share = Math.max(0, Math.min(1, balance / full)), days = Math.max(0, balance / rate);
    $('gauge').firstElementChild.style.width = share * 100 + '%';
    $('gauge').setAttribute('aria-label', 'Meter about ' + Math.round(share * 100) + '% full, compared with after the last top-up');
    set('days-left', days < 1 ? 'Under 1 day' : 'About ' + Math.round(days) + (Math.round(days) === 1 ? ' day' : ' days'));
  }
  set('live-rate', dash(rate, f2)); set('live-method', (live.Method || '—').replace(/^./, (c) => c.toLowerCase()));
  const acc = rows('accuracy')[0];
  if (acc) { set('acc-in', acc['Inside range']); set('acc-n', acc.Checks); set('acc-avg', f2(acc['Average miss (GHS)'])); }
  set('last-credit', f2(live.Credit)); set('last-when', last.source + ' time: ' + whenDay(readAt));
  set('last-source', last.source === 'Upload' ? 'The photo was taken at or before this.' : '');
  tick(); setInterval(tick, 1000);

  /* Expected dates */
  const due = (t) => t != null && t < Date.now() ? 'Probably passed · Estimated' : 'Estimated';
  const dateRow = (c, label, t, reached) => colour(el('li', el('i'), el('div', el('span.small', label), el('b', reached ? 'Reached' : dash(t, when)), el('span.small', reached ? 'At the last reading' : due(t)))), c);
  const levelRows = () => levels.map((l) => dateRow(l === red ? 'var(--bad)' : 'var(--warn)', (l === red ? 'Red level, GH₵' : 'Amber level, GH₵') + f0(l.value), l.t, l.reached));
  $('dates').append(...levelRows(), dateRow('var(--muted)', 'Credit runs out', zeroAt));
  const pace = rows('pace')[0];
  $('levels').append(...levelRows(), dateRow('var(--muted)', 'Credit runs out', zeroAt));
  if (pace && pace['Zero date']) $('levels').append(dateRow('var(--muted)', 'Runs out at the latest pace, GH₵' + f2(pace['GHS per day']) + ' per day', at(pace['Zero date'])));

  /* Key figures */
  const figures = [
    ['Top-ups in December', 'GH₵' + f0(num(kpi['December spend (GHS)'])), 'Confirmed, from receipts'],
    ['Credit used per day', 'GH₵' + f2(num(kpi['Credit used per day (GHS)'])), 'Derived, since 5 Dec'],
    ['kWh used per day', f2(num(kpi['Avg daily use (kWh)'])), 'Derived, since 5 Dec'],
    ['Cost per kWh', 'GH₵' + f2(num(kpi['Avg cost per kWh (GHS)'])), 'Derived, average'],
    ['kWh used this month', f0(latest['Month kWh']), latest.Status + ', meter screen'],
    ['Meter total, kWh', f1(num(kpi['TOTAL register (kWh)'])), latest.Status + ', meter screen']
  ];
  $('figures').append(...figures.map(([label, v, tag]) => el('div', el('dt', label), el('dd.v', v), el('dd.tag', tag))));

  /* Bars */
  const bar = (label, value, text, note, share) => { const fill = el('i'); fill.style.width = share * 100 + '%'; return el('div', el('div.row', el('span', label), el('b', text)), el('div.track', fill), note ? el('div.small', note) : null); };
  const [hi, lo] = rows('extremes');
  if (hi) {
    const one = (name, r) => bar(name, r['kWh per day'], f1(r['kWh per day']) + ' kWh', 'GH₵' + f2(r['GHS per day']) + ' per day · ' + r.Period.replace(/ \([^)]*\)$/, '') + ' · ' + r.Status, r['kWh per day'] / hi['kWh per day']);
    const avg = num(kpi['Avg daily use (kWh)']);
    $('extremes').append(one('Highest', hi), bar('Average', avg, f1(avg) + ' kWh', 'GH₵' + f2(num(kpi['Credit used per day (GHS)'])) + ' per day · since 5 Dec · Derived', avg / hi['kWh per day']), one('Lowest', lo));
  }
  const appliances = rows('appliances').map((a) => ({ name: a.Appliance, use: a['Usage pattern'], k: num(a['Est. kWh per day']) })).sort((a, b) => (b.k ?? -1) - (a.k ?? -1));
  const known = appliances.filter((a) => a.k != null);
  $('appliance-bars').append(...known.map((a) => bar(a.name, a.k, f2(a.k) + ' kWh', a.use, a.k / known[0].k)));
  $('appliance-pending').append(...appliances.filter((a) => a.k == null).map((a) => el('li', a.name, el('div.small', a.use || ''))));

  /* Top-ups */
  set('topup-sum', 'GH₵' + f2(num(kpi['December spend (GHS)'])) + ' in December. Confirmed from receipts.');
  $('topup-list').append(...topups.map((p) => el('li', el('div', when(p.t), el('div.small', 'Receipt hash ' + p.ref)), el('b', 'GH₵' + f2(p.paid)))));

  /* Tables */
  const chip = (s) => colour(el('span.chip', s), s === 'Confirmed' ? 'var(--ok)' : 'var(--warn)');
  function table(id, heads, body) {
    $(id).append(el('thead', el('tr', ...heads.map((h) => { const th = el('th', h); th.scope = 'col'; return th; }))), el('tbody', ...body.map((cells) => el('tr', ...cells.map((c) => el('td', c))))));
  }
  const signed = (f) => (v) => (v < 0 ? '−' : '+') + f(Math.abs(v));
  table('readings-table', ['When', 'Credit GH₵', 'kWh / day', 'GH₵ / day', 'kWh used', 'GH₵ used', 'Total kWh', 'Time from', 'Status'],
    readings.slice().reverse().map((r) => [when(r.t), f2(r.credit), dash(r.kwhDay, f1), dash(r.ghsDay, f2), dash(r.kwh, f2), dash(r.ghs, f2), f2(r.total), r.source, chip(r.status)]));
  table('checks-table', ['When', 'Miss GH₵', 'Estimate GH₵', 'Actual GH₵', 'Miss %', 'Days between'],
    rows('checks').slice().reverse().map((c) => [when(at(c.Reading)), signed(f2)(c['Miss (GHS)']), f2(c['Estimated credit (GHS)']), f2(c['Actual credit (GHS)']), dash(c['Miss (% of actual credit)'], signed(f1)), f1(c['Days since previous'])]));
  table('methods-table', ['Method', 'All checks', 'Latest 8', 'GH₵ / day now'],
    rows('methods').map((m) => [m['In use'] ? el('span', m.Method + ' ', colour(el('span.chip', 'In use'), 'var(--ok)')) : m.Method, dash(m['Average miss, all (GHS)'], f2), dash(m['Average miss, latest 8 (GHS)'], f2), f2(m['GHS per day now'])]));
  table('purchases-table', ['When', 'Paid GH₵', 'Credit after', 'Units kWh', 'Status', 'Receipt hash'],
    topups.map((p) => [when(p.t), f2(p.paid), f2(p.after), dash(p.units, f1), chip(p.status), p.ref]));

  /* Charts */
  function frame(id, x0, x1, top, label) {
    const box = $(id); box.replaceChildren();
    const W = box.clientWidth, H = box.clientHeight, m = { t: 12, r: 8, b: 26, l: 34 };
    const x = d3.scaleUtc([x0, x1], [m.l, W - m.r]), y = d3.scaleLinear([0, top], [H - m.b, m.t]).nice(4);
    const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', label);
    svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(4)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8));
    const every = Math.max(1, Math.ceil((x1 - x0) / DAY / Math.max(2, Math.floor((W - m.l) / 62))));
    const first = d3.utcDay.ceil(x0), days = d3.utcDay.range(first, x1).filter((d, i) => i % every === 0 && x(d) > m.l + 12 && x(d) < W - 20);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(days).tickFormat(day).tickSize(0).tickPadding(9));
    svg.append('line').attr('class', 'base').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0));
    return { box, svg, x, y, W, H, m };
  }
  /* One tooltip per chart: the point nearest to the pointer, by time */
  function hover({ box, svg, W, H, m }, points, mark) {
    const tip = box.appendChild(el('div.tip')); tip.hidden = true;
    const hide = () => { tip.hidden = true; mark(null); };
    svg.append('rect').attr('x', m.l).attr('width', W - m.l - m.r).attr('height', H).attr('fill', 'transparent').style('touch-action', 'pan-y')
      .on('pointerdown pointermove', (ev) => {
        const [px] = d3.pointer(ev), p = points[d3.leastIndex(points, (q) => px >= q.x0 && px <= q.x1 ? -1 : Math.abs(px - q.x))];
        tip.replaceChildren(el('b', p.head), p.text); tip.hidden = false; mark(p);
        tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, p.x - tip.offsetWidth / 2)) + 'px';
        tip.style.top = Math.max(-8, p.y - tip.offsetHeight - 14) + 'px';
      }).on('pointerleave', hide);
  }

  function creditChart(id, ahead) {
    const now = Date.now(), end = ahead && zeroAt > last.t ? zeroAt + DAY : last.t + DAY / 4;
    const c = frame(id, readings[0].t - DAY / 4, end, d3.max(readings, (r) => r.credit), 'Line chart of credit in cedis at each reading' + (ahead ? ', with the estimated run-down to zero' : '')), { svg, x, y, W, m } = c;
    const line = d3.line((p) => x(p.t), (p) => y(p.v)), pts = readings.map((r) => ({ t: r.t, v: r.credit }));
    /* A top-up is an upright step at its own time, not a slope between two readings */
    const path = [];
    readings.forEach((r, i) => {
      if (r.added > 0) { const p = topups.find((q) => q.t <= r.t && q.t > readings[i - 1].t); if (p) path.push({ t: p.t, v: p.after - p.paid }, { t: p.t, v: p.after }); }
      path.push({ t: r.t, v: r.credit });
    });
    levels.forEach((l) => {
      const colourOf = l === red ? 'var(--bad)' : 'var(--warn)';
      svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(l.value)).attr('y2', y(l.value)).style('stroke', colourOf).attr('stroke-width', 1.5);
    });
    svg.append('path').attr('d', d3.area((p) => x(p.t), y(0), (p) => y(p.v))(path)).style('fill', 'var(--blue)').attr('opacity', .1);
    svg.append('path').attr('d', line(path)).attr('fill', 'none').style('stroke', 'var(--blue)').attr('stroke-width', 2.5).attr('stroke-linejoin', 'round');
    if (ahead && zeroAt > last.t) {
      svg.append('path').attr('d', line([{ t: last.t, v: last.credit }, { t: zeroAt, v: 0 }])).attr('fill', 'none').style('stroke', 'var(--blue)').attr('stroke-width', 2.5).attr('stroke-dasharray', '2 6').attr('stroke-linecap', 'round');
      const v = left(rate, now);
      if (v > 0) svg.append('circle').attr('cx', x(now)).attr('cy', y(v)).attr('r', 7).style('fill', 'var(--blue)').style('stroke', 'var(--card)').attr('stroke-width', 3);
    }
    const dots = svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (p) => x(p.t)).attr('cy', (p) => y(p.v)).attr('r', ahead ? 0 : 4).style('fill', 'var(--blue)').style('stroke', 'var(--card)').attr('stroke-width', 2);
    const points = pts.map((p) => ({ x: x(p.t), y: y(p.v), t: p.t, head: 'GH₵' + f2(p.v), text: when(p.t) }));
    if (ahead) d3.utcDay.range(d3.utcDay.ceil(last.t), zeroAt).forEach((d) => { const v = last.credit * (zeroAt - d) / (zeroAt - last.t); points.push({ x: x(d), y: y(v), t: +d, head: 'About GH₵' + f0(v), text: day(d) + ', estimated' }); });
    const ring = svg.append('circle').attr('r', 6).style('fill', 'var(--card)').style('stroke', 'var(--blue)').attr('stroke-width', 3).style('display', 'none');
    hover(c, points, (p) => { ring.style('display', p ? null : 'none'); if (p) ring.attr('cx', p.x).attr('cy', p.y); });
    dots.raise();
  }

  function useChart(id, field, unit, fill) {
    const list = readings.map((r, i) => ({ ...r, from: i ? readings[i - 1].t : null })).filter((r) => r.days >= 0.25 && r[field] != null);
    const c = frame(id, list[0].from, last.t, d3.max(list, (r) => r[field]), 'Bar chart of ' + unit + ' per day between readings'), { svg, x, y } = c;
    const shape = (r) => { const a = x(r.from) + 1, w = Math.max(2, x(r.t) - a - 1), t = y(r[field]), k = Math.min(4, w / 2, y(0) - t); return `M${a},${y(0)}V${t + k}q0,${-k} ${k},${-k}h${w - 2 * k}q${k},0 ${k},${k}V${y(0)}z`; };
    const bars = svg.append('g').selectAll('path').data(list).join('path').attr('d', shape).style('fill', fill);
    const top = d3.greatest(list, (r) => r[field]);
    const text = (v) => unit === 'kWh' ? f1(v) + ' kWh' : 'GH₵' + f2(v);
    const points = list.map((r) => ({ r, x0: x(r.from), x1: x(r.t), x: (x(r.from) + x(r.t)) / 2, y: y(r[field]), head: text(r[field]) + ' per day', text: when(r.from) + ' to ' + when(r.t) }));
    hover(c, points, (p) => bars.attr('opacity', (r) => !p || p.r === r ? 1 : .4));
    const mid = (x(top.from) + x(top.t)) / 2;
    svg.append('text').attr('x', mid).attr('y', y(top[field]) - 5).attr('text-anchor', mid > c.W - 60 ? 'end' : 'middle').style('font-weight', 600).style('fill', 'var(--ink)').style('pointer-events', 'none').text(text(top[field]));
  }

  const charts = {
    'runway-chart': (id) => creditChart(id, true), 'credit-chart': (id) => creditChart(id, false),
    'kwh-chart': (id) => useChart(id, 'kwhDay', 'kWh', 'var(--blue)'), 'ghs-chart': (id) => useChart(id, 'ghsDay', 'GH₵', 'var(--teal)')
  };
  const widths = {};
  const sizes = new ResizeObserver((all) => all.forEach(({ target }) => { const w = target.clientWidth; if (w && w !== widths[target.id]) { widths[target.id] = w; charts[target.id](target.id); } }));
  Object.keys(charts).forEach((id) => sizes.observe($(id)));

  /* Sections: the address decides which one shows, so links and the back button work */
  const views = [...document.querySelectorAll('[data-view]')];
  function route(scroll) {
    const name = location.hash.slice(1), view = views.find((v) => v.dataset.view === name) || views[0];
    views.forEach((v) => { v.hidden = v !== view; });
    document.querySelectorAll('nav a').forEach((a) => { if (a.hash === '#' + view.dataset.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (scroll) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => route(true));
  route(false);
})();
