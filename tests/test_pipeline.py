"""Unit tests for the Spark pipeline, run on a handful of hand-written rows.

    pytest -q
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from uk_crime import build_aggregates, build_spark, data_quality, load_crimes  # noqa: E402

HEADER = ("Crime ID,Month,Reported by,Falls within,Longitude,Latitude,Location,LSOA code,"
          "LSOA name,Crime type,Last outcome category,Context")
ROWS = [
    # Month in the raw yyyy-MM form and in the yyyy-MM-dd hh:mm:ss form some exports use
    ",2010-12,Force A,Force A,-0.1,51.5,x,E1,n,Anti-social behaviour,,",
    "id1,2010-12-01 00:00:00,Force A,Force A,-0.1,51.5,x,E1,n,Violent crime,Under investigation,",
    "id2,2011-01,Force A,Force A,-0.1,51.5,x,E1,n,Public disorder and weapons,,",
    "id3,2011-02,Force B,Force B,,,x,E2,n,Burglary,,",
    "id3,2011-02,Force B,Force B,10.0,10.0,x,E2,n,Burglary,,",       # duplicate id, outside UK
    "id4,2014-03,Force B,Force B,-2.2,53.4,x,E2,n,Violence and sexual offences,,",
    "id5,2014-03,Force B,Force B,-2.2,53.4,x,E2,n,Possession of weapons,,",
]


@pytest.fixture(scope="session")
def spark():
    s = build_spark("uk-crime-tests", driver_memory="1g")
    yield s
    s.stop()


@pytest.fixture(scope="session")
def crimes(spark, tmp_path_factory):
    path = tmp_path_factory.mktemp("data") / "crimes.csv"
    path.write_text(HEADER + "\n" + "\n".join(ROWS) + "\n", encoding="utf-8")
    return load_crimes(spark, path).cache()


def test_months_parse_in_both_formats(crimes):
    assert crimes.where("month IS NULL").count() == 0
    assert {r.year for r in crimes.select("year").distinct().collect()} == {2010, 2011, 2014}


def test_old_categories_are_harmonised(crimes):
    types = {r.crime_type for r in crimes.select("crime_type").distinct().collect()}
    assert "Violent crime" not in types
    assert "Public disorder and weapons" not in types
    assert "Public order and weapons" in types
    raw = {r.crime_type_raw for r in crimes.select("crime_type_raw").distinct().collect()}
    assert "Violent crime" in raw  # original label is kept for auditing


def test_yearly_counts_report_months_covered(crimes):
    yearly = {r.year: r for r in build_aggregates(crimes)["yearly_counts"].collect()}
    assert yearly[2010].crimes == 2 and yearly[2010].months_covered == 1
    assert yearly[2011].crimes == 3 and yearly[2011].months_covered == 2
    assert yearly[2011].avg_per_month == 2  # 1.5 rounds half-up to 2


def test_type_shares_sum_to_100(crimes):
    shares = [r.share_pct for r in build_aggregates(crimes)["crime_type_counts"].collect()]
    assert sum(shares) == pytest.approx(100, abs=0.05)


def test_force_shares_sum_to_100_per_force(crimes):
    df = build_aggregates(crimes)["force_crime_type_counts"].toPandas()
    for _, total in df.groupby("force")["share_of_force_pct"].sum().items():
        assert total == pytest.approx(100, abs=0.05)


def test_data_quality_flags(crimes):
    dq = data_quality(crimes).collect()[0]
    assert dq.rows == 7
    assert dq.missing_crime_id == 1
    assert dq.missing_coordinates == 1
    assert dq.coordinates_outside_uk == 1
    assert dq.duplicate_crime_ids == 1


def test_force_year_counts_and_coverage(crimes):
    result = {(r.force, r.year): (r.crimes, r.months_covered)
              for r in build_aggregates(crimes)["force_year_counts"].collect()}
    assert result[("Force A", 2010)] == (2, 1)
    assert result[("Force A", 2011)] == (1, 1)
    assert result[("Force B", 2011)] == (2, 1)
    assert result[("Force B", 2014)] == (2, 1)
