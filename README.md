# Dashboard Phân tích Hành vi Giao dịch Ví điện tử

Ứng dụng web phân tích hành vi giao dịch ví điện tử (Flask REST API + SQLite + Vanilla JS + Apache ECharts 5.5.1), hỗ trợ theo dõi xu hướng dòng tiền, cơ cấu dịch vụ, rủi ro lỗi giao dịch và tương tác lọc chéo theo thời gian thực.

- **Quy mô dữ liệu:** `5.000` giao dịch sạch (nguồn mở *Digital Wallet Transactions* trên Kaggle)
- **Khoảng thời gian:** `19/08/2023` → `18/08/2024` (13 tháng)
- **Tổng quan:** `₹24.787.513,61` tổng giá trị · `3.932` người dùng · `97` đối tác · `20` danh mục dịch vụ · `95,1%` thành công

---

## Truy cập trực tuyến (Live Demo)

- **Render (Public URL):** `https://<ten-service-cua-ban>.onrender.com` *(cập nhật link thật sau khi deploy từ `render.yaml`)*
- **Health Check API:** `https://<ten-service-cua-ban>.onrender.com/api/health`

> **Lưu ý gói Free của Render:** Dịch vụ tự ngủ sau ~15 phút không có truy cập; lần mở đầu tiên có thể mất khoảng ~30 giây để khởi động lại (cold start).

Nếu cần demo nhanh trực tiếp từ máy local, có thể dùng **Ngrok**:

```bash
ngrok http 8080
```

---

## Ảnh chụp màn hình (Screenshots)

*(Lưu ảnh chụp giao diện vào thư mục `assets/` theo đúng tên file bên dưới để GitHub hiển thị tự động.)*

### 1. Tổng quan KPI & Biểu đồ xu hướng
![Tổng quan Dashboard](assets/dashboard-overview.png)

### 2. Biểu đồ đa chiều & Side Drawer hồ sơ đối tác
![Biểu đồ đa chiều và Side Drawer](assets/dashboard-charts-drawer.png)

---

## Tính năng chính

- **4 thẻ KPI tổng quan:** Tổng giá trị giao dịch (kèm tổng phí), Tổng lượt giao dịch (kèm số người dùng & đối tác), Giá trị trung bình/đơn (kèm tổng Cashback), và Tỷ lệ thành công (kèm số đơn Đang xử lý & Thất bại).
- **7 biểu đồ tương tác Apache ECharts 5.5.1:**
  1. **Xu hướng Giá trị & Số lượt giao dịch** (cột + đường, hỗ trợ drill-down từ tháng → từng ngày).
  2. **Dòng tiền Tích lũy theo Thời gian** (giá trị giao dịch & hoàn tiền Cashback lũy kế).
  3. **Đóng góp Giá trị theo Danh mục** (Thác nước / Cột ngang, có Breadcrumb chẻ sâu xuống Dịch vụ con).
  4. **Treemap Khu vực × Thiết bị** (`Urban` / `Suburban` / `Rural` × `Android` / `iOS` / `Web`, giữ nguyên ngữ cảnh 3 khu vực khi lọc chéo).
  5. **Trạng thái & Phương thức Thanh toán** (Donut cơ cấu trạng thái / Cột chồng 5 phương thức thanh toán).
  6. **Phân nhóm Quy mô Giao dịch** (`Nhỏ < 2.000` · `Vừa 2.000–6.000` · `Lớn > 6.000`).
  7. **Tương quan Giá trị & Khuyến mãi** (Scatter Plot theo trạng thái, chuyển giữa Cashback và Điểm thưởng, lấy mẫu tối đa 320 điểm ngay ở SQL).
