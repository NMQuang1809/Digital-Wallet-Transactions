/**
 * tables.js
 * Render 4 thẻ KPI, Active Filter Chips, 3 bảng dữ liệu (Danh mục/Dịch vụ,
 * Top 10 Đối tác, Giao dịch chi tiết kèm tìm kiếm/sắp xếp/phân trang) và Side Drawer.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  /* =========================================================
     TRẠNG THÁI LOADING & TOAST THÔNG BÁO
     ========================================================= */
  function setLoadingState(isLoading) {
    document.querySelectorAll('.kpi-card, .chart-stage, .table-stage').forEach((el) => {
      el.classList.toggle('is-loading', Boolean(isLoading));
    });
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  /* =========================================================
     4 THẺ KPI CARDS
     ========================================================= */
  function renderKPIs(kpis) {
    const { Utils } = WalletApp;
    const data = kpis || {};

    document.getElementById('kpi-total-amount').textContent = Utils.formatCurrency(data.total_amount);
    document.getElementById('kpi-sub-fee').textContent = `Tổng phí giao dịch: ${Utils.formatCurrency(data.total_fee)}`;

    document.getElementById('kpi-total-count').textContent = Utils.formatNumber(data.total_transactions);
    document.getElementById('kpi-sub-entities').textContent =
      `${Utils.formatNumber(data.unique_users)} người dùng · ${Utils.formatNumber(data.unique_merchants)} đối tác`;

    document.getElementById('kpi-avg-amount').textContent = Utils.formatCurrency(data.avg_amount);
    document.getElementById('kpi-sub-cashback').textContent = `Tổng hoàn tiền Cashback: ${Utils.formatCurrency(data.total_cashback)}`;

    document.getElementById('kpi-success-rate').textContent = Utils.formatPercent(data.success_rate);
    document.getElementById('kpi-sub-status').textContent =
      `Đang xử lý: ${Utils.formatNumber(data.pending_count)} · Thất bại: ${Utils.formatNumber(data.failed_count)}`;
  }

  /* =========================================================
     THANH NHÃN BỘ LỌC ĐANG BẬT (ACTIVE FILTER CHIPS)
     ========================================================= */
  function renderFilterChips(chips, onRemoveChip, onClearAll) {
    const container = document.getElementById('active-filter-chips');
    if (!container) return;

    const { Utils } = WalletApp;
    if (!chips || chips.length === 0) {
      container.innerHTML =
        '<span class="chips-empty-hint">Chưa có bộ lọc chéo nào được bật — Bấm trực tiếp vào biểu đồ hoặc chọn bộ lọc phía trên để phân tích.</span>';
      return;
    }

    const html = [
      '<span class="chips-label">Đang lọc:</span>',
      ...chips.map(
        (chip) => `
          <span class="filter-chip">
            <span>${Utils.escapeHtml(chip.label)}: <strong>${Utils.escapeHtml(chip.displayValue)}</strong></span>
            <button
              type="button"
              class="filter-chip-remove"
              data-chip-key="${Utils.escapeHtml(chip.key)}"
              aria-label="Xóa điều kiện ${Utils.escapeHtml(chip.label)}"
              title="Xóa điều kiện này"
            >×</button>
          </span>
        `
      ),
      '<button type="button" class="chips-clear-all" id="btn-chips-clear-all">Xóa tất cả</button>'
    ].join('');

    container.innerHTML = html;

    container.querySelectorAll('.filter-chip-remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        onRemoveChip && onRemoveChip(btn.getAttribute('data-chip-key'));
      });
    });

    const clearBtn = document.getElementById('btn-chips-clear-all');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        onClearAll && onClearAll();
      });
    }
  }

  /* =========================================================
     BREADCRUMB & BẢNG 1: TỔNG HỢP DANH MỤC / DỊCH VỤ CON
     ========================================================= */
  function renderCategoryBreadcrumb(drilldownData, onBackToCategories) {
    const nav = document.getElementById('category-breadcrumb');
    const badge = document.getElementById('table1-level-badge');
    const { Utils } = WalletApp;

    const isService = drilldownData && drilldownData.level === 'service' && drilldownData.parent_value;
    if (nav) {
      if (isService) {
        nav.innerHTML = `
          <button type="button" class="breadcrumb-link" id="btn-breadcrumb-root">Tất cả danh mục</button>
          <span class="breadcrumb-sep" aria-hidden="true">&gt;</span>
          <span class="breadcrumb-current">${Utils.escapeHtml(drilldownData.parent_value)}</span>
        `;
        const rootBtn = document.getElementById('btn-breadcrumb-root');
        if (rootBtn) {
          rootBtn.addEventListener('click', () => onBackToCategories && onBackToCategories());
        }
      } else {
        nav.innerHTML = '<span class="breadcrumb-current">Tất cả danh mục (bấm cột hoặc dòng để chẻ sâu)</span>';
      }
    }

    if (badge) {
      badge.textContent = isService
        ? `Cấp: Dịch vụ con (${drilldownData.parent_value})`
        : 'Cấp: Danh mục';
    }
  }

  function renderCategoryTable(drilldownData, activeService, onRowClick) {
    const tbody = document.getElementById('table-category-body');
    if (!tbody) return;

    const { Utils } = WalletApp;
    const items = (drilldownData && drilldownData.items) || [];

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="table-empty-cell">
            <div class="empty-state-title">Không có dữ liệu nhóm dịch vụ</div>
            <div class="empty-state-desc" style="margin:4px auto 0;">Thử điều chỉnh bộ lọc để xem phân tích danh mục.</div>
          </td>
        </tr>
      `;
      return;
    }

    const isService = drilldownData.level === 'service';
    tbody.innerHTML = items
      .map((item) => {
        const isActive = isService && activeService && item.name === activeService;
        const errClass = item.error_rate >= 6 ? 'error-rate-high' : '';
        return `
          <tr class="is-row-clickable ${isActive ? 'is-row-active' : ''}" data-group-name="${Utils.escapeHtml(item.name)}">
            <td>
              <span class="cell-primary">${Utils.escapeHtml(item.name)}</span>
              <span class="cell-sub num">${Utils.formatPercent(item.share_pct)} tỷ trọng</span>
            </td>
            <td class="text-right num">${Utils.formatNumber(item.tx_count)}</td>
            <td class="text-right num"><strong>${Utils.formatCurrency(item.total_amount)}</strong></td>
            <td class="text-right num">${Utils.formatCurrency(item.total_cashback)}</td>
            <td class="text-right num ${errClass}">${Utils.formatPercent(item.error_rate)}</td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr[data-group-name]').forEach((row) => {
      row.addEventListener('click', () => {
        const name = row.getAttribute('data-group-name');
        onRowClick && onRowClick(name, drilldownData.level);
      });
    });
  }

  /* =========================================================
     BẢNG 2: TOP 10 ĐỐI TÁC NỔI BẬT
     ========================================================= */
  function renderTopMerchantsTable(merchants, activeMerchantFilter, onMerchantClick) {
    const tbody = document.getElementById('table-merchants-body');
    if (!tbody) return;

    const { Utils } = WalletApp;
    const list = merchants || [];

    if (list.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="table-empty-cell">
            <div class="empty-state-title">Chưa có dữ liệu đối tác</div>
            <div class="empty-state-desc" style="margin:4px auto 0;">Không có giao dịch nào phù hợp bộ lọc hiện tại.</div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = list
      .map((m) => {
        const rankClass = m.rank === 1 ? 'rank-pill--top1' : m.rank === 2 ? 'rank-pill--top2' : m.rank === 3 ? 'rank-pill--top3' : '';
        const isActive = activeMerchantFilter && activeMerchantFilter === m.merchant_name;
        return `
          <tr
            class="is-row-clickable ${isActive ? 'is-row-active' : ''}"
            data-merchant="${Utils.escapeHtml(m.merchant_name)}"
            title="Bấm để xem hồ sơ chi tiết đối tác ${Utils.escapeHtml(m.merchant_name)}"
          >
            <td class="col-rank"><span class="rank-pill ${rankClass} num">${m.rank}</span></td>
            <td>
              <span class="cell-primary">${Utils.escapeHtml(m.merchant_name)}</span>
              <span class="cell-sub">${Utils.escapeHtml(m.primary_category)} · ${Utils.formatPercent(m.success_rate)} thành công</span>
            </td>
            <td class="text-right num">${Utils.formatNumber(m.tx_count)}</td>
            <td class="text-right num"><strong>${Utils.formatCurrency(m.total_amount)}</strong></td>
            <td class="col-action">
              <span class="row-chevron" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </span>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr[data-merchant]').forEach((row) => {
      row.addEventListener('click', () => {
        const name = row.getAttribute('data-merchant');
        onMerchantClick && onMerchantClick(name);
      });
    });
  }

  /* =========================================================
     BẢNG 3: DANH SÁCH GIAO DỊCH CHI TIẾT & PHÂN TRANG
     ========================================================= */
  function statusBadgeHtml(status) {
    const { State, Utils } = WalletApp;
    const label = State.STATUS_LABELS[status] || status;
    let cls = 'badge-neutral';
    if (status === 'Successful') cls = 'badge-success';
    else if (status === 'Pending') cls = 'badge-warning';
    else if (status === 'Failed') cls = 'badge-danger';
    return `<span class="badge ${cls}">${Utils.escapeHtml(label)}</span>`;
  }

  function updateSortHeaders(sortBy, sortDir) {
    document.querySelectorAll('#table-transactions thead th.sortable').forEach((th) => {
      th.classList.remove('is-sorted-asc', 'is-sorted-desc');
      if (th.getAttribute('data-sort') === sortBy) {
        th.classList.add(sortDir === 'asc' ? 'is-sorted-asc' : 'is-sorted-desc');
      }
    });
  }

  function renderPagination(total, page, limit, totalPages, onPageChange) {
    const infoEl = document.getElementById('tx-pagination-info');
    const controlsEl = document.getElementById('tx-pagination-controls');
    const { Utils } = WalletApp;

    if (infoEl) {
      if (total === 0) {
        infoEl.textContent = '0 giao dịch';
      } else {
        const start = (page - 1) * limit + 1;
        const end = Math.min(page * limit, total);
        infoEl.textContent = `Hiển thị ${Utils.formatNumber(start)}–${Utils.formatNumber(end)} / ${Utils.formatNumber(total)} giao dịch`;
      }
    }

    if (!controlsEl) return;
    if (total === 0) {
      controlsEl.innerHTML = '';
      return;
    }

    const pages = [];
    const delta = 1;
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= page - delta && i <= page + delta)) {
        pages.push(i);
      } else if (pages[pages.length - 1] !== '...') {
        pages.push('...');
      }
    }

    const parts = [
      `<button type="button" class="page-btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Trang trước">‹</button>`
    ];

    pages.forEach((p) => {
      if (p === '...') {
        parts.push('<span class="page-ellipsis">...</span>');
      } else {
        parts.push(
          `<button type="button" class="page-btn num ${p === page ? 'is-active' : ''}" data-page="${p}">${p}</button>`
        );
      }
    });

    parts.push(
      `<button type="button" class="page-btn" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''} aria-label="Trang sau">›</button>`
    );

    controlsEl.innerHTML = parts.join('');
    controlsEl.querySelectorAll('button.page-btn[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const targetPage = Number(btn.getAttribute('data-page'));
        if (targetPage && targetPage !== page) {
          onPageChange && onPageChange(targetPage);
        }
      });
    });
  }

  function renderTransactionsTable(txResult, tableParams, onPageChange, onResetFilters, onClearSearch) {
    const tbody = document.getElementById('table-transactions-body');
    if (!tbody) return;

    const { Utils, State } = WalletApp;
    const rows = (txResult && txResult.rows) || [];
    updateSortHeaders(tableParams.sort_by, tableParams.sort_dir);

    if (rows.length === 0) {
      const hasSearch = Boolean(tableParams.search && tableParams.search.trim());
      const clearSearchBtnHtml = hasSearch
        ? '<button type="button" class="btn btn-sm btn-primary" id="btn-table-clear-search">Xóa từ khóa</button>'
        : '';
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="table-empty-cell">
            <div class="empty-state-title">Không tìm thấy giao dịch nào</div>
            <div class="empty-state-desc" style="margin:4px auto 12px;">Thử xóa từ khóa tìm kiếm hoặc đặt lại bộ lọc để xem toàn bộ lịch sử giao dịch.</div>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              ${clearSearchBtnHtml}
              <button type="button" class="btn btn-sm btn-secondary" id="btn-table-empty-reset">Đặt lại bộ lọc</button>
            </div>
          </td>
        </tr>
      `;
      document.getElementById('btn-table-clear-search')?.addEventListener('click', () => {
        onClearSearch && onClearSearch();
      });
      const resetBtn = document.getElementById('btn-table-empty-reset');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => onResetFilters && onResetFilters());
      }
      renderPagination(0, 1, tableParams.limit, 1, onPageChange);
      return;
    }

    tbody.innerHTML = rows
      .map((tx) => {
        const shortId = tx.transaction_id ? tx.transaction_id.slice(0, 8) : '--';
        const locLabel = State.LOCATION_LABELS[tx.location] || tx.location;
        return `
          <tr>
            <td>
              <span class="tx-id-pill" title="${Utils.escapeHtml(tx.transaction_id)}">${Utils.escapeHtml(shortId)}</span>
              <span class="cell-sub num">${Utils.escapeHtml(tx.user_id)}</span>
            </td>
            <td class="num">
              <span class="cell-primary">${Utils.escapeHtml(tx.transaction_date)}</span>
              <span class="cell-sub">Tháng ${Utils.escapeHtml(Utils.formatMonthLabel(tx.transaction_month))}</span>
            </td>
            <td>
              <span class="cell-primary">${Utils.escapeHtml(tx.merchant_name)}</span>
              <span class="cell-sub">${Utils.escapeHtml(tx.product_category)} · ${Utils.escapeHtml(tx.product_name)}</span>
            </td>
            <td>
              <span class="cell-primary">${Utils.escapeHtml(tx.payment_method)}</span>
              <span class="cell-sub">${Utils.escapeHtml(tx.device_type)} · ${Utils.escapeHtml(locLabel)}</span>
            </td>
            <td class="text-right num">
              <span class="cell-primary">${Utils.formatCurrency(tx.product_amount)}</span>
              <span class="cell-sub">+${Utils.formatCurrency(tx.cashback)} cashback</span>
            </td>
            <td class="text-center">${statusBadgeHtml(tx.transaction_status)}</td>
          </tr>
        `;
      })
      .join('');

    renderPagination(
      txResult.total,
      txResult.page,
      txResult.limit,
      txResult.total_pages,
      onPageChange
    );
  }

  /* =========================================================
     SIDE DRAWER HỒ SƠ ĐỐI TÁC
     ========================================================= */
  function openMerchantDrawer() {
    const drawer = document.getElementById('merchant-drawer');
    const backdrop = document.getElementById('merchant-drawer-backdrop');
    if (drawer) {
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
    }
    if (backdrop) {
      backdrop.classList.add('is-open');
      backdrop.setAttribute('aria-hidden', 'false');
    }
    document.body.classList.add('drawer-open');
  }

  function closeMerchantDrawer() {
    const drawer = document.getElementById('merchant-drawer');
    const backdrop = document.getElementById('merchant-drawer-backdrop');
    if (drawer) {
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
    }
    if (backdrop) {
      backdrop.classList.remove('is-open');
      backdrop.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('drawer-open');
  }

  function renderMerchantDrawer(detail, drawerChartTab) {
    if (!detail) return;
    const { Utils } = WalletApp;
    const k = detail.kpis || {};

    document.getElementById('drawer-merchant-name').textContent = detail.merchant_name;
    document.getElementById('drawer-merchant-id').textContent = detail.merchant_id || 'MERCH_N/A';
    document.getElementById('drawer-merchant-category').textContent = detail.primary_category || '--';

    document.getElementById('drawer-kpi-amount').textContent = Utils.formatCurrency(k.total_amount);
    document.getElementById('drawer-kpi-count').textContent = Utils.formatNumber(k.tx_count);
    document.getElementById('drawer-kpi-avg').textContent = Utils.formatCurrency(k.avg_amount);
    document.getElementById('drawer-kpi-success').textContent = Utils.formatPercent(k.success_rate);

    document.getElementById('drawer-kpi-cashback').textContent = Utils.formatCurrency(k.total_cashback);
    document.getElementById('drawer-kpi-fee').textContent = Utils.formatCurrency(k.total_fee);

    const servicesEl = document.getElementById('drawer-top-services');
    const services = detail.top_services || [];
    if (servicesEl) {
      if (services.length === 0) {
        servicesEl.innerHTML = '<li class="drawer-service-item"><span class="drawer-service-meta">Chưa có dịch vụ nổi bật trong bộ lọc hiện tại.</span></li>';
      } else {
        servicesEl.innerHTML = services
          .map(
            (s) => `
              <li class="drawer-service-item">
                <div>
                  <div class="drawer-service-name">${Utils.escapeHtml(s.product_name)}</div>
                  <div class="drawer-service-meta">${Utils.escapeHtml(s.product_category)} · ${Utils.formatNumber(s.tx_count)} đơn</div>
                </div>
                <div class="drawer-service-val num">${Utils.formatCurrency(s.total_amount)}</div>
              </li>
            `
          )
          .join('');
      }
    }

    WalletApp.Charts.renderDrawerChart(detail, drawerChartTab);
    setTimeout(() => {
      WalletApp.Charts.resizeDrawerChart();
    }, 60);
  }

  WalletApp.Tables = {
    setLoadingState,
    showToast,
    renderKPIs,
    renderFilterChips,
    renderCategoryBreadcrumb,
    renderCategoryTable,
    renderTopMerchantsTable,
    renderTransactionsTable,
    openMerchantDrawer,
    closeMerchantDrawer,
    renderMerchantDrawer
  };
})(window);
