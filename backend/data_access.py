"""Tầng truy vấn SQLite cho Backend API dự án Digital Wallet Transactions.

Thiết kế theo đúng lối kiến trúc Lesson 10 (processing.txt):
    1. build_where()         đổi query-string thành điều kiện WHERE an toàn (allowlist + dấu ?)
    2. dashboard_summary()   tổng hợp KPI, xu hướng, treemap, trạng thái, quy mô, scatter, top đối tác
    3. drilldown()           tổng hợp theo danh mục hoặc dịch vụ con phục vụ drill-down phân cấp
    4. list_transactions()   tìm kiếm, sắp xếp và phân trang danh sách giao dịch chi tiết
    5. merchant_detail()     hồ sơ tóm tắt đối tác cho Side Drawer

File Flask (app.py) chỉ cần nhận request.args, gọi 4 hàm trên và bắt FilterError → HTTP 422.
"""
import contextlib
import math
import re
import sqlite3

# Hỗ trợ cả hai cách chạy: `python backend/app.py` và `python -m backend.app`
try:
    from .etl import (
        AMOUNT_TIERS,
        DB_COLS,
        DB_PATH,
        DEVICES,
        LOCATIONS,
        PAYMENT_METHODS,
        STATUSES,
    )
except ImportError:
    from etl import (
        AMOUNT_TIERS,
        DB_COLS,
        DB_PATH,
        DEVICES,
        LOCATIONS,
        PAYMENT_METHODS,
        STATUSES,
    )


NUMERIC_COLS = {"idx", "product_amount", "transaction_fee", "cashback", "loyalty_points"}
TEXT_COLS = {
    "transaction_id",
    "user_id",
    "transaction_date",
    "transaction_month",
    "product_category",
    "product_name",
    "merchant_name",
    "payment_method",
    "transaction_status",
    "merchant_id",
    "device_type",
    "location",
}
SORTABLE = NUMERIC_COLS | TEXT_COLS
OPS = {"eq": "=", "ne": "!=", "gt": ">", "gte": ">=", "lt": "<", "lte": "<=", "like": "LIKE"}
PUBLIC_COLS = list(DB_COLS)

TIER_META = (
    ("small", "Nhỏ (< 2.000)"),
    ("medium", "Vừa (2.000 – 6.000)"),
    ("large", "Lớn (> 6.000)"),
)

_MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


class FilterError(ValueError):
    """Tham số lọc/sắp xếp/phân trang không hợp lệ → Flask route đổi thành HTTP 422."""

    def __init__(self, details):
        super().__init__(str(details))
        self.details = details


@contextlib.contextmanager
def connect(db_path=None):
    """Mở kết nối SQLite với sqlite3.Row, tự COMMIT/ROLLBACK và luôn đóng kết nối."""
    con = sqlite3.connect(db_path or DB_PATH)
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def _parse_csv_values(raw):
    return [v.strip() for v in str(raw).split(",") if v.strip()]


