"""API Flask (REST-ish, chỉ đọc) cho Dashboard Phân tích Hành vi Giao dịch Ví điện tử.

Chạy từ thư mục gốc dự án (sau khi kích hoạt .venv):
    python backend/app.py
"""
import re
import sqlite3
import sys

from flask import Flask, jsonify, render_template, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

try:
    from . import data_access as data
    from . import etl
except ImportError:
    import data_access as data
    import etl

FRONTEND_ORIGINS = [re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")]


def _json_error(code, message, status_code, details=None):
    payload = {"code": code, "message": message}
    if details is not None:
        payload["details"] = details
    return jsonify(error=payload), status_code


def create_app():
    app = Flask(__name__, template_folder="../templates", static_folder="../static")
    app.config["TEMPLATES_AUTO_RELOAD"] = True
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0
    app.json.sort_keys = False
    app.json.ensure_ascii = False

    CORS(
        app,
        resources={r"/api/*": {"origins": FRONTEND_ORIGINS}},
        methods=["GET", "OPTIONS"],
        expose_headers=["X-Total-Count"],
    )

    # Xử lý lỗi JSON cho API
    @app.errorhandler(data.FilterError)
    def handle_invalid_filter(error):
        return _json_error("validation_error", "Tham số truy vấn không hợp lệ", 422, error.details)

    @app.errorhandler(data.NotFoundError)
    def handle_not_found_domain(error):
        return _json_error("not_found", str(error), 404)

    @app.errorhandler(404)
    def handle_not_found(error):
        if request.path.startswith("/api/"):
            return _json_error("not_found", f"Không tìm thấy endpoint '{request.path}'", 404)
        return error

    @app.errorhandler(405)
    def handle_method_not_allowed(error):
        return _json_error("method_not_allowed", f"Phương thức {request.method} không được hỗ trợ", 405)

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        if isinstance(error, HTTPException):
            return error
        if isinstance(error, sqlite3.Error):
            return _json_error("database_error", "Lỗi truy vấn cơ sở dữ liệu", 500)
        return _json_error("internal_server_error", "Lỗi máy chủ nội bộ", 500)

    # Trang chủ & kiểm tra trạng thái server
    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", **data.check_db_health())

    # Phân tích tổng quan & drill-down
    @app.get("/api/dashboard-summary")
    def dashboard_summary():
        return jsonify(data.dashboard_summary(request.args))

    @app.get("/api/drilldown")
    def drilldown():
        return jsonify(data.drilldown(request.args))

    # Tài nguyên giao dịch 
    @app.get("/api/transactions")
    def transactions():
        result = data.list_transactions(request.args)
        return jsonify(result), 200, {"X-Total-Count": str(result["total"])}

    @app.get("/api/transactions/<transaction_id>")
    def transaction_by_id(transaction_id):
        return jsonify(data.get_transaction(transaction_id))

    # Tài nguyên đối tác 
    @app.get("/api/merchants")
    def merchants():
        result = data.list_merchants(request.args)
        return jsonify(result), 200, {"X-Total-Count": str(result["total"])}

    @app.get("/api/merchants/<merchant_name>")
    def merchant_by_name(merchant_name):
        return jsonify(data.merchant_detail(merchant_name, request.args))

    return app


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    etl.run()
    print("[WEB] http://127.0.0.1:8080/")
    create_app().run(host="127.0.0.1", port=8080)
