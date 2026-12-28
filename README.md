# Electricity at a glance

A household electricity dashboard for an ECG (Electricity Company of Ghana) residential prepaid meter, by Kaakyire.

It reads a tracker spreadsheet of meter photos and top-up receipts, and shows:

- an estimated balance right now, with a margin of error tested against past readings
- credit at the last reading, and how long it should last
- top-up warnings at an amber and a red level
- average use, and the highest and lowest periods of use
- meter readings, top-ups and estimated appliance use

Prepaid credit in GH₵ is never treated as kWh. Figures are labelled Confirmed, Derived or Estimated.

## Files

- `index.html`: the page, its styles and its calculations
- `datasets/*.json`: which cells of the tracker spreadsheet each part of the page reads

## Running it

This is the source of a dashboard built on Claude, not a standalone website. The page needs Claude's dashboard runtime (`dash` and `d3`), so opening `index.html` in a browser on its own shows no figures.

To reuse it, ask Claude to build a dashboard from these files. Replace `YOUR_SHEET_ID` and `YOUR_SHEET_NODE_ID` in `datasets/` with the IDs of your own Claude Sheet. The sheet needs these tabs, with the column names the page uses:

| Tab | Cells read |
| --- | --- |
| Readings | A1:S400 |
| Dashboard | B5:H6, B9:H10 and B17:E19 |
| Purchases | A1:N200 |
| Appliances | A1:I60 |

## Privacy

No readings, receipts, meter number or spreadsheet links are stored here. Later changes to the live dashboard are not copied here automatically.
