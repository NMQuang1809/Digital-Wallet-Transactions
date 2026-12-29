/**
 * main.js
 * Bộ điều phối toàn trang: khởi tạo tùy chọn lọc, gắn sự kiện người dùng,
 * đồng bộ Cross-filtering, Drill-down phân cấp, Side Drawer và Xuất CSV.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  // Cache dữ liệu lần tải gần nhất để chuyển tab nhanh không cần gọi lại API
  const cache = {
    summary: null,
    treemapData: null,
    drilldown: null,
    transactions: null,
    merchantDetail: null,
    metaInitialized: false
  };

  let refreshSeq = 0;
  let txRefreshSeq = 0;
  let txAbortController = null;

  function abortPendingTxRequest() {
    txRefreshSeq += 1;
    if (txAbortController) {
      txAbortController.abort();
      txAbortController = null;
    }
    document.querySelector('#table-transactions-wrapper .search-box')?.classList.remove('is-searching');
    document.querySelector('#table-transactions-wrapper .table-stage')?.classList.remove('is-fetching');
  }

  function handleClearTxSearch() {
    const searchInput = document.getElementById('tx-search-input');
    if (searchInput) searchInput.value = '';
    WalletApp.State.setTable3Params({ search: '', page: 1 });
    refreshTransactionsOnly();
  }

  /* =========================================================
     ĐỒNG BỘ DROPDOWN BỘ LỌC TRÊN HEADER VỚI STATE
     ========================================================= */
  function populateSelectOptions(meta) {
    if (!meta || cache.metaInitialized) return;
    const { State, Utils } = WalletApp;

    const monthFromEl = document.getElementById('filter-month-from');
    const monthToEl = document.getElementById('filter-month-to');
    if (monthFromEl && monthToEl && meta.availableMonths) {
      const opts = meta.availableMonths
        .map((m) => `<option value="${Utils.escapeHtml(m)}">${Utils.escapeHtml(Utils.formatMonthLabel(m))}</option>`)
        .join('');
      monthFromEl.innerHTML = `<option value="">Từ đầu</option>${opts}`;
      monthToEl.innerHTML = `<option value="">Đến cuối</option>${opts}`;
    }

    const catEl = document.getElementById('filter-category');
    if (catEl && meta.availableCategories) {
      catEl.innerHTML =
        '<option value="">Tất cả danh mục</option>' +
        meta.availableCategories.map((c) => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('');
    }

    const locEl = document.getElementById('filter-location');
    if (locEl && meta.availableLocations) {
      locEl.innerHTML =
        '<option value="">Tất cả khu vực</option>' +
        meta.availableLocations
          .map((l) => `<option value="${Utils.escapeHtml(l)}">${Utils.escapeHtml(State.LOCATION_LABELS[l] || l)}</option>`)
          .join('');
    }

    const devEl = document.getElementById('filter-device');
    if (devEl && meta.availableDevices) {
      devEl.innerHTML =
        '<option value="">Tất cả thiết bị</option>' +
        meta.availableDevices.map((d) => `<option value="${Utils.escapeHtml(d)}">${Utils.escapeHtml(d)}</option>`).join('');
    }

    const statusEl = document.getElementById('filter-status');
    if (statusEl && meta.availableStatuses) {
      statusEl.innerHTML =
        '<option value="">Tất cả trạng thái</option>' +
        meta.availableStatuses
          .map((s) => `<option value="${Utils.escapeHtml(s)}">${Utils.escapeHtml(State.STATUS_LABELS[s] || s)}</option>`)
          .join('');
    }

    cache.metaInitialized = true;
  }

  function syncToolbarInputsFromState() {
    const f = WalletApp.State.getFilters();
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val || '';
    };
    setVal('filter-month-from', f.month_from);
    setVal('filter-month-to', f.month_to);
    setVal('filter-category', f.category);
    setVal('filter-location', f.location);
    setVal('filter-device', f.device);
    setVal('filter-status', f.status);
  }

  function updateTrendHeaderUI() {
    const state = WalletApp.State.getState();
    const backBtn = document.getElementById('btn-trend-back');
    const trendSub = document.getElementById('trend-subtitle');
    const cumSub = document.getElementById('cumulative-subtitle');
    const isDay = state.drilldown.trendLevel === 'day' && state.filters.month;

    if (backBtn) {
      backBtn.classList.toggle('is-hidden', !isDay);
    }
    if (trendSub) {
      trendSub.textContent = isDay
        ? `Chi tiết từng ngày trong tháng ${WalletApp.Utils.formatMonthLabel(state.filters.month)}`
        : 'Bấm vào một tháng để xem chi tiết từng ngày';
    }
    if (cumSub) {
      cumSub.textContent = isDay
        ? `Lũy kế theo ngày trong tháng ${WalletApp.Utils.formatMonthLabel(state.filters.month)}`
        : 'Lũy kế giá trị giao dịch & hoàn tiền Cashback';
    }
  }

  function updateTreemapHeaderUI() {
    const f = WalletApp.State.getFilters();
    const clearBtn = document.getElementById('btn-treemap-clear');
    if (clearBtn) {
      clearBtn.classList.toggle('is-hidden', !(f.location || f.device));
    }
  }

  /* =========================================================
     ĐIỀU PHỐI TẢI & RENDER TOÀN DASHBOARD
     ========================================================= */
  async function refreshDashboard() {
    const seq = ++refreshSeq;
    abortPendingTxRequest();
    const { State, API, Charts, Tables } = WalletApp;
    const state = State.getState();
    const filters = State.getFilters();

    syncToolbarInputsFromState();
    updateTrendHeaderUI();
    updateTreemapHeaderUI();
    State.syncToUrl();

    Tables.renderFilterChips(
      State.getActiveFilterChips(),
      (chipKey) => {
        State.removeFilter(chipKey);
        refreshDashboard();
      },
      () => {
        handleResetAll();
      }
    );

    Tables.setLoadingState(true);

    try {
      const [summaryRes, drilldownRes, txRes] = await Promise.all([
        API.fetchDashboardSummary(),
        API.fetchDrilldown(state.drilldown.categoryLevel, state.drilldown.categoryParent),
        API.fetchTransactions(state.table3)
      ]);

      // Bỏ qua phản hồi cũ nếu người dùng thao tác nhanh liên tiếp
      if (seq !== refreshSeq) return;

      cache.summary = summaryRes;
      cache.treemapData = summaryRes.treemap;
      cache.drilldown = drilldownRes;
      cache.transactions = txRes;

      populateSelectOptions(summaryRes.meta);
      syncToolbarInputsFromState();

      Tables.renderKPIs(summaryRes.kpis);
      Charts.renderTrendChart(summaryRes.trend, filters);
      Charts.renderCumulativeChart(summaryRes.trend);

      Tables.renderCategoryBreadcrumb(drilldownRes, () => {
        State.backToCategories();
        refreshDashboard();
      });
      Charts.renderCategoryChart(drilldownRes, state.ui.categoryChartMode, filters);
      Tables.renderCategoryTable(drilldownRes, filters.service, (groupName, level) => {
        if (level === 'category') {
          State.drillToCategory(groupName);
        } else {
          State.toggleFilter('service', groupName);
        }
        refreshDashboard();
      });

      Charts.renderTreemapChart(cache.treemapData, filters, state.ui.treemapMetric);
      Charts.renderStatusPaymentChart(
        summaryRes.statusDistribution,
        summaryRes.paymentStatusBreakdown,
        state.ui.chart5Tab,
        filters
      );
      Charts.renderAmountTierChart(summaryRes.amountTiers, filters);
      Charts.renderScatterChart(summaryRes.scatter, state.ui.scatterMetric);

      Tables.renderTopMerchantsTable(summaryRes.topMerchants, filters.merchant, (merchantName) => {
        handleOpenMerchantDrawer(merchantName);
      });

      Tables.renderTransactionsTable(
        txRes,
        state.table3,
        (nextPage) => {
          State.setTable3Params({ page: nextPage });
          refreshTransactionsOnly();
        },
        () => handleResetAll(),
        () => handleClearTxSearch()
      );

      // Nếu Side Drawer đang mở, cập nhật lại số liệu đối tác theo bộ lọc mới
      if (state.ui.activeMerchant) {
        const detail = await API.fetchMerchantDetail(state.ui.activeMerchant);
        if (seq === refreshSeq) {
          cache.merchantDetail = detail;
          Tables.renderMerchantDrawer(detail, state.ui.drawerChartTab);
        }
      }
    } catch (err) {
      console.error(err);
      Tables.showToast('Không thể tải dữ liệu dashboard. Vui lòng kiểm tra kết nối API.');
    } finally {
      if (seq === refreshSeq) {
        Tables.setLoadingState(false);
      }
    }
  }

  /**
   * Chỉ tải lại Bảng 3 khi người dùng tìm kiếm, sắp xếp hoặc chuyển trang.
   */
  async function refreshTransactionsOnly() {
    abortPendingTxRequest();
    const seq = txRefreshSeq;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    txAbortController = controller;

    const { State, API, Tables } = WalletApp;
    const state = State.getState();
    State.syncToUrl();

    const txStage = document.querySelector('#table-transactions-wrapper .table-stage');
    const searchBox = document.querySelector('#table-transactions-wrapper .search-box');
    if (txStage) txStage.classList.add('is-fetching');
    if (searchBox) searchBox.classList.add('is-searching');

    try {
      const txRes = await API.fetchTransactions(state.table3, controller ? controller.signal : undefined);
      if (seq !== txRefreshSeq) return;
      cache.transactions = txRes;
      Tables.renderTransactionsTable(
        txRes,
        state.table3,
        (nextPage) => {
          State.setTable3Params({ page: nextPage });
          refreshTransactionsOnly();
        },
        () => handleResetAll(),
        () => handleClearTxSearch()
      );
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== txRefreshSeq) return;
      console.error(err);
      Tables.showToast('Lỗi khi tải danh sách giao dịch.');
    } finally {
      if (seq === txRefreshSeq) {
        txAbortController = null;
        if (txStage) txStage.classList.remove('is-fetching');
        if (searchBox) searchBox.classList.remove('is-searching');
      }
    }
  }

  /* =========================================================
     XỬ LÝ SỰ KIỆN TƯƠNG TÁC
     ========================================================= */
  async function handleOpenMerchantDrawer(merchantName) {
    const { State, API, Tables } = WalletApp;
    State.setUI('activeMerchant', merchantName);
    Tables.openMerchantDrawer();

    try {
      const detail = await API.fetchMerchantDetail(merchantName);
      cache.merchantDetail = detail;
      Tables.renderMerchantDrawer(detail, State.getState().ui.drawerChartTab);
    } catch (err) {
      console.error(err);
      Tables.showToast('Không tải được hồ sơ chi tiết đối tác.');
    }
  }

  function handleCloseMerchantDrawer() {
    WalletApp.State.setUI('activeMerchant', null);
    WalletApp.Tables.closeMerchantDrawer();
  }

  function handleResetAll() {
    WalletApp.State.resetAll();
    const searchInput = document.getElementById('tx-search-input');
    const pageSizeEl = document.getElementById('tx-page-size');
    if (searchInput) searchInput.value = '';
    if (pageSizeEl) pageSizeEl.value = '10';
    refreshDashboard();
    WalletApp.Tables.showToast('Đã đặt lại toàn bộ bộ lọc.');
  }

  async function handleExportCSV() {
    const { State, API, Tables } = WalletApp;
    try {
      const { csvText, count } = await API.exportFilteredCSV(State.getState().table3.search);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const today = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `wallet_transactions_${today}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      Tables.showToast(`Đã xuất ${WalletApp.Utils.formatNumber(count)} giao dịch ra file CSV.`);
    } catch (err) {
      console.error(err);
      Tables.showToast('Xuất CSV thất bại.');
    }
  }

  function bindSegmentedTabs(containerId, dataAttr, onChange) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.querySelectorAll('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute(dataAttr);
        container.querySelectorAll('.seg-tab').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        onChange && onChange(val);
      });
    });
  }

  function bindEvents() {
    const { State, Charts, Tables, Utils } = WalletApp;

    // 1. Nút Áp dụng, Đặt lại, Xuất CSV trên Header
    document.getElementById('btn-apply-filters')?.addEventListener('click', () => {
      const mFrom = document.getElementById('filter-month-from')?.value || '';
      const mTo = document.getElementById('filter-month-to')?.value || '';
      if (mFrom && mTo && mFrom > mTo) {
        Tables.showToast('Tháng bắt đầu không được lớn hơn tháng kết thúc.');
        return;
      }
      State.applyToolbarFilters({
        month_from: mFrom,
        month_to: mTo,
        category: document.getElementById('filter-category')?.value || '',
        location: document.getElementById('filter-location')?.value || '',
        device: document.getElementById('filter-device')?.value || '',
        status: document.getElementById('filter-status')?.value || ''
      });
      refreshDashboard();
    });

    document.getElementById('btn-reset-filters')?.addEventListener('click', handleResetAll);
    document.getElementById('btn-export-csv')?.addEventListener('click', handleExportCSV);

    // 2. Nút quay lại xem theo tháng ở Biểu đồ 1
    document.getElementById('btn-trend-back')?.addEventListener('click', () => {
      State.backToMonths();
      refreshDashboard();
    });

    // 3. Chuyển chế độ Thác nước | Cột ngang ở Biểu đồ 3
    bindSegmentedTabs('category-chart-mode', 'data-mode', (mode) => {
      State.setUI('categoryChartMode', mode);
      if (cache.drilldown) {
        Charts.renderCategoryChart(cache.drilldown, mode, State.getFilters());
      }
    });

    // 3b. Treemap: chuyển tab Số lượng GD | Giá trị & nút Bỏ chọn
    bindSegmentedTabs('treemap-metric-tabs', 'data-metric', (metric) => {
      State.setUI('treemapMetric', metric);
      if (cache.treemapData) {
        Charts.renderTreemapChart(cache.treemapData, State.getFilters(), metric);
      }
    });

    document.getElementById('btn-treemap-clear')?.addEventListener('click', () => {
      State.removeFilter('location');
      State.removeFilter('device');
      refreshDashboard();
    });

    // 4. Chuyển tab Biểu đồ 5: Cơ cấu trạng thái | Theo phương thức
    bindSegmentedTabs('chart5-tabs', 'data-tab', (tab) => {
      State.setUI('chart5Tab', tab);
      const subEl = document.getElementById('chart5-subtitle');
      if (subEl) {
        subEl.textContent =
          tab === 'stacked'
            ? 'Cơ cấu trạng thái theo phương thức thanh toán — Bấm cột để lọc'
            : 'Tỷ trọng giao dịch theo trạng thái — Bấm lát cắt để lọc';
      }
      if (cache.summary) {
        Charts.renderStatusPaymentChart(
          cache.summary.statusDistribution,
          cache.summary.paymentStatusBreakdown,
          tab,
          State.getFilters()
        );
      }
    });

    // 5. Chuyển chỉ số Biểu đồ 7: Cashback | Điểm thưởng
    bindSegmentedTabs('scatter-metric-tabs', 'data-metric', (metric) => {
      State.setUI('scatterMetric', metric);
      if (cache.summary) {
        Charts.renderScatterChart(cache.summary.scatter, metric);
      }
    });

    // 6. Bảng 3: Tìm kiếm, đổi số dòng, sắp xếp cột
    const searchInput = document.getElementById('tx-search-input');
    if (searchInput) {
      const triggerSearch = () => {
        const nextVal = searchInput.value.trim();
        if (nextVal === State.getState().table3.search && State.getState().table3.page === 1) {
          return;
        }
        State.setTable3Params({ search: nextVal, page: 1 });
        refreshTransactionsOnly();
      };
      const debouncedSearch = Utils.debounce(triggerSearch, 300);

      searchInput.addEventListener('input', () => {
        if (searchInput.value.trim() === '') {
          debouncedSearch.cancel();
          triggerSearch();
        } else {
          debouncedSearch();
        }
      });

      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          debouncedSearch.cancel();
          triggerSearch();
        }
      });

      searchInput.addEventListener('search', () => {
        debouncedSearch.cancel();
        triggerSearch();
      });
    }

    document.getElementById('tx-page-size')?.addEventListener('change', (e) => {
      State.setTable3Params({ limit: Number(e.target.value) || 10, page: 1 });
      refreshTransactionsOnly();
    });

    document.querySelectorAll('#table-transactions thead th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.getAttribute('data-sort');
        const t3 = State.getState().table3;
        const nextDir = t3.sort_by === col && t3.sort_dir === 'desc' ? 'asc' : 'desc';
        State.setTable3Params({ sort_by: col, sort_dir: nextDir, page: 1 });
        refreshTransactionsOnly();
      });
    });

    // 7. Side Drawer: Đóng, chuyển tab Thiết bị/Khu vực, Lọc theo đối tác
    document.getElementById('btn-close-drawer')?.addEventListener('click', handleCloseMerchantDrawer);
    document.getElementById('merchant-drawer-backdrop')?.addEventListener('click', handleCloseMerchantDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && State.getState().ui.activeMerchant) {
        handleCloseMerchantDrawer();
      }
    });

    bindSegmentedTabs('drawer-chart-tabs', 'data-tab', (tab) => {
      State.setUI('drawerChartTab', tab);
      if (cache.merchantDetail) {
        Charts.renderDrawerChart(cache.merchantDetail, tab);
      }
    });

    document.getElementById('btn-drawer-filter-merchant')?.addEventListener('click', () => {
      const merchantName = State.getState().ui.activeMerchant;
      if (!merchantName) return;
      State.setFilter('merchant', merchantName);
      handleCloseMerchantDrawer();
      refreshDashboard();
      document.getElementById('table-transactions-wrapper')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      Tables.showToast(`Đã lọc bảng giao dịch theo đối tác ${merchantName}.`);
    });
  }

  function bootstrap() {
    const { State, Charts } = WalletApp;

    State.initFromUrl();
    const searchInput = document.getElementById('tx-search-input');
    if (searchInput && State.getState().table3.search) {
      searchInput.value = State.getState().table3.search;
    }

    // Khởi tạo biểu đồ và gắn toàn bộ callback lọc chéo / drill-down
    Charts.init({
      onSelectMonth(monthStr) {
        State.drillToMonth(monthStr);
        refreshDashboard();
      },
      onDrillCategory(categoryName) {
        State.drillToCategory(categoryName);
        refreshDashboard();
      },
      onSelectService(serviceName) {
        State.toggleFilter('service', serviceName);
        refreshDashboard();
      },
      onSelectGeoDevice(location, device) {
        const f = State.getFilters();
        const isSame = f.location === location && f.device === device;
        if (isSame) {
          State.removeFilter('location');
          State.removeFilter('device');
        } else {
          State.setFilter('location', location);
          State.setFilter('device', device);
        }
        refreshDashboard();
      },
      onSelectStatus(status) {
        State.toggleFilter('status', status);
        refreshDashboard();
      },
      onSelectPaymentMethod(paymentMethod) {
        State.toggleFilter('payment_method', paymentMethod);
        refreshDashboard();
      },
      onSelectAmountTier(tierKey) {
        State.toggleFilter('amount_tier', tierKey);
        refreshDashboard();
      }
    });

    bindEvents();
    refreshDashboard();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);

  WalletApp.Main = {
    refreshDashboard,
    refreshTransactionsOnly
  };
})(window);
