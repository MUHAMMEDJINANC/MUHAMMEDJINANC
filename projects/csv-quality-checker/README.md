# CSV Quality Checker

![CSV quality checker — conceptual data flow](cover.png)

A small Python command-line tool that validates identifiers in CSV files and reports missing identifiers, duplicate keys and valid records. Uses only the Python standard library.

## Run

```bash
python main.py sample.csv --key transaction_id
```

Expected output summary for the included synthetic sample: **2 valid, 1 missing, 1 duplicate**.

## Skills demonstrated

CSV parsing, command-line arguments, input validation, duplicate detection and data-quality reporting.

**Status:** AI-assisted starter portfolio project using synthetic data. Review, run, test and extend it before presenting it as original or production work.
