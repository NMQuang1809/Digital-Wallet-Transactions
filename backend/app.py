"""API Flask (REST-ish, chỉ đọc) cho dự án Dashboard Phân tích Hành vi Giao dịch Ví điện tử.

Chạy từ thư mục gốc dự án (sau khi kích hoạt .venv):
    python backend/app.py              # chạy bình thường tại http://127.0.0.1:8080
    python backend/app.py --no-cors    # tắt CORS để kiểm thử lỗi CORS
    python backend/app.py --port 5000  # đổi cổng nếu muốn

Mỗi lần khởi động, chương trình chạy lại ETL (CSV → SQLite wallet.db) để đảm bảo dữ liệu nhất quán.
"""
import argparse
import os
import re
import sqlite3
import sys

from flask import Flask, jsonify, render_template, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

# Hỗ trợ cả hai cách chạy: `python backend/app.py` và `python -m backend.app`
try:
    from . import data_access as data
    from . import etl
except ImportError:
    import data_access as data
    import etl

# Cho phép các địa chỉ dev local (localhost / 127.0.0.1 trên mọi cổng: 5500, 8080, 5000, 3000...).
FRONTEND_ORIGINS = [re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")]

API_ENDPOINTS = [
    "GET /api/health",
    "GET /api/dashboard-summary",
    "GET /api/drilldown",
    "GET /api/transactions",
    "GET /api/transactions/<transaction_id>",
    "GET /api/merchants",
    "GET /api/merchants/<merchant_name>",
    "GET /api/merchant-detail",
]


def _json_error(code, message, status_code, details=None):
    payload = {"code": code, "message": message}
    if details is not None:
        payload["details"] = details
    return jsonify(error=payload), status_code


def create_app(cors_mode="allowlist"):
    app = Flask(
        __name__,
        template_folder="../templates",
        static_folder="../static",
    )
    app.config["TEMPLATES_AUTO_RELOAD"] = True
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0
    app.json.sort_keys = False
    app.json.ensure_ascii = False

    if cors_mode not in {"allowlist", "off"}:
        raise ValueError("cors_mode phải là 'allowlist' hoặc 'off'")
    if cors_mode == "allowlist":
        CORS(
            app,
            resources={r"/api/*": {"origins": FRONTEND_ORIGINS}},
            methods=["GET", "OPTIONS"],
            expose_headers=["X-Total-Count"],
        )

    # ---------- Xử lý lỗi JSON thống nhất cho API ----------
    @app.errorhandler(data.FilterError)
    def handle_invalid_filter(error):
        print(f"   [422] từ chối: {error.details}")
        return _json_error("validation_error", "Tham số truy vấn không hợp lệ", 422, error.details)

    @app.errorhandler(data.NotFoundError)
    def handle_not_found_domain(error):
        return _json_error("not_found", error.message, 404)

    @app.errorhandler(400)
    def handle_bad_request(error):
        return _json_error("bad_request", "Yêu cầu không hợp lệ", 400)

    @app.errorhandler(404)
    def handle_not_found(error):
        if request.path.startswith("/api/"):
            return _json_error("not_found", f"Không tìm thấy endpoint '{request.path}'", 404)
        return error

    @app.errorhandler(405)
    def handle_method_not_allowed(error):
        return _json_error(
            "method_not_allowed",
            f"Phương thức {request.method} không được hỗ trợ cho '{request.path}'",
            405,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        if isinstance(error, HTTPException):
            return error
        if isinstance(error, sqlite3.Error):
            print(f"   [500] lỗi SQLite: {error}")
            return _json_error("database_error", "Lỗi truy vấn cơ sở dữ liệu", 500)
        print(f"   [500] lỗi server: {error}")
        return _json_error("internal_server_error", "Lỗi máy chủ nội bộ", 500)

    # ---------- Web & Health ----------
    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/api/health")
    def health():
        db_info = data.check_db_health()
        return jsonify(
            status="ok",
            cors_mode=cors_mode,
            db_ready=db_info["db_ready"],
            total_records=db_info["total_records"],
            endpoints=API_ENDPOINTS,
        )

    # ---------- Analytics Endpoints ----------
    @app.get("/api/dashboard-summary")
    def dashboard_summary():
        return jsonify(data.dashboard_summary(request.args))

    @app.get("/api/drilldown")
    def drilldown():
        return jsonify(data.drilldown(request.args))

    # ---------- REST-ish Resources: Transactions ----------
    @app.get("/api/transactions")
    def transactions():
        result = data.list_transactions(request.args)
        return jsonify(result), 200, {"X-Total-Count": str(result["total"])}

    @app.get("/api/transactions/<transaction_id>")
    def transaction_by_id(transaction_id):
        return jsonify(data.get_transaction(transaction_id))

    # ---------- REST-ish Resources: Merchants ----------
    @app.get("/api/merchants")
    def merchants():
        result = data.list_merchants(request.args)
        return jsonify(result), 200, {"X-Total-Count": str(result["total"])}

    @app.get("/api/merchants/<merchant_name>")
    def merchant_by_name(merchant_name):
        return jsonify(data.merchant_detail({**request.args, "merchant_name": merchant_name}))

    # Alias tương thích với frontend hiện tại (?merchant_name=...)
    @app.get("/api/merchant-detail")
    def merchant_detail():
        return jsonify(data.merchant_detail(request.args))

    return app


def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)

    parser = argparse.ArgumentParser(description="API Flask - Digital Wallet Transactions")
    parser.add_argument("--no-cors", action="store_true", help="tắt CORS để quan sát lỗi")
    parser.add_argument("--port", type=int, default=8080, help="cổng chạy server (mặc định: 8080)")
    args = parser.parse_args()
    cors_mode = "off" if args.no_cors else os.environ.get("CORS_MODE", "allowlist")

    etl.run()
    base_url = f"http://127.0.0.1:{args.port}"
    print(f"[WEB] {base_url}/")
    print(f"[API] {base_url}/api/health   (CORS: {cors_mode})")
    create_app(cors_mode).run(host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
