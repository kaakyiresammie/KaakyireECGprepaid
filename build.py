#!/usr/bin/env python3
"""Builds the public website from an .xlsx export of the tracker spreadsheet.

    EG_HASH_KEY=<private key> python3 build.py tracker.xlsx
    python3 build.py --ac

Both put the AC times from ac.json, which the owner's phone saves, into data.js.
The second form changes nothing else and needs no spreadsheet.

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
        "Purchase date & time", "Amount paid (GHS)", "Credit after (GHS)", "Units (kWh)", "Receipt ref", "Status",
        "Write card amount (GHS)"]),
    "appliances": ("Appliances", "A1:I60", ["Appliance", "Usage pattern", "Est. kWh per day"]),
    "causes": ("Exceptions & audit", "A1:G400", ["High-use reading", "High-use cause"]),
}
HASHED = {"Receipt ref"}
# The owner's upload page. Only the owner can open it, so its address may be public.
UPLOAD_PAGE = "https://claude.ai/artifact/Ftc3H1bYPExtp4T5vP1Hup"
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


def version_of(data):
    """Changes with every change, which makes browsers fetch the new files."""
    parts = [data.encode()] + [p.read_bytes() for p in [ROOT / "page.html", *sorted((ROOT / "assets").glob("*.*s"))]]
    return hashlib.sha256(b"".join(parts)).hexdigest()[:8]


def as_script(datasets):
    return "window.EG_DATA = " + json.dumps({"datasets": datasets}, ensure_ascii=False, indent=1) + ";\n"


def published():
    """The datasets in the current data.js."""
    text = (ROOT / "data.js").read_text(encoding="utf-8")
    return json.loads(text[text.index("{"):text.rindex(";")])["datasets"]


def ac_times():
    """The AC times in ac.json: [{"on", "off", "gone", "at"}], off null while the AC is on, gone if deleted."""
    path, rows = ROOT / "ac.json", []
    for s in json.loads(path.read_text(encoding="utf-8")) if path.exists() else []:
        if s.get("gone"):
            continue
        on = datetime.datetime.strptime(s["on"][:19], "%Y-%m-%dT%H:%M:%S")
        off = datetime.datetime.strptime(s["off"][:19], "%Y-%m-%dT%H:%M:%S") if s.get("off") else None
        if off and off < on:
            sys.exit(f"The AC goes off before it goes on: {on}")
        rows.append({"AC on": on.isoformat(), "AC off": off and off.isoformat()})
    return sorted(rows, key=lambda r: r["AC on"])


def update_ac():
    rows = ac_times()
    data = as_script({**published(), "ac": rows})
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    old = re.search(r"data\.js\?v=(\w+)", html).group(1)
    (ROOT / "data.js").write_text(data, encoding="utf-8")
    (ROOT / "index.html").write_text(html.replace("?v=" + old, "?v=" + version_of(data)), encoding="utf-8")
    print(f"Updated with {len(rows)} AC times.")


def main():
    if sys.argv[1:] == ["--ac"]:
        return update_ac()
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    key = os.environ.get("EG_HASH_KEY")
    if not key:
        sys.exit("Set EG_HASH_KEY to the private key first. Never commit it.")

    def hashed(value):
        return hmac.new(key.encode(), str(value).encode(), hashlib.sha256).hexdigest()[:8]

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

    datasets["ac"] = ac_times()

    now = datetime.datetime.now(datetime.timezone.utc)  # Ghana is on UTC
    data = as_script(datasets)
    version = version_of(data)

    html = (ROOT / "page.html").read_text(encoding="utf-8")
    fill = {"meter": hashed(profile["Meter ID / number"]), "updated": f"{now:%-d %b %Y, %-I:%M %p}", "version": version}
    for name, value in fill.items():
        html = html.replace("{{" + name + "}}", value)

    for text in (data, html):
        leaks = [p for p in private if p.lower() in text.lower()]
        leaks += re.findall(r"IMG_\w+|claude\.ai/\S+", text.replace(UPLOAD_PAGE + '"', ""))
        if leaks:
            sys.exit(f"Stopped: {len(leaks)} private value(s) would be published. Nothing was written.")
    (ROOT / "data.js").write_text(data, encoding="utf-8")
    (ROOT / "index.html").write_text(html, encoding="utf-8")
    print(f"Built with {len(datasets['readings'])} readings and {len(datasets['purchases'])} top-ups.")


if __name__ == "__main__":
    main()
