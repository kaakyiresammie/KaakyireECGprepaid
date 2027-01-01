# Electricity at a glance

A household electricity dashboard for an ECG (Electricity Company of Ghana) residential prepaid meter, by Kaakyire. It is a plain website: it opens in any browser, with no sign-in.

It shows:

- an estimated balance right now, with a margin of error tested against past readings
- credit at the last reading, and how long it should last
- top-up warnings at an amber and a red level
- average use, and the highest and lowest periods of use
- meter readings, top-ups and estimated appliance use
- reports for a month, a year or all readings, to download as a PDF or CSV file: money spent on prepaid, average use, highest and lowest period and week

Prepaid credit in GH₵ is never treated as kWh. Figures are labelled Confirmed, Derived or Estimated.

## Files

- `index.html` and `data.js`: the website and its figures. `build.py` writes both, so do not edit them by hand.
- `page.html`: the page layout that `build.py` fills in
- `assets/`: styles, calculations, drawing code and the chart library (D3)
- `build.py`: rebuilds the website from the tracker spreadsheet
- `reports/`: the month, year and overall reports as PDF files, written by `tools/reports.cjs`
- `manifest.webmanifest`: lets a phone add the website to its home screen. If the name or icon changes, give the icon files new names and raise `?v=` on the manifest link in `page.html`, or phones keep installing the old one from their cache.
- `claude-dashboard/`: the source of the original dashboard on Claude. The website does not use it, but `assets/calcs.js` holds the same calculations.

## Updating after new readings

1. Download the tracker spreadsheet as an .xlsx file. Keep it out of this repository.
2. Install the one requirement: `pip install openpyxl`
3. Run `EG_HASH_KEY=<private key> python3 build.py path/to/tracker.xlsx`. Use the same key each time, so the hashed IDs stay the same.
4. Run `node tools/reports.cjs` to write the PDF reports. It needs [Playwright](https://playwright.dev) with Chromium.
5. Commit and push `index.html`, `data.js` and `reports/`. GitHub Pages updates in a minute or two.

The estimated balance counts down by itself between updates. Everything else changes only when the website is rebuilt.

## AC times

The round AC button on Home is red while the AC is on. Pushes are kept in that browser only (`assets/ac.js`), so no sign-in is needed and visitors change nothing. The AC times published in `data.js` come from the private page on Claude. `python3 build.py --ac ac.json` puts those times into `data.js` without the spreadsheet; then commit and push `index.html` and `data.js`. The estimate counts recorded AC hours by themselves and uses average rates elsewhere. `node tools/upload-balance.cjs` prints the figures the upload page needs to show the same balance.

## Uploading photos

The Upload button opens a private page on Claude that only the owner can open, signed in. Meter photos go there and never into this repository. Readings appear here after they are logged and the website is rebuilt.

## Privacy

This repository and the website are public. Dates, times, credit, kWh and GH₵ figures are published, and so are the times the AC went on and off. The meter number and receipt numbers appear only as hashes made with a private key. The customer account, GEO code, photo names and spreadsheet link are left out. `build.py` stops if any of these would be published.
