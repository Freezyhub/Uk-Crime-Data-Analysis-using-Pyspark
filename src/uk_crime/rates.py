"""Join annual street-level counts to vetted mid-year force-area populations.

No extrapolation and no assumption that the observed forces cover the UK.
Rates are missing (not zero) where the denominator or coverage is missing.
"""
from __future__ import annotations

import pandas as pd


def force_year_rates(counts: pd.DataFrame, populations: pd.DataFrame) -> pd.DataFrame:
    """Return annual counts and rates per 1,000 residents, with status flags.

    Both frames must contain canonical force labels and integer calendar years.
    The population frame must use one verified all-age, all-sex resident total
    per matching territorial police force area and year.
    """
    keys = ["force", "year"]
    count_fields = keys + ["crimes", "months_covered"]
    pop_fields = keys + ["population"]
    for label, table, columns in (("counts", counts, count_fields),
                                  ("populations", populations, pop_fields)):
        if not set(columns).issubset(table.columns):
            raise ValueError(f"{label} missing required fields")
        if table[keys].isna().any().any() or table.duplicated(keys).any():
            raise ValueError(f"{label} must contain one non-null row per force/year")
        if not pd.to_numeric(table["year"], errors="coerce").notna().all():
            raise ValueError(f"{label} year must be numeric")
    out = counts[count_fields].copy()
    pop = populations[pop_fields].copy()
    out["year"] = pd.to_numeric(out["year"], errors="raise")
    pop["year"] = pd.to_numeric(pop["year"], errors="raise")
    if (out["year"] % 1 != 0).any() or (pop["year"] % 1 != 0).any():
        raise ValueError("year must be integral")
    for col in ["crimes", "months_covered"]:
        out[col] = pd.to_numeric(out[col], errors="raise")
        if out[col].isna().any() or (out[col] % 1 != 0).any():
            raise ValueError(f"{col} must be an integer")
    if (out["crimes"] < 0).any() or not out["months_covered"].between(1, 12).all():
        raise ValueError("invalid count or month coverage")
    pop["population"] = pd.to_numeric(pop["population"], errors="raise")
    if pop["population"].isna().any() or (~pop["population"].between(1, 100_000_000)).any() or (pop["population"] % 1 != 0).any():
        raise ValueError("population must be a positive integer")
    result = out.merge(pop, on=keys, how="left", validate="one_to_one")
    result["status"] = "complete"
    result.loc[result["population"].isna(), "status"] = "missing_population"
    result.loc[result["months_covered"] != 12, "status"] = "incomplete_year"
    result["records_per_1000_residents"] = (
        1000 * result["crimes"] / result["population"]
    ).where(result["status"] == "complete")
    return result.sort_values(keys).reset_index(drop=True)
