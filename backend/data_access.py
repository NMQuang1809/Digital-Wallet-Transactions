
import contextlib
import math
import re
import sqlite3

try:
    from .etl import AMOUNT_TIERS, DB_COLS, DB_PATH, DEVICES, LOCATIONS, PAYMENT_METHODS, STATUSES
except ImportError:
    from etl import AMOUNT_TIERS, DB_COLS, DB_PATH, DEVICES, LOCATIONS, PAYMENT_METHODS, STATUSES

SORTABLE = set(DB_COLS)
TIER_META = (
    ("small", "Nhỏ (< 2.000)"),
    ("medium", "Vừa (2.000 – 6.000)"),
    ("large", "Lớn (> 6.000)"),
)
_MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
_DATE_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")


class FilterError(ValueError):
    """Tham số lọc/sắp xếp/phân trang sai → Flask trả HTTP 422."""

    def __init__(self, details):
        super().__init__(str(details))
        self.details = details


class NotFoundError(LookupError):
    """Không tìm thấy bản ghi → Flask trả HTTP 404."""


@contextlib.contextmanager
def connect(db_path=None):
    """Mở SQLite với sqlite3.Row để đổi dòng kết quả sang dict."""
    con = sqlite3.connect(db_path or DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA temp_store = MEMORY")
    try:
        with con:
            yield con
    finally:
        con.close()


def _apply_date_bound(val, key, op, clauses, params, errors):
    """Nhận YYYY-MM hoặc YYYY-MM-DD cho khoảng thời gian."""
    if _DATE_RE.match(val):
        clauses.append(f"substr(transaction_date, 1, 10) {op} ?")
        params.append(val)
    elif _MONTH_RE.match(val):
        clauses.append(f"transaction_month {op} ?")
        params.append(val)
    else:
        errors[key] = "phải có định dạng YYYY-MM hoặc YYYY-MM-DD"


def build_where(args, ignore=()):
    """Đổi query-string thành (mệnh đề WHERE, danh sách params)."""
    ignored = set(ignore or ())
    clauses, params, errors = [], [], {}

    # 1. Tháng đơn & khoảng thời gian (?month=, ?from=/month_from/date_from, ?to=/month_to/date_to)
    if "month" not in ignored and args.get("month"):
        val = str(args["month"]).strip()
        if not _MONTH_RE.match(val):
            errors["month"] = "phải có định dạng YYYY-MM"
        else:
            clauses.append("transaction_month = ?")
            params.append(val)

    raw_from = "" if "from" in ignored else str(args.get("from") or args.get("month_from") or args.get("date_from") or "").strip()
    raw_to = "" if "to" in ignored else str(args.get("to") or args.get("month_to") or args.get("date_to") or "").strip()
    if raw_from:
        _apply_date_bound(raw_from, "from", ">=", clauses, params, errors)
    if raw_to:
        _apply_date_bound(raw_to, "to", "<=", clauses, params, errors)
    if raw_from and raw_to and "from" not in errors and "to" not in errors:
        if (_DATE_RE.match(raw_from) and _DATE_RE.match(raw_to) and raw_from > raw_to) or raw_from[:7] > raw_to[:7]:
            errors["date_range"] = "from không được lớn hơn to"

    # 2. Khớp chính xác chuỗi mở (category, service, merchant)
    for key, aliases, col in (
        ("category", ("category", "product_category"), "product_category"),
        ("service", ("service",), "product_name"),
        ("merchant", ("merchant", "merchant_name"), "merchant_name"),
    ):
        if key in ignored:
            continue
        val = next((str(args[a]).strip() for a in aliases if args.get(a)), "")
        if val:
            clauses.append(f"{col} = ?")
            params.append(val)

    # 3. Allowlist cho các trường phân loại (nhận 1 hoặc nhiều giá trị cách nhau dấu phẩy)
    for key, col, allowed in (
        ("location", "location", LOCATIONS),
        ("device", "device_type", DEVICES),
        ("status", "transaction_status", STATUSES),
        ("payment_method", "payment_method", PAYMENT_METHODS),
    ):
        if key in ignored or not args.get(key):
            continue
        values = [v.strip() for v in str(args[key]).split(",") if v.strip()]
        if any(v not in allowed for v in values):
            errors[key] = f"chỉ nhận {', '.join(allowed)}"
        elif values:
            clauses.append(f"{col} IN ({', '.join('?' for _ in values)})")
            params.extend(values)

    # 4. Quy mô giao dịch (small / medium / large)
    if "amount_tier" not in ignored and args.get("amount_tier"):
        tier = str(args["amount_tier"]).strip()
        if tier not in AMOUNT_TIERS:
            errors["amount_tier"] = f"chỉ nhận {', '.join(AMOUNT_TIERS)}"
        elif tier == "small":
            clauses.append("product_amount < 2000")
        elif tier == "medium":
            clauses.append("product_amount >= 2000 AND product_amount <= 6000")
        else:
            clauses.append("product_amount > 6000")

    # 5. Tìm kiếm nhanh (?search= hoặc ?q=): hỗ trợ đa từ, FTS5 trigram cho từ >= 3 ký tự, LIKE escaped cho từ ngắn
    search = "" if "search" in ignored else str(args.get("search") or args.get("q") or "").strip().lower()
    if search:
        raw_tokens = dict.fromkeys(search.split())
        tokens = list(raw_tokens)[:6]
        fts_tokens = [tok for tok in tokens if len(tok) >= 3]
        short_tokens = [tok for tok in tokens if len(tok) < 3]

        if fts_tokens:
            # Bao mỗi từ trong dấu ngoặc kép (escape '"' -> '""') để các ký tự '-', '_', '%' được hiểu đúng theo nghĩa đen
            match_expr = " AND ".join('"' + tok.replace('"', '""') + '"' for tok in fts_tokens)
            clauses.append("idx IN (SELECT rowid FROM transactions_fts WHERE transactions_fts MATCH ?)")
            params.append(match_expr)

        for tok in short_tokens:
            escaped = tok.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            clauses.append("search_text LIKE ? ESCAPE '\\'")
            params.append(f"%{escaped}%")

    if errors:
        raise FilterError(errors)
    return (" WHERE " + " AND ".join(clauses)) if clauses else "", params


def _fetch_top_merchants(con, where, params, limit=10):
    """Tổng hợp đối tác theo tổng tiền (dùng chung cho dashboard_summary và list_merchants)."""
    rows = con.execute(
        f"""
        SELECT
            merchant_name,
            MIN(merchant_id) AS merchant_id,
            COUNT(*) AS tx_count,
            SUM(product_amount) AS total_amount,
            SUM(cashback) AS total_cashback,
            SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS success_count
        FROM transactions{where}
        GROUP BY merchant_name
        ORDER BY total_amount DESC
        LIMIT ?
        """,
        params + [limit],
    ).fetchall()

    primary_cat = {}
    if rows:
        names = [r["merchant_name"] for r in rows]
        in_sql = ", ".join("?" for _ in names)
        cat_rows = con.execute(
            f"""
            SELECT merchant_name, product_category
            FROM (
                SELECT merchant_name, product_category,
                       ROW_NUMBER() OVER (PARTITION BY merchant_name ORDER BY COUNT(*) DESC, product_category ASC) AS rn
                FROM transactions{where + (' AND' if where else ' WHERE')} merchant_name IN ({in_sql})
                GROUP BY merchant_name, product_category
            )
            WHERE rn = 1
            """,
            params + names,
        ).fetchall()
        primary_cat = {r["merchant_name"]: r["product_category"] for r in cat_rows}

    return [
        {
            "rank": rank,
            "merchant_name": r["merchant_name"],
            "merchant_id": r["merchant_id"],
            "primary_category": primary_cat.get(r["merchant_name"], ""),
            "tx_count": r["tx_count"] or 0,
            "total_amount": round(float(r["total_amount"] or 0), 2),
            "total_cashback": round(float(r["total_cashback"] or 0), 2),
            "success_rate": round(((r["success_count"] or 0) / r["tx_count"]) * 100, 1) if r["tx_count"] else 0,
        }
        for rank, r in enumerate(rows, start=1)
    ]


def _group_merchant_by(con, col, where, params):
    """Nhóm doanh thu và số đơn của 1 đối tác theo thiết bị hoặc khu vực."""
    return [
        {"name": r[col], "tx_count": r["tx_count"], "total_amount": round(float(r["total_amount"] or 0), 2)}
        for r in con.execute(
            f"SELECT {col}, COUNT(*) AS tx_count, SUM(product_amount) AS total_amount "
            f"FROM transactions{where} GROUP BY {col} ORDER BY total_amount DESC",
            params,
        )
    ]


def dashboard_summary(args, db_path=None):
    """Tổng hợp KPI và dữ liệu cho toàn bộ biểu đồ trên trang chủ."""
    where, params = build_where(args)
    # Treemap bỏ qua lọc location/device để giữ nguyên ngữ cảnh 3 khu vực khi click ô lọc chéo
    tm_where, tm_params = build_where(args, ignore=("location", "device"))
    granularity = "day" if args.get("month") else "month"
    period_expr = "substr(transaction_date, 1, 10)" if granularity == "day" else "transaction_month"

    with connect(db_path) as con:
        meta = {
            "availableMonths": [r[0] for r in con.execute("SELECT DISTINCT transaction_month FROM transactions ORDER BY 1")],
            "availableCategories": [r[0] for r in con.execute("SELECT DISTINCT product_category FROM transactions ORDER BY 1")],
            "availableLocations": list(LOCATIONS),
            "availableDevices": list(DEVICES),
            "availableStatuses": list(STATUSES),
        }

        # 1. KPI tổng quan
        k = con.execute(
            f"""
            SELECT
                COUNT(*) AS tx,
                COALESCE(SUM(product_amount), 0) AS amt,
                COALESCE(AVG(product_amount), 0) AS avg_amt,
                COALESCE(SUM(cashback), 0) AS cb,
                COALESCE(SUM(transaction_fee), 0) AS fee,
                SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS ok_cnt,
                SUM(CASE WHEN transaction_status = 'Pending' THEN 1 ELSE 0 END) AS pend_cnt,
                SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS fail_cnt,
                COUNT(DISTINCT user_id) AS users,
                COUNT(DISTINCT merchant_name) AS merchants
            FROM transactions{where}
            """,
            params,
        ).fetchone()
        total_tx = k["tx"] or 0
        ok_cnt = k["ok_cnt"] or 0
        kpis = {
            "total_amount": round(float(k["amt"]), 2),
            "total_transactions": total_tx,
            "avg_amount": round(float(k["avg_amt"]), 2) if total_tx else 0,
            "success_rate": round((ok_cnt / total_tx) * 100, 1) if total_tx else 0,
            "total_cashback": round(float(k["cb"]), 2),
            "total_fee": round(float(k["fee"]), 2),
            "success_count": ok_cnt,
            "pending_count": k["pend_cnt"] or 0,
            "failed_count": k["fail_cnt"] or 0,
            "unique_users": k["users"] or 0,
            "unique_merchants": k["merchants"] or 0,
        }

        # 2. Xu hướng thời gian & dòng tiền lũy kế (Biểu đồ 1 & 2)
        run_amt = run_cb = 0.0
        trend_items = []
        for r in con.execute(
            f"SELECT {period_expr} AS label, SUM(product_amount) AS amt, COUNT(*) AS cnt, SUM(cashback) AS cb "
            f"FROM transactions{where} GROUP BY {period_expr} ORDER BY label",
            params,
        ):
            amt, cb = float(r["amt"] or 0), float(r["cb"] or 0)
            run_amt += amt
            run_cb += cb
            trend_items.append({
                "label": r["label"],
                "total_amount": round(amt, 2),
                "tx_count": r["cnt"],
                "cashback": round(cb, 2),
                "cumulative_amount": round(run_amt, 2),
                "cumulative_cashback": round(run_cb, 2),
            })

        # 3. Treemap Khu vực → Thiết bị (Biểu đồ 4)
        geo = {}
        for r in con.execute(
            f"SELECT location, device_type, COUNT(*) AS cnt, SUM(product_amount) AS amt "
            f"FROM transactions{tm_where} GROUP BY location, device_type ORDER BY location, amt DESC",
            tm_params,
        ):
            loc, dev, amt = r["location"], r["device_type"], float(r["amt"] or 0)
            node = geo.setdefault(loc, {"name": loc, "value": 0.0, "count": 0, "children": []})
            node["value"] += amt
            node["count"] += r["cnt"]
            node["children"].append({"name": dev, "location": loc, "device": dev, "value": round(amt, 2), "count": r["cnt"]})
        treemap = [{**n, "value": round(n["value"], 2)} for n in geo.values()]

        # 4. Trạng thái & Phương thức thanh toán (Biểu đồ 5)
        status_map = {s: {"status": s, "count": 0, "amount": 0.0} for s in STATUSES}
        for r in con.execute(
            f"SELECT transaction_status, COUNT(*) AS cnt, SUM(product_amount) AS amt FROM transactions{where} GROUP BY transaction_status",
            params,
        ):
            if r["transaction_status"] in status_map:
                status_map[r["transaction_status"]] = {
                    "status": r["transaction_status"],
                    "count": r["cnt"],
                    "amount": round(float(r["amt"] or 0), 2),
                }

        pay_map = {pm: {"payment_method": pm, "Successful": 0, "Pending": 0, "Failed": 0, "total_amount": 0.0} for pm in PAYMENT_METHODS}
        for r in con.execute(
            f"""
            SELECT payment_method,
                   SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS Successful,
                   SUM(CASE WHEN transaction_status = 'Pending' THEN 1 ELSE 0 END) AS Pending,
                   SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS Failed,
                   SUM(product_amount) AS total_amount
            FROM transactions{where} GROUP BY payment_method
            """,
            params,
        ):
            if r["payment_method"] in pay_map:
                pay_map[r["payment_method"]] = {
                    "payment_method": r["payment_method"],
                    "Successful": r["Successful"] or 0,
                    "Pending": r["Pending"] or 0,
                    "Failed": r["Failed"] or 0,
                    "total_amount": round(float(r["total_amount"] or 0), 2),
                }

        # 5. Quy mô giao dịch (Biểu đồ 6)
        tier_map = {key: {"key": key, "label": label, "tx_count": 0, "total_amount": 0.0, "avg_amount": 0.0} for key, label in TIER_META}
        for r in con.execute(
            f"""
            SELECT CASE WHEN product_amount < 2000 THEN 'small' WHEN product_amount <= 6000 THEN 'medium' ELSE 'large' END AS k,
                   COUNT(*) AS cnt, SUM(product_amount) AS amt, AVG(product_amount) AS avg_amt
            FROM transactions{where} GROUP BY k
            """,
            params,
        ):
            if r["k"] in tier_map:
                tier_map[r["k"]].update(
                    tx_count=r["cnt"],
                    total_amount=round(float(r["amt"] or 0), 2),
                    avg_amount=round(float(r["avg_amt"] or 0), 2),
                )

        # 6. Scatter plot lấy mẫu tối đa 320 điểm (Biểu đồ 7)
        max_scatter = 320
        step = max(1, math.ceil(total_tx / max_scatter)) if total_tx else 1
        scatter = [
            dict(r) for r in con.execute(
                f"""
                SELECT transaction_id, merchant_name, product_category, product_amount, cashback, loyalty_points, transaction_status
                FROM (
                    SELECT transaction_id, merchant_name, product_category, product_amount, cashback, loyalty_points, transaction_status,
                           ROW_NUMBER() OVER (ORDER BY transaction_date DESC, idx DESC) AS rn
                    FROM transactions{where}
                )
                WHERE (rn - 1) % ? = 0 LIMIT ?
                """,
                params + [step, max_scatter],
            )
        ]

        # 7. Top 10 đối tác (Bảng 2)
        top_merchants = _fetch_top_merchants(con, where, params, limit=10)

    return {
        "meta": meta,
        "kpis": kpis,
        "trend": {"granularity": granularity, "items": trend_items},
        "treemap": treemap,
        "statusDistribution": [status_map[s] for s in STATUSES],
        "paymentStatusBreakdown": [pay_map[pm] for pm in PAYMENT_METHODS],
        "amountTiers": [tier_map[key] for key, _ in TIER_META],
        "scatter": scatter,
        "topMerchants": top_merchants,
    }


def drilldown(args, db_path=None):
    """Phân bổ theo danh mục (category) hoặc dịch vụ con (service) cho Biểu đồ 3 & Bảng 1."""
    level = str(args.get("level") or "category").strip()
    if level not in ("category", "service"):
        raise FilterError({"level": "chỉ nhận 'category' hoặc 'service'"})

    parent_value = str(args.get("parent_value") or "").strip()
    if level == "service":
        eff = dict(args)
        if parent_value:
            eff["category"] = parent_value
        where, params = build_where(eff, ignore=("service",))
        group_col = "product_name"
    else:
        where, params = build_where(args, ignore=("category", "service"))
        group_col = "product_category"

    with connect(db_path) as con:
        rows = con.execute(
            f"""
            SELECT {group_col} AS name, COUNT(*) AS cnt, SUM(product_amount) AS amt,
                   SUM(cashback) AS cb, SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS failed
            FROM transactions{where} GROUP BY {group_col} ORDER BY amt DESC
            """,
            params,
        ).fetchall()

    grand_total = sum(float(r["amt"] or 0) for r in rows)
    items = [
        {
            "name": r["name"],
            "tx_count": r["cnt"],
            "total_amount": round(float(r["amt"] or 0), 2),
            "total_cashback": round(float(r["cb"] or 0), 2),
            "failed_count": r["failed"] or 0,
            "error_rate": round(((r["failed"] or 0) / r["cnt"]) * 100, 1) if r["cnt"] else 0,
            "share_pct": round((float(r["amt"] or 0) / grand_total) * 100, 1) if grand_total else 0,
        }
        for r in rows
    ]
    return {"level": level, "parent_value": parent_value if level == "service" else "", "grand_total": round(grand_total, 2), "items": items}


def list_transactions(args, db_path=None):
    """Lọc, tìm kiếm, sắp xếp và phân trang danh sách giao dịch (Bảng 3 & xuất CSV)."""
    where, params = build_where(args)
    sort_by = str(args.get("sort_by") or args.get("sort") or "transaction_date").strip()
    if sort_by not in SORTABLE:
        raise FilterError({"sort_by": f"cột sắp xếp '{sort_by}' không hợp lệ"})

    direction = str(args.get("sort_dir") or args.get("order") or "desc").strip().lower()
    if direction not in ("asc", "desc"):
        raise FilterError({"sort_dir": "chỉ nhận 'asc' hoặc 'desc'"})

    try:
        limit = max(1, min(int(args.get("limit", 10)), 50000))
        page = max(1, int(args.get("page", 1)))
    except (TypeError, ValueError):
        raise FilterError({"page/limit": "phải là số nguyên"})

    with connect(db_path) as con:
        # Gộp đếm tổng + lấy trang vào 1 câu SQL duy nhất bằng window function COUNT(*) OVER()
        raw_rows = con.execute(
            f"SELECT {', '.join(DB_COLS)}, COUNT(*) OVER() AS _total FROM transactions{where} "
            f"ORDER BY {sort_by} {direction.upper()}, idx DESC LIMIT ? OFFSET ?",
            params + [limit, (page - 1) * limit],
        ).fetchall()

        if raw_rows:
            total = raw_rows[0]["_total"]
            total_pages = max(1, math.ceil(total / limit))
            rows = [{col: r[col] for col in DB_COLS} for r in raw_rows]
        elif page > 1:
            total = con.execute(f"SELECT COUNT(*) FROM transactions{where}", params).fetchone()[0]
            total_pages = max(1, math.ceil(total / limit)) if total else 1
            page = min(page, total_pages)
            if total > 0:
                rows = [
                    dict(r) for r in con.execute(
                        f"SELECT {', '.join(DB_COLS)} FROM transactions{where} "
                        f"ORDER BY {sort_by} {direction.upper()}, idx DESC LIMIT ? OFFSET ?",
                        params + [limit, (page - 1) * limit],
                    )
                ]
            else:
                rows = []
        else:
            total = 0
            total_pages = 1
            rows = []
    return {"rows": rows, "total": total, "page": page, "limit": limit, "total_pages": total_pages}


def get_transaction(transaction_id, db_path=None):
    """Lấy chi tiết 1 giao dịch theo mã transaction_id."""
    with connect(db_path) as con:
        row = con.execute(f"SELECT {', '.join(DB_COLS)} FROM transactions WHERE transaction_id = ?", [transaction_id]).fetchone()
    if row is None:
        raise NotFoundError(f"Không tìm thấy giao dịch '{transaction_id}'")
    return dict(row)


def list_merchants(args, db_path=None):
    """Danh sách đối tác tổng hợp theo bộ lọc chung."""
    where, params = build_where(args)
    try:
        limit = max(1, min(int(args.get("limit", 20)), 500))
    except (TypeError, ValueError):
        raise FilterError({"limit": "phải là số nguyên"})

    with connect(db_path) as con:
        total = con.execute(f"SELECT COUNT(DISTINCT merchant_name) FROM transactions{where}", params).fetchone()[0]
        items = _fetch_top_merchants(con, where, params, limit=limit)
    return {"items": items, "total": total}


def merchant_detail(merchant_name, args, db_path=None):
    """Hồ sơ chi tiết 1 đối tác cho Side Drawer."""
    name = str(merchant_name or "").strip()
    if not name:
        raise FilterError({"merchant_name": "bắt buộc truyền tên đối tác"})
    where, params = build_where({**args, "merchant": name})

    with connect(db_path) as con:
        if not con.execute("SELECT 1 FROM transactions WHERE merchant_name = ? LIMIT 1", [name]).fetchone():
            raise NotFoundError(f"Không tìm thấy đối tác '{name}'")

        k = con.execute(
            f"""
            SELECT MIN(merchant_id) AS merchant_id, COUNT(*) AS tx,
                   COALESCE(SUM(product_amount), 0) AS amt, COALESCE(AVG(product_amount), 0) AS avg_amt,
                   COALESCE(SUM(cashback), 0) AS cb, COALESCE(SUM(transaction_fee), 0) AS fee,
                   SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS ok_cnt,
                   SUM(CASE WHEN transaction_status = 'Pending' THEN 1 ELSE 0 END) AS pend_cnt,
                   SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS fail_cnt
            FROM transactions{where}
            """,
            params,
        ).fetchone()
        cat_row = con.execute(
            f"SELECT product_category FROM transactions{where} GROUP BY product_category ORDER BY COUNT(*) DESC LIMIT 1",
            params,
        ).fetchone()
        by_device = _group_merchant_by(con, "device_type", where, params)
        by_location = _group_merchant_by(con, "location", where, params)
        top_services = [
            {
                "product_name": r["product_name"],
                "product_category": r["product_category"],
                "tx_count": r["cnt"],
                "total_amount": round(float(r["amt"] or 0), 2),
            }
            for r in con.execute(
                f"SELECT product_name, product_category, COUNT(*) AS cnt, SUM(product_amount) AS amt "
                f"FROM transactions{where} GROUP BY product_category, product_name ORDER BY amt DESC LIMIT 5",
                params,
            )
        ]

    total_tx = k["tx"] or 0
    return {
        "merchant_name": name,
        "merchant_id": k["merchant_id"] or "MERCH_N/A",
        "primary_category": cat_row["product_category"] if cat_row else "Đa danh mục",
        "kpis": {
            "total_amount": round(float(k["amt"]), 2),
            "tx_count": total_tx,
            "avg_amount": round(float(k["avg_amt"]), 2) if total_tx else 0,
            "success_rate": round(((k["ok_cnt"] or 0) / total_tx) * 100, 1) if total_tx else 0,
            "total_cashback": round(float(k["cb"]), 2),
            "total_fee": round(float(k["fee"]), 2),
            "pending_count": k["pend_cnt"] or 0,
            "failed_count": k["fail_cnt"] or 0,
        },
        "by_device": by_device,
        "by_location": by_location,
        "top_services": top_services,
    }


def check_db_health(db_path=None):
    """Kiểm tra SQLite đang sẵn sàng."""
    with connect(db_path) as con:
        return {"db_ready": True, "total_records": con.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]}
