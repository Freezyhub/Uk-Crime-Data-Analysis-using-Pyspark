"""Create a small SYNTHETIC extract with the police.uk column layout.

The real 65M-row file is too large for Git. This sample lets anyone run the
Spark pipeline and the tests end to end in under a minute. Its numbers are
random and must not be read as real crime statistics.

    python scripts/make_sample_data.py            # writes data/sample/sample_crimes.csv.gz
"""
import csv
import gzip
import random
from pathlib import Path

random.seed(7)
OUT = Path(__file__).resolve().parents[1] / "data" / "sample" / "sample_crimes.csv.gz"
ROWS = 60_000

FORCES = {  # force: (weight, lon, lat)
    "Metropolitan Police Service": (17, -0.12, 51.50),
    "West Yorkshire Police": (5, -1.55, 53.80),
    "Greater Manchester Police": (5, -2.24, 53.48),
    "West Midlands Police": (4, -1.89, 52.48),
    "Lancashire Constabulary": (3, -2.70, 53.76),
    "Avon and Somerset Constabulary": (3, -2.59, 51.45),
    "Police Service of Northern Ireland": (2, -5.93, 54.60),
}
CURRENT_TYPES = {
    "Anti-social behaviour": 31, "Violence and sexual offences": 18, "Criminal damage and arson": 8,
    "Other theft": 8, "Burglary": 7, "Vehicle crime": 6, "Shoplifting": 5, "Other crime": 4,
    "Public order": 4, "Drugs": 3, "Bicycle theft": 1, "Theft from the person": 1, "Robbery": 1,
    "Possession of weapons": 1,
}
OLD_LABELS = {"Violence and sexual offences": "Violent crime", "Public order": "Public disorder and weapons",
              "Possession of weapons": "Public disorder and weapons"}
OUTCOMES = ["Investigation complete; no suspect identified", "Unable to prosecute suspect",
            "Under investigation", "Offender given a caution", ""]
HEADER = ["Crime ID", "Month", "Reported by", "Falls within", "Longitude", "Latitude", "Location",
          "LSOA code", "LSOA name", "Crime type", "Last outcome category", "Context"]

months = ["2010-12"] + [f"{y}-{m:02d}" for y in range(2011, 2021) for m in range(1, 13)] + \
         [f"2021-{m:02d}" for m in range(1, 6)]


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    forces, fweights = zip(*[(f, w[0]) for f, w in FORCES.items()])
    types, tweights = zip(*CURRENT_TYPES.items())
    with gzip.open(OUT, "wt", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(HEADER)
        for i in range(ROWS):
            force = random.choices(forces, fweights)[0]
            _, lon, lat = FORCES[force]
            month = random.choice(months)
            ctype = random.choices(types, tweights)[0]
            if month < "2013-05" and ctype in OLD_LABELS:
                ctype = OLD_LABELS[ctype]
            asb = ctype == "Anti-social behaviour"
            no_coords = random.random() < 0.01
            w.writerow([
                "" if asb else f"{i:064x}",
                month, force, force,
                "" if no_coords else round(lon + random.uniform(-0.3, 0.3), 6),
                "" if no_coords else round(lat + random.uniform(-0.2, 0.2), 6),
                "On or near Sample Street", f"E0100{random.randint(1000, 9999)}", "Sample LSOA",
                ctype, "" if asb else random.choice(OUTCOMES), "",
            ])
    print(f"Wrote {ROWS:,} synthetic rows to {OUT}")


if __name__ == "__main__":
    main()
