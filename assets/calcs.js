/* The dashboard's calculations, the same as in claude-dashboard/index.html, except that only the website uses the AC on and off times. */
window.egNum = function (v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object') { if ('number' in v) v = v.number; else if ('value' in v) return window.egNum(v.value); else return null; }
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return isFinite(n) ? n : null;
};
window.egDate = function (v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') { if (v.dateTime) v = v.dateTime; else if (v.date) v = v.date; else if ('value' in v) return window.egDate(v.value); else if ('number' in v) v = v.number; }
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5) + new Date().getTimezoneOffset() * 6e4);
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(v))) return null;
  const d = new Date(String(v).replace(' ', 'T').replace(/Z$/, ''));
  return isNaN(d) ? null : d;
};
/* Gaps between readings, with the credit used less the monthly service charge. Sessions that share one time are joined, because the time between them is unknown. */
window.egGaps = function (readings) {
  const num = window.egNum, out = [];
  const ms = (v) => { if (v && typeof v === 'object') v = v.dateTime ?? v.number ?? v.value; if (v && typeof v === 'object') v = v.dateTime ?? v.number; if (v == null || v === '') return NaN; if (typeof v === 'number') return (v - 25569) * 864e5; return Date.parse(String(v).slice(0, 19).replace(' ', 'T') + 'Z'); };
  let from = null, used = 0, month = null, total = null;
  const rows = readings.map((r) => ({ at: ms(r['Reading date & time']), credit: num(r['Credit of record (GHS)']), total: num(r['TOTAL (kWh)']), used: num(r['Credit used since previous (GHS)']), month: num(r['MONTHLY (kWh)']) })).filter((r) => isFinite(r.at) && r.credit != null);
  rows.forEach((r, i) => {
    if (from == null) { from = r.at; month = r.month; total = r.total; return; }
    used += r.used || 0;
    if (r.month != null && r.month < month) used -= window.egService;
    month = r.month ?? month;
    if (rows[i + 1] && rows[i + 1].at <= r.at) return;
    out.push({ from, at: r.at, days: (r.at - from) / 864e5, used, kwh: r.total - total, credit: r.credit });
    from = r.at; used = 0; total = r.total;
  });
  return out;
};
/* GH₵ per day that each method gives by day (6 AM to 6 PM) and by night (6 PM to 6 AM), from the gaps so far. */
window.egRates = function (gaps) {
  const long = gaps.filter((g) => g.days >= 0.25);
  if (!long.length) return null;
  const end = gaps[gaps.length - 1].at, day = 864e5;
  const avg = (g) => { const d = g.reduce((a, q) => a + q.days, 0); return d > 0 ? g.reduce((a, q) => a + q.used, 0) / d : 0; };
  /* The last n days up to the newest reading. A gap that began earlier counts only for its part inside them. */
  const recent = (n) => gaps.filter((g) => g.days > 0 && g.at > end - n * day).map((g) => { const days = Math.min(g.days, (g.at - end) / day + n); return { days, used: g.used * days / g.days, g }; });
  const flat = (r) => ({ day: r, night: r });
  /* How much more a day costs at the hours that part() counts than at the others: a fit to all gaps, pulled towards no difference while there are few. */
  const extra = (part) => {
    const all = avg(gaps), share = gaps.reduce((a, g) => a + part(g), 0) / gaps.reduce((a, g) => a + g.days, 0);
    let xx = 0.5, xy = 0;
    gaps.forEach((g) => { if (!(g.days > 0)) return; const z = part(g) - share * g.days; xx += z * z / g.days; xy += z * (g.used - all * g.days) / g.days; });
    return gaps.length < 4 ? 0 : xy / xx;
  };
  const split = (n, part) => {
    const near = recent(n), base = avg(near), more = extra(part);
    const share = near.reduce((a, q) => a + part(q.g) * q.days / q.g.days, 0) / near.reduce((a, q) => a + q.days, 0);
    return [Math.max(0, base - more * share), Math.max(0, base + more * (1 - share))];
  };
  const night = (g) => window.egNight(g.from, g.at), off = (g) => window.egOff(g.from, g.at);
  const dn = split(3, night), wk = split(3, off), all = avg(gaps), last = avg(long.slice(-1));
  return { 'Last 3 days, day and night apart': { day: dn[0], night: dn[1] }, 'Last 3 days': flat(avg(recent(3))), 'Last 7 days': flat(avg(recent(7))), 'Last 14 days': flat(avg(recent(14))), 'Last 3 days, weekends and holidays apart': { ...flat(wk[0]), off: wk[1] }, 'Average since 5 Dec': flat(all), 'Latest period only': flat(last), 'Half average, half latest': flat((all + last) / 2) };
};
/* GH₵ per day over the newest gap, without the service charge. */
window.egLatest = function (readings) { const g = window.egGaps(readings).pop(); return g && g.days > 0 ? g.used / g.days : null; };
/* Days between two moments that are night, 6 PM to 6 AM. Ghana is on UTC. */
window.egNight = function (from, to) {
  const upTo = (t) => { const d = t / 864e5 - 0.25, whole = Math.floor(d); return whole * 0.5 + Math.max(0, d - whole - 0.5); };
  return upTo(to) - upTo(from);
};
/* Ghana's public holidays as observed, from the Ministry of the Interior's notices. Add each new year's list here. */
window.egHolidays = ['2026-12-25', '2026-12-28', '2027-01-01', '2027-01-08', '2027-03-08', '2027-03-26', '2027-03-29', '2027-05-03', '2027-07-02', '2027-09-24', '2027-12-03', '2027-12-24', '2027-12-27'];
/* Days between two moments that fall on a weekend or a public holiday. */
window.egOff = function (from, to) {
  let sum = 0;
  for (let d = Math.floor(from / 864e5); d * 864e5 < to; d++) {
    const date = new Date(d * 864e5), week = date.getUTCDay();
    if (week === 0 || week === 6 || window.egHolidays.includes(date.toISOString().slice(0, 10))) sum += Math.min(to, (d + 1) * 864e5) - Math.max(from, d * 864e5);
  }
  return sum / 864e5;
};
/* Credit used between two moments at a method's rates, without the service charge. */
window.egUse = function (rate, from, to) {
  const days = (to - from) / 864e5, night = window.egNight(from, to);
  return rate.off == null ? rate.day * (days - night) + rate.night * night : rate.day * days + (rate.off - rate.day) * window.egOff(from, to);
};
/* The owner records when the AC goes on and off. Each on starts a stretch in which use is counted from those times: what the home uses with the AC off, plus the AC while it ran.
   The stretch lasts until egTrust days after the AC went off. With no newer record after that, the average rates are used again, in case the owner stopped recording. */
