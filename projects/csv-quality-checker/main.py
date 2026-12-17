import csv
import argparse
import json

def check(path, key):
    seen = set()
    counts = {"valid": 0, "missing": 0, "duplicate": 0}
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if key not in (reader.fieldnames or []):
            raise ValueError(f"Missing column: {key}")
        for row in reader:
            value = (row.get(key) or "").strip()
            status = "missing" if not value else "duplicate" if value in seen else "valid"
            counts[status] += 1
            if value:
                seen.add(value)
    return counts

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("file")
    parser.add_argument("--key", default="transaction_id")
    args = parser.parse_args()
    print(json.dumps(check(args.file, args.key), indent=2))
