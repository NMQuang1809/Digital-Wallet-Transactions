"""ETL: CSV → làm sạch → SQLite (wallet.db).

Áp dụng đúng kiến trúc từ Lesson 10:
    CSV header (Data/digital_wallet_transactions.csv) → cột SQLite / key JSON (bảng transactions)

Bảng COLUMN_MAP chính là "hợp đồng dữ liệu" giữa file CSV và phần còn lại của hệ thống,
kèm cột dẫn xuất `transaction_month` (YYYY-MM) tách từ `transaction_date`.

Chạy riêng để tạo lại wallet.db và xem log làm sạch:
    python backend/etl.py
"""
import csv
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WALLET_CSV = os.path.join(HERE, "Data", "digital_wallet_transactions.csv")
DB_PATH = os.environ.get("WALLET_DB", os.path.join(HERE, "wallet.db"))

# (tên cột CSV, tên cột DB, kiểu dữ liệu)
COLUMN_MAP = [
    ("idx", "idx", int),
    ("transaction_id", "transaction_id", str),
    ("user_id", "user_id", str),
    ("transaction_date", "transaction_date", str),
    ("product_category", "product_category", str),
    ("product_name", "product_name", str),
    ("merchant_name", "merchant_name", str),
    ("product_amount", "product_amount", float),
    ("transaction_fee", "transaction_fee", float),
    ("cashback", "cashback", float),
    ("loyalty_points", "loyalty_points", int),
    ("payment_method", "payment_method", str),
    ("transaction_status", "transaction_status", str),
    ("merchant_id", "merchant_id", str),
    ("device_type", "device_type", str),
    ("location", "location", str),
]

# Các cột lưu trong bảng transactions (thêm transaction_month ngay sau transaction_date)
DB_COLS = [
    "idx",
    "transaction_id",
    "user_id",
    "transaction_date",
    "transaction_month",
    "product_category",
    "product_name",
    "merchant_name",
    "product_amount",
    "transaction_fee",
    "cashback",
    "loyalty_points",
    "payment_method",
    "transaction_status",
    "merchant_id",
    "device_type",
    "location",
]

# Allowlist giá trị hợp lệ dùng chung giữa ETL và data_access.py
STATUSES = ("Successful", "Pending", "Failed")
DEVICES = ("Android", "iOS", "Web")
LOCATIONS = ("Urban", "Suburban", "Rural")
PAYMENT_METHODS = ("UPI", "Debit Card", "Credit Card", "Bank Transfer", "Wallet Balance")
AMOUNT_TIERS = ("small", "medium", "large")

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")


def _convert(value, kind):
    """Chuẩn hóa chuỗi CSV và ép kiểu an toàn."""
    text = (value or "").strip()
    if text == "":
        raise ValueError("ô trống")
    if kind is int:
        # Chấp nhận dạng '498' hoặc '498.0' nếu dữ liệu xuất từ Excel/pandas
        num = float(text)
        if not num.is_integer():
            raise ValueError(f"'{text}' không phải số nguyên")
        return int(num)
    return kind(text)


def _sqlite_type(col):
    if col == "idx":
        return "INTEGER PRIMARY KEY"
    if col in ("product_amount", "transaction_fee", "cashback"):
        return "REAL"
    if col == "loyalty_points":
        return "INTEGER"
    return "TEXT"


def extract_transform(path=WALLET_CSV, log=print):
    """Extract + Transform: đọc CSV, kiểm tra kiểu/giá trị, tách tháng và lọc trùng transaction_id."""
    rows, seen_ids = [], set()
    total_read = 0
    dropped = 0

    with open(path, encoding="utf-8", newline="") as f:
        for line_no, rec in enumerate(csv.DictReader(f), start=2):
            total_read += 1
            try:
                row = {}
                for csv_name, db_col, kind in COLUMN_MAP:
                    try:
                        row[db_col] = _convert(rec[csv_name], kind)
                    except ValueError as e:
                        raise ValueError(f"cột '{csv_name}': {e}")
            except (ValueError, KeyError) as e:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: {e}")
                continue

            # Kiểm tra định dạng ngày và tách transaction_month (YYYY-MM)
            if not _DATE_RE.match(row["transaction_date"]):
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: transaction_date '{row['transaction_date']}' sai định dạng")
                continue
            row["transaction_month"] = row["transaction_date"][:7]

            # Kiểm tra miền giá trị phân loại và số học
            if row["transaction_status"] not in STATUSES:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: transaction_status '{row['transaction_status']}' không hợp lệ")
                continue
            if row["device_type"] not in DEVICES:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: device_type '{row['device_type']}' không hợp lệ")
                continue
            if row["location"] not in LOCATIONS:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: location '{row['location']}' không hợp lệ")
                continue
            if row["payment_method"] not in PAYMENT_METHODS:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: payment_method '{row['payment_method']}' không hợp lệ")
                continue
            if row["product_amount"] <= 0:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: product_amount ({row['product_amount']}) phải > 0")
                continue
            if row["transaction_fee"] < 0 or row["cashback"] < 0 or row["loyalty_points"] < 0:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: phí/cashback/điểm thưởng không được âm")
                continue

            tx_id = row["transaction_id"]
            if tx_id in seen_ids:
                dropped += 1
                log(f"  [bỏ] dòng {line_no}: trùng transaction_id '{tx_id}'")
                continue
            seen_ids.add(tx_id)
            rows.append(row)

    return rows, total_read, dropped


def load(rows, db_path=DB_PATH):
    """Load: tạo lại bảng transactions, nạp dữ liệu sạch và đánh index cho các cột lọc."""
    con = sqlite3.connect(db_path)
    try:
        with con:
            con.execute("DROP TABLE IF EXISTS transactions")
            col_defs = ", ".join(f"{col} {_sqlite_type(col)}" for col in DB_COLS)
            con.execute(f"CREATE TABLE transactions ({col_defs})")

            placeholders = ", ".join("?" for _ in DB_COLS)
            con.executemany(
                f"INSERT INTO transactions ({', '.join(DB_COLS)}) VALUES ({placeholders})",
                [tuple(r[c] for c in DB_COLS) for r in rows],
            )

            # Index giúp tăng tốc các truy vấn lọc chéo, drill-down và sắp xếp
            con.execute("CREATE INDEX idx_tx_month ON transactions (transaction_month)")
            con.execute("CREATE INDEX idx_tx_date ON transactions (transaction_date)")
            con.execute("CREATE INDEX idx_tx_cat_prod ON transactions (product_category, product_name)")
            con.execute("CREATE INDEX idx_tx_loc_dev ON transactions (location, device_type)")
            con.execute("CREATE INDEX idx_tx_status_pay ON transactions (transaction_status, payment_method)")
            con.execute("CREATE INDEX idx_tx_merchant ON transactions (merchant_name)")
            con.execute("CREATE INDEX idx_tx_amount ON transactions (product_amount)")
    finally:
        con.close()
    return len(rows)


def run(db_path=DB_PATH, log=print):
    log(f"[ETL] Extract + Transform: {os.path.basename(WALLET_CSV)}")
    rows, total_read, dropped = extract_transform(log=log)
    log(f"[ETL] Đọc {total_read} dòng, loại {dropped} dòng, giữ lại {len(rows)} dòng sạch")
    n_rows = load(rows, db_path)
    log(f"[ETL] Load xong → {os.path.basename(db_path)}: transactions={n_rows} dòng")
    return n_rows


if __name__ == "__main__":
    import sys

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    run()