window.egTrust = 1.5;
window.egKwh = 1.892; /* GH₵ per kWh */
window.egSessions = function (ac, now = Date.now()) {
  const ms = (v) => Date.parse(String(v).slice(0, 19) + 'Z'), out = [];
  /* An AC that was never switched off in the record counts for a day at most. */
  ac.map((s) => ({ from: ms(s['AC on']), to: s['AC off'] ? ms(s['AC off']) : Math.min(now, ms(s['AC on']) + 864e5) })).filter((s) => s.to >= s.from).sort((a, b) => a.from - b.from)
    .forEach((s) => { const last = out[out.length - 1]; if (last && s.from <= last.to) last.to = Math.max(last.to, s.to); else out.push(s); });
  return out;
};
/* Days with the AC on, those of them at night, and the stretches not covered by the record, between two moments */
window.egCover = function (sessions, from, to) {
  let on = 0, night = 0, at = from; const open = [];
  sessions.forEach((s) => {
    const x = Math.max(from, s.from), y = Math.min(to, s.to);
    if (y > x) { on += (y - x) / 864e5; night += window.egNight(x, y); }
    const a = Math.max(at, Math.min(to, s.from)), b = Math.min(to, s.to + window.egTrust * 864e5);
    if (b > at) { if (a > at) open.push([at, a]); at = b; }
  });
  if (to > at) open.push([at, to]);
  return { on, night, open, known: (to - from) / 864e5 - open.reduce((a, [x, y]) => a + y - x, 0) / 864e5 };
};
/* The AC is an inverter: it works harder in the warm daytime than in the cooler evening and night. So its kWh an hour are fitted apart for day (6 AM to 6 PM) and night.
   The sums start from four AC periods with the times the owner gave (11 PM on 30 Dec 2026 to 3 PM on 31 Dec, and 1:30 AM to 10:18 PM on 1 Jan 2027), and grow with each later period that the record covers in full. */
