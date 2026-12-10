"""Build a compact PIN code index from the All India Pincode Directory (Department of Posts).

Input: the directory CSV (columns: CircleName, RegionName, DivisionName, OfficeName, Pincode,
OfficeType, Delivery, District, StateName, Latitude, Longitude). Source: data.gov.in
"All India Pincode Directory" (GODL-India). The data.gov.in catalogue has no live API, so
download the CSV and run this script.

Output: one JSON object keyed by PIN code, with the state, district names seen for that PIN,
the mean office coordinates, and the office count. PINs that span more than one district are
kept, with every district listed, so callers can tell the ambiguity.

Usage: python3 scripts/geo/build-pincode-index.py <pincode.csv> <out.json>
"""
import csv
import json
import sys
from collections import defaultdict


def build(rows):
    acc = {}
    for r in rows:
        pin = (r.get("Pincode") or "").strip()
        if len(pin) != 6 or not pin.isdigit():
            continue
        entry = acc.setdefault(pin, {"states": set(), "districts": set(), "lat": [], "lng": [], "offices": 0})
        entry["states"].add(r["StateName"].strip())
        entry["districts"].add(r["District"].strip())
        entry["offices"] += 1
        try:
            lat, lng = float(r["Latitude"]), float(r["Longitude"])
            if lat and lng:
                entry["lat"].append(lat)
                entry["lng"].append(lng)
        except (TypeError, ValueError):
            pass
    index = {}
    for pin, e in sorted(acc.items()):
        lat = round(sum(e["lat"]) / len(e["lat"]), 5) if e["lat"] else None
        lng = round(sum(e["lng"]) / len(e["lng"]), 5) if e["lng"] else None
        index[pin] = {
            "state": sorted(e["states"])[0],
            "districts": sorted(e["districts"]),
            "lat": lat,
            "lng": lng,
            "offices": e["offices"],
        }
    return index


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 2
    with open(argv[1], encoding="utf-8", newline="") as f:
        index = build(csv.DictReader(f))
    with open(argv[2], "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {len(index)} PIN codes to {argv[2]}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