def build_where(args, ignore=()):
    """Đổi query-string (dict hoặc request.args) thành (mệnh đề WHERE, danh sách params).

    Tham số hỗ trợ:
        month, month_from, month_to   (định dạng YYYY-MM)
        category, service, merchant   (khớp chính xác)
        location, device, status, payment_method  (allowlist, nhận 1 hoặc nhiều giá trị cách nhau dấu phẩy)
        amount_tier                   (small | medium | large)
        search / q                    (tìm gần đúng theo mã GD, đối tác, dịch vụ, danh mục, user_id)
        <cột>__<toán tử>              (lọc nâng cao qua allowlist, ví dụ: product_amount__gte=1000)

    Tham số `ignore`: bỏ qua một số khóa lọc (ví dụ Treemap bỏ qua ('location', 'device') để giữ ngữ cảnh).
    """
    ignored = set(ignore or ())
    clauses, params, errors = [], [], {}

    # 1. Bộ lọc thời gian (YYYY-MM)
    if "month" not in ignored and args.get("month"):
        val = str(args["month"]).strip()
        if not _MONTH_RE.match(val):
            errors["month"] = "phải có định dạng YYYY-MM"
        else:
            clauses.append("transaction_month = ?")
            params.append(val)

    for key, op in (("month_from", ">="), ("month_to", "<=")):
        if key not in ignored and args.get(key):
            val = str(args[key]).strip()
            if not _MONTH_RE.match(val):
                errors[key] = "phải có định dạng YYYY-MM"
            else:
                clauses.append(f"transaction_month {op} ?")
                params.append(val)

    # 2. Bộ lọc khớp chính xác chuỗi mở (danh mục, dịch vụ con, đối tác)
    exact_map = (
        ("category", "product_category"),
        ("service", "product_name"),
        ("merchant", "merchant_name"),
    )
    for param_key, col in exact_map:
        if param_key not in ignored and args.get(param_key):
            clauses.append(f"{col} = ?")
            params.append(str(args[param_key]).strip())

    # 3. Bộ lọc phân loại qua allowlist (hỗ trợ cả 1 giá trị hoặc nhiều giá trị cách nhau bằng dấu phẩy)
    enum_map = (
        ("location", "location", LOCATIONS),
        ("device", "device_type", DEVICES),
        ("status", "transaction_status", STATUSES),
        ("payment_method", "payment_method", PAYMENT_METHODS),
    )
    for param_key, col, allowed in enum_map:
        if param_key in ignored or not args.get(param_key):
            continue
        values = _parse_csv_values(args[param_key])
        bad = [v for v in values if v not in allowed]
        if bad:
            errors[param_key] = f"chỉ nhận {', '.join(allowed)}"
        elif values:
            placeholders = ", ".join("?" for _ in values)
            clauses.append(f"{col} IN ({placeholders})")
            params.extend(values)

    # 4. Bộ lọc quy mô giao dịch (small / medium / large)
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

    # 5. Tìm kiếm nhanh (hỗ trợ cả `search` của frontend hiện tại và `q` kiểu Lesson 10)
    search_val = ""
    if "search" not in ignored:
        search_val = str(args.get("search") or args.get("q") or "").strip()
    if search_val:
        pattern = f"%{search_val}%"
        clauses.append(
            "(transaction_id LIKE ? OR merchant_name LIKE ? OR product_name LIKE ? "
            "OR product_category LIKE ? OR user_id LIKE ?)"
        )
        params.extend([pattern] * 5)

    # 6. Tìm kiếm nâng cao kiểu Lesson 10: <cột>__<toán tử>=<giá trị>
    for key in args:
        if "__" not in key:
            continue
        col, _, op = key.partition("__")
        if col in ignored:
            continue
        if col not in SORTABLE or op not in OPS:
            errors[key] = "cột hoặc toán tử không nằm trong allowlist"
            continue
        raw = args[key]
        if col in NUMERIC_COLS and op != "like":
            try:
                raw = float(raw)
            except (TypeError, ValueError):
                errors[key] = "giá trị phải là số"
                continue
        clauses.append(f"{col} {OPS[op]} ?")
        params.append(raw)

    if errors:
        raise FilterError(errors)
    return (" WHERE " + " AND ".join(clauses)) if clauses else "", params


def _fetch_meta(con):
    months = [
        r[0] for r in con.execute(
            "SELECT DISTINCT transaction_month FROM transactions ORDER BY transaction_month"
        )
    ]
    categories = [
        r[0] for r in con.execute(
            "SELECT DISTINCT product_category FROM transactions ORDER BY product_category"
        )
    ]
    return {
        "availableMonths": months,
        "availableCategories": categories,
        "availableLocations": list(LOCATIONS),
        "availableDevices": list(DEVICES),
        "availableStatuses": list(STATUSES),
    }