window.egAcRate = function (gaps, sessions) {
  let dd = 151.536, dn = 102.198, nn = 87.878, dy = 214.834, ny = 155.5;
  gaps.forEach((g) => {
    const c = window.egCover(sessions, g.from, g.at), night = c.night * 24, day = c.on * 24 - night;
    if (g.from < Date.UTC(2027, 0, 1, 22) || c.open.length || day + night < 1) return;
    const kwh = Math.max(0, g.kwh - window.egNoAc * g.days);
    dd += day * day; dn += day * night; nn += night * night; dy += day * kwh; ny += night * kwh;
  });
  /* Kept between 0.1 and the AC's full power on its label, about 1.5 kW. */
  const keep = (x) => Math.min(1.5, Math.max(0.1, x)), det = dd * nn - dn * dn;
  return { day: keep((dy * nn - ny * dn) / det), night: keep((ny * dd - dy * dn) / det) };
};
/* Credit used between two moments, from the AC record where there is one and the method's rates elsewhere */
window.egSpent = function (rate, from, to, sessions, acRate) {
  const c = window.egCover(sessions, from, to);
  return c.open.reduce((a, [x, y]) => a + window.egUse(rate, x, y), 0) + window.egKwh * (window.egNoAc * c.known + 24 * (acRate.day * (c.on - c.night) + acRate.night * c.night));
};
/* The meter takes this once a month, when its MONTHLY screen restarts. On 1 Jan 2027 that was after 1:01 AM. */
window.egService = 10.73;
/* Credit gone by a moment since the last reading: use, and the service charge for each month that has begun. */
window.egGone = function (live, t) {
  const from = live['Read at (ms, Ghana time)'], due = new Date(live['Service charge due (ms)']);
  /* The AC record counts up to this moment; from then on, the average rates do. */
  const rate = { day: live['Day GHS per day'], night: live['Night GHS per day'] }, now = Date.now(), end = Math.max(from, t), mid = Math.min(end, Math.max(from, now));
  let sum = window.egSpent(rate, from, mid, window.egSessions(live['AC times'] || [], now), { day: live['AC day kWh per hour'], night: live['AC night kWh per hour'] }) + window.egUse(rate, mid, end);
  for (let m = 0, at = +due; at <= t; at = Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + ++m, 1, 2)) sum += window.egService;
  return sum;
};
/* When that much credit is gone, give or take a margin for a day that grows with the square root of the days. Looks two years ahead. */
window.egWhen = function (live, amount, margin = 0) {
  const from = live['Read at (ms, Ghana time)'], gone = (t) => window.egGone(live, t) + margin * Math.sqrt((t - from) / 864e5) >= amount;
  if (!(live['Estimate GHS per day'] > 0) || !isFinite(from)) return null;
  let a = from, b = from + 730 * 864e5;
  if (!gone(b)) return null;
  while (b - a > 1000) { const mid = (a + b) / 2; if (gone(mid)) b = mid; else a = mid; }
  return b;
};

