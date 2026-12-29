/**
 * api.js
 * Gọi trực tiếp Flask REST API đọc từ SQLite wallet.db.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  // Để rỗng khi mở web trực tiếp qua Flask (http://127.0.0.1:8080/).
  const API_BASE_URL = '';

  // Bộ nhớ tạm (LRU tối đa 40 kết quả) để tìm kiếm lặp lại / bấm Backspace / quay lại trang tức thì
  const TX_CACHE_MAX = 40;
  const txCache = new Map();

  function getCachedTx(key) {
    if (!txCache.has(key)) return null;
    const val = txCache.get(key);
    txCache.delete(key);
    txCache.set(key, val);
    return val;
  }

  function setCachedTx(key, value) {
    if (txCache.has(key)) txCache.delete(key);
    else if (txCache.size >= TX_CACHE_MAX) {
      const oldestKey = txCache.keys().next().value;
      txCache.delete(oldestKey);
    }
    txCache.set(key, value);
  }

  async function requestJson(endpoint, queryString, signal) {
    const url = `${API_BASE_URL}${endpoint}${queryString ? '?' + queryString : ''}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal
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
      return requestJson('/api/dashboard-summary', WalletApp.State.buildQueryString());
    },

    async fetchDrilldown(level, parentValue) {
      return requestJson(
        '/api/drilldown',
        WalletApp.State.buildQueryString({
          level: level || 'category',
          parent_value: parentValue || ''
        })
      );
    },

    async fetchTransactions(tableParams, signal) {
      const limit = tableParams.limit || 10;
      const qs = WalletApp.State.buildQueryString({
        search: tableParams.search || '',
        sort_by: tableParams.sort_by || 'transaction_date',
        sort_dir: tableParams.sort_dir || 'desc',
        page: tableParams.page || 1,
        limit
      });
      // Không cache truy vấn xuất CSV cỡ lớn (limit > 100)
      if (limit <= 100) {
        const hit = getCachedTx(qs);
        if (hit) return hit;
      }
      const data = await requestJson('/api/transactions', qs, signal);
      if (limit <= 100) {
        setCachedTx(qs, data);
      }
      return data;
    },

    async fetchMerchantDetail(merchantName) {
      return requestJson(
        `/api/merchants/${encodeURIComponent(merchantName)}`,
        WalletApp.State.buildQueryString()
      );
    },

    /** Xuất CSV  */
    async exportFilteredCSV(search) {
      const res = await this.fetchTransactions({
        search,
        sort_by: 'transaction_date',
        sort_dir: 'desc',
        page: 1,
        limit: 50000
      });
      const exportRows = res.rows || [];
      const headers = [
        'transaction_id', 'user_id', 'transaction_date', 'transaction_month',
        'product_category', 'product_name', 'merchant_name', 'merchant_id',
        'product_amount', 'transaction_fee', 'cashback', 'loyalty_points',
        'payment_method', 'transaction_status', 'device_type', 'location'
      ];
      const escapeCsv = (val) => {
        const str = String(val == null ? '' : val);
        return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
      };
      const lines = [headers.join(','), ...exportRows.map((r) => headers.map((h) => escapeCsv(r[h])).join(','))];
      return { csvText: '\uFEFF' + lines.join('\r\n'), count: exportRows.length };
    }
  };

  WalletApp.API = API;
})(window);
