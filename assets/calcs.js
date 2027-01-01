/* The dashboard's calculations, the same as in claude-dashboard/index.html. */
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
/* Gaps between readings. Sessions that share one time are joined, because the time between them is unknown. */
window.egGaps = function (readings) {
  const num = window.egNum, out = [];
  const ms = (v) => { if (v && typeof v === 'object') v = v.dateTime ?? v.number ?? v.value; if (v && typeof v === 'object') v = v.dateTime ?? v.number; if (v == null || v === '') return NaN; if (typeof v === 'number') return (v - 25569) * 864e5; return Date.parse(String(v).slice(0, 19).replace(' ', 'T') + 'Z'); };
  let from = null, used = 0;
  const rows = readings.map((r) => ({ at: ms(r['Reading date & time']), credit: num(r['Credit of record (GHS)']), used: num(r['Credit used since previous (GHS)']) })).filter((r) => isFinite(r.at) && r.credit != null);
  rows.forEach((r, i) => {
    if (from == null) { from = r.at; return; }
    used += r.used || 0;
    if (rows[i + 1] && rows[i + 1].at <= r.at) return;
    out.push({ at: r.at, days: (r.at - from) / 864e5, used, credit: r.credit });
    from = r.at; used = 0;
  });
  return out;
};
/* GH₵ per day that each method gives from the gaps so far. */
window.egRates = function (gaps) {
  const avg = (g) => { const d = g.reduce((a, q) => a + q.days, 0); return d > 0 ? g.reduce((a, q) => a + q.used, 0) / d : null; };
  const long = gaps.filter((g) => g.days >= 0.25);
  if (!long.length) return null;
  /* The last n days up to the newest reading. A gap that began earlier counts only for its part inside them. */
  const recent = (n) => {
    const from = gaps[gaps.length - 1].at - n * 864e5;
    return avg(gaps.filter((g) => g.days > 0 && g.at > from).map((g) => { const days = Math.min(g.days, (g.at - from) / 864e5); return { days, used: g.used * days / g.days }; }));
  };
  const per = long.map((g) => g.used / g.days).sort((a, b) => a - b), k = per.length >> 1;
  const all = avg(gaps), last = avg(long.slice(-1));
  return { 'Average of the last 3 days': recent(3), 'Average of the last 7 days': recent(7), 'Average of the last 14 days': recent(14), 'Average since 5 Dec': all, 'Latest period only': last, 'Middle (median) period': per.length % 2 ? per[k] : (per[k - 1] + per[k]) / 2, 'Half average, half latest': (all + last) / 2 };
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
  description: 'Replays every reading at least 6 hours after the one before it. Each method predicts the credit used from earlier readings only, and the miss is the difference from what the meter showed. The average of the last 3 days is used, by the owner\'s choice, so that the estimate follows changes in use. The others are shown for comparison.',
  inputs: ['readings'],
  fn: (readings) => {
    const gaps = window.egGaps(readings), now = window.egRates(gaps);
    if (!now) return [];
    const misses = {};
    gaps.forEach((g, i) => { const rates = g.days >= 0.25 && window.egRates(gaps.slice(0, i)); if (rates) Object.keys(rates).forEach((m) => (misses[m] ??= []).push(Math.abs(g.used - rates[m] * g.days))); });
    const mean = (a) => a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const rows = Object.keys(now).map((m) => ({ Method: m, 'Average miss, all (GHS)': mean(misses[m]), 'Average miss, latest 8 (GHS)': mean((misses[m] || []).slice(-8)), 'GHS per day now': now[m], Checks: (misses[m] || []).length }));
    return rows.map((r) => ({ ...r, 'In use': r === rows[0] ? 'Yes' : '' }));
  }
});

dash.calc('checks', {
  title: 'Estimate against actual credit',
  description: 'For each reading at least 6 hours after the one before it, the credit the method now in use would have shown, from earlier readings only, against the credit on the meter.',
  inputs: ['readings', 'methods'],
  fn: (readings, methods) => {
    const gaps = window.egGaps(readings), used = methods.find((m) => m['In use'] === 'Yes');
    if (!used) return [];
    return gaps.map((g, i) => {
      const rates = g.days >= 0.25 && window.egRates(gaps.slice(0, i));
      if (!rates) return null;
      const miss = g.used - rates[used.Method] * g.days;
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
  description: 'Last meter credit plus any top-up logged after it, with the two rates used to count down and the margin of error. The page subtracts rate × time since the reading.',
  inputs: ['readings', 'purchases', 'methods', 'accuracy'],
  fn: (readings, purchases, methods, accuracy) => {
    const n = (v) => { if (v == null || v === '') return null; if (typeof v === 'object') v = ('number' in v) ? v.number : v.value; if (v && typeof v === 'object') v = v.number; const x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : null; };
    const s = (v) => (v && typeof v === 'object') ? String(v.value ?? v.shown ?? '') : String(v ?? '');
    const ms = (v) => { if (v && typeof v === 'object') v = v.dateTime ?? v.number ?? v.value; if (v == null || v === '') return NaN; if (typeof v === 'number') return (v - 25569) * 864e5; return Date.parse(String(v).slice(0, 19).replace(' ', 'T') + 'Z'); };
    const r = readings.filter((q) => n(q['TOTAL (kWh)']) != null).pop();
    if (!r) return [];
    const at = ms(r['Reading date & time']);
    const added = purchases.filter((p) => ms(p['Purchase date & time']) > at).reduce((a, p) => a + (n(p['Write card amount (GHS)']) || 0), 0);
    const use = methods.find((m) => m['In use'] === 'Yes'), acc = accuracy[0];
    const perDay = use ? use['GHS per day now'] : null, left = perDay > 0 ? (n(r['Credit of record (GHS)']) + added) / perDay : null;
    return [{ 'Days left at reading': left, 'Zero date': left == null ? null : new Date(at + left * 864e5).toISOString().slice(0, 19), Credit: n(r['Credit of record (GHS)']), 'Read at (ms, Ghana time)': at, 'Top-ups since': added, 'Estimate GHS per day': use ? use['GHS per day now'] : null, Method: use ? use.Method : null, 'One-day margin (GHS)': acc ? acc['One-day margin (GHS)'] : null, 'Smallest margin (GHS)': acc ? acc['Smallest margin (GHS)'] : null, 'Latest GHS per day': n(r['Credit used per 24h (GHS)']), 'Time source': s(r['Time source']) }];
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
    const rate = n(r['Credit used per 24h (GHS)']), credit = n(r['Credit of record (GHS)']), at = ms(r['Reading date & time']);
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
