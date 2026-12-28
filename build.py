#!/usr/bin/env python3
"""Builds the public website from an .xlsx export of the tracker spreadsheet.

    EG_HASH_KEY=<private key> python3 build.py tracker.xlsx

Writes index.html and data.js. Only the columns listed in COLUMNS are published.
The meter number and receipt numbers are replaced by keyed hashes. The build
stops, writing nothing, if any private value would still end up in the website.
"""
import datetime
import hashlib
import hmac
import json
import os
import pathlib
import re
import sys

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parent

# dataset: (tab, cells, columns the website shows)
COLUMNS = {
    "readings": ("Readings", "A1:S400", [
        "Reading date & time", "TOTAL (kWh)", "Credit of record (GHS)", "kWh used since previous",
        "Days since previous", "kWh per day", "Top-ups since previous (GHS)", "Credit used since previous (GHS)",
        "MONTHLY (kWh)", "Status", "Credit used per 24h (GHS)", "Time source", "Period covered (time cycle)"]),
    "kpis": ("Dashboard", "B5:H6", [
        "Current credit (GHS)", "Last reading", "TOTAL register (kWh)", "December spend (GHS)",
        "Avg daily use (kWh)", "Credit used per day (GHS)", "Days of credit left"]),
    "kpis2": ("Dashboard", "B9:H10", ["Est. next top-up", "Avg cost per kWh (GHS)"]),
    "warnings": ("Dashboard", "B17:E19", [
        "Level", "Credit threshold (GHS)", "Status now", "Est. date reached"]),
    "purchases": ("Purchases", "A1:N200", [
        "Purchase date & time", "Amount paid (GHS)", "Credit after (GHS)", "Units (kWh)", "Receipt ref", "Status"]),
    "appliances": ("Appliances", "A1:I60", ["Appliance", "Usage pattern", "Est. kWh per day"]),
}
HASHED = {"Receipt ref"}
PRIVATE_FIELDS = {"Meter ID / number", "GEO code", "Account name on receipt"}


def plain(value):
    """A cell as JSON: dates as local ISO text, to the second."""
    if isinstance(value, datetime.datetime):
        return (value + datetime.timedelta(milliseconds=500)).replace(microsecond=0).isoformat()
    if isinstance(value, datetime.date):
        return value.isoformat()
    if isinstance(value, datetime.timedelta):
        return value.total_seconds() / 86400
    if isinstance(value, str):
        return value.lstrip("'") or None
    return value


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    key = os.environ.get("EG_HASH_KEY")
    if not key:
        sys.exit("Set EG_HASH_KEY to the private key first. Never commit it.")

    def hashed(value):
        return "ID-" + hmac.new(key.encode(), str(value).encode(), hashlib.sha256).hexdigest()[:8]

    book = openpyxl.load_workbook(sys.argv[1], data_only=True)
    private = {key}
    profile = {r[0].value: plain(r[1].value) for r in book["Meter profile"]["A2:B60"] if r[0].value}
    for field in PRIVATE_FIELDS:
        if not profile.get(field):
            sys.exit(f"Meter profile has no '{field}', so the privacy check cannot run.")
        private.add(str(profile[field]))

    datasets = {}
    for name, (tab, cells, wanted) in COLUMNS.items():
        grid = [[plain(c.value) for c in row] for row in book[tab][cells]]
        missing = [w for w in wanted if w not in grid[0]]
        if missing:
            sys.exit(f"{tab} {cells} has no column {missing}")
        rows = []
        for line in grid[1:]:
            row = dict(zip(grid[0], line))
            if row[wanted[0]] is None:
                continue
            for column in HASHED & row.keys():
                if row[column] is not None:
                    private.add(str(row[column]))
                    row[column] = hashed(row[column])
            rows.append({w: row[w] for w in wanted})
        if not rows:
            sys.exit(f"{tab} {cells} gave no rows")
        datasets[name] = rows

    now = datetime.datetime.now(datetime.timezone.utc)  # Ghana is on UTC
    data = "window.EG_DATA = " + json.dumps({"datasets": datasets}, ensure_ascii=False, indent=1) + ";\n"
    version = hashlib.sha256(data.encode()).hexdigest()[:8]

    page = (ROOT / "claude-dashboard" / "index.html").read_text(encoding="utf-8")
    old = "<p>ECG prepaid meter · live from your tracker</p>"
    if page.count(old) != 1:
        sys.exit("The heading line in claude-dashboard/index.html changed; update build.py to match.")
    page = page.replace(old, f"<p>ECG prepaid meter {hashed(profile['Meter ID / number'])} · updated {now:%-d %b %Y, %-I:%M %p}</p>")
    page = re.sub(r'<meta name="dash-[^>]*>\n', "", page)
    split = page.index('<div class="eg">')
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Electricity at a glance</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>⚡</text></svg>">
<link rel="stylesheet" href="assets/site.css">
{page[:split].strip()}
<script src="assets/d3.min.js"></script>
<script src="data.js?v={version}"></script>
<script src="assets/dash.js"></script>
</head>
<body>
{page[split:].strip()}
</body>
</html>
"""
    for text in (data, html):
        leaks = [p for p in private if p.lower() in text.lower()]
        leaks += re.findall(r"IMG_\w+|claude\.ai/\S+", text)
        if leaks:
            sys.exit(f"Stopped: {len(leaks)} private value(s) would be published. Nothing was written.")
    (ROOT / "data.js").write_text(data, encoding="utf-8")
    (ROOT / "index.html").write_text(html, encoding="utf-8")
    print(f"Built with {len(datasets['readings'])} readings and {len(datasets['purchases'])} top-ups.")


if __name__ == "__main__":
    main()