- **Tương tác & Trải nghiệm người dùng (UX):**
  - Thanh bộ lọc cố định (khoảng tháng, danh mục, khu vực, thiết bị, trạng thái) kèm **Active Filter Chips** và **đồng bộ URL**.
  - **Cross-filtering** trực tiếp trên biểu đồ & bảng dữ liệu.
  - **Bật/tắt chuỗi (Legend Toggle)** trực tiếp trên các biểu đồ có chú thích.
  - **Xuất CSV (UTF-8 BOM)** ngay tại trình duyệt theo đúng bộ lọc và từ khóa tìm kiếm hiện hành (tải về thư mục `Downloads` với tên `wallet_transactions_YYYY-MM-DD.csv`).
  - **Side Drawer** xem hồ sơ chi tiết đối tác (kênh thiết bị, khu vực, Top 5 dịch vụ nổi bật).
  - **3 bảng dữ liệu:** Danh mục/Dịch vụ con, Top 10 Đối tác, và Danh sách giao dịch chi tiết (tìm kiếm debounce 250 ms, sắp xếp đa cột, phân trang phía server).
  - Phản hồi đầy đủ trạng thái **Loading (Skeleton)**, **Empty state** (kèm nút Đặt lại bộ lọc), và **Error (Toast thông báo)**.

---

## Cấu trúc thư mục & Kiến trúc dữ liệu

```text
Digital Wallet Transactions/
├── Data/
│   └── digital_wallet_transactions.csv   # Dữ liệu thô (5.000 dòng, 16 cột)
├── backend/
│   ├── etl.py                            # Pipeline Extract → Transform → Load sang SQLite
│   ├── data_access.py                    # Tầng truy vấn SQL tham số hóa & tổng hợp chỉ số
│   └── app.py                            # Flask REST API, CORS, xử lý lỗi JSON & Gunicorn entry
├── templates/
│   └── index.html                        # Giao diện Dashboard chính
├── static/
│   ├── css/style.css                     # Fintech Design System (CSS thuần)
│   └── js/
│       ├── state.js                      # Quản lý state lọc chéo, URL sync & định dạng số/XSS
│       ├── api.js                        # Gọi Flask API & tạo file CSV client-side
│       ├── charts.js                     # Khởi tạo & gắn sự kiện 7 biểu đồ ECharts + Drawer chart
│       ├── tables.js                     # Render KPI, Active Chips, 3 bảng & Side Drawer
│       └── main.js                       # Bộ điều phối toàn trang
├── assets/                               # Thư mục lưu ảnh chụp màn hình cho README
├── requirements.txt                      # Flask, Flask-Cors, gunicorn
├── render.yaml                           # Cấu hình Render Blueprint
├── wallet.db                             # Cơ sở dữ liệu SQLite sạch (17 cột + 7 index)
└── README.md
```

### Quy trình ETL (`backend/etl.py`)
1. **Extract:** Đọc dữ liệu thô từ `Data/digital_wallet_transactions.csv` (16 cột).
2. **Transform:** Cắt khoảng trắng, kiểm tra kiểu dữ liệu (`_convert`), kiểm tra định dạng ngày `_DATE_RE`, allowlist (`STATUSES`, `DEVICES`, `LOCATIONS`, `PAYMENT_METHODS`), ràng buộc giá trị (`product_amount > 0`, phí/cashback/điểm `≥ 0`), loại trùng `transaction_id`, và tạo cột dẫn xuất `transaction_month = transaction_date[:7]`.
3. **Load:** Ghi sang bảng `transactions` (17 cột) trong **`wallet.db`** và đánh **7 chỉ mục** (`idx_tx_month`, `idx_tx_date`, `idx_tx_cat_prod`, `idx_tx_loc_dev`, `idx_tx_status_pay`, `idx_tx_merchant`, `idx_tx_amount`). Toàn bộ API chỉ đọc trực tiếp từ `wallet.db`.

---

## Hướng dẫn cài đặt & chạy Local

### Yêu cầu
- Python 3.10+ (khuyến nghị Python 3.11)

### Trên Windows (PowerShell)
```powershell
git clone https://github.com/NMQuang1809/Digital-Wallet-Transactions.git
cd "Digital-Wallet-Transactions"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python backend/app.py
```

### Trên macOS / Linux
```bash
git clone https://github.com/NMQuang1809/Digital-Wallet-Transactions.git
cd Digital-Wallet-Transactions
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python backend/app.py
```

Sau khi thấy log `[WEB] http://127.0.0.1:8080/`, mở trình duyệt tại **`http://127.0.0.1:8080/`**.

