"""API Flask (chỉ đọc) cho dự án Dashboard Phân tích Hành vi Giao dịch Ví điện tử.

Chạy từ thư mục gốc dự án (sau khi kích hoạt .venv):
    python backend/app.py              # chạy bình thường tại http://127.0.0.1:8080
    python backend/app.py --no-cors    # tắt CORS để quan sát lỗi CORS khi test tách origin
    python backend/app.py --port 5000  # đổi cổng nếu muốn

Mỗi lần khởi động, chương trình chạy lại ETL (CSV → SQLite wallet.db) để đảm bảo dữ liệu nhất quán.
"""
import argparse
import os
import sys

from flask import Flask, jsonify, render_template, request
from flask_cors import CORS

# Hỗ trợ cả hai cách chạy: `python backend/app.py` và `python -m backend.app`
try:
    from . import data_access as data
    from . import etl
except ImportError:
    import data_access as data
    import etl

# Chỉ các địa chỉ này được trình duyệt cho phép đọc chéo origin từ API.
FRONTEND_ORIGINS = [
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
]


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
            expose_headers=["X-Total-Count"],  # cho phép JavaScript đọc header tổng số dòng
        )

    # Tham số lọc / sắp xếp / phân trang sai → trả JSON mô tả lỗi, mã HTTP 422.
    @app.errorhandler(data.FilterError)
    def invalid_filter(error):
        print(f"   từ chối: {error.details}")
        return jsonify(error={"code": "validation_error", "details": error.details}), 422

    # Phục vụ trực tiếp giao diện Dashboard tại trang chủ.
    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", cors_mode=cors_mode)

    # 1. Tổng hợp KPI, xu hướng, treemap, trạng thái, quy mô, scatter & top 10 đối tác.
    @app.get("/api/dashboard-summary")
    def dashboard_summary():
        return jsonify(data.dashboard_summary(request.args))

    # 2. Đào sâu phân cấp: danh mục (category) → dịch vụ con (service).
    @app.get("/api/drilldown")
    def drilldown():
        return jsonify(data.drilldown(request.args))

    # 3. Danh sách giao dịch chi tiết có tìm kiếm, sắp xếp, phân trang (và xuất CSV).
    @app.get("/api/transactions")
    def transactions():
        result = data.list_transactions(request.args)
        return jsonify(result), 200, {"X-Total-Count": str(result["total"])}

    # 4. Hồ sơ chi tiết 1 đối tác cho Side Drawer.
    @app.get("/api/merchant-detail")
    def merchant_detail():
        return jsonify(data.merchant_detail(request.args))

    return app


def main():
    # Terminal Windows cũ có thể không in được tiếng Việt nếu không đặt UTF-8.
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
