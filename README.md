# Rowloom

[![Verify](https://github.com/alman002/Rowloom/actions/workflows/ci.yml/badge.svg)](https://github.com/alman002/Rowloom/actions/workflows/ci.yml)

Inspect a CSV before you train a model or share a report. Click a point to see the source row, find missing values and duplicates, then preview exactly how many rows a cleanup would change.

**[Try the interactive demo](https://alman002.github.io/Rowloom/#en)** · [Download the offline app](https://github.com/alman002/Rowloom/releases/latest/download/Rowloom.html) · [Русская инструкция](README.ru.md)

[![Rowloom shows ride duration versus distance, a quality summary and distributions for each column.](assets/overview.png)](https://alman002.github.io/Rowloom/#en)

## From an unusual point to a corrected file

Open the demo and click a purple point near the top of the chart. Check its ride time against the distance. A long trip might include a break, so Rowloom leaves the decision to you.

1. **Overview** shows the relationship between distance and duration. Change either axis, group by a category or switch to a distribution. Select a column for quartiles and frequent values.
2. **Rows** lets you search, sort and filter by issue. Select a row to edit the working copy. Row numbers start at 1 after the header and follow source order within the current copy.
3. **Clean up** previews the first eight affected rows, showing the first changed field or a removal reason for each. Apply the default steps to remove 12 duplicates and trim five rows. **Undo** brings all 420 records back.
4. **Export** downloads the working copy. With a narrower row filter, matching rows are selected by default. The JSON report always summarizes the full current dataset and excludes headers and cell values.

![Cleanup preview shows 420 rows becoming 408 and lists examples of trimmed and removed data.](assets/cleanup.png)

The [demo data](fixtures/bike_trips.csv) is synthetic. It has 24 missing cells, 12 duplicate rows, 7 type mismatches and 26 outlying cells. Some overlap, so **64 distinct rows** need review.

## Open your own data

Drag in a UTF-8 file with a header row. Rowloom detects comma, semicolon, tab or pipe delimiters. For ambiguous files, select the separator in **Help** before importing. Quoted multiline fields and doubled quotes are supported. Blank physical lines are ignored. Inconsistent record widths and malformed quoting stop the import.

The [single HTML file](docs/index.html) works directly from disk. It has no CDN, server or runtime dependencies. Files are parsed locally in a worker. Edits live in the tab with five undo steps. Export before you close or refresh.

| Limit | Scope |
| --- | --- |
| 10 MiB | UTF-8 input file |
| 50,000 rows | Excluding the header |
| 128 columns | Including blank and repeated headers, distinguished by position |
| 500,000 cells | Data rows × columns |

**Spreadsheet export** prefixes formula-like fields with an apostrophe by default. This changes some values. Review untrusted data before opening it in a spreadsheet. Disable the option only for trusted data when you need literal cell values. CSV and TSV exports contain the underlying records.

## What the checks mean

- **Unflagged percentage** is the fraction of rows without a blank, type mismatch, outlier or duplicate flag. Review these flags alongside the assumptions of your dataset.
- **Types** use an 85% threshold among nonblank cells. Numbers use a decimal point and optional exponent. Leading-zero codes are treated as text. Dates follow the Gregorian calendar in `YYYY-MM-DD` form. Other columns remain text.
- **Outliers** fall below Q1 − 1.5 × IQR or above Q3 + 1.5 × IQR. Quartiles use linear interpolation at `(n − 1) × p`. This check requires at least four numbers and a positive interquartile range.
- **Scatter plots** draw up to 2,500 regularly sampled pairs. Pearson correlation uses every complete numeric pair. Constant columns have no defined correlation. Numeric distributions use equal-width bins. Categorical distributions show up to six frequent values.
- **Cleaning** uses the profile before the step. Optional median filling uses all valid numbers in that working copy. For machine learning, split the data first and fit imputation on training rows only. Deduplication keeps the first identical row after the other selected changes. An outlier alone never deletes a row.

## Automate the check

From a clone, use Node.js 22 or later. The CLI has no install step and prints only aggregate counts.

```sh
node cli.js fixtures/bike_trips.csv --json
node cli.js data.tsv --delimiter tab --strict
```

```json
{"rows":420,"columns":8,"missing":24,"invalid":7,"outliers":26,"duplicates":12,"flagged":64}
```

The CLI exits with `0` after a successful analysis, `1` for any flagged row under `--strict`, or `2` for bad input or arguments. The demo intentionally fails strict mode.

## Development

```sh
npm test               # Node tests for parsing, statistics, cleanup and CLI
npm run build          # Regenerate docs/index.html
npm ci                 # Playwright Core for browser tests only
npm run test:browser   # Installed Chrome, or set CHROME_PATH to Chromium
```

Edit the files in [src](src) and commit the rebuilt HTML. CI checks Node.js 22, 24 and 26, verifies that the standalone build matches the source and runs the browser scenarios offline on Chrome.

[MIT license](LICENSE)