> Có thể chạy riêng pipeline ETL bất cứ lúc nào bằng lệnh `python backend/etl.py`.

---

## Hướng dẫn triển khai công khai (Deploy)

### Cách 1: Render (khuyến nghị — có sẵn `render.yaml`)
1. Đẩy mã nguồn mới nhất lên GitHub.
2. Đăng nhập [Render](https://render.com/) → **New +** → **Blueprint** → chọn repo `Digital-Wallet-Transactions` (hoặc tạo **Web Service** thủ công với thông số bên dưới):
   - **Runtime:** `Python`
   - **Build Command:** `pip install -r requirements.txt && python backend/etl.py`
   - **Start Command:** `gunicorn backend.app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4`
   - **Health Check Path:** `/api/health`
   - **Biến môi trường tùy chọn:** `CORS_ORIGINS` (mặc định đã cho phép `localhost`/`127.0.0.1`, `*.onrender.com`, và `*.ngrok(-free).(app|io|dev)`).
3. Sau khi deploy thành công, sao chép URL `https://<service>.onrender.com` cập nhật lên mục **Live Demo** đầu file `README.md`.

### Cách 2: Ngrok (tạo link public nhanh từ máy local)
```bash
# Terminal 1: chạy server Flask
python backend/app.py

# Terminal 2: mở tunnel public
ngrok http 8080
```

---

## Danh sách REST API & Xử lý lỗi

Tất cả endpoint đều ở chế độ **chỉ đọc (`GET`, `OPTIONS`)**, chống SQL Injection bằng Parameterized Query (`?`) và Allowlist.

| Endpoint | Phương thức | Mô tả |
| --- | :---: | --- |
| `/api/health` | `GET` | Kiểm tra trạng thái server & SQLite (`db_ready`, `total_records`) |
| `/api/dashboard-summary` | `GET` | Trả về `meta`, 11 KPI, `trend`, `treemap`, `statusDistribution`, `paymentStatusBreakdown`, `amountTiers`, `scatter`, `topMerchants` |
| `/api/drilldown` | `GET` | Phân bổ theo danh mục (`level=category`) hoặc dịch vụ con (`level=service&parent_value=...`) kèm tỷ trọng & tỷ lệ lỗi |
| `/api/transactions` | `GET` | Danh sách giao dịch lọc, tìm kiếm, sắp xếp, phân trang (kèm header `X-Total-Count`) |
| `/api/transactions/<transaction_id>` | `GET` | Chi tiết 1 giao dịch theo mã |
| `/api/merchants` | `GET` | Danh sách đối tác tổng hợp theo bộ lọc hiện tại |
| `/api/merchants/<merchant_name>` | `GET` | Hồ sơ chi tiết 1 đối tác (KPI, thiết bị, khu vực, Top 5 dịch vụ) |

### Query params hỗ trợ lọc
`from`, `to`, `month`, `category`, `service`, `location`, `device`, `status`, `amount_tier` (`small`/`medium`/`large`), `payment_method`, `merchant`, `search`, `sort_by`, `sort_dir` (`asc`/`desc`), `page`, `limit`.

### Chuẩn phản hồi lỗi JSON

| HTTP Status | `error.code` | Trường hợp kích hoạt |
| :---: | --- | --- |
| `422` | `validation_error` | Tham số lọc/ngày/cột sắp xếp/phân trang không hợp lệ |
| `404` | `not_found` | Endpoint API, mã giao dịch hoặc tên đối tác không tồn tại |
| `405` | `method_not_allowed` | Gọi phương thức không được hỗ trợ (`POST`, `PUT`, `DELETE`, ...) |
| `500` | `database_error` / `internal_server_error` | Lỗi truy vấn SQLite hoặc lỗi nội bộ máy chủ (không lộ stack trace) |

---

## Kiểm thử nhanh API lỗi

```bash
curl -i "http://127.0.0.1:8080/api/dashboard-summary?status=Hacked&from=2024-08&to=2024-01"   # 422
curl -i "http://127.0.0.1:8080/api/transactions/FAKE_ID_999"                                # 404
curl -i -X DELETE "http://127.0.0.1:8080/api/transactions"                                  # 405
```
