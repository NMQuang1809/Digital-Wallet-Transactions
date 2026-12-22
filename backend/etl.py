
import csv
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WALLET_CSV = os.path.join(HERE, "Data", "digital_wallet_transactions.csv")
DB_PATH = os.environ.get("WALLET_DB", os.path.join(HERE, "wallet.db"))

SCHEMA = [
    ("idx", int, "INTEGER PRIMARY KEY"),
    ("transaction_id", str, "TEXT"),
    ("user_id", str, "TEXT"),
    ("transaction_date", str, "TEXT"),
    ("product_category", str, "TEXT"),
    ("product_name", str, "TEXT"),
    ("merchant_name", str, "TEXT"),
    ("product_amount", float, "REAL"),
    ("transaction_fee", float, "REAL"),
    ("cashback", float, "REAL"),
    ("loyalty_points", int, "INTEGER"),
    ("payment_method", str, "TEXT"),
    ("transaction_status", str, "TEXT"),
    ("merchant_id", str, "TEXT"),
    ("device_type", str, "TEXT"),
    ("location", str, "TEXT"),
]

DB_COLS = [col for col, _, _ in SCHEMA]
DB_COLS.insert(DB_COLS.index("transaction_date") + 1, "transaction_month")

SQL_TYPES = {col: sql_type for col, _, sql_type in SCHEMA}
SQL_TYPES["transaction_month"] = "TEXT"

STATUSES = ("Successful", "Pending", "Failed")
DEVICES = ("Android", "iOS", "Web")
LOCATIONS = ("Urban", "Suburban", "Rural")
PAYMENT_METHODS = ("UPI", "Debit Card", "Credit Card", "Bank Transfer", "Wallet Balance")
AMOUNT_TIERS = ("small", "medium", "large")

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")


def _convert(value, kind):
    """Chuẩn hóa khoảng trắng và ép kiểu một ô CSV."""
    text = (value or "").strip()
    if text == "":
        raise ValueError("ô trống")
    if kind is int:
        num = float(text)
        if not num.is_integer():
            raise ValueError(f"'{text}' không phải số nguyên")
        return int(num)
    return kind(text)


def _validate_row(row):
    if not _DATE_RE.match(row["transaction_date"]):
        return f"transaction_date '{row['transaction_date']}' sai định dạng"
    for col, allowed in (
        ("transaction_status", STATUSES),
        ("device_type", DEVICES),
        ("location", LOCATIONS),
        ("payment_method", PAYMENT_METHODS),
    ):
        if row[col] not in allowed:
            return f"{col} '{row[col]}' không hợp lệ"
    if row["product_amount"] <= 0:
        return "product_amount phải > 0"
    if row["transaction_fee"] < 0 or row["cashback"] < 0 or row["loyalty_points"] < 0:
        return "phí/cashback/điểm thưởng không được âm"
    return None


def extract_transform(path=WALLET_CSV, log=print):
    rows, seen_ids = [], set()
    total_read = dropped = 0

    with open(path, encoding="utf-8", newline="") as f:
        for line_no, rec in enumerate(csv.DictReader(f), start=2):
            total_read += 1
            try:
                row = {col: _convert(rec[col], kind) for col, kind, _ in SCHEMA}
            except (ValueError, KeyError) as err:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: {err}")
                continue

            error = _validate_row(row)
            if error:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: {error}")
                continue

            if row["transaction_id"] in seen_ids:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: trùng transaction_id '{row['transaction_id']}'")
                continue

            seen_ids.add(row["transaction_id"])
            row["transaction_month"] = row["transaction_date"][:7]
            rows.append(row)

    return rows, total_read, dropped


def load(rows, db_path=DB_PATH):
    con = sqlite3.connect(db_path)
    try:
        with con:
            con.execute("DROP TABLE IF EXISTS transactions")
            col_defs = ", ".join(f"{col} {SQL_TYPES[col]}" for col in DB_COLS)
            con.execute(f"CREATE TABLE transactions ({col_defs})")

            placeholders = ", ".join("?" for _ in DB_COLS)
            con.executemany(
                f"INSERT INTO transactions ({', '.join(DB_COLS)}) VALUES ({placeholders})",
                [tuple(r[c] for c in DB_COLS) for r in rows],
            )

            for idx_name, cols in (
                ("idx_tx_month", "transaction_month"),
                ("idx_tx_date", "transaction_date"),
                ("idx_tx_cat_prod", "product_category, product_name"),
                ("idx_tx_loc_dev", "location, device_type"),
                ("idx_tx_status_pay", "transaction_status, payment_method"),
                ("idx_tx_merchant", "merchant_name"),
                ("idx_tx_amount", "product_amount"),
            ):
                con.execute(f"CREATE INDEX {idx_name} ON transactions ({cols})")
    finally:
        con.close()
    return len(rows)


def run(db_path=DB_PATH, log=print):
    log(f"[ETL] Đọc file: {os.path.basename(WALLET_CSV)}")
    rows, total_read, dropped = extract_transform(log=log)
    n_rows = load(rows, db_path)
    log(f"[ETL] Đọc {total_read} dòng, loại {dropped}, nạp {n_rows} dòng vào {os.path.basename(db_path)}")
    return n_rows


if __name__ == "__main__":
    import sys

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    run()
