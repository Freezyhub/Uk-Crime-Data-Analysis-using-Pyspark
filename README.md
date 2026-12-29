# UK Street-Level Crime, 2010–2021 (PySpark)

**[▶ Project website](https://freezyhub.github.io/Uk-Crime-Data-Analysis-using-Pyspark/)** · **[Notebook](notebooks/UK_Crime_Data_Analysis.ipynb)**

An analysis of **65,078,250** police.uk street-level crime records with PySpark. It asks how recorded crime changed over a decade, which crime types dominate, which police forces record the most, and whether the large forces differ in their mix of crime.

![PySpark](https://img.shields.io/badge/PySpark-3.5-1F6A8C) ![pandas](https://img.shields.io/badge/pandas-Matplotlib-1F6A8C) ![tests](https://img.shields.io/badge/tests-pytest-1F6A8C)

## Key findings

![Recorded crime per year, 2011 to 2020](outputs/figures/01_yearly_trend.png)

| Question | Answer |
|---|---|
| How has recorded crime changed? | Not a steady decline. Records fell **16%** from 2011 to 2014, rose **17%** to a 2017–2018 peak, then eased **3.5%** by 2020. |
| What is recorded most? | Anti-social behaviour (**31%**) and violence & sexual offences (**20%**) make up half of all records. |
| Where? | The Metropolitan Police Service records **17%** of all UK records, 3.6× the next force. |
| Do forces differ? | Yes. Anti-social behaviour is **41%** of Lancashire's records but **24%** of West Yorkshire's and West Midlands'. The Met has more theft and vehicle crime than the national mix. |

![Anti-social behaviour share by force](outputs/figures/04_asb_share_by_force.png)

## Approach

```
raw extract (65M rows, .csv.gz)
  └─ load_crimes()        explicit schema, month parsing, category harmonisation      ┐
  └─ data_quality()       missing values, duplicate IDs, coordinates outside the UK   │ PySpark
  └─ build_aggregates()   yearly/monthly counts, crime types, forces, force × type    ┘
        └─ notebook        pandas + Matplotlib: trend, mix and force comparisons
```

* **Explicit schema** instead of `inferSchema`, which saves a full extra pass over 65M rows and keeps types stable.
* **Category harmonisation.** police.uk renamed categories in 2013 ("Violent crime" became "Violence and sexual offences", for example). Old labels are mapped to current ones so totals are comparable over time.
* **Partial years are excluded from trends.** The extract holds only December 2010 and part of 2021.
* **Shares, not just counts.** Forces are compared on the share of their records in each category, because raw counts mostly reflect population size.

## Repository layout

| Path | Contents |
|---|---|
| `src/uk_crime/pipeline.py` | PySpark loading, cleaning, data-quality checks and aggregation |
| `tests/test_pipeline.py` | Unit tests for parsing, harmonisation, aggregation and quality checks |
| `notebooks/UK_Crime_Data_Analysis.ipynb` | The analysis, with findings, charts and limitations |
| `outputs/full_run_2010_2021/` | Aggregate results from the full 65M-row run (see the README there) |
| `outputs/figures/` | Charts used in this README and the report |
| `scripts/make_sample_data.py` | Generates a small **synthetic** extract for trying the pipeline |
| `data/sample/sample_crimes.csv.gz` | That synthetic sample (60,000 random rows; not real statistics) |
| `docs/` | Project website (GitHub Pages): overview, dashboard, pipeline, insights, data |
| `scripts/build_site_data.py` | Builds the website's data and code snippets from the results and source |
| `scripts/run_demo.py` | Serves the website locally |

## Project website

The `docs/` folder is a five-page site, published with GitHub Pages:

| Page | What it shows |
|---|---|
| **Overview** | Summary, the problem, who benefits, the industry skills used, and the author profile |
| **Dashboard** | Trend (full years or all years), year-on-year change, crime mix with and without harmonisation, force explorer, anti-social behaviour by force |
| **Pipeline** | Animated pipeline stages, the real code (copied from `src/` and `tests/` at build time), a replay of the test run, data-quality checks and a live reconciliation |
| **Insights** | Five findings calculated live from the data, recommendations by audience, and limitations |
| **Data** | Browse every table and view, download as Excel, CSV (ZIP), JSON or SQLite, and correct the results |

The results load into an SQLite database in the visitor's browser (sql.js). Editing is locked: a visitor requests access, the owner gets an email, and approves it on `approve.html` with a private key that never leaves their computer. The approval link unlocks editing in that visitor's browser only, and every change updates the dashboard, insights and quality checks.

Run it locally:

```bash
python scripts/run_demo.py
```

After changing the pipeline or the saved results, rebuild the site data:

```bash
python scripts/build_site_data.py
```

## How to run it

Requires Python 3.10+ and Java 17 (for Spark).

```bash
pip install -r requirements.txt
```

```bash
pytest -q
```

Open the notebook. With no raw data it loads the saved results of the full run:

```bash
jupyter notebook notebooks/UK_Crime_Data_Analysis.ipynb
```

To run the full Spark pipeline, download the street-level files from [data.police.uk](https://data.police.uk/data/) into one CSV (or `.csv.gz`) and point the notebook at it. To try the pipeline quickly on the synthetic sample, use `data/sample/sample_crimes.csv.gz`:

```bash
UK_CRIME_DATA=data/sample/sample_crimes.csv.gz jupyter notebook notebooks/UK_Crime_Data_Analysis.ipynb
```

## Population-adjusted extension

The Spark pipeline now also emits `force_year_counts.csv` with the count and distinct months per force/year. To calculate rates, provide a curated CSV `force,year,population` using consistent canonical territorial force names and all-age, all-sex totals from the [ONS mid-year police force area population estimates](https://www.ons.gov.uk/peoplepopulationandcommunity/populationandmigration/populationestimates/adhocs/3567populationestimatesforpoliceforceareasinenglandandwalesbysingleyearofageandsexmid2011tomid2025). The source covers England and Wales. Preserve the ONS source date and document any force-name mapping. Exclude non-territorial forces and areas without a comparable denominator rather than assuming a population.

```bash
python scripts/compute_force_rates.py outputs/aggregates/force_year_counts.csv data/force_populations.csv outputs/force_rates.csv
python tests/test_rates.py
```

The result reports records per 1,000 residents, only for complete 12-month years with a matched positive denominator. Missing rates remain blank with a status flag. This is an analytical extension, not an update to the saved full-run figures; those remain counts until the original extraction and verified population join have been run. Resident rates do not measure victimisation risk or account for commuter/tourist populations, differences in coverage, or recording practices.

## Limitations

* **Counts, not rates.** Population data is not joined yet, so force comparisons show volume rather than risk. The optional population-adjusted extension above supports a verified ONS population join; published dashboard results remain unadjusted.
* **Recorded crime only.** Changes in recording practice affect counts. The Crime Survey for England and Wales measures prevalence better.
* The saved results keep the top five forces and their top five crime types; a full Spark run produces the complete force × crime-type matrix and monthly series.

## Changes from version 1

| Issue in v1 | Fix in v2 |
|---|---|
| Concluded crime "reduced towards 2021" by comparing incomplete 2010 and 2021 with full years | Trends use full years 2011–2020; partial years are shown separately |
| Month/year scatter plot was in random order (Spark `groupBy` output is unsorted) | Ordered, labelled line chart of full years |
| Called "Falls within" a city | Correctly described as a police force area |
| Claimed a "correlation" because the same crimes top every force's list | Compares each force's share against the national share |
| Pre- and post-2013 category labels counted separately | Labels harmonised |
| `count` used before it was imported (notebook only ran out of order) | Notebook runs top to bottom; tested with *Restart & Run All* |
| Hard-coded `C:\Users\...` path | Configurable data path, relative project paths |
| Same filter-and-group cell copied five times | Logic in a tested module; analysis uses vectorised pandas |
| `inferSchema` on 65M rows, no caching | Explicit schema and `.cache()` |
| Charts without titles or axis labels | Every chart has a title that states the finding, labelled axes and units |
| Report conclusion said 2010–2013 | Consistent 2010–2021 period throughout |

---

Data: [police.uk](https://data.police.uk/), Open Government Licence v3.0.
