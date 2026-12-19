/**
 * state.js
 * Quản lý toàn bộ trạng thái bộ lọc (cross-filtering), cấp drill-down,
 * trạng thái bảng chi tiết và các hàm định dạng chuẩn Fintech.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  // Ký hiệu tiền tệ dùng chung toàn dashboard (đổi sang '$' hoặc '₫' tại đây nếu cần)
  const CURRENCY_SYMBOL = '₹';

  // Ánh xạ nhãn hiển thị tiếng Việt
  const STATUS_LABELS = {
    Successful: 'Thành công',
    Pending: 'Đang xử lý',
    Failed: 'Thất bại'
  };

  const LOCATION_LABELS = {
    Urban: 'Thành thị',
    Suburban: 'Ngoại ô',
    Rural: 'Nông thôn'
  };

  const TIER_LABELS = {
    small: 'Nhỏ (< 2.000)',
    medium: 'Vừa (2.000 – 6.000)',
    large: 'Lớn (> 6.000)'
  };

  const FILTER_CHIP_LABELS = {
    month: 'Tháng',
    month_from: 'Từ tháng',
    month_to: 'Đến tháng',
    category: 'Danh mục',
    service: 'Dịch vụ',
    location: 'Khu vực',
    device: 'Thiết bị',
    status: 'Trạng thái',
    amount_tier: 'Quy mô',
    payment_method: 'Thanh toán',
    merchant: 'Đối tác'
  };

  // Trạng thái mặc định của ứng dụng
  function createInitialState() {
    return {
      filters: {
        month: '',
        month_from: '',
        month_to: '',
        category: '',
        service: '',
        location: '',
        device: '',
        status: '',
        amount_tier: '',
        payment_method: '',
        merchant: ''
      },
      drilldown: {
        trendLevel: 'month', // 'month' | 'day'
        categoryLevel: 'category', // 'category' | 'service'
        categoryParent: ''
      },
      ui: {
        categoryChartMode: 'waterfall', // 'waterfall' | 'bar'
        treemapMetric: 'count', // 'count' | 'value'
        chart5Tab: 'donut', // 'donut' | 'stacked'
        scatterMetric: 'cashback', // 'cashback' | 'loyalty_points'
        drawerChartTab: 'device', // 'device' | 'location'
        activeMerchant: null
      },
      table3: {
        search: '',
        sort_by: 'transaction_date',
        sort_dir: 'desc',
        page: 1,
        limit: 10
      }
    };
  }

  let currentState = createInitialState();

  const State = {
    CURRENCY_SYMBOL,
    STATUS_LABELS,
    LOCATION_LABELS,
    TIER_LABELS,

    getState() {
      return currentState;
    },

    getFilters() {
      return { ...currentState.filters };
    },

    /**
     * Cập nhật một bộ lọc cụ thể và reset về trang 1 ở Bảng 3.
     */
    setFilter(key, value) {
      const normalized = value ? String(value).trim() : '';
      currentState.filters[key] = normalized;
      currentState.table3.page = 1;

      if (key === 'category') {
        if (!normalized) {
          currentState.filters.service = '';
          currentState.drilldown.categoryLevel = 'category';
          currentState.drilldown.categoryParent = '';
        } else {
          // Khi đổi danh mục, xóa dịch vụ con cũ nếu không còn khớp
          if (currentState.drilldown.categoryParent !== normalized) {
            currentState.filters.service = '';
          }
          currentState.drilldown.categoryLevel = 'service';
          currentState.drilldown.categoryParent = normalized;
        }
      }

      if (key === 'month') {
        if (normalized) {
          currentState.drilldown.trendLevel = 'day';
        } else {
          currentState.drilldown.trendLevel = 'month';
        }
      }
    },

    /**
     * Bật/tắt lọc chéo khi người dùng click trên biểu đồ:
     * nếu đang chọn đúng giá trị đó thì gỡ bỏ, ngược lại thì áp dụng.
     */
    toggleFilter(key, value) {
      const normalized = value ? String(value).trim() : '';
      if (!normalized) return false;

      if (currentState.filters[key] === normalized) {
        this.removeFilter(key);
        return false;
      }
      this.setFilter(key, normalized);
      return true;
    },

    /**
     * Xóa một bộ lọc theo khóa và đồng bộ trạng thái drill-down tương ứng.
     */
    removeFilter(key) {
      if (!(key in currentState.filters)) return;
      currentState.filters[key] = '';
      currentState.table3.page = 1;

      if (key === 'month') {
        currentState.drilldown.trendLevel = 'month';
      }
      if (key === 'category') {
        currentState.filters.service = '';
        currentState.drilldown.categoryLevel = 'category';
        currentState.drilldown.categoryParent = '';
      }
    },

    /**
     * Áp dụng đồng thời các giá trị từ thanh bộ lọc trên Header.
     */
    applyToolbarFilters(values) {
      currentState.filters.month_from = values.month_from || '';
      currentState.filters.month_to = values.month_to || '';
      currentState.filters.location = values.location || '';
      currentState.filters.device = values.device || '';
      currentState.filters.status = values.status || '';

      // Nếu người dùng chọn khoảng tháng thủ công và tháng drill-down nằm ngoài khoảng -> thoát drill-down tháng
      if (currentState.filters.month) {
        const m = currentState.filters.month;
        if (
          (currentState.filters.month_from && m < currentState.filters.month_from) ||
          (currentState.filters.month_to && m > currentState.filters.month_to)
        ) {
          currentState.filters.month = '';
          currentState.drilldown.trendLevel = 'month';
        }
      }

      this.setFilter('category', values.category || '');
      currentState.table3.page = 1;
    },

    /**
     * Đặt lại toàn bộ bộ lọc, trạng thái drill-down và tìm kiếm bảng.
     */
    resetAll() {
      const preservedUi = {
        categoryChartMode: currentState.ui.categoryChartMode,
        treemapMetric: currentState.ui.treemapMetric,
        chart5Tab: currentState.ui.chart5Tab,
        scatterMetric: currentState.ui.scatterMetric,
        drawerChartTab: currentState.ui.drawerChartTab,
        activeMerchant: null
      };
      currentState = createInitialState();
      currentState.ui = preservedUi;
    },

    /**
     * Drill-down Biểu đồ 1: Từ tháng sang chi tiết từng ngày trong tháng.
     */
    drillToMonth(monthStr) {
      if (!monthStr) return;
      currentState.filters.month = monthStr;
      currentState.drilldown.trendLevel = 'day';
      currentState.table3.page = 1;
    },

    backToMonths() {
      currentState.filters.month = '';
      currentState.drilldown.trendLevel = 'month';
      currentState.table3.page = 1;
    },

    /**
     * Drill-down Biểu đồ 3 & Bảng 1: Từ danh mục xuống dịch vụ con (product_name).
     */
    drillToCategory(categoryName) {
      if (!categoryName) return;
      currentState.filters.category = categoryName;
      currentState.filters.service = '';
      currentState.drilldown.categoryLevel = 'service';
      currentState.drilldown.categoryParent = categoryName;
      currentState.table3.page = 1;
    },

    backToCategories() {
      currentState.filters.category = '';
      currentState.filters.service = '';
      currentState.drilldown.categoryLevel = 'category';
      currentState.drilldown.categoryParent = '';
      currentState.table3.page = 1;
    },

    setUI(key, value) {
      if (key in currentState.ui) {
        currentState.ui[key] = value;
      }
    },

    setTable3Params(partial) {
      currentState.table3 = { ...currentState.table3, ...partial };
    },

    /**
     * Tạo danh sách chip bộ lọc đang bật để hiển thị trên thanh Active Filter Chips.
     */
    getActiveFilterChips() {
      const f = currentState.filters;
      const chips = [];
      const order = [
        'month',
        'month_from',
        'month_to',
        'category',
        'service',
        'location',
        'device',
        'status',
        'amount_tier',
        'payment_method',
        'merchant'
      ];

      order.forEach((key) => {
        const val = f[key];
        if (!val) return;

        let displayVal = val;
        if (key === 'status') displayVal = STATUS_LABELS[val] || val;
        else if (key === 'location') displayVal = LOCATION_LABELS[val] || val;
        else if (key === 'amount_tier') displayVal = TIER_LABELS[val] || val;

        chips.push({
          key,
          label: FILTER_CHIP_LABELS[key] || key,
          value: val,
          displayValue: displayVal
        });
      });

      return chips;
    },

    /**
     * Khôi phục bộ lọc & drill-down từ query string trên thanh địa chỉ trình duyệt.
     */
    initFromUrl() {
      if (!global.location || !global.location.search) return;
      const params = new URLSearchParams(global.location.search);

      const month = params.get('month');
      const monthFrom = params.get('from') || params.get('month_from');
      const monthTo = params.get('to') || params.get('month_to');
      const category = params.get('category') || params.get('product_category');
      const service = params.get('service');
      const merchant = params.get('merchant') || params.get('merchant_name');
      const location = params.get('location');
      const device = params.get('device');
      const status = params.get('status');
      const amountTier = params.get('amount_tier');
      const paymentMethod = params.get('payment_method');
      const search = params.get('search') || params.get('q');

      if (month) this.setFilter('month', month);
      if (monthFrom) this.setFilter('month_from', monthFrom);
      if (monthTo) this.setFilter('month_to', monthTo);
      if (category) this.setFilter('category', category);
      // Áp dụng service SAU category để setFilter('category', ...) không xóa mất service
      if (service) this.setFilter('service', service);
      if (location) this.setFilter('location', location);
      if (device) this.setFilter('device', device);
      if (status) this.setFilter('status', status);
      if (amountTier) this.setFilter('amount_tier', amountTier);
      if (paymentMethod) this.setFilter('payment_method', paymentMethod);
      if (merchant) this.setFilter('merchant', merchant);
      if (search) currentState.table3.search = search.trim();
    },

    /**
     * Đồng bộ bộ lọc đang bật lên thanh địa chỉ trình duyệt (?from=&to=&category=...)
     * mà không tải lại trang.
     */
    syncToUrl() {
      if (!global.history || typeof global.history.replaceState !== 'function' || !global.location) {
        return;
      }
      const params = new URLSearchParams();
      const f = currentState.filters;
      const keyMap = [
        ['month', 'month'],
        ['month_from', 'from'],
        ['month_to', 'to'],
        ['category', 'category'],
        ['service', 'service'],
        ['location', 'location'],
        ['device', 'device'],
        ['status', 'status'],
        ['amount_tier', 'amount_tier'],
        ['payment_method', 'payment_method'],
        ['merchant', 'merchant']
      ];

      keyMap.forEach(([stateKey, urlKey]) => {
        if (f[stateKey]) {
          params.set(urlKey, String(f[stateKey]));
        }
      });

      if (currentState.table3.search) {
        params.set('search', String(currentState.table3.search));
      }

      const qs = params.toString();
      const pathname = global.location.pathname || '/';
      const nextUrl = qs ? `${pathname}?${qs}` : pathname;
      try {
        global.history.replaceState(null, '', nextUrl);
      } catch (_) {
        // Bỏ qua nếu môi trường không cho phép replaceState
      }
    },

    /**
     * Chuyển filters thành query string phục vụ gọi Flask API.
     */
    buildQueryString(extraParams) {
      const params = new URLSearchParams();
      Object.entries(currentState.filters).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) {
          const paramKey = k === 'month_from' ? 'from' : k === 'month_to' ? 'to' : k;
          params.set(paramKey, String(v));
        }
      });
      if (extraParams) {
        Object.entries(extraParams).forEach(([k, v]) => {
          if (v !== '' && v !== null && v !== undefined) {
            params.set(k, String(v));
          }
        });
      }
      return params.toString();
    }
  };

  // Các hàm tiện ích định dạng số liệu & bảo mật HTML
  const Utils = {
    formatCurrency(value, compact) {
      const num = Number(value) || 0;
      if (compact) {
        const abs = Math.abs(num);
        if (abs >= 1e9) return `${CURRENCY_SYMBOL}${(num / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`;
        if (abs >= 1e6) return `${CURRENCY_SYMBOL}${(num / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}M`;
        if (abs >= 1e3) return `${CURRENCY_SYMBOL}${(num / 1e3).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}K`;
      }
      return `${CURRENCY_SYMBOL}${num.toLocaleString('vi-VN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
      })}`;
    },

    formatNumber(value) {
      const num = Number(value) || 0;
      return num.toLocaleString('vi-VN');
    },

    formatPercent(value, digits) {
      const d = typeof digits === 'number' ? digits : 1;
      const num = Number(value) || 0;
      return `${num.toLocaleString('vi-VN', {
        minimumFractionDigits: d,
        maximumFractionDigits: d
      })}%`;
    },

    formatMonthLabel(ym) {
      if (!ym || !ym.includes('-')) return ym || '';
      const [y, m] = ym.split('-');
      return `${m}/${y}`;
    },

    escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    debounce(fn, delay) {
      let timer = null;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
      };
    }
  };

  WalletApp.State = State;
  WalletApp.Utils = Utils;
})(window);
