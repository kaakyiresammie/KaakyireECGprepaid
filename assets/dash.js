/* Runs the calculations in calcs.js on the rows in data.js, each once.
   Nothing is fetched and nothing is sent anywhere. */
(function () {
  const rows = window.EG_DATA.datasets, calcs = {}, done = {};
  window.dash = {
    calc(id, spec) { calcs[id] = spec; },
    data(id) {
      if (rows[id]) return rows[id];
      if (!(id in done)) done[id] = calcs[id].fn(...calcs[id].inputs.map(window.dash.data));
      return done[id];
    }
  };
})();
