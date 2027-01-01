/* Prints the figures the private upload page needs to show the same live balance as the website: node tools/upload-balance.cjs
   Store them in the page's database as settings/balance after each new reading. */
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
global.window = global;
for (const f of ['data.js', 'assets/dash.js', 'assets/calcs.js']) (0, eval)(fs.readFileSync(path.join(root, f), 'utf8'));
const live = window.dash.data('live')[0];
console.log(JSON.stringify({
  readAt: new Date(live['Read at (ms, Ghana time)']).toISOString().slice(0, 19), credit: live.Credit + live['Top-ups since'],
  day: live['Day GHS per day'], night: live['Night GHS per day'], acKwhPerHour: live['AC kWh per hour'], noAcKwhPerDay: window.egNoAc,
  ghsPerKwh: window.egKwh, trustDays: window.egTrust, serviceDue: new Date(live['Service charge due (ms)']).toISOString().slice(0, 19), service: window.egService
}));
