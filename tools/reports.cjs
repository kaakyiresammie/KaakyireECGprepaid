/* Saves the reports as PDF files in reports/, one for each choice in the report picker: all readings, each year and each month.
   Run it after build.py: node tools/reports.cjs   (needs Playwright with Chromium) */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const root = path.join(__dirname, '..'), out = path.join(root, 'reports');

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.addInitScript(() => sessionStorage.setItem('opened', '1')); /* no opening animation: its dark backdrop would print */
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href + '#usage');
  await page.evaluate(() => document.documentElement.classList.add('only-report'));
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  for (const period of await page.$$eval('#report-period option', (all) => all.map((o) => o.value))) {
    await page.selectOption('#report-period', period);
    await page.pdf({ path: path.join(out, `electricity-report-${period}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
    console.log(`Saved reports/electricity-report-${period}.pdf`);
  }
  await browser.close();
})();
