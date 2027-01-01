/* Draws the page. Times in the tracker are Ghana time, which is UTC, so all dates are read and shown as UTC. */
(function () {
  const $ = (id) => document.getElementById(id), rows = (id) => window.dash.data(id), DAY = 864e5;
  const num = window.egNum, at = (v) => { const t = Date.parse(String(v) + 'Z'); return isNaN(t) ? null : t; };
  const f2 = d3.format(',.2f'), f1 = d3.format(',.1f'), f0 = d3.format(',.0f');
  const when = d3.utcFormat('%-d %b, %-I:%M %p'), day = d3.utcFormat('%-d %b');
  const clockTime = d3.utcFormat('%-I:%M:%S %p');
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
    kwh: num(r['kWh used since previous']), ghs: num(r['Credit used since previous (GHS)']), added: num(r['Top-ups since previous (GHS)']), month: num(r['MONTHLY (kWh)']),
    kwhDay: num(r['kWh per day']), ghsDay: num(r['Credit used per 24h (GHS)']), status: r.Status, source: sourceName(r['Time source'])
  }));
  /* The MONTHLY register can keep showing last month's figure after midnight on the 1st. Until it drops below that figure it has not restarted, so it says nothing about the new month. */
  let carried = null, restarted = true;
  readings.forEach((r, i) => {
    if (i && +d3.utcMonth.floor(r.t) !== +d3.utcMonth.floor(readings[i - 1].t)) { carried = readings[i - 1].month ?? carried; restarted = false; }
    const shown = r.month; if (!restarted && shown != null && shown < carried) restarted = true;
    r.monthOwn = restarted ? shown : null;
    /* The monthly service charge is taken once, when MONTHLY restarts. It is money spent, but not use, so it is left out of every pace for 24 hours. */
    r.fee = i && shown != null && shown < readings[i - 1].month ? window.egService : 0;
    if (r.fee && r.ghsDay != null) r.ghsDay -= r.fee / r.days;
  });
  function sourceName(v) { return /^upload/i.test(v) ? 'Upload' : /filename/i.test(v) ? 'File name' : 'Photo'; }
  const kpi = { ...rows('kpis')[0], ...rows('kpis2')[0] }, live = rows('live')[0], latest = rows('latest')[0], last = readings[readings.length - 1];
  const levels = rows('warnings').map((w) => ({ name: w.Level.replace(/^Amber/, 'Orange'), value: num(w['Credit threshold (GHS)']), t: at(w['Est. date reached']), reached: w['Status now'] === 'Reached' }))
    .sort((a, b) => b.value - a.value);
  const amber = levels[0], red = levels[levels.length - 1];
  const topups = rows('purchases').map((p) => ({ t: at(p['Purchase date & time']), paid: num(p['Amount paid (GHS)']), after: num(p['Credit after (GHS)']), units: num(p['Units (kWh)']), ref: p['Receipt ref'], status: p.Status })).reverse();

  /* Live balance */
  const start = live.Credit + live['Top-ups since'], readAt = live['Read at (ms, Ghana time)'], rate = live['Estimate GHS per day'];
  const daysOn = (now) => Math.max(0, now - readAt) / DAY;
  const left = (r, now) => start - r * daysOn(now), estimate = (now) => start - window.egGone(live, now), reaches = (v, added = 0) => window.egWhen(live, start + added - v);
  const set = (id, text) => { $(id).textContent = text; };
  function tick() {
    const now = Date.now(), s = Math.floor(daysOn(now) * 86400), d = Math.floor(s / 86400);
    const balance = rate > 0 ? estimate(now) : null;
    const margin = live['One-day margin (GHS)'] == null ? null : Math.max(live['Smallest margin (GHS)'], live['One-day margin (GHS)'] * Math.sqrt(daysOn(now)));
    const money = (v) => v == null ? '—' : f2(Math.max(0, v));
    const edge = (sign) => balance == null || margin == null ? null : Math.min(balance + sign * margin, start);
    set('live-now', money(balance)); set('peek-now', money(balance)); set('live-margin', money(margin)); set('live-low', money(edge(-1))); set('live-high', money(edge(1)));
    set('live-latest', money(live['Latest GHS per day'] > 0 ? left(live['Latest GHS per day'], now) : null));
    clock([[d, 'd'], [Math.floor(s % 86400 / 3600), d ? 'h' : 'hr'], [Math.floor(s % 3600 / 60), d ? 'm' : 'min'], [s % 60, d ? 's' : 'sec']]);
    paint($('last-tile'), live.Credit); paint($('live-tile'), balance);
    forecast(balance);
    set('now-time', clockTime(now));
    status(balance); acState(now);
  }
  /* What the record says the AC is doing. A tap is saved on the private page and gets here when the website is next updated. */
  function acState(now) {
    const last = live['AC times'].reduce((a, s) => !a || s['AC on'] > a['AC on'] ? s : a, null), on = last && !last['AC off'], t = last && at(last['AC off'] || last['AC on']);
    const min = on ? Math.max(0, Math.floor((now - t) / 6e4)) : 0, long = min > 1440;
    $('ac').classList.toggle('on', !!on);
    const text = on ? 'AC on for ' + (min >= 60 ? Math.floor(min / 60) + ' h ' : '') + min % 60 + ' min' : last ? 'AC off' : 'Air conditioner', note = on ? 'Since ' + when(t) + (long ? '. Forgot to record AC off? Correct the time.' : ' · updates hourly') : (last ? 'Since ' + when(t) : 'No time recorded yet') + ' · updates hourly';
    if ($('ac-state').textContent !== text) set('ac-state', text);
    if ($('ac-note').textContent !== note) set('ac-note', note);
  }
  function clock(parts) {
    const box = $('clock');
    if (!box.children.length) box.append(...parts.map(([, unit]) => el('span', el('b'), unit)));
    parts.forEach(([v, unit], i) => { box.children[i].firstChild.textContent = String(v).padStart(i ? 2 : 1, '0'); box.children[i].lastChild.textContent = unit; });
    box.children[0].hidden = !parts[0][0];
  }
  /* Forecast cards: days left, run-out date, then the date of each warning level */
  const goneAt = reaches(0), zeroAt = goneAt;
  levels.forEach((l) => { if (!l.reached) l.t = reaches(l.value) ?? l.t; });
  const tile = (page, label, v, unit, tag, c) => { const t = el('a.tile', el('span.k', label), el('span.v', v, unit ? el('small', unit) : null), tag ? el('span', tag) : null); t.href = '#' + page; return colour(t, c); };
  const daysLeft = document.createTextNode('—'), daysUnit = document.createTextNode(' days'), levelDates = levels.map(() => document.createTextNode('—'));
  function forecast(balance) {
    if (balance == null) return;
    const days = Math.round(Math.max(0, (goneAt - Date.now()) / DAY)); daysLeft.data = days; daysUnit.data = days === 1 ? ' day' : ' days';
    levels.forEach((l, i) => { levelDates[i].data = l.reached ? 'Now' : balance <= l.value ? 'Likely now' : dash(l.t, day); });
  }
  /* Four levels of credit, each with its own colour: over 50, then 50, 40 and 20 or less. The last two are the warning levels in the tracker. */
  const GETTING_LOW = 50;
  const levelOf = (v) => v == null ? '' : v <= red.value ? 'bad' : v <= amber.value ? 'soon' : v <= GETTING_LOW ? 'low' : '';
  function paint(node, v) { const level = levelOf(v); if ((node.dataset.level || '') !== level) node.dataset.level = level; }
  $('level-key').append('GH₵', ...[['', 'Over ' + GETTING_LOW], ['low', f0(amber.value + 1) + '–' + GETTING_LOW], ['soon', f0(red.value + 1) + '–' + f0(amber.value)], ['bad', f0(red.value) + ' or less']]
    .map(([level, text]) => { const dot = el('i'); dot.dataset.level = level; return el('span', dot, text); }));
  function status(balance) {
    const box = $('status'), measured = live['Top-ups since'] ? '' : levelOf(live.Credit), now = levelOf(balance), order = ['', 'low', 'soon', 'bad'];
    const cls = order[Math.max(order.indexOf(measured), order.indexOf(now))], sure = cls === measured;
    const is = (v) => sure ? 'Credit is at or below GH₵' + f0(v) + '.' : 'Credit is probably below GH₵' + f0(v) + ' by now.';
    const [pill, text] = cls === 'bad' ? ['Red', is(red.value) + (sure ? ' Top up now.' : ' Check the meter and top up.')] : cls === 'soon' ? ['Orange', is(amber.value) + ' Top up soon.']
      : cls === 'low' ? ['Yellow', is(GETTING_LOW) + ' Plan a top-up.'] : ['OK', 'Credit is above GH₵' + GETTING_LOW + '.'];
    if (box.dataset.text === text) return;
    box.dataset.text = text; box.className = 'status ' + cls;
    box.children[0].textContent = pill; box.children[1].textContent = text;
  }
  set('live-rate', dash(rate, f2)); set('live-day', dash(live['Day GHS per day'] / 24, f2)); set('live-night', dash(live['Night GHS per day'] / 24, f2)); set('live-method', (live.Method || '—').replace(/^./, (c) => c.toLowerCase()));
  const acNow = window.egCover(window.egSessions(live['AC times']), readAt, Math.max(readAt, Date.now())).on * 24;
  set('live-ac', (acNow ? 'AC time recorded since the last reading: ' + f1(acNow) + ' hours. ' : 'No AC time recorded since the last reading. ') + 'Recorded AC time counts GH₵' + f2(live['AC kWh per hour'] * window.egKwh) + ' an hour on top of GH₵' + f2(window.egNoAc * window.egKwh / 24) + ' an hour for the rest of the home.');
  const acc = rows('accuracy')[0];
  if (acc) { set('acc-in', acc['Inside range']); set('acc-n', acc.Checks); set('acc-avg', f2(acc['Average miss (GHS)'])); }
  set('last-credit', f2(live.Credit)); set('last-when', when(readAt)); set('last-status', '(' + last.status + ')');
  set('last-source', last.source + ' time');
  set('last-note', last.source === 'Upload' ? 'The last photo carried no time, so its upload time is used. It was taken at or before then.' : '');
  tick(); setInterval(tick, 1000);

  /* When credit runs out, give or take the one-day margin x the square root of the days */
  const spread = live['One-day margin (GHS)'];
  const out = (sign) => { const t = window.egWhen(live, start, -sign * spread); return t ? day(t) : '—'; };
  $('forecast').append(
    tile('topups', 'Days left', daysLeft, daysUnit, '3-day average', 'var(--blue)'),
    tile('topups', 'Runs out', dash(goneAt, day), '', rate > 0 && spread ? out(-1) + ' to ' + out(1) : '', 'var(--blue)'),
    ...levels.map((l, i) => tile('topups', 'At GH₵' + f0(l.value), levelDates[i], '', l === red ? 'Top up now' : 'Top up soon', l === red ? 'var(--bad)' : 'var(--soon)')));
  set('peek-days', 'Until ' + dash(goneAt, day));

  /* Top-up warnings */
  const levelRow = (l) => colour(el('div.level', el('i'),
    el('div', l.name + ' · GH₵' + f2(l.value), el('div.small', l.reached ? 'Reached' : l.t != null && l.t < Date.now() ? 'Probably passed already (Estimated)' : 'Expected (Estimated)')),
    el('b', l.reached ? 'Now' : dash(l.t, when))), l === red ? 'var(--bad)' : 'var(--soon)');
  document.querySelectorAll('.levels').forEach((box) => box.append(...levels.map(levelRow)));
  const pace = rows('pace')[0];
  set('zero-average', dash(zeroAt, when));
  if (pace) { set('pace-rate', dash(pace['GHS per day'], f2)); set('zero-pace', dash(at(pace['Zero date']), when)); }

  /* Meter total at any moment, taking use between two readings as even. Readings that share a time count once, at the later value. */
  const meter = readings.filter((q, i) => !readings[i + 1] || readings[i + 1].t > q.t);
  const totalAt = d3.scaleLinear(meter.map((q) => q.t), meter.map((q) => q.total)).clamp(true);
  const used = (from, to) => totalAt(to) - totalAt(from);
  const useAt = d3.scaleLinear(meter.map((q) => q.t), meter.map((q) => d3.sum(readings.filter((r) => r.t <= q.t), (r) => (r.ghs || 0) - r.fee))).clamp(true);
  /* Each service charge falls at the start of its month, or just after the reading before it if that came later */
  const fees = readings.filter((r) => r.fee).map((r) => ({ t: Math.max(readings[readings.indexOf(r) - 1].t, +d3.utcMonth.floor(r.t)) + 1, fee: r.fee }));
  const feeIn = (from, to) => d3.sum(fees.filter((q) => q.t > from && q.t <= to), (q) => q.fee);
  const spentAt = (t) => useAt(t) + feeIn(-Infinity, t);
  /* How many dates an upload covers: 1 when the upload before was the day before, 3 when two days in between had none */
  const covers = (from, to) => (d3.utcDay.floor(to) - d3.utcDay.floor(from)) / DAY;
  /* Time from each upload to the next. joined: at least one whole day in between had no upload, so only the average is known. */
  const gaps = d3.pairs(meter, (a, b) => ({ a, b, days: (b.t - a.t) / DAY, joined: covers(a.t, b.t) > 1, kwh: b.total - a.total, ghs: spentAt(b.t) - spentAt(a.t), fee: feeIn(a.t, b.t) }));
  const FEE_NOTE = 'the GH₵' + f2(window.egService) + ' monthly service charge';

  /* Key figures */
  const perDay = num(kpi['Avg daily use (kWh)']), monthName = d3.utcFormat('%B')(last.t), monthEnd = +d3.utcMonth.ceil(last.t), monthUsed = last.monthOwn ?? used(+d3.utcMonth.floor(last.t), last.t);
  const week = used(last.t - 7 * DAY, last.t), before = last.t - 14 * DAY >= meter[0].t ? used(last.t - 14 * DAY, last.t - 7 * DAY) : null;
  const change = before > 0 ? Math.round((week / before - 1) * 100) : null;
  $('stats').append(
    tile('usage', 'Average cost', 'GH₵' + f2(num(kpi['Credit used per day (GHS)'])), ' / day', 'Since 5 Dec · Derived', 'var(--blue)'),
    tile('usage', 'Average use', f2(perDay), ' kWh / day', 'Since 5 Dec · Derived', 'var(--blue)'),
    tile('usage', 'Cost per unit', 'GH₵' + f2(num(kpi['Avg cost per kWh (GHS)'])), ' / kWh', 'Derived', 'var(--blue)'),
    tile('usage', 'Last 7 days', f1(week), ' kWh', 'Estimated' + (change == null ? '' : ' · ' + (change > 0 ? '▲ ' : change < 0 ? '▼ ' : '') + Math.abs(change) + '% on week before'), 'var(--blue)'),
    tile('usage', monthName + ' so far', monthUsed < 10 ? f1(monthUsed) : f0(monthUsed), ' kWh', last.monthOwn == null ? 'Estimated' : latest.Status, 'var(--blue)'),
    tile('usage', monthName + ' in full', f0(monthUsed + perDay * (monthEnd - last.t) / DAY), ' kWh', 'Estimated', 'var(--blue)'));

  const coversOf = (r) => r.days > 0 ? covers(readings[readings.indexOf(r) - 1].t, r.t) : 1;

  /* Recent activities: readings and top-ups together, newest first */
  const events = [
    ...readings.filter((r) => r.ghs > 0).map((r) => ({ t: r.t, name: 'Usage', over: coversOf(r), what: 'Debit', amount: -r.ghs, balance: r.credit })),
    ...topups.map((p) => ({ t: p.t, name: 'Top-up', what: 'Credit', amount: p.paid, balance: p.after }))
  ].map((e, i) => ({ ...e, i })).sort((a, b) => b.t - a.t || b.i - a.i);

  /* Bars */
  const bar = (label, text, note, share) => { const fill = el('i'); fill.style.width = share * 100 + '%'; return el('div', el('div.row', el('span', label), el('b', text)), el('div.track', fill), note ? el('div.small', note) : null); };
  /* Periods run from one upload to the next, so one can cover several days. They are ranked by cost a day, or a long one would always win. */
  const paceOfGap = (g) => (g.ghs - g.fee) / g.days;
  const ranked = (list) => list.filter((g) => g.days >= 0.25).sort((p, q) => paceOfGap(q) - paceOfGap(p));
  const periodDates = (g) => when(g.a.t) + ' to ' + when(g.b.t), perDayOf = (g) => 'GH₵' + f2(paceOfGap(g)) + ' a day' + (g.fee ? ', without ' + FEE_NOTE : '');
  const periodRank = ranked(gaps);
  if (periodRank.length) {
    const hi = periodRank[0], lo = periodRank[periodRank.length - 1], topPace = paceOfGap(hi), avg = num(kpi['Credit used per day (GHS)']);
    const one = (name, g) => bar(name, 'GH₵' + f2(g.ghs) + ' in ' + span(g.days), periodDates(g) + ' · ' + f1(g.kwh) + ' kWh · ' + perDayOf(g) + ' · ' + (g.a.status === 'Confirmed' && g.b.status === 'Confirmed' ? 'Derived' : 'Estimated'), paceOfGap(g) / topPace);
    $('extremes').append(one('Highest', hi), bar('Average', 'GH₵' + f2(avg) + ' a day', f1(num(kpi['Avg daily use (kWh)'])) + ' kWh a day · all days since 5 Dec · Derived', avg / topPace), one('Lowest', lo));
  }
  /* Normal and abnormal use */
  const sorted = rows('abnormal'), high = sorted.filter((g) => g.high), paceOf = (list) => d3.sum(list, (g) => g.kwh) / d3.sum(list, (g) => g.days);
  if (high.length) {
    const sumOf = (cause) => d3.sum(high.filter((g) => g.cause === cause), (g) => g.kwh), all = d3.sum(high, (g) => g.kwh), share = (v) => Math.round(v / all * 100) + '%';
    const top = d3.max(high, (g) => g.kwh / g.days), tint = { 'AC confirmed': 'var(--ok)', 'AC likely': 'var(--warn)' };
    set('ab-limit', window.egHigh); set('ab-none', f1(window.egNoAc)); set('ab-normal', f1(paceOf(sorted.filter((g) => !g.high)))); set('ab-high', f1(paceOf(high))); set('ab-ac', share(sumOf('AC confirmed')));
    $('ab-list').append(...high.slice().reverse().map((g) => bar(el('span', colour(el('span.chip', g.cause), tint[g.cause] || 'var(--muted)')), f1(g.kwh / g.days) + ' kWh / 24 h',
      when(g.from) + ' to ' + when(g.to) + ' · ' + f1(g.kwh) + ' kWh · GH₵' + f2(g.ghs) + (g.night ? ' · night only' : '') + ' · ' + g.status, g.kwh / g.days / top)));
    set('ab-note', 'AC confirmed: ' + f1(sumOf('AC confirmed')) + ' of ' + f1(all) + ' kWh.' + (sumOf('AC likely') ? ' AC likely: another ' + share(sumOf('AC likely')) + '.' : '') + (sumOf('Not known') ? ' Not known: ' + share(sumOf('Not known')) + '.' : '')
      + (high.some((g) => g.night) ? ' A night-only period runs high for the night; with the day after it, the 24 hours may be normal.' : '') + ' Costs leave out the monthly service charge.');
  } else $('ab-card').hidden = true;
  const appliances = rows('appliances').map((a) => ({ name: a.Appliance, use: a['Usage pattern'], k: num(a['Est. kWh per day']) })).sort((a, b) => (b.k ?? -1) - (a.k ?? -1));

  const toobig = appliances.find((a) => a.k > perDay);
  if (toobig) { $('appliances-note').hidden = false; set('appliances-note', toobig.name + ': ' + f2(toobig.k) + ' kWh per day comes from its rated power. The whole home measures only ' + f2(perDay) + ' kWh per day, so its real use is lower.'); }

  /* Each day: a calendar from the first top-up or reading, in kWh or GH₵. Top-up days show the amount bought. Pressing a day shows all of it. */
  const firstDay = d3.utcDay.floor(Math.min(meter[0].t, d3.min(topups, (q) => q.t) ?? Infinity)), firstFull = +d3.utcDay.ceil(meter[0].t);
  const dayList = d3.utcDay.range(firstDay, Math.max(last.t, d3.max(topups, (q) => q.t) ?? 0)).map((d) => {
    const from = +d, to = Math.min(from + DAY, last.t), known = from >= firstFull && from < last.t;
    return { d, to, kwh: known ? used(from, to) : null, ghs: known ? spentAt(to) - spentAt(from) : null, topups: topups.filter((q) => q.t >= from && q.t < from + DAY) };
  });
  /* Days without an upload are joined to the upload that covers them, and show its average for a day. Top-up days keep their own box. */
  dayList.forEach((q) => {
    q.gap = q.kwh == null ? null : gaps.find((g) => g.joined && +q.d > g.a.t && +q.d < g.b.t);
    if (q.gap) { q.kwh = q.gap.kwh / q.gap.days; q.ghs = q.gap.ghs / q.gap.days; }
  });
  /* One box per day, or per run of joined days. A run also breaks at the end of a week. */
  const boxes = [];
  dayList.forEach((q) => {
    const box = boxes[boxes.length - 1], column = (q.d.getUTCDay() + 6) % 7;
    if (box && q.gap && !q.topups.length && box.gap === q.gap && !box.days[0].topups.length && column) box.days.push(q);
    else boxes.push({ gap: q.topups.length ? null : q.gap, days: [q], column });
  });
  /* Five equal steps from the lowest day (0) to the highest (1): pale yellow, orange, deep red */
  const HEAT = ['#fff2bf', '#fdd06f', '#f79a45', '#d9552b', '#9b1c1c'], shade = d3.scaleQuantize([0, 1], HEAT);
  const lightness = (c) => { const { r, g, b } = d3.rgb(c), l = (v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * l(r) + .7152 * l(g) + .0722 * l(b); };
  const inkOn = (c) => lightness(c) > .19 ? '#14110f' : '#fff';
  $('day-scale').append(...HEAT.map((c) => { const step = el('i'); step.style.background = c; return step; }));
  const DAYS = { kwh: ['kWh', 'units of electricity you used, in kWh'], ghs: ['GH₵', 'credit you used, in GH₵'] };
  const dayRange = (from, to) => +from === +to ? day(from) : from.getUTCMonth() === to.getUTCMonth() ? from.getUTCDate() + '–' + day(to) : day(from) + '–' + day(to);
  let dayUnit = 'ghs', picked = boxes.findLast((q) => q.days[0].kwh != null && q.days[0].to === +q.days[0].d + DAY) || boxes[boxes.length - 1];
  function month() {
    const [unit, text] = DAYS[dayUnit], [low, high] = d3.extent(dayList.filter((q) => !q.topups.length), (q) => q[dayUnit]);
    const withUnit = (v) => unit === 'kWh' ? f1(v) + ' kWh' : 'GH₵' + f1(v);
    set('day-low', withUnit(low)); set('day-high', withUnit(high));
    set('month-note', 'The number is the ' + text + '. Days without an upload are joined and show the average a day. Tap a box for more.');
    document.querySelectorAll('[data-day]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.day === dayUnit));
    $('month').replaceChildren(...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n) => el('span.dow', n)), ...boxes.map((box, i) => {
      const q = box.days[0], end = box.days[box.days.length - 1], v = q[dayUnit], paid = d3.sum(q.topups, (t) => t.paid);
      const date = box.days.length > 1 ? dayRange(q.d, end.d) : i === 0 || q.d.getUTCDate() === 1 ? day(q.d) : String(q.d.getUTCDate());
      const cell = el(paid ? 'button.added' : v == null ? 'button' : box.gap ? 'button.known.joined' : 'button.known',
        el('small', date), el('b', paid ? f0(paid) : v == null ? '–' : f1(v)), el('small', paid ? 'top-up' : v == null ? '' : box.days.length > 1 ? unit + ' a day' : unit));
      cell.type = 'button'; cell.setAttribute('aria-pressed', box === picked);
      if (v != null && !paid) { cell.style.background = shade(high > low ? (v - low) / (high - low) : 0); cell.style.color = inkOn(cell.style.background); }
      cell.style.gridColumn = (i === 0 ? box.column + 1 : 'auto') + ' / span ' + box.days.length;
      cell.addEventListener('click', () => { picked = box; month(); $('month').querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); });
      return cell;
    }));
    $('picked').replaceChildren(...details(picked));
  }
  function details({ gap, days: [q] }) {
    const fact = (k, v) => el('div', el('dt', k), el('dd', v)), clockAt = d3.utcFormat('%-I:%M %p'), bought = q.topups.map((t) => fact('Top-up, ' + clockAt(t.t), 'GH₵' + f2(t.paid)));
    if (gap) {
      const first = d3.utcDay.offset(d3.utcDay.floor(gap.a.t), 1), n = covers(gap.a.t, gap.b.t), none = d3.utcDay.offset(d3.utcDay.floor(gap.b.t), -1);
      return [el('b', dayRange(first, d3.utcDay.floor(gap.b.t)) + ', ' + n + ' days joined'),
        el('dl', fact('Average a day', 'GH₵' + f2(q.ghs) + ' · ' + f1(q.kwh) + ' kWh'), fact('Total in ' + span(gap.days), 'GH₵' + f2(gap.ghs) + ' · ' + f1(gap.kwh) + ' kWh')),
        el('p.small', 'No upload on ' + (+first === +none ? day(first) : dayRange(first, none)) + ', so what each day used is not known. The total is from ' + when(gap.a.t) + ' to ' + when(gap.b.t) + '.')];
    }
    const a = meter.findLast((r) => r.t <= +q.d), b = meter.find((r) => r.t >= q.to), part = q.kwh != null && q.to < +q.d + DAY;
    return [el('b', d3.utcFormat('%A %-d %B')(q.d) + (part ? ', up to ' + clockAt(q.to) : '')),
      el('dl', ...(q.kwh == null ? [] : [fact(q.gap ? 'Average cost a day' : 'Cost', 'GH₵' + f2(q.ghs)), fact(q.gap ? 'Average used a day' : 'Used', f1(q.kwh) + ' kWh')]), ...bought),
      el('p.small', q.kwh == null ? 'No full day of meter readings, so use is not known.' : 'Worked out from ' + meter.filter((r) => r.t >= a.t && r.t <= b.t).length + ' meter readings, ' + when(a.t) + ' to ' + when(b.t) + '. Use between two readings is shared evenly over the hours.')];
  }
  document.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => { dayUnit = b.dataset.day; month(); }));
  month();

  /* Tables */
  const chip = (s) => colour(el('span.chip', s), s === 'Confirmed' ? 'var(--ok)' : 'var(--warn)');
  function table(id, heads, body) {
    $(id).replaceChildren(el('thead', el('tr', ...heads.map((h) => { const th = el('th', h); th.scope = 'col'; return th; }))), el('tbody', ...body.map((cells) => el('tr', ...cells.map((c) => el('td', c))))));
  }
  const signed = (f) => (v) => (v < 0 ? '−' : '+') + f(Math.abs(v));
  table('checks-table', ['Reading', 'Estimate GH₵', 'Actual GH₵', 'Miss GH₵'],
    rows('checks').slice().reverse().map((c) => [when(at(c.Reading)), f2(c['Estimated credit (GHS)']), f2(c['Actual credit (GHS)']), signed(f2)(c['Miss (GHS)'])]));
  table('methods-table', ['Method', 'All checks', 'Latest 8', 'GH₵ / day now'],
    rows('methods').map((m) => [m['In use'] ? el('span', m.Method + ' ', colour(el('span.chip', 'In use'), 'var(--ok)')) : m.Method, dash(m['Average miss, all (GHS)'], f2), dash(m['Average miss, latest 8 (GHS)'], f2), f2(m['GHS per day now'])]));
  const EVENT_HEADS = ['Date', 'Item', 'Type', 'Amount', 'Balance'];
  const signedMoney = signed(f2);
  const eventCells = (e) => [el('span.nb', when(e.t)), e.over > 1 ? el('span', e.name + ' ', el('span.nb.over', e.over + ' days')) : e.name, el('span.kind.' + e.what.toLowerCase(), e.what), signedMoney(e.amount), f2(e.balance)];
  table('recent-table', EVENT_HEADS, events.slice(0, 4).map(eventCells));
  table('appliances-table', ['Appliance', 'kWh/day', 'Use'], appliances.map((a) => [a.name, a.k == null ? 'Not yet' : f2(a.k), a.use || '']));

  /* Readings and top-ups are cards that open for the rest, so nothing scrolls sideways */
  function cards(id, list) {
    $(id).replaceChildren(...list.map(({ head, big, facts, more, note }) => el('details.entry',
      el('summary', el('span.entry-head', el('b', head[0]), head[1]), el('span.entry-big', big[0], el('small', big[1])), ...facts.map(([k, v]) => el('span.fact', el('small', k), v))),
      el('dl', ...more.map(([k, v]) => el('div', el('dt', k), el('dd', v)))), note ? el('p.small', note) : null)));
  }
  const unitOf = (v, f, u) => v == null ? '–' : f(v) + u;
  /* How long a reading covers: 23 h 18 min, or 3 days 15 h */
  function span(days) {
    const min = Math.round(days * 1440), h = Math.round(min / 60);
    return min < 60 ? min + ' min' : min < 2880 ? Math.floor(min / 60) + ' h ' + min % 60 + ' min' : Math.floor(h / 24) + ' days ' + h % 24 + ' h';
  }
  const readingCard = (r) => {
    const known = r.days > 0, long = r.days >= 0.25 && r.ghsDay != null, spent = 'GH₵' + f2(r.ghs ?? 0), n = coversOf(r);
    return {
      head: [when(r.t), n > 1 ? el('span.tags', el('span.over', n + ' days'), chip(r.status)) : chip(r.status)], big: ['GH₵' + f2(r.credit), 'credit left'],
      facts: [['Spent', r.ghs == null ? '–' : spent], ['Units used', unitOf(r.kwh, f2, ' kWh')], n > 1 ? ['Average a day', 'GH₵' + f2(r.ghsDay)] : ['Over', known ? span(r.days) : r.ghs == null ? '–' : 'Time unknown']],
      more: [...(n > 1 ? [['Over', span(r.days)]] : []), ...(long ? [['Pace for 24 hours', 'GH₵' + f2(r.ghsDay) + ' · ' + f1(r.kwhDay) + ' kWh']] : []),
        ...(r.added > 0 ? [['Top-up added', 'GH₵' + f2(r.added)]] : []), ['Meter total', f2(r.total) + ' kWh'], ['Time taken from', r.source]],
      note: (r.fee ? 'GH₵' + f2(r.fee) + ' of this was the monthly service charge, taken once a month. It is left out of the pace. ' : '') + (n > 1 ? 'The upload before was ' + n + ' days earlier, so ' + spent + ' is the total for all ' + n + ' days, not one day.' : long ? spent + ' is what was really spent, in ' + span(r.days) + ' since the reading before. GH₵' + f2(r.ghsDay) + ' is what exactly 24 hours would cost at the same pace.'
        : r.ghs == null ? 'The first reading, so there is nothing before it to compare with.' : known ? 'Too soon after the reading before to work out a pace.' : 'The photo time is unknown, so no pace is worked out.')
    };
  };
  cards('purchases-cards', topups.map((p) => ({
    head: [when(p.t), chip(p.status)], big: ['GH₵' + f2(p.paid), 'paid'],
    facts: [['Credit after', 'GH₵' + f2(p.after)], ['Units (derived)', unitOf(p.units, f1, ' kWh')]], more: [['Receipt hash', p.ref]]
  })));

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

  function creditChart(id, since) {
    const ahead = true, now = Date.now(), end = ahead && zeroAt > last.t ? zeroAt + DAY : last.t + DAY / 4;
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
      const v = estimate(now);
      if (v > 0) svg.append('circle').attr('cx', x(now)).attr('cy', y(v)).attr('r', 7).style('fill', 'var(--blue)').style('stroke', 'var(--card)').attr('stroke-width', 3);
    }
    const dots = svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (p) => x(p.t)).attr('cy', (p) => y(p.v)).attr('r', ahead ? 0 : 4).style('fill', 'var(--blue)').style('stroke', 'var(--card)').attr('stroke-width', 2);
    const points = pts.map((p) => ({ x: x(p.t), y: y(p.v), t: p.t, head: 'GH₵' + f2(p.v), text: when(p.t) }));
    if (ahead) d3.utcDay.range(d3.utcDay.ceil(last.t), zeroAt).forEach((d) => { const v = last.credit * (zeroAt - d) / (zeroAt - last.t); points.push({ x: x(d), y: y(v), t: +d, head: 'About GH₵' + f0(v), text: day(d) + ', estimated' }); });
    const ring = svg.append('circle').attr('r', 6).style('fill', 'var(--card)').style('stroke', 'var(--blue)').attr('stroke-width', 3).style('display', 'none');
    hover(c, points, (p) => { ring.style('display', p ? null : 'none'); if (p) ring.attr('cx', p.x).attr('cy', p.y); });
    dots.raise();
  }

  function useChart(id, field, unit, fill, since = 0) {
    const list = readings.map((r, i) => ({ ...r, i, from: i ? readings[i - 1].t : null })).filter((r) => r.days >= 0.25 && r[field] != null && r.from >= since);
    const c = frame(id, list[0].from, last.t, d3.max(list, (r) => r[field]), 'Bar chart of ' + unit + ' per day between readings'), { svg, x, y } = c;
    const shape = (r) => { const a = x(r.from) + 1, w = Math.max(2, x(r.t) - a - 1), t = y(r[field]), k = Math.min(4, w / 2, y(0) - t); return `M${a},${y(0)}V${t + k}q0,${-k} ${k},${-k}h${w - 2 * k}q${k},0 ${k},${k}V${y(0)}z`; };
    const bars = svg.append('g').selectAll('path').data(list).join('path').attr('d', shape).style('fill', (r) => coversOf(readings[r.i]) > 1 ? 'var(--bar-soft)' : fill);
    /* Average of the 7 days up to each reading, from the first reading with 7 days behind it */
    const sums = d3.cumsum(readings, (r) => (field === 'kwhDay' ? r.kwh : r.ghs - r.fee) || 0), sumAt = d3.scaleLinear(meter.map((q) => q.t), meter.map((q) => sums[readings.indexOf(q)]));
    const trend = meter.filter((q) => q.t - 7 * DAY >= meter[0].t && q.t >= list[0].from).map((q) => ({ t: q.t, v: (sumAt(q.t) - sumAt(q.t - 7 * DAY)) / 7 }));
    svg.append('path').attr('d', d3.line((q) => x(q.t), (q) => y(q.v))(trend)).attr('fill', 'none').style('stroke', 'var(--ink)').attr('stroke-width', 2).attr('stroke-linejoin', 'round');
    const top = d3.greatest(list, (r) => r[field]);
    const text = (v) => unit === 'kWh' ? f1(v) + ' kWh' : 'GH₵' + f2(v);
    const points = list.map((r) => ({ r, x0: x(r.from), x1: x(r.t), x: (x(r.from) + x(r.t)) / 2, y: y(r[field]), head: text(r[field]) + ' per day', text: when(r.from) + ' to ' + when(r.t) }));
    hover(c, points, (p) => bars.attr('opacity', (r) => !p || p.r === r ? 1 : .4));
    const mid = (x(top.from) + x(top.t)) / 2;
    svg.append('text').attr('x', mid).attr('y', y(top[field]) - 5).attr('text-anchor', mid > c.W - 60 ? 'end' : 'middle').style('font-weight', 600).style('fill', 'var(--ink)').style('pointer-events', 'none').text(text(top[field]));
  }

  /* Usage history. A period starts at the last reading taken before it, so no reading is split. */
  let unit = 'ghs', allEvents = false, allReadings = false;
  const baseOf = (select) => { const n = +$(select).value, from = last.t - n * DAY; return n ? readings.findLastIndex((r) => r.t <= from) : 0; };
  const drawChart = () => unit === 'credit' ? creditChart('usage-chart') : unit === 'kwh'
    ? useChart('usage-chart', 'kwhDay', 'kWh', 'var(--bar)', readings[baseOf('period')].t) : useChart('usage-chart', 'ghsDay', 'GH₵', 'var(--bar)', readings[baseOf('period')].t);
  const NOTES = { ghs: 'Each bar is as wide as the time it covers. A gap means the photo times are unknown. ', kwh: 'Each bar is as wide as the time it covers. A gap means the photo times are unknown. ', credit: 'All readings since 5 Dec. The dashed line is the estimate at the 3-day average. ' };
  function more(id, open, total, few) { const b = $(id); b.hidden = total <= few; b.textContent = open ? 'Show fewer' : 'Show all ' + total; }
  function history() {
    const i = baseOf('period'), b = readings[i], list = readings.slice(i + 1), days = (last.t - b.t) / DAY;
    const ghs = d3.sum(list, (r) => r.ghs), kwh = d3.sum(list, (r) => r.kwh);
    set('sum-ghs', f2(ghs)); set('sum-day', f2(ghs / days)); set('sum-kwh', f2(kwh / days));
    set('chart-note', NOTES[unit] + (unit === 'ghs' && fees.length ? 'Leaves out ' + FEE_NOTE + '.' : '')); $('legend').replaceChildren(...(unit === 'credit' ? [] : [el('span', el('i'), 'Daily uploads'), el('span', el('i.joined'), 'Several days, average a day'), el('span', el('i.line'), 'Average of the last 7 days')]));
    set('period-note', 'Derived from readings, ' + when(b.t) + ' to ' + when(last.t) + '.');
    const shown = events.filter((e) => i === 0 || e.t > b.t);
    table('history-table', EVENT_HEADS, shown.slice(0, allEvents ? undefined : 6).map(eventCells)); more('history-more', allEvents, shown.length, 6);
    if ($('usage-chart').clientWidth > 80) drawChart();
  }
  $('period').addEventListener('change', history);
  $('history-more').addEventListener('click', () => { allEvents = !allEvents; history(); });
  const showReadings = () => { cards('readings-cards', readings.slice().reverse().slice(0, allReadings ? undefined : 8).map(readingCard)); more('readings-more', allReadings, readings.length, 8); };
  $('readings-more').addEventListener('click', () => { allReadings = !allReadings; showReadings(); });
  showReadings();
  document.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => {
    unit = b.dataset.unit; document.querySelectorAll('[data-unit]').forEach((q) => q.setAttribute('aria-pressed', q === b)); history();
  }));
  history();
  let width = 0;
  new ResizeObserver(([box]) => { const w = box.target.clientWidth; if (w > 80 && w !== width) { width = w; drawChart(); } }).observe($('usage-chart'));

  const line = (label, ...value) => el('div', el('dt', label), el('dd', ...value));

  /* Top-up planner, at the average use of the last 3 days and the cost so far: what an amount gives, or what a number of days needs */
  const cost = num(kpi['Avg cost per kWh (GHS)']), fullDate = d3.utcFormat('%-d %b %Y');
  const PLANS = {
    amount: { picks: [20, 50, 100, 200, 300, 500], label: 'Other amount, GH₵', name: (v) => 'GH₵' + v, max: 10000, start: 200, bad: 'Enter GH₵1 to GH₵10,000' },
    days: { picks: [7, 14, 21, 30, 45, 60], label: 'Other number of days', name: (v) => v + ' days', max: 365, start: 30, bad: 'Enter 1 to 365 days' }
  };
  let mode = 'amount';
  function setMode(name) {
    mode = name; const p = PLANS[name];
    document.querySelectorAll('[data-plan]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.plan === name));
    set('amount-label', p.label); $('amount').value = p.start; $('amount').max = p.max;
    $('amounts').replaceChildren(...p.picks.map((v) => { const b = el('button', p.name(v)); b.type = 'button'; b.addEventListener('click', () => { $('amount').value = v; plan(); }); return b; }));
    plan();
  }
  function plan() {
    const p = PLANS[mode], v = Number($('amount').value), now = Date.now(), balance = Math.max(0, estimate(now));
    [...$('amounts').children].forEach((b, i) => b.setAttribute('aria-pressed', p.picks[i] === v));
    if (!(v > 0 && v <= p.max)) return $('plan').replaceChildren(line('Check the number', p.bad));
    if (mode === 'amount') return $('plan').replaceChildren(
      line('Balance after', 'GH₵' + f2(balance + v)), line('Adds about', f1((reaches(0, v) - Math.max(now, goneAt)) / DAY) + ' days'), line('Units, about', f1(v / cost) + ' kWh'),
      line('Reaches GH₵' + f0(amber.value) + ' about', balance + v > amber.value ? fullDate(reaches(amber.value, v)) : 'Already below'), line('Runs out about', fullDate(reaches(0, v))));
    const need = window.egGone(live, now + v * DAY) - window.egGone(live, now), keep = Math.max(0, need + amber.value - balance);
    $('plan').replaceChildren(
      line('Credit needed, about', 'GH₵' + f2(need)), line('Balance now', 'GH₵' + f2(balance)),
      line('Top up at least', need > balance ? 'GH₵' + f0(Math.ceil(need - balance)) : 'Nothing yet'), line('To stay above GH₵' + f0(amber.value), keep ? 'GH₵' + f0(Math.ceil(keep)) : 'Nothing yet'),
      line('Covers use until', fullDate(now + v * DAY)));
  }
  document.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.plan)));
  $('amount').addEventListener('input', plan); setMode('amount');

  /* Files for Excel */
  function saveCsv(name, lines) {
    const cell = (v) => v == null ? '' : typeof v === 'number' ? String(+v.toFixed(2)) : '"' + String(v).replace(/"/g, '""') + '"';
    const link = el('a'); link.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const readingsCsv = () => {
    const head = ['Date and time (Ghana)', 'Credit (GHS)', 'Meter total (kWh)', 'Units used (kWh)', 'Spent (GHS)', 'Hours covered', 'Pace: kWh per 24 h', 'Pace: GHS per 24 h', 'Top-up added (GHS)', 'Status', 'Time taken from'];
    const body = readings.map((r) => [d3.utcFormat('%Y-%m-%d %H:%M')(r.t), r.credit, r.total, r.kwh, r.ghs, r.days > 0 ? r.days * 24 : null, r.kwhDay, r.ghsDay, r.added, r.status, r.source]);
    saveCsv('electricity-readings.csv', [head, ...body]);
  };

  /* Reports for a month, a year or all readings. Readings say what was used; the first top-up also says what was used before the first reading. */
  const between = (from, to) => ({ from, to, days: (to - from) / DAY, ghs: spentAt(to) - spentAt(from), kwh: used(from, to), fee: feeIn(from, to) });
  /* Under a week, one service charge would swamp an average, so it is left out and the report says so */
  const short = (w) => w.fee > 0 && w.days < 7, fair = (w) => short(w) ? w.ghs - w.fee : w.ghs;
  const boughtIn = (from, to) => topups.filter((p) => p.t > from && p.t <= to).sort((a, b) => a.t - b.t);
  const opening = d3.least(topups.filter((p) => p.t < meter[0].t), (p) => p.t);
  const earlyUse = opening ? opening.after + d3.sum(boughtIn(opening.t, meter[0].t), (p) => p.paid) - meter[0].credit : 0;
  const creditAt = (t) => { const r = meter.findLast((q) => q.t <= t); return r.credit - (spentAt(t) - spentAt(r.t)) + d3.sum(boughtIn(r.t, t), (p) => p.paid); };
  function report({ start, end }) {
    const first = +start <= meter[0].t, to = Math.min(end, last.t), m = between(Math.max(+start, meter[0].t), to);
    const early = first ? earlyUse : 0, from = first && opening ? opening.t : m.from, bought = boughtIn(first && opening ? opening.t - 1 : m.from, to);
    const days = dayList.filter((q) => +q.d >= start && +q.d < end && q.kwh != null);
    const single = days.filter((q) => !q.gap && q.to === +q.d + DAY).sort((a, b) => b.ghs - a.ghs);
    const weeks = d3.utcMonday.range(d3.utcMonday.floor(m.from), to).map((w) => {
      const a = Math.max(+w, m.from), b = Math.min(+w + 7 * DAY, to), inWeek = (q) => +q.d >= w && +q.d < +w + 7 * DAY;
      const joined = [...new Set(days.filter((q) => q.gap && inWeek(q)).map((q) => q.gap))].map((g) => dayRange(d3.utcDay.offset(d3.utcDay.floor(g.a.t), 1), d3.utcDay.floor(g.b.t)));
      return { ...between(a, b), name: dayRange(d3.utcDay.floor(a), d3.utcDay.floor(b - 1)) + yearOf(b - 1), joined };
    });
    const full = weeks.filter((w) => w.days > 6.99).sort((a, b) => b.ghs - a.ghs), periodsIn = ranked(gaps.filter((g) => g.b.t > start && g.b.t <= end));
    return { start, end, from, to, single, joinedDays: days.filter((q) => q.gap).length, m, early, bought, paid: d3.sum(bought, (p) => p.paid), open: first ? (opening ? opening.after - opening.paid : m.from === meter[0].t ? meter[0].credit : null) : creditAt(m.from), left: to === last.t ? last.credit : creditAt(to),
      count: d3.sum(d3.rollup(readings.filter((r) => r.t >= start && r.t < end), (all) => { const q = all[all.length - 1]; return q.monthOwn ?? used(+d3.utcMonth.floor(q.t), q.t); }, (r) => +d3.utcMonth.floor(r.t)).values()), whole: to === end, high: periodsIn[0], low: periodsIn.length > 1 ? periodsIn[periodsIn.length - 1] : null, weekHigh: full[0], weekLow: full.length > 1 ? full[full.length - 1] : null, weeks };
  }
  const periods = (kind, unit, key, title) => unit.range(unit.floor(opening ? opening.t : meter[0].t), last.t).map((start) => ({ kind, start, end: +unit.offset(start, 1), key: key(start), title: title(start) })).filter((p) => p.end > meter[0].t).reverse();
  const months = periods('month', d3.utcMonth, d3.utcFormat('%Y-%m'), d3.utcFormat('%B %Y')), years = periods('year', d3.utcYear, d3.utcFormat('%Y'), d3.utcFormat('Year %Y'));
  const overall = { kind: 'all', start: months[months.length - 1].start, end: months[0].end, key: 'all', title: 'All readings' };
  /* Dates carry their year only once the readings cross a new year */
  const yearOf = (t) => years.length > 1 ? d3.utcFormat(' %Y')(t) : '', dated = (d) => day(d) + yearOf(d), moment = (t) => dated(t) + d3.utcFormat(', %-I:%M %p')(t);
  const money = (v) => 'GH₵' + f2(v), units = (v) => f1(v) + ' kWh';
  $('report-period').append(...[['Month', months], ['Year', years], ['Overall', [overall]]].map(([label, list]) => { const g = el('optgroup', ...list.map((p) => { const o = el('option', p.title); o.value = p.key; return o; })); g.label = label; return g; }));
  let shownReport;
  const slimBar = (name, share, kwh, total) => { const fill = el('i'); fill.style.width = share * 100 + '%'; return el('div.slim-bar', el('span', name), el('div.track', fill), el('small', kwh), el('b', total)); };
  function showReport() {
    const p = [...months, ...years, overall].find((q) => q.key === $('report-period').value), r = shownReport = { ...p, ...report(p) };
    const older = { month: months, year: years, all: [] }[p.kind].find((q) => q.start < p.start), was = older && report(older);
    const box = (hue, name, value, note) => el('div.hue.' + hue, el('dt', name), el('dd', value, el('small', note)));
    set('report-span', (r.whole || p.kind === 'all' ? '' : 'So far: ') + moment(r.from) + ' to ' + moment(r.whole ? r.to - 1 : r.to) + '.' + (p.kind !== 'month' && inside(r).length === 1 ? ' Only ' + inside(r)[0].title + ' has readings yet.' : ''));
    $('report-tiles').replaceChildren(
      box('live-hue', 'Spent on prepaid', money(r.paid), r.bought.length + (r.bought.length === 1 ? ' top-up' : ' top-ups')),
      box('credit-hue', 'Credit used', money(r.early + r.m.ghs), r.count == null ? units(r.m.kwh) : (r.count < 10 ? f1(r.count) : f0(r.count)) + (last.monthOwn == null && r.start >= d3.utcMonth.floor(last.t) ? ' kWh' : ' kWh on the meter')),
      box('rate-hue', 'Average per day', money(fair(r.m) / r.m.days), f2(r.m.kwh / r.m.days) + ' kWh' + (r.early > 0 ? ', from ' + day(r.m.from) : '')),
      box('time-hue', 'Credit left', money(r.left), day(r.to - 1)));
    const fact = (name, detail, kwh, total, dates) => el('div', el('dt', el('b', name), ' ' + detail), el('dd', el('small', kwh), total), dates ? el('dd.dates', dates) : null);
    const period = (name, g) => fact(name, span(g.days), units(g.kwh), money(g.ghs), moment(g.a.t) + ' to ' + moment(g.b.t));
    const whole = (name, title, w, kwh = w.kwh) => fact(name, title, units(kwh), money(w.ghs));
    const change = was && Math.round(((r.m.ghs - r.m.fee) / r.m.days / ((was.m.ghs - was.m.fee) / was.m.days) - 1) * 100), monthRank = inside(r).map((q) => ({ title: q.title, ...report(q) })).filter((q) => q.whole).map((q) => ({ title: q.title, count: q.count, ghs: q.early + q.m.ghs, days: (q.to - q.from) / DAY })).sort((a, b) => b.ghs - a.ghs);
    $('report-facts').replaceChildren(...[r.high && period('Highest period', r.high), r.low && period('Lowest period', r.low),
      r.weekHigh && whole('Highest week', r.weekHigh.name, r.weekHigh), r.weekLow && whole('Lowest week', r.weekLow.name, r.weekLow),
      ...(p.kind !== 'month' && monthRank.length > 1 ? [['Highest month', monthRank[0]], ['Lowest month', monthRank[monthRank.length - 1]]].map(([name, q]) => whole(name, q.title, q, q.count)) : []),
      p.kind !== 'all' && line('Against ' + (older ? older.title : 'the ' + p.kind + ' before'), was && r.m.days < 1 ? 'Too early to compare' : was ? (change > 0 ? '▲ ' : change < 0 ? '▼ ' : '') + Math.abs(change) + '% cost a day' : 'No readings yet')].filter(Boolean));
    showWide(r);
    const top = d3.max(r.weeks, (w) => w.ghs);
    $('report-weeks').replaceChildren(...r.weeks.map((w) => slimBar(w.name, w.ghs / top, units(w.kwh), money(w.ghs))));
    const joined = [...new Set(r.weeks.flatMap((w) => w.joined))]; set('report-joined', joined.length ? 'Days joined, no upload in between: ' + joined.join(', ') + '.' : '');
    set('report-fee', short(r.m) ? 'Average per day leaves out ' + FEE_NOTE + '.' : '');
    $('report-account').replaceChildren(...[r.open != null && line('At the start', money(r.open)), ...r.bought.map((p) => line('Top-up, ' + when(p.t), '+' + money(p.paid))),
      r.early > 0 && line('Used ' + dayRange(d3.utcDay.floor(opening.t), d3.utcDay.floor(meter[0].t)) + ', before readings', '−' + money(r.early)),
      line('Used ' + dayRange(d3.utcDay.floor(r.m.from), d3.utcDay.floor(r.to - 1)) + ', from readings', '−' + money(r.m.ghs - r.m.fee)), r.m.fee > 0 && line('Monthly service charge', '−' + money(r.m.fee)), line('Credit left', money(r.left))].filter(Boolean));
  }
  /* The wider part, for a year or all readings. A pattern shows only when there are enough readings behind it. */
  const inside = (r) => months.filter((q) => q.start >= r.start && q.end <= r.end).reverse();
  function patterns(r) {
    const gapsBetween = d3.pairs(r.bought, (a, b) => (b.t - a.t) / DAY), names = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
    const byDay = d3.rollups(r.single, (all) => ({ n: all.length, ghs: d3.mean(all, (q) => q.ghs) }), (q) => q.d.getUTCDay()).sort((a, b) => b[1].ghs - a[1].ghs);
    const enough = byDay.length === 7 && byDay.every(([, v]) => v.n >= 3), most = byDay[0], least = byDay[byDay.length - 1];
    return [['Average top-up', r.bought.length ? money(r.paid / r.bought.length) : 'None'], ['Average time between top-ups', gapsBetween.length ? f1(d3.mean(gapsBetween)) + ' days' : 'Needs two top-ups'],
      ['Average cost of 1 kWh', money(fair(r.m) / r.m.kwh)], ['Typical day (middle value)', r.single.length ? money(d3.median(r.single, (q) => q.ghs)) : 'Not known'],
      ['Days with their own figure', String(r.single.length)], ['Days joined', String(r.joinedDays)],
      ...(enough ? [['Weekday that costs most, average', names[most[0]] + ', ' + money(most[1].ghs)], ['Weekday that costs least, average', names[least[0]] + ', ' + money(least[1].ghs)]] : [['Days of the week', 'Not enough days yet']])];
  }
  function showWide(r) {
    $('report-wide').hidden = r.kind === 'month';
    const list = inside(r).map((q) => ({ ...q, ...report(q) })), top = d3.max(list, (q) => q.early + q.m.ghs);
    $('report-months').replaceChildren(...list.map((q) => slimBar(d3.utcFormat('%b %Y')(q.start), (q.early + q.m.ghs) / top, f0(q.count) + ' kWh', money(q.early + q.m.ghs))));
    $('report-patterns').replaceChildren(...patterns(r).map(([k, v]) => line(k, v)));
  }
  $('report-period').addEventListener('change', showReport); showReport();
  const reportCsv = () => {
    const r = shownReport, stamp = d3.utcFormat('%Y-%m-%d %H:%M'), row = (name, from, to, w, note) => [name, stamp(from), stamp(to), w.ghs, w.kwh, w.days * 24, fair(w) / w.days, w.kwh / w.days, short(w) ? note + '; cost per day leaves out the ' + f2(w.fee) + ' monthly service charge' : note];
    const one = (name, g) => g && row(name, g.a.t, g.b.t, g, g.joined ? 'Covers ' + covers(g.a.t, g.b.t) + ' days, one upload' : 'From one upload to the next'), week = (name, w) => w && row(name, w.from, w.to, w, 'Total for the week, Estimated');
    saveCsv('electricity-report-' + r.key + '.csv', [['Item', 'From (Ghana time)', 'To', 'Cost (GHS)', 'Units (kWh)', 'Hours covered', 'Cost per day (GHS)', 'Units per day (kWh)', 'Note'],
      ...r.bought.map((p) => ['Top-up', stamp(p.t), null, p.paid, null, null, null, null, p.status]), ['Spent on prepaid', stamp(r.from), stamp(r.to), r.paid, null, null, null, null, r.bought.length + ' top-ups'],
      r.early > 0 && ['Used before the first reading', stamp(opening.t), stamp(meter[0].t), r.early, null, (meter[0].t - opening.t) / DAY * 24, null, null, 'Derived from the top-up balance'], row('Used, from readings', r.m.from, r.to, r.m, 'Derived'),
      one('Highest period', r.high), one('Lowest period', r.low), week('Highest week', r.weekHigh), week('Lowest week', r.weekLow), ...(r.kind === 'month' ? [] : inside(r).map((q) => { const m = report(q); return ['Month: ' + q.title, stamp(m.from), stamp(m.to), m.early + m.m.ghs, m.count, (m.to - m.from) / DAY * 24, fair(m.m) / m.m.days, m.m.kwh / m.m.days, 'Units are the meter\'s own month count; spent on prepaid GHS ' + f2(m.paid)]; })), ...r.weeks.map((w) => row('Week', w.from, w.to, w, 'Estimated' + (w.joined.length ? '; days joined: ' + w.joined.join(', ') : ''))),
      ...(r.kind === 'month' ? [] : patterns(r).map(([k, v]) => [k, null, null, null, null, null, null, null, v])), ['Credit left', null, stamp(r.to), r.left]].filter(Boolean));
  };
  /* On paper: light colours, every section open and every row shown. Used by the preview and by the browser's own print. */
  const root = document.documentElement;
  let saved = null, previewFrom = null;
  function toPaper() {
    if (saved) return;
    const view = document.querySelector('[data-view]:not([hidden])'), one = root.classList.contains('only-report');
    const shut = [...view.querySelectorAll('details:not([open])')].filter((d) => d.matches('.sect, .fold'));
    saved = { theme: root.dataset.theme, title: document.title, shut, allEvents, allReadings };
    root.classList.add('paper'); root.dataset.theme = 'light';
    document.title = one ? 'Electricity report, ' + shownReport.title : 'Electricity ' + view.getAttribute('aria-label') + ' ' + d3.utcFormat('%Y-%m-%d')(Date.now());
    set('printed', d3.utcFormat('%-d %b %Y, %-I:%M %p')(Date.now()));
    shut.forEach((d) => { d.open = true; }); allEvents = allReadings = true; history(); showReadings();
  }
  function offPaper() {
    if (!saved) return;
    root.classList.remove('paper'); root.dataset.theme = saved.theme; document.title = saved.title; saved.shut.forEach((d) => { d.open = false; });
    ({ allEvents, allReadings } = saved); saved = null; history(); showReadings();
  }
  window.addEventListener('beforeprint', toPaper);
  window.addEventListener('afterprint', () => { if (!previewFrom) offPaper(); });

  /* Preview first, then download or print. A report has a ready PDF file; any other page is saved from the print screen. */
  function openPreview(button, isReport) {
    previewFrom = { button, y: window.scrollY };
    root.classList.toggle('only-report', isReport); toPaper();
    const readingsPage = button.closest('[data-view]').dataset.view === 'readings', file = isReport && 'electricity-report-' + shownReport.key + '.pdf';
    set('paper-name', isReport ? 'Report: ' + shownReport.title : button.closest('[data-view]').getAttribute('aria-label'));
    $('paper-pdf').hidden = !isReport; if (file) { $('paper-pdf').href = 'reports/' + file + '?v=' + last.t; $('paper-pdf').download = file; }
    $('paper-csv').hidden = !isReport && !readingsPage; $('paper-csv').onclick = isReport ? reportCsv : readingsCsv;
    $('paper-print').textContent = isReport ? 'Print' : 'Print or save as PDF'; $('paper-print').classList.toggle('main', !isReport);
    window.history.pushState({ preview: true }, ''); window.scrollTo(0, 0); $('paper-close').focus();
  }
  function closePreview() {
    if (!previewFrom) return;
    const { button, y } = previewFrom; previewFrom = null;
    offPaper(); root.classList.remove('only-report'); window.scrollTo(0, y); button.focus({ preventScroll: true });
    if (window.history.state?.preview) window.history.back();
  }
  document.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => openPreview(b, false)));
  $('report-open').addEventListener('click', () => openPreview($('report-open'), true));
  $('paper-close').addEventListener('click', closePreview); $('paper-print').addEventListener('click', () => window.print());
  window.addEventListener('popstate', closePreview);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePreview(); });

  /* Home sections fold when their heading is pressed. Folded ones are remembered on this device. */
  const folds = [...document.querySelectorAll('.sect')];
  let folded = [];
  try { folded = JSON.parse(localStorage.getItem('folded')) || []; } catch (e) { /* nothing remembered */ }
  folds.forEach((d) => {
    d.open = !folded.includes(d.id);
    d.addEventListener('toggle', () => { try { localStorage.setItem('folded', JSON.stringify(folds.filter((q) => !q.open).map((q) => q.id))); } catch (e) { /* private window */ } });
  });

  /* Sections: the address decides which one shows, so links and the back button work */
  const views = [...document.querySelectorAll('[data-view]')], OLD = { charts: 'usage' };
  function show(name, scroll) {
    const view = views.find((v) => v.dataset.view === (OLD[name] || name)) || views[0];
    views.forEach((v) => { v.hidden = v !== view; });
    document.querySelectorAll('nav a').forEach((a) => { if (a.hash === '#' + view.dataset.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (scroll) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => show(location.hash.slice(1), true));
  show(location.hash.slice(1), false);
})();
