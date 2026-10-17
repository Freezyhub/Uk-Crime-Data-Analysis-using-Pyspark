# Results from the full 65-million-row run

These CSV files hold the aggregate results of running the PySpark analysis on the complete extract `all_crimes21_hdr.txt.gz`: 65,078,250 police.uk street-level records from December 2010 to 2021. The raw file is too large to keep in Git, so the notebook falls back to these results when the raw file is not present.

| File | Contents |
|---|---|
| `yearly_counts.csv` | Records per year. 2010 contains December only; 2021 is a part year. |
| `crime_type_raw_counts.csv` | Records per crime type, using the labels exactly as published (before harmonisation). |
| `force_counts_top5.csv` | The five police forces with the most records. |
| `asb_by_force_top20.csv` | Anti-social behaviour records for the 20 forces with the most. |
| `force_top5_crime_types.csv` | The five most common crime types within each of the top five forces. |

Both the crime-type totals and the yearly totals add up to the 65,078,250 rows in the extract.

When the raw file is available, `notebooks/UK_Crime_Data_Analysis.ipynb` recomputes everything with Spark and writes a fuller set of tables (monthly counts, the full force × crime-type matrix and data-quality checks) to `outputs/aggregates/`.