dash.calc('topup', {
  title: 'Top-up warning status',
  description: 'Compares current credit with the amber and red levels set in the tracker. WATCH means amber is expected within 2 days of the last reading.',
  inputs: ['kpis', 'warnings'],
  fn: (kpis, warnings) => {
    const n = (v) => { if (v == null) return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    const credit = n(kpis[0] && kpis[0]['Current credit (GHS)']);
    const levels = warnings.map((w) => n(w['Credit threshold (GHS)'])).filter((x) => x != null).sort((a, b) => b - a);
    const amber = levels[0], red = levels[levels.length - 1];
    const day = (v) => { if (v && typeof v === 'object') v = v.dateTime ?? v.date ?? v.number ?? v.value; if (v && typeof v === 'object') v = v.dateTime ?? v.number; if (typeof v === 'number') return v; const ms = Date.parse(String(v).slice(0, 19).replace(' ', 'T') + 'Z'); return isNaN(ms) ? null : ms / 864e5 + 25569; };
    const aw = warnings.find((w) => n(w['Credit threshold (GHS)']) === amber);
    const due = aw ? day(aw['Est. date reached']) : null, last = day(kpis[0] && kpis[0]['Last reading']);
    let status = 'OK';
    if (due != null && last != null && due - last <= 2) status = 'WATCH';
    if (credit != null && red != null && credit <= red) status = 'RED';
    else if (credit != null && amber != null && credit <= amber) status = 'AMBER';
    return [{ Status: status, Credit: credit, Amber: amber, Red: red }];
  }
});

dash.calc('latest', {
  title: 'Latest reading details',
  description: 'Status, time source and month-to-date kWh of the newest reading.',
  inputs: ['readings'],
  fn: (readings) => {
    const n = (v) => { if (v == null || v === '') return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; if (v && typeof v === 'object') v = v.number; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    const s = (v) => (v && typeof v === 'object') ? String(v.value ?? v.shown ?? '') : String(v ?? '');
    const r = readings.filter((q) => n(q['TOTAL (kWh)']) != null).pop();
    return r ? [{ Status: s(r['Status']), 'Time source': s(r['Time source']), 'Month kWh': n(r['MONTHLY (kWh)']) }] : [];
  }
});

dash.calc('methods', {
  title: 'Estimating methods compared',
  description: 'Replays every reading at least 6 hours after the one before it. Each method predicts the credit used from earlier readings only, and the miss is the difference from what the meter showed. The average of the last 3 days is used, by the owner\'s choice, so that the estimate follows changes in use, with its own rate for day (6 AM to 6 PM) and night. Where the owner recorded when the AC was on, those times are used instead. The others are shown for comparison. The monthly service charge of GH₵10.73 is left out of use.',
  inputs: ['readings', 'ac'],
  fn: (readings, ac) => {
    const gaps = window.egGaps(readings), now = window.egRates(gaps), times = window.egSessions(ac);
    if (!now) return [];
    const misses = {};
    gaps.forEach((g, i) => { const rates = g.days >= 0.25 && window.egRates(gaps.slice(0, i)); if (rates) Object.keys(rates).forEach((m, k) => (misses[m] ??= []).push(Math.abs(g.used - window.egSpent(rates[m], g.from, g.at, k ? [] : times, window.egAcRate(gaps.slice(0, i), times))))); });
    const mean = (a) => a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const rows = Object.keys(now).map((m) => ({ Method: m, 'Average miss, all (GHS)': mean(misses[m]), 'Average miss, latest 8 (GHS)': mean((misses[m] || []).slice(-8)), 'GHS per day now': now[m].off == null ? (now[m].day + now[m].night) / 2 : (now[m].day * 5 + now[m].off * 2) / 7, 'Day GHS per day': now[m].day, 'Night GHS per day': now[m].night, Checks: (misses[m] || []).length }));
    return rows.map((r) => ({ ...r, 'In use': r === rows[0] ? 'Yes' : '' }));
  }
});

dash.calc('checks', {
  title: 'Estimate against actual credit',
  description: 'For each reading at least 6 hours after the one before it, the credit the method now in use would have shown, from earlier readings only, against the credit on the meter.',
  inputs: ['readings', 'methods', 'ac'],
  fn: (readings, methods, ac) => {
    const times = window.egSessions(ac), gaps = window.egGaps(readings), used = methods.find((m) => m['In use'] === 'Yes');
    if (!used) return [];
    return gaps.map((g, i) => {
      const rates = g.days >= 0.25 && window.egRates(gaps.slice(0, i));
      if (!rates) return null;
      const miss = g.used - window.egSpent(rates[used.Method], g.from, g.at, times, window.egAcRate(gaps.slice(0, i), times));
      return { Reading: new Date(g.at).toISOString().slice(0, 19), 'Days since previous': g.days, 'Estimated credit (GHS)': g.credit + miss, 'Actual credit (GHS)': g.credit, 'Miss (GHS)': miss, 'Miss (% of actual credit)': g.credit > 0 ? miss / g.credit * 100 : null };
    }).filter(Boolean);
  }
});

dash.calc('accuracy', {
  title: 'Margin of error of the live balance',
  description: 'Each past miss is divided by the square root of the days between readings, since misses grow with time. The one-day margin is the size that covers about 8 in 10 of them. It is multiplied by the square root of the days since the last reading, and is never below GH₵1.89, the step in which the meter has been taking credit.',
  inputs: ['checks'],
  fn: (checks) => {
    const size = checks.map((c) => Math.abs(c['Miss (GHS)']) / Math.sqrt(c['Days since previous'])).sort((a, b) => a - b), n = size.length;
    if (n < 5) return [];
    const margin = size[Math.min(n, Math.ceil((n + 1) * 0.8)) - 1];
    return [{ 'One-day margin (GHS)': margin, 'Smallest margin (GHS)': 1.89, Checks: n, 'Inside range': size.filter((x) => x <= margin).length, 'Average miss (GHS)': checks.reduce((a, c) => a + Math.abs(c['Miss (GHS)']), 0) / n }];
  }
});

dash.calc('live', {
  title: 'Starting point for the live balance',
  description: 'Last meter credit plus any top-up logged after it, with the two rates used to count down and the margin of error. The page subtracts use since the reading, at a day rate and a night rate, and the monthly service charge when a new month starts.',
  inputs: ['readings', 'purchases', 'methods', 'accuracy', 'ac'],
  fn: (readings, purchases, methods, accuracy, ac) => {
    const n = (v) => { if (v == null || v === '') return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; if (v && typeof v === 'object') v = v.number; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    const s = (v) => (v && typeof v === 'object') ? String(v.value ?? v.shown ?? '') : String(v ?? '');
    const ms = (v) => { if (v && typeof v === 'object') v = v.dateTime ?? v.number ?? v.value; if (v == null || v === '') return NaN; if (typeof v === 'number') return (v - 25569) * 864e5; return Date.parse(String(v).slice(0, 19).replace(' ', 'T') + 'Z'); };
    const r = readings.filter((q) => n(q['TOTAL (kWh)']) != null).pop();
    if (!r) return [];
    const at = ms(r['Reading date & time']);
    const added = purchases.filter((p) => ms(p['Purchase date & time']) > at).reduce((a, p) => a + (n(p['Write card amount (GHS)']) || 0), 0);
    const use = methods.find((m) => m['In use'] === 'Yes'), acc = accuracy[0];
    /* The service charge falls due when a new month starts. MONTHLY that has not restarted yet means it is still to come. */
    const month = (q) => new Date(ms(q['Reading date & time'])).getUTCMonth(), read = new Date(at), i = readings.indexOf(r);
    let first = i; while (first > 0 && month(readings[first - 1]) === month(r)) first--;
    const before = first > 0 ? n(readings[first - 1]['MONTHLY (kWh)']) : null, waiting = before != null && n(r['MONTHLY (kWh)']) >= before;
    const due = waiting ? at + 1 : Date.UTC(read.getUTCFullYear(), read.getUTCMonth() + 1, 1, 2);
    const cool = window.egAcRate(window.egGaps(readings), window.egSessions(ac));
    const row = { 'Read at (ms, Ghana time)': at, 'Service charge due (ms)': due, 'Estimate GHS per day': use ? use['GHS per day now'] : null, 'Day GHS per day': use ? use['Day GHS per day'] : null, 'Night GHS per day': use ? use['Night GHS per day'] : null, 'AC times': ac, 'AC day kWh per hour': cool.day, 'AC night kWh per hour': cool.night };
    const zero = window.egWhen(row, n(r['Credit of record (GHS)']) + added);
    return [{ ...row, 'Days left at reading': zero == null ? null : (zero - at) / 864e5, 'Zero date': zero == null ? null : new Date(zero).toISOString().slice(0, 19), Credit: n(r['Credit of record (GHS)']), 'Top-ups since': added, Method: use ? use.Method : null, 'One-day margin (GHS)': acc ? acc['One-day margin (GHS)'] : null, 'Smallest margin (GHS)': acc ? acc['Smallest margin (GHS)'] : null, 'Latest GHS per day': window.egLatest(readings), 'Time source': s(r['Time source']) }];
  }
});

dash.calc('extremes', {
  title: 'Highest and lowest use periods',
  description: 'The gaps between readings with the most and least kWh per day. Leaves out gaps under 6 hours and gaps with unknown times. Estimated if either reading is not Confirmed.',
  inputs: ['readings'],
  fn: (readings) => {
    const n = (v) => { if (v == null || v === '') return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; if (v && typeof v === 'object') v = v.number; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    const s = (v) => (v && typeof v === 'object') ? String(v.value ?? v.shown ?? '') : String(v ?? '');
    const rows = readings.map((r, i) => ({ r, before: readings[i - 1] }))
      .filter(({ r, before }) => before && n(r['Days since previous']) >= 0.25 && n(r['kWh per day']) != null)
      .map(({ r, before }) => ({
        'kWh per day': n(r['kWh per day']), 'GHS per day': n(r['Credit used per 24h (GHS)']),
        Period: s(r['Period covered (time cycle)']),
        Status: s(r['Status']) === 'Confirmed' && s(before['Status']) === 'Confirmed' ? 'Derived' : 'Estimated'
      })).sort((a, b) => b['kWh per day'] - a['kWh per day']);
    return rows.length ? [{ Kind: 'Highest', ...rows[0] }, { Kind: 'Lowest', ...rows[rows.length - 1] }] : [];
  }
});

/* Use at or above this many kWh per 24 hours is abnormal: about three times egNoAc, what the home used on 9 to 10 Dec, when the owner said the AC was off. */
window.egHigh = 10;
window.egNoAc = 3.34;
dash.calc('abnormal', {
  title: 'Normal and abnormal use',
  description: 'Sorts each period between readings by its kWh per 24 hours. Periods under 6 hours are left out. The cause of each abnormal period comes from the tracker\'s exceptions. Costs leave out the monthly service charge.',
  inputs: ['readings', 'causes'],
  fn: (readings, causes) => {
    const ms = (v) => Date.parse(String(v).slice(0, 19) + 'Z'), ends = new Map(), why = new Map(causes.map((c) => [ms(c['High-use reading']), c['High-use cause']]));
    readings.forEach((r) => ends.set(ms(r['Reading date & time']), { total: window.egNum(r['TOTAL (kWh)']), sure: r.Status === 'Confirmed' }));
    return window.egGaps(readings).filter((g) => g.days >= 0.25).map((g) => {
      const a = ends.get(g.from), b = ends.get(g.at), kwh = b.total - a.total, high = kwh / g.days >= window.egHigh;
      return { from: g.from, to: g.at, days: g.days, kwh, ghs: g.used, high, cause: high ? why.get(g.at) || 'Not known' : null, night: window.egNight(g.from, g.at) / g.days > 0.9, status: a.sure && b.sure ? 'Derived' : 'Estimated' };
    });
  }
});

dash.calc('pace', {
  title: 'Projection at the latest pace',
  description: 'When credit reaches the red level and zero if use continues at the pace of the latest period between readings.',
  inputs: ['readings', 'warnings'],
  fn: (readings, warnings) => {
    const n = (v) => { if (v == null || v === '') return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; if (v && typeof v === 'object') v = v.number; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    const s = (v) => (v && typeof v === 'object') ? String(v.value ?? v.shown ?? '') : String(v ?? '');
    const ms = (v) => { if (v && typeof v === 'object') v = v.dateTime ?? v.number ?? v.value; if (typeof v === 'number') return (v - 25569) * 864e5; return Date.parse(String(v).slice(0, 19).replace(' ', 'T') + 'Z'); };
    const r = readings.filter((q) => n(q['TOTAL (kWh)']) != null).pop();
    if (!r) return [];
    const rate = window.egLatest(readings), credit = n(r['Credit of record (GHS)']), at = ms(r['Reading date & time']);
    const levels = warnings.map((w) => n(w['Credit threshold (GHS)'])).filter((x) => x != null);
    const when = (level) => rate > 0 && isFinite(at) ? new Date(at + Math.max(credit - level, 0) / rate * 864e5).toISOString().slice(0, 19) : null;
    return [{ 'GHS per day': rate, 'Red date': levels.length ? when(Math.min(...levels)) : null, 'Zero date': when(0) }];
  }
});

dash.calc('daily', {
  title: 'Use per day between readings',
  description: 'kWh per day and GH₵ per day for each gap between meter photos.',
  inputs: ['readings'],
  fn: (readings) => {
    const n = (v) => { if (v == null || v === '') return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    return readings.filter((r) => n(r['Days since previous']) > 0).map((r) => ({
      Reading: r['Reading date & time'],
      'kWh per day': n(r['kWh used since previous']) / n(r['Days since previous']),
      'GHS per day': n(r['Credit used since previous (GHS)']) / n(r['Days since previous'])
    }));
  }
});
