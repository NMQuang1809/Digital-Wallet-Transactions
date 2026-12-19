/**
 * api.js
 * Lớp giao tiếp trực tiếp với Flask API (/api/dashboard-summary, /api/drilldown,
 * /api/transactions, /api/merchant-detail) đọc từ SQLite wallet.db.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  // Để rỗng khi Flask phục vụ cả trang chủ (/) và API (/api/*) trên cùng origin.
  // Nếu chạy tách frontend qua Live Server (:5500), đổi thành 'http://127.0.0.1:8080'.
  const API_BASE_URL = '';

  async function requestJson(endpoint, queryString) {
    const url = `${API_BASE_URL}${endpoint}${queryString ? '?' + queryString : ''}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      let detail = '';
      try {
        const errBody = await response.json();
        detail = errBody?.error?.details ? JSON.stringify(errBody.error.details) : '';
      } catch (_) {
        // Bỏ qua nếu response lỗi không phải JSON
      }
      throw new Error(`HTTP ${response.status}: Không thể tải dữ liệu từ ${endpoint}${detail ? ' — ' + detail : ''}`);
    }
    return response.json();
  }

  const API = {
    async fetchDashboardSummary() {
      const qs = WalletApp.State.buildQueryString();
      return requestJson('/api/dashboard-summary', qs);
    },

    async fetchDrilldown(level, parentValue) {
      const qs = WalletApp.State.buildQueryString({
        level: level || 'category',
        parent_value: parentValue || ''
      });
      return requestJson('/api/drilldown', qs);
    },

    async fetchTransactions(_filters, tableParams) {
      const qs = WalletApp.State.buildQueryString({
        search: tableParams.search || '',
        sort_by: tableParams.sort_by || 'transaction_date',
        sort_dir: tableParams.sort_dir || 'desc',
        page: tableParams.page || 1,
        limit: tableParams.limit || 10
      });
      return requestJson('/api/transactions', qs);
    },

    async fetchMerchantDetail(merchantName) {
      const qs = WalletApp.State.buildQueryString({
        merchant_name: merchantName
      });
      return requestJson('/api/merchant-detail', qs);
    },

    /**
     * Xuất toàn bộ dữ liệu theo bộ lọc hiện tại sang chuỗi CSV (có UTF-8 BOM để mở mượt bằng Excel).
     */
    async exportFilteredCSV(filters, search) {
      const res = await this.fetchTransactions(filters, {
        search,
        sort_by: 'transaction_date',
        sort_dir: 'desc',
        page: 1,
        limit: 50000
      });
      const exportRows = res.rows || [];

      const headers = [
        'transaction_id',
        'user_id',
        'transaction_date',
        'transaction_month',
        'product_category',
        'product_name',
        'merchant_name',
        'merchant_id',
        'product_amount',
        'transaction_fee',
        'cashback',
        'loyalty_points',
        'payment_method',
        'transaction_status',
        'device_type',
        'location'
      ];

      const escapeCsv = (val) => {
        const str = String(val == null ? '' : val);
        return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
      };

      const lines = [headers.join(',')];
      exportRows.forEach((r) => {
        lines.push(headers.map((h) => escapeCsv(r[h])).join(','));
      });

      return {
        csvText: '\uFEFF' + lines.join('\r\n'),
        count: exportRows.length
      };
    }
  };

  WalletApp.API = API;
})(window);