def dashboard_summary(args, db_path=None):
    """Tổng hợp toàn bộ dữ liệu cho KPI và các biểu đồ trên trang chính.

    Lưu ý: Treemap dùng `ignore=('location', 'device')` để khi người dùng click chọn ô
    trên Treemap vẫn giữ nguyên đủ 3 khu vực so sánh, trong khi các bộ lọc ngoài
    (tháng, danh mục, trạng thái...) vẫn cập nhật lại tổng số liệu của Treemap.
    """
    where, params = build_where(args)
    tm_where, tm_params = build_where(args, ignore=("location", "device"))
    granularity = "day" if args.get("month") else "month"
    period_expr = "substr(transaction_date, 1, 10)" if granularity == "day" else "transaction_month"

    with connect(db_path) as con:
        meta = _fetch_meta(con)

        # 1. KPI tổng quan
        kpi_row = con.execute(
            f"""
            SELECT
                COUNT(*) AS total_transactions,
                COALESCE(SUM(product_amount), 0) AS total_amount,
                COALESCE(AVG(product_amount), 0) AS avg_amount,
                COALESCE(SUM(cashback), 0) AS total_cashback,
                COALESCE(SUM(transaction_fee), 0) AS total_fee,
                SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS success_count,
                SUM(CASE WHEN transaction_status = 'Pending' THEN 1 ELSE 0 END) AS pending_count,
                SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS failed_count,
                COUNT(DISTINCT user_id) AS unique_users,
                COUNT(DISTINCT merchant_name) AS unique_merchants
            FROM transactions{where}
            """,
            params,
        ).fetchone()

        total_tx = kpi_row["total_transactions"] or 0
        success_count = kpi_row["success_count"] or 0
        kpis = {
            "total_amount": round(float(kpi_row["total_amount"]), 2),
            "total_transactions": total_tx,
            "avg_amount": round(float(kpi_row["avg_amount"]), 2) if total_tx else 0,
            "success_rate": round((success_count / total_tx) * 100, 1) if total_tx else 0,
            "total_cashback": round(float(kpi_row["total_cashback"]), 2),
            "total_fee": round(float(kpi_row["total_fee"]), 2),
            "success_count": success_count,
            "pending_count": kpi_row["pending_count"] or 0,
            "failed_count": kpi_row["failed_count"] or 0,
            "unique_users": kpi_row["unique_users"] or 0,
            "unique_merchants": kpi_row["unique_merchants"] or 0,
        }

        # 2. Biểu đồ 1 & 2: Xu hướng thời gian + lũy kế
        trend_rows = con.execute(
            f"""
            SELECT
                {period_expr} AS label,
                SUM(product_amount) AS total_amount,
                COUNT(*) AS tx_count,
                SUM(cashback) AS cashback
            FROM transactions{where}
            GROUP BY {period_expr}
            ORDER BY label ASC
            """,
            params,
        ).fetchall()

        running_amount = 0.0
        running_cashback = 0.0
        trend_items = []
        for r in trend_rows:
            amt = float(r["total_amount"] or 0)
            cb = float(r["cashback"] or 0)
            running_amount += amt
            running_cashback += cb
            trend_items.append({
                "label": r["label"],
                "total_amount": round(amt, 2),
                "tx_count": r["tx_count"],
                "cashback": round(cb, 2),
                "cumulative_amount": round(running_amount, 2),
                "cumulative_cashback": round(running_cashback, 2),
            })

        # 3. Biểu đồ 4: Treemap Khu vực -> Thiết bị (giữ ngữ cảnh khi click chính Treemap)
        tm_rows = con.execute(
            f"""
            SELECT
                location,
                device_type,
                COUNT(*) AS tx_count,
                SUM(product_amount) AS total_amount
            FROM transactions{tm_where}
            GROUP BY location, device_type
            ORDER BY location, total_amount DESC
            """,
            tm_params,
        ).fetchall()

        geo_map = {}
        for r in tm_rows:
            loc = r["location"]
            dev = r["device_type"]
            amt = float(r["total_amount"] or 0)
            cnt = r["tx_count"]
            if loc not in geo_map:
                geo_map[loc] = {"name": loc, "value": 0.0, "count": 0, "children": []}
            geo_map[loc]["value"] += amt
            geo_map[loc]["count"] += cnt
            geo_map[loc]["children"].append({
                "name": dev,
                "location": loc,
                "device": dev,
                "value": round(amt, 2),
                "count": cnt,
            })

        treemap = [
            {
                "name": node["name"],
                "value": round(node["value"], 2),
                "count": node["count"],
                "children": node["children"],
            }
            for node in geo_map.values()
        ]

        # 4. Biểu đồ 5: Cơ cấu trạng thái (Donut) & theo phương thức thanh toán (Cột chồng)
        status_rows = con.execute(
            f"""
            SELECT
                transaction_status AS status,
                COUNT(*) AS cnt,
                SUM(product_amount) AS amount
            FROM transactions{where}
            GROUP BY transaction_status
            """,
            params,
        ).fetchall()
        status_map = {s: {"status": s, "count": 0, "amount": 0.0} for s in STATUSES}
        for r in status_rows:
            if r["status"] in status_map:
                status_map[r["status"]]["count"] = r["cnt"]
                status_map[r["status"]]["amount"] = round(float(r["amount"] or 0), 2)

        pay_rows = con.execute(
            f"""
            SELECT
                payment_method,
                SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS Successful,
                SUM(CASE WHEN transaction_status = 'Pending' THEN 1 ELSE 0 END) AS Pending,
                SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS Failed,
                SUM(product_amount) AS total_amount
            FROM transactions{where}
            GROUP BY payment_method
            """,
            params,
        ).fetchall()
        pay_map = {
            pm: {"payment_method": pm, "Successful": 0, "Pending": 0, "Failed": 0, "total_amount": 0.0}
            for pm in PAYMENT_METHODS
        }
        for r in pay_rows:
            if r["payment_method"] in pay_map:
                pay_map[r["payment_method"]] = {
                    "payment_method": r["payment_method"],
                    "Successful": r["Successful"] or 0,
                    "Pending": r["Pending"] or 0,
                    "Failed": r["Failed"] or 0,
                    "total_amount": round(float(r["total_amount"] or 0), 2),
                }

        # 5. Biểu đồ 6: Phân nhóm quy mô giao dịch
        tier_rows = con.execute(
            f"""
            SELECT
                CASE
                    WHEN product_amount < 2000 THEN 'small'
                    WHEN product_amount <= 6000 THEN 'medium'
                    ELSE 'large'
                END AS tier_key,
                COUNT(*) AS tx_count,
                SUM(product_amount) AS total_amount,
                AVG(product_amount) AS avg_amount
            FROM transactions{where}
            GROUP BY tier_key
            """,
            params,
        ).fetchall()
        tier_map = {
            key: {"key": key, "label": label, "tx_count": 0, "total_amount": 0.0, "avg_amount": 0.0}
            for key, label in TIER_META
        }
        for r in tier_rows:
            k = r["tier_key"]
            if k in tier_map:
                tier_map[k]["tx_count"] = r["tx_count"]
                tier_map[k]["total_amount"] = round(float(r["total_amount"] or 0), 2)
                tier_map[k]["avg_amount"] = round(float(r["avg_amount"] or 0), 2)

        # 6. Biểu đồ 7: Scatter plot (lấy mẫu đều tối đa 320 điểm để render mượt)
        max_scatter = 320
        step = max(1, math.ceil(total_tx / max_scatter)) if total_tx else 1
        scatter_rows = con.execute(
            f"""
            SELECT transaction_id, merchant_name, product_category,
                   product_amount, cashback, loyalty_points, transaction_status
            FROM (
                SELECT
                    transaction_id, merchant_name, product_category,
                    product_amount, cashback, loyalty_points, transaction_status,
                    ROW_NUMBER() OVER (ORDER BY transaction_date DESC, idx DESC) AS rn
                FROM transactions{where}
            )
            WHERE (rn - 1) % ? = 0
            LIMIT ?
            """,
            params + [step, max_scatter],
        ).fetchall()
        scatter = [dict(r) for r in scatter_rows]

        # 7. Bảng 2: Top 10 đối tác theo tổng giá trị giao dịch
        merch_rows = con.execute(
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
            LIMIT 10
            """,
            params,
        ).fetchall()

        primary_cat_map = {}
        if merch_rows:
            merch_names = [r["merchant_name"] for r in merch_rows]
            placeholders = ", ".join("?" for _ in merch_names)
            cat_rows = con.execute(
                f"""
                SELECT merchant_name, product_category
                FROM (
                    SELECT
                        merchant_name,
                        product_category,
                        ROW_NUMBER() OVER (
                            PARTITION BY merchant_name
                            ORDER BY COUNT(*) DESC, product_category ASC
                        ) AS rn
                    FROM transactions{where + (' AND' if where else ' WHERE')} merchant_name IN ({placeholders})
                    GROUP BY merchant_name, product_category
                )
                WHERE rn = 1
                """,
                params + merch_names,
            ).fetchall()
            primary_cat_map = {r["merchant_name"]: r["product_category"] for r in cat_rows}

        top_merchants = []
        for rank, r in enumerate(merch_rows, start=1):
            cnt = r["tx_count"] or 0
            top_merchants.append({
                "rank": rank,
                "merchant_name": r["merchant_name"],
                "merchant_id": r["merchant_id"],
                "primary_category": primary_cat_map.get(r["merchant_name"], ""),
                "tx_count": cnt,
                "total_amount": round(float(r["total_amount"] or 0), 2),
                "total_cashback": round(float(r["total_cashback"] or 0), 2),
                "success_rate": round(((r["success_count"] or 0) / cnt) * 100, 1) if cnt else 0,
            })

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
    """Phục vụ Biểu đồ 3 & Bảng 1: tổng hợp theo danh mục (`category`) hoặc dịch vụ con (`service`)."""
    level = str(args.get("level") or "category").strip()
    if level not in ("category", "service"):
        raise FilterError({"level": "chỉ nhận 'category' hoặc 'service'"})

    parent_value = str(args.get("parent_value") or "").strip()
    if level == "service":
        effective_args = dict(args)
        if parent_value:
            effective_args["category"] = parent_value
        where, params = build_where(effective_args, ignore=("service",))
        group_col = "product_name"
    else:
        where, params = build_where(args, ignore=("category", "service"))
        group_col = "product_category"

    with connect(db_path) as con:
        rows = con.execute(
            f"""
            SELECT
                {group_col} AS name,
                COUNT(*) AS tx_count,
                SUM(product_amount) AS total_amount,
                SUM(cashback) AS total_cashback,
                SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS failed_count
            FROM transactions{where}
            GROUP BY {group_col}
            ORDER BY total_amount DESC
            """,
            params,
        ).fetchall()

    grand_total = sum(float(r["total_amount"] or 0) for r in rows)
    items = []
    for r in rows:
        cnt = r["tx_count"] or 0
        amt = float(r["total_amount"] or 0)
        failed = r["failed_count"] or 0
        items.append({
            "name": r["name"],
            "tx_count": cnt,
            "total_amount": round(amt, 2),
            "total_cashback": round(float(r["total_cashback"] or 0), 2),
            "failed_count": failed,
            "error_rate": round((failed / cnt) * 100, 1) if cnt else 0,
            "share_pct": round((amt / grand_total) * 100, 1) if grand_total else 0,
        })

    return {
        "level": level,
        "parent_value": parent_value if level == "service" else "",
        "grand_total": round(grand_total, 2),
        "items": items,
    }


def list_transactions(args, db_path=None):
    """Phục vụ Bảng 3 (và xuất CSV): lọc, tìm kiếm, sắp xếp theo allowlist và phân trang."""
    where, params = build_where(args)

    sort_by = str(args.get("sort_by") or args.get("sort") or "transaction_date").strip()
    if sort_by not in SORTABLE:
        raise FilterError({"sort_by": f"cột sắp xếp '{sort_by}' không hợp lệ"})

    raw_dir = str(args.get("sort_dir") or args.get("order") or "desc").strip().lower()
    if raw_dir not in ("asc", "desc"):
        raise FilterError({"sort_dir": "chỉ nhận 'asc' hoặc 'desc'"})
    direction = "DESC" if raw_dir == "desc" else "ASC"

    try:
        limit = max(1, min(int(args.get("limit", 10)), 50000))
        if args.get("offset") is not None and str(args.get("offset")).strip() != "":
            offset = max(0, int(args["offset"]))
            page = (offset // limit) + 1
        else:
            page = max(1, int(args.get("page", 1)))
            offset = (page - 1) * limit
    except (TypeError, ValueError):
        raise FilterError({"page/limit/offset": "phải là số nguyên"})

    with connect(db_path) as con:
        total = con.execute(f"SELECT COUNT(*) FROM transactions{where}", params).fetchone()[0]
        total_pages = max(1, math.ceil(total / limit)) if total else 1
        if page > total_pages:
            page = total_pages
            offset = (page - 1) * limit

        sql = (
            f"SELECT {', '.join(PUBLIC_COLS)} FROM transactions{where} "
            f"ORDER BY {sort_by} {direction}, idx DESC LIMIT ? OFFSET ?"
        )
        rows = [dict(r) for r in con.execute(sql, params + [limit, offset])]

    return {
        "rows": rows,
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def merchant_detail(args, db_path=None):
    """Phục vụ Side Drawer hồ sơ chi tiết đối tác (Biểu đồ 8 + KPI riêng + top dịch vụ)."""
    merchant_name = str(args.get("merchant_name") or "").strip()
    if not merchant_name:
        raise FilterError({"merchant_name": "bắt buộc truyền tên đối tác"})

    effective_args = dict(args)
    effective_args["merchant"] = merchant_name
    where, params = build_where(effective_args)

    with connect(db_path) as con:
        kpi_row = con.execute(
            f"""
            SELECT
                MIN(merchant_id) AS merchant_id,
                COUNT(*) AS tx_count,
                COALESCE(SUM(product_amount), 0) AS total_amount,
                COALESCE(AVG(product_amount), 0) AS avg_amount,
                COALESCE(SUM(cashback), 0) AS total_cashback,
                COALESCE(SUM(transaction_fee), 0) AS total_fee,
                SUM(CASE WHEN transaction_status = 'Successful' THEN 1 ELSE 0 END) AS success_count,
                SUM(CASE WHEN transaction_status = 'Pending' THEN 1 ELSE 0 END) AS pending_count,
                SUM(CASE WHEN transaction_status = 'Failed' THEN 1 ELSE 0 END) AS failed_count
            FROM transactions{where}
            """,
            params,
        ).fetchone()

        cat_row = con.execute(
            f"""
            SELECT product_category
            FROM transactions{where}
            GROUP BY product_category
            ORDER BY COUNT(*) DESC
            LIMIT 1
            """,
            params,
        ).fetchone()

        by_device = [
            {
                "name": r["device_type"],
                "tx_count": r["tx_count"],
                "total_amount": round(float(r["total_amount"] or 0), 2),
            }
            for r in con.execute(
                f"""
                SELECT device_type, COUNT(*) AS tx_count, SUM(product_amount) AS total_amount
                FROM transactions{where}
                GROUP BY device_type
                ORDER BY total_amount DESC
                """,
                params,
            )
        ]

        by_location = [
            {
                "name": r["location"],
                "tx_count": r["tx_count"],
                "total_amount": round(float(r["total_amount"] or 0), 2),
            }
            for r in con.execute(
                f"""
                SELECT location, COUNT(*) AS tx_count, SUM(product_amount) AS total_amount
                FROM transactions{where}
                GROUP BY location
                ORDER BY total_amount DESC
                """,
                params,
            )
        ]

        top_services = [
            {
                "product_name": r["product_name"],
                "product_category": r["product_category"],
                "tx_count": r["tx_count"],
                "total_amount": round(float(r["total_amount"] or 0), 2),
            }
            for r in con.execute(
                f"""
                SELECT product_name, product_category, COUNT(*) AS tx_count, SUM(product_amount) AS total_amount
                FROM transactions{where}
                GROUP BY product_category, product_name
                ORDER BY total_amount DESC
                LIMIT 5
                """,
                params,
            )
        ]

    total_tx = kpi_row["tx_count"] or 0
    success_count = kpi_row["success_count"] or 0

    return {
        "merchant_name": merchant_name,
        "merchant_id": kpi_row["merchant_id"] or "MERCH_N/A",
        "primary_category": cat_row["product_category"] if cat_row else "Đa danh mục",
        "kpis": {
            "total_amount": round(float(kpi_row["total_amount"]), 2),
            "tx_count": total_tx,
            "avg_amount": round(float(kpi_row["avg_amount"]), 2) if total_tx else 0,
            "success_rate": round((success_count / total_tx) * 100, 1) if total_tx else 0,
            "total_cashback": round(float(kpi_row["total_cashback"]), 2),
            "total_fee": round(float(kpi_row["total_fee"]), 2),
            "pending_count": kpi_row["pending_count"] or 0,
            "failed_count": kpi_row["failed_count"] or 0,
        },
        "by_device": by_device,
        "by_location": by_location,
        "top_services": top_services,
    }
