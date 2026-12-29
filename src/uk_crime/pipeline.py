"""PySpark pipeline for police.uk street-level crime data.

Reads the raw extract with an explicit schema, cleans and harmonises it, and
produces the small aggregate tables the analysis notebook works from.

    spark = build_spark()
    crimes = load_crimes(spark, "data/all_crimes21_hdr.txt.gz")
    tables = build_aggregates(crimes)
    write_aggregates(tables, "outputs/aggregates")
"""
from __future__ import annotations

from pathlib import Path

from pyspark.sql import DataFrame, SparkSession, Window
from pyspark.sql import functions as F
from pyspark.sql import types as T

# Column layout of the police.uk street-level CSV files.
RAW_SCHEMA = T.StructType([
    T.StructField("Crime ID", T.StringType()),
    T.StructField("Month", T.StringType()),
    T.StructField("Reported by", T.StringType()),
    T.StructField("Falls within", T.StringType()),
    T.StructField("Longitude", T.DoubleType()),
    T.StructField("Latitude", T.DoubleType()),
    T.StructField("Location", T.StringType()),
    T.StructField("LSOA code", T.StringType()),
    T.StructField("LSOA name", T.StringType()),
    T.StructField("Crime type", T.StringType()),
    T.StructField("Last outcome category", T.StringType()),
    T.StructField("Context", T.StringType()),
])

# police.uk changed its categories in 2013. Older labels are folded into the
# current ones so that counts are comparable across the whole period.
CRIME_TYPE_HARMONISATION = {
    "Violent crime": "Violence and sexual offences",
    "Public disorder and weapons": "Public order and weapons",
    "Public order": "Public order and weapons",
    "Possession of weapons": "Public order and weapons",
}

# Rough bounding box for the UK, used to flag implausible coordinates.
UK_LON = (-8.7, 1.8)
UK_LAT = (49.8, 60.9)


def build_spark(app_name: str = "uk-crime-analysis", driver_memory: str = "4g") -> SparkSession:
    return (
        SparkSession.builder.appName(app_name)
        .config("spark.driver.memory", driver_memory)
        .config("spark.sql.shuffle.partitions", "64")
        .config("spark.sql.session.timeZone", "UTC")
        .getOrCreate()
    )


def load_crimes(spark: SparkSession, path: str | Path) -> DataFrame:
    """Read the raw CSV (plain or .gz) and return a cleaned, typed DataFrame.

    Output columns use snake_case. `month` is the first day of the month the
    crime was recorded in; `crime_type` is harmonised and `crime_type_raw`
    keeps the original label.
    """
    raw = spark.read.csv(str(path), header=True, schema=RAW_SCHEMA, mode="PERMISSIVE")

    # Raw files hold "2010-12"; some exports hold "2010-12-01 00:00:00".
    # The first seven characters are "yyyy-MM" in both cases.
    month_col = F.to_date(F.substring(F.trim(F.col("Month")), 1, 7), "yyyy-MM")
    mapping = F.create_map(*[F.lit(x) for kv in CRIME_TYPE_HARMONISATION.items() for x in kv])
    crime_type = F.trim(F.col("Crime type"))

    return raw.select(
        F.col("Crime ID").alias("crime_id"),
        month_col.alias("month"),
        F.trim(F.col("Falls within")).alias("force"),
        F.col("Longitude").alias("longitude"),
        F.col("Latitude").alias("latitude"),
        F.col("LSOA code").alias("lsoa_code"),
        crime_type.alias("crime_type_raw"),
        F.coalesce(mapping[crime_type], crime_type).alias("crime_type"),
        F.col("Last outcome category").alias("last_outcome"),
    ).withColumn("year", F.year("month"))


def data_quality(crimes: DataFrame) -> DataFrame:
    """One-row summary of completeness and validity checks."""
    in_uk = (
        F.col("longitude").between(*UK_LON) & F.col("latitude").between(*UK_LAT)
    )
    return crimes.agg(
        F.count(F.lit(1)).alias("rows"),
        F.sum(F.col("month").isNull().cast("int")).alias("missing_month"),
        F.sum(F.col("force").isNull().cast("int")).alias("missing_force"),
        F.sum(F.col("crime_type").isNull().cast("int")).alias("missing_crime_type"),
        F.sum(F.col("crime_id").isNull().cast("int")).alias("missing_crime_id"),
        F.sum(F.col("longitude").isNull().cast("int")).alias("missing_coordinates"),
        F.sum((F.col("longitude").isNotNull() & ~in_uk).cast("int")).alias("coordinates_outside_uk"),
        (F.count("crime_id") - F.countDistinct("crime_id")).alias("duplicate_crime_ids"),
        F.min("month").alias("first_month"),
        F.max("month").alias("last_month"),
    )


def build_aggregates(crimes: DataFrame) -> dict[str, DataFrame]:
    """Aggregate tables used by the notebook and the web dashboard."""
    valid = crimes.where(F.col("month").isNotNull() & F.col("crime_type").isNotNull())

    monthly = valid.groupBy("month").agg(F.count(F.lit(1)).alias("crimes")).orderBy("month")

    yearly = (
        valid.groupBy("year")
        .agg(F.count(F.lit(1)).alias("crimes"), F.countDistinct("month").alias("months_covered"))
        .withColumn("avg_per_month", F.round(F.col("crimes") / F.col("months_covered")))
        .orderBy("year")
    )

    by_type = (
        valid.groupBy("crime_type").agg(F.count(F.lit(1)).alias("crimes"))
        .withColumn("share_pct", F.round(100 * F.col("crimes") / F.sum("crimes").over(Window.partitionBy()), 2))
        .orderBy(F.desc("crimes"))
    )

    raw_type = valid.groupBy("crime_type_raw").agg(F.count(F.lit(1)).alias("crimes")).orderBy(F.desc("crimes"))

    by_force = valid.groupBy("force").agg(F.count(F.lit(1)).alias("crimes")).orderBy(F.desc("crimes"))

    force_type = (
        valid.groupBy("force", "crime_type").agg(F.count(F.lit(1)).alias("crimes"))
        .withColumn("share_of_force_pct",
                    F.round(100 * F.col("crimes") / F.sum("crimes").over(Window.partitionBy("force")), 2))
        .orderBy("force", F.desc("crimes"))
    )

    force_year = (
        valid.where(F.col("force").isNotNull())
        .groupBy("force", "year")
        .agg(F.count(F.lit(1)).alias("crimes"), F.countDistinct("month").alias("months_covered"))
        .orderBy("force", "year")
    )

    type_year = valid.groupBy("year", "crime_type").agg(F.count(F.lit(1)).alias("crimes")).orderBy("year", "crime_type")

    return {
        "monthly_counts": monthly,
        "yearly_counts": yearly,
        "crime_type_counts": by_type,
        "crime_type_raw_counts": raw_type,
        "force_counts": by_force,
        "force_crime_type_counts": force_type,
        "crime_type_by_year": type_year,
        "force_year_counts": force_year,
    }


def write_aggregates(tables: dict[str, DataFrame], out_dir: str | Path) -> None:
    """Write each aggregate as a single CSV file (they are small)."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, df in tables.items():
        df.toPandas().to_csv(out / f"{name}.csv", index=False)

