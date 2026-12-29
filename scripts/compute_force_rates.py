"""Usage: python scripts/compute_force_rates.py counts.csv populations.csv rates.csv"""
from pathlib import Path
import sys
import argparse
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "uk_crime"))
from rates import force_year_rates

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("counts", type=Path)
parser.add_argument("populations", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
out = force_year_rates(pd.read_csv(args.counts), pd.read_csv(args.populations))
args.output.parent.mkdir(parents=True, exist_ok=True)
out.to_csv(args.output, index=False)
print(out["status"].value_counts().to_string())
