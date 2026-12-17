import csv
import argparse
from decimal import Decimal

def totals(path):
    result = {}
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            key = row["transaction_id"].strip()
            if not key:
                raise ValueError("Empty transaction ID")
            result[key] = result.get(key, Decimal(0)) + Decimal(row["amount"])
    return result

def reconcile(left, right):
    return [(key, left.get(key), right.get(key),
             "missing_source" if key not in left else
             "missing_settlement" if key not in right else
             "matched" if left[key] == right[key] else "amount_mismatch")
            for key in sorted(left.keys() | right.keys())]

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("settlement")
    args = parser.parse_args()
    writer = csv.writer(__import__("sys").stdout)
    writer.writerow(["transaction_id", "source_amount", "settlement_amount", "status"])
    writer.writerows(reconcile(totals(args.source), totals(args.settlement)))
