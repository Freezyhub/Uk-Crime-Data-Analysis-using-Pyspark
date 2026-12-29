"""Synthetic fixtures only: no figures here represent actual crime or population."""
import sys
from pathlib import Path
import unittest
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "uk_crime"))
from rates import force_year_rates


class ForceRateTests(unittest.TestCase):
    def setUp(self):
        self.counts = pd.DataFrame([
            ("A", 2020, 100, 12), ("B", 2020, 100, 6), ("C", 2020, 15, 12)
        ], columns=["force", "year", "crimes", "months_covered"])
        self.pop = pd.DataFrame([
            ("A", 2020, 2000), ("B", 2020, 500)
        ], columns=["force", "year", "population"])

    def test_complete_year(self):
        result = force_year_rates(self.counts, self.pop).set_index("force")
        self.assertEqual(result.loc["A", "records_per_1000_residents"], 50)
        self.assertTrue(pd.isna(result.loc["B", "records_per_1000_residents"]))
        self.assertTrue(pd.isna(result.loc["C", "records_per_1000_residents"]))
        self.assertEqual(result.loc["B", "status"], "incomplete_year")
        self.assertEqual(result.loc["C", "status"], "missing_population")

    def test_duplicate_denominator_rejected(self):
        with self.assertRaises(ValueError):
            force_year_rates(self.counts, pd.concat([self.pop, self.pop.iloc[[0]]]))

    def test_nonpositive_denominator_rejected(self):
        self.pop.loc[0, "population"] = 0
        with self.assertRaises(ValueError):
            force_year_rates(self.counts, self.pop)

    def test_invalid_month_coverage_rejected(self):
        self.counts.loc[0, "months_covered"] = 13
        with self.assertRaises(ValueError):
            force_year_rates(self.counts, self.pop)


if __name__ == "__main__":
    unittest.main()
