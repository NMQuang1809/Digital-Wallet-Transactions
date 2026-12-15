/**
 * charts.js
 * Khởi tạo, cập nhật dữ liệu và gắn sự kiện click (Cross-filtering & Drill-down)
 * cho toàn bộ 8 biểu đồ Apache ECharts trên Dashboard.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  const COLORS = {
    primary: '#2563EB',
    primaryDeep: '#1E40AF',
    primarySoft: 'rgba(37, 99, 235, 0.16)',
    success: '#10B981',
    warning: '#F59E0B',
    danger: '#EF4444',
    indigo: '#4F46E5',
    slate: '#64748B',
    gridLine: '#EEF2F7',
    axisLabel: '#64748B',
    tooltipBg: '#0F172A'
  };

  const instances = {
    trend: null,
    cumulative: null,
    category: null,
    statusPayment: null,
    amountTier: null,
    scatter: null,
    drawerBreakdown: null
  };

  let eventHandlers = {};

  function getChart(key, domId) {
    if (!global.echarts) return null;
    if (instances[key]) return instances[key];
    const el = document.getElementById(domId);
    if (!el) return null;
    instances[key] = global.echarts.init(el);
    return instances[key];
  }

  function setEmptyOverlay(emptyId, isEmpty, title, desc) {
    const el = document.getElementById(emptyId);
    if (!el) return;
    if (!isEmpty) {
      el.classList.add('is-hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('is-hidden');
    el.innerHTML = `
      <div class="empty-state-icon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </div>
      <div class="empty-state-title">${WalletApp.Utils.escapeHtml(title || 'Không có dữ liệu phù hợp')}</div>
      <div class="empty-state-desc">${WalletApp.Utils.escapeHtml(desc || 'Hãy thử nới lỏng điều kiện lọc hoặc bấm Đặt lại để xem toàn bộ giao dịch.')}</div>
    `;
  }

  function baseTooltipStyle() {
    return {
      backgroundColor: COLORS.tooltipBg,
      borderWidth: 0,
      padding: [10, 12],
      textStyle: {
        color: '#F8FAFC',
        fontFamily: 'Inter, sans-serif',
        fontSize: 12.5
      }
    };
  }

  /* =========================================================
     BIỂU ĐỒ 1: CỘT + ĐƯỜNG (XU HƯỚNG GIÁ TRỊ & SỐ LƯỢT GD)
     ========================================================= */
  function renderTrendChart(trendData, filters) {
    const chart = getChart('trend', 'chart-trend');
    if (!chart) return;

    const items = (trendData && trendData.items) || [];
    const isEmpty = items.length === 0;
    setEmptyOverlay('empty-trend', isEmpty, 'Không có dữ liệu xu hướng', 'Bộ lọc hiện tại không có giao dịch nào trong khoảng thời gian này.');
    if (isEmpty) {
      chart.clear();
      return;
    }

    const { Utils } = WalletApp;
    const isDay = trendData.granularity === 'day';
    const xLabels = items.map((d) => (isDay ? d.label.slice(8, 10) + '/' + d.label.slice(5, 7) : Utils.formatMonthLabel(d.label)));

    const option = {
      animationDuration: 350,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter(params) {
          if (!params || !params.length) return '';
          const idx = params[0].dataIndex;
          const item = items[idx];
          const title = isDay ? `Ngày ${item.label}` : `Tháng ${item.label}`;
          const hint = !isDay ? '<div style="margin-top:6px;color:#93C5FD;font-size:11.5px;">Bấm cột để xem từng ngày</div>' : '';
          return `
            <div style="font-weight:700;margin-bottom:6px;">${Utils.escapeHtml(title)}</div>
            <div style="display:flex;justify-content:space-between;gap:16px;">
              <span>Tổng giá trị:</span><strong>${Utils.formatCurrency(item.total_amount)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:16px;">
              <span>Số lượt GD:</span><strong>${Utils.formatNumber(item.tx_count)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:16px;">
              <span>Hoàn tiền Cashback:</span><strong>${Utils.formatCurrency(item.cashback)}</strong>
            </div>
            ${hint}
          `;
        }
      },
      legend: {
        top: 0,
        left: 'center',
        itemGap: 18,
        itemWidth: 12,
        itemHeight: 8,
        textStyle: { color: COLORS.axisLabel, fontSize: 12 }
      },
      grid: { left: 60, right: 52, top: 54, bottom: 28 },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisTick: { show: false },
        axisLabel: { color: COLORS.axisLabel, fontSize: 11.5 }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Giá trị',
          nameGap: 12,
          nameTextStyle: { color: COLORS.axisLabel, fontSize: 11, align: 'right' },
          splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
          axisLabel: {
            color: COLORS.axisLabel,
            fontSize: 11,
            formatter: (v) => Utils.formatCurrency(v, true)
          }
        },
        {
          type: 'value',
          name: 'Lượt GD',
          nameGap: 12,
          nameTextStyle: { color: COLORS.axisLabel, fontSize: 11, align: 'left' },
          splitLine: { show: false },
          axisLabel: {
            color: COLORS.axisLabel,
            fontSize: 11,
            formatter: (v) => Utils.formatNumber(v)
          }
        }
      ],
      series: [
        {
          name: 'Tổng giá trị',
          type: 'bar',
          barMaxWidth: isDay ? 16 : 28,
          cursor: isDay ? 'default' : 'pointer',
          itemStyle: {
            borderRadius: [5, 5, 0, 0],
            color: (params) => {
              const rawLabel = items[params.dataIndex]?.label;
              if (!isDay && filters.month && filters.month === rawLabel) {
                return COLORS.primaryDeep;
              }
              return COLORS.primary;
            }
          },
          data: items.map((d) => d.total_amount)
        },
        {
          name: 'Số lượt GD',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbol: 'circle',
          symbolSize: 6,
          itemStyle: { color: COLORS.success },
          lineStyle: { width: 2.5, color: COLORS.success },
          data: items.map((d) => d.tx_count)
        }
      ]
    };

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params) => {
      if (isDay) return;
      const clicked = items[params.dataIndex];
      if (clicked && eventHandlers.onSelectMonth) {
        eventHandlers.onSelectMonth(clicked.label);
      }
    });
  }

  /* =========================================================
     BIỂU ĐỒ 2: VÙNG LŨY KẾ (DÒNG TIỀN TÍCH LŨY)
     ========================================================= */
  function renderCumulativeChart(trendData) {
    const chart = getChart('cumulative', 'chart-cumulative');
    if (!chart) return;

    const items = (trendData && trendData.items) || [];
    const isEmpty = items.length === 0;
    setEmptyOverlay('empty-cumulative', isEmpty, 'Không có dữ liệu lũy kế', 'Thay đổi bộ lọc để xem biểu đồ dòng tiền tích lũy.');
    if (isEmpty) {
      chart.clear();
      return;
    }

    const { Utils } = WalletApp;
    const isDay = trendData.granularity === 'day';
    const xLabels = items.map((d) => (isDay ? d.label.slice(8, 10) + '/' + d.label.slice(5, 7) : Utils.formatMonthLabel(d.label)));

    const option = {
      animationDuration: 350,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'axis',
        formatter(params) {
          if (!params || !params.length) return '';
          const idx = params[0].dataIndex;
          const item = items[idx];
          const title = isDay ? `Đến ngày ${item.label}` : `Đến tháng ${item.label}`;
          return `
            <div style="font-weight:700;margin-bottom:6px;">${Utils.escapeHtml(title)}</div>
            <div style="display:flex;justify-content:space-between;gap:16px;">
              <span>Lũy kế giá trị:</span><strong>${Utils.formatCurrency(item.cumulative_amount)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:16px;">
              <span>Phát sinh kỳ này:</span><strong>${Utils.formatCurrency(item.total_amount)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:16px;">
              <span>Lũy kế Cashback:</span><strong>${Utils.formatCurrency(item.cumulative_cashback)}</strong>
            </div>
          `;
        }
      },
      grid: { left: 60, right: 20, top: 30, bottom: 28 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: xLabels,
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisTick: { show: false },
        axisLabel: { color: COLORS.axisLabel, fontSize: 11.5 }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
        axisLabel: {
          color: COLORS.axisLabel,
          fontSize: 11,
          formatter: (v) => Utils.formatCurrency(v, true)
        }
      },
      series: [
        {
          name: 'Dòng tiền lũy kế',
          type: 'line',
          smooth: 0.35,
          symbol: 'circle',
          symbolSize: 5,
          itemStyle: { color: COLORS.primary },
          lineStyle: { width: 2.5, color: COLORS.primary },
          areaStyle: {
            color: new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(37, 99, 235, 0.28)' },
              { offset: 1, color: 'rgba(37, 99, 235, 0.02)' }
            ])
          },
          data: items.map((d) => d.cumulative_amount)
        }
      ]
    };

    chart.setOption(option, true);
  }

  /* =========================================================
     BIỂU ĐỒ 3: THÁC NƯỚC (WATERFALL) HOẶC CỘT NGANG + DRILL-DOWN
     ========================================================= */
  function renderCategoryChart(drilldownData, mode, filters) {
    const chart = getChart('category', 'chart-category');
    if (!chart) return;

    const items = (drilldownData && drilldownData.items) || [];
    const isEmpty = items.length === 0;
    setEmptyOverlay('empty-category', isEmpty, 'Không có dữ liệu danh mục', 'Không tìm thấy đóng góp nào phù hợp bộ lọc.');
    if (isEmpty) {
      chart.clear();
      return;
    }

    const { Utils } = WalletApp;
    const isServiceLevel = drilldownData.level === 'service';
    const activeService = filters.service || '';

    if (mode === 'bar') {
      const ordered = items.slice().reverse();
      const option = {
        animationDuration: 300,
        tooltip: {
          ...baseTooltipStyle(),
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          formatter(params) {
            const p = params[0];
            const item = ordered[p.dataIndex];
            const hint = isServiceLevel ? 'Bấm để lọc dịch vụ này' : 'Bấm để xem dịch vụ con';
            return `
              <div style="font-weight:700;margin-bottom:5px;">${Utils.escapeHtml(item.name)}</div>
              <div>Tổng tiền: <strong>${Utils.formatCurrency(item.total_amount)}</strong> (${Utils.formatPercent(item.share_pct)})</div>
              <div>Số đơn: <strong>${Utils.formatNumber(item.tx_count)}</strong> · Lỗi: <strong>${Utils.formatPercent(item.error_rate)}</strong></div>
              <div style="margin-top:5px;color:#93C5FD;font-size:11.5px;">${hint}</div>
            `;
          }
        },
        grid: { left: 138, right: 32, top: 14, bottom: 24 },
        xAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
          axisLabel: { color: COLORS.axisLabel, fontSize: 11, formatter: (v) => Utils.formatCurrency(v, true) }
        },
        yAxis: {
          type: 'category',
          data: ordered.map((d) => d.name),
          axisLine: { lineStyle: { color: '#E2E8F0' } },
          axisTick: { show: false },
          axisLabel: {
            color: COLORS.axisLabel,
            fontSize: 11.5,
            width: 124,
            overflow: 'truncate'
          }
        },
        series: [
          {
            type: 'bar',
            barMaxWidth: 20,
            cursor: 'pointer',
            itemStyle: {
              borderRadius: [0, 5, 5, 0],
              color: (p) => {
                const item = ordered[p.dataIndex];
                if (isServiceLevel && activeService && item.name === activeService) return COLORS.primaryDeep;
                if (isServiceLevel && activeService && item.name !== activeService) return '#93C5FD';
                return COLORS.primary;
              }
            },
            data: ordered.map((d) => d.total_amount)
          }
        ]
      };

      chart.setOption(option, true);
      chart.off('click');
      chart.on('click', (params) => {
        const clicked = ordered[params.dataIndex];
        if (!clicked) return;
        if (isServiceLevel) {
          eventHandlers.onSelectService && eventHandlers.onSelectService(clicked.name);
        } else {
          eventHandlers.onDrillCategory && eventHandlers.onDrillCategory(clicked.name);
        }
      });
      return;
    }

    // Chế độ Waterfall (Thác nước): hiển thị Top 7 + nhóm "Khác" (nếu có) + cột "Tổng cộng"
    const maxBars = 7;
    const topItems = items.slice(0, maxBars);
    const restItems = items.slice(maxBars);
    const wfEntries = topItems.map((it) => ({ ...it, isMeta: false }));

    if (restItems.length > 0) {
      const restTotal = restItems.reduce((s, x) => s + x.total_amount, 0);
      const restCount = restItems.reduce((s, x) => s + x.tx_count, 0);
      const restErr = restCount
        ? Number(((restItems.reduce((s, x) => s + x.failed_count, 0) / restCount) * 100).toFixed(1))
        : 0;
      wfEntries.push({
        name: `Khác (${restItems.length})`,
        total_amount: Number(restTotal.toFixed(2)),
        tx_count: restCount,
        error_rate: restErr,
        share_pct: drilldownData.grand_total ? Number(((restTotal / drilldownData.grand_total) * 100).toFixed(1)) : 0,
        isMeta: true
      });
    }

    const grandTotal = wfEntries.reduce((s, x) => s + x.total_amount, 0);
    const labels = [...wfEntries.map((e) => e.name), 'Tổng cộng'];
    const placeholders = [];
    const values = [];
    let running = 0;

    wfEntries.forEach((e) => {
      placeholders.push(Number(running.toFixed(2)));
      values.push(e.total_amount);
      running += e.total_amount;
    });
    placeholders.push(0);
    values.push(Number(grandTotal.toFixed(2)));

    const option = {
      animationDuration: 320,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter(params) {
          const idx = params[0].dataIndex;
          if (idx === labels.length - 1) {
            return `<strong>Tổng cộng</strong><br/>Tổng giá trị: <strong>${Utils.formatCurrency(grandTotal)}</strong>`;
          }
          const entry = wfEntries[idx];
          const actionHint = entry.isMeta
            ? 'Nhóm gộp phần còn lại (xem chi tiết ở bảng bên cạnh)'
            : isServiceLevel
              ? 'Bấm cột để lọc dịch vụ này'
              : 'Bấm cột để chẻ sâu dịch vụ con';
          return `
            <div style="font-weight:700;margin-bottom:5px;">${Utils.escapeHtml(entry.name)}</div>
            <div>Đóng góp: <strong>${Utils.formatCurrency(entry.total_amount)}</strong> (${Utils.formatPercent(entry.share_pct)})</div>
            <div>Số đơn: <strong>${Utils.formatNumber(entry.tx_count)}</strong> · Lỗi: <strong>${Utils.formatPercent(entry.error_rate)}</strong></div>
            <div style="margin-top:5px;color:#93C5FD;font-size:11.5px;">${actionHint}</div>
          `;
        }
      },
      grid: { left: 56, right: 16, top: 30, bottom: 48 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisTick: { show: false },
        axisLabel: {
          color: COLORS.axisLabel,
          fontSize: 11,
          interval: 0,
          rotate: 18,
          width: 78,
          overflow: 'truncate'
        }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
        axisLabel: { color: COLORS.axisLabel, fontSize: 11, formatter: (v) => Utils.formatCurrency(v, true) }
      },
      series: [
        {
          name: 'Nền thác nước',
          type: 'bar',
          stack: 'waterfall',
          silent: true,
          itemStyle: { borderColor: 'transparent', color: 'transparent' },
          emphasis: { itemStyle: { borderColor: 'transparent', color: 'transparent' } },
          data: placeholders
        },
        {
          name: 'Đóng góp',
          type: 'bar',
          stack: 'waterfall',
          barMaxWidth: 34,
          cursor: 'pointer',
          label: {
            show: true,
            position: 'top',
            fontSize: 10.5,
            color: '#475569',
            formatter: (p) => Utils.formatCurrency(p.value, true)
          },
          itemStyle: {
            borderRadius: [5, 5, 0, 0],
            color: (p) => {
              if (p.dataIndex === labels.length - 1) return COLORS.primaryDeep;
              const entry = wfEntries[p.dataIndex];
              if (entry.isMeta) return '#94A3B8';
              if (isServiceLevel && activeService && entry.name === activeService) return COLORS.success;
              return COLORS.primary;
            }
          },
          data: values
        }
      ]
    };

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params) => {
      if (params.seriesIndex !== 1) return;
      if (params.dataIndex >= wfEntries.length) return;
      const entry = wfEntries[params.dataIndex];
      if (!entry || entry.isMeta) return;
      if (isServiceLevel) {
        eventHandlers.onSelectService && eventHandlers.onSelectService(entry.name);
      } else {
        eventHandlers.onDrillCategory && eventHandlers.onDrillCategory(entry.name);
      }
    });
  }

  /* =========================================================
     BIỂU ĐỒ 4: TREEMAP TÙY CHỈNH (KHU VỰC -> THIẾT BỊ)
     ========================================================= */
  function getDeviceIconSvg(deviceName) {
    if (deviceName === 'Android') {
      return '<svg class="tm-tile-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>';
    }
    if (deviceName === 'iOS') {
      return '<svg class="tm-tile-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><line x1="10" y1="5" x2="14" y2="5"/></svg>';
    }
    return '<svg class="tm-tile-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>';
  }

  function applyTreemapAdaptiveLayout() {
    const root = document.getElementById('chart-treemap');
    if (!root) return;

    root.querySelectorAll('.tm-tile').forEach((tile) => {
      tile.classList.remove('is-compact-1', 'is-compact-2', 'is-strip-compact');
      const rect = tile.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;

      if (tile.classList.contains('tm-tile--bottom')) {
        if (rect.width < 195) {
          tile.classList.add('is-strip-compact');
        }
        return;
      }

      if (rect.height < 52 || rect.width < 88) {
        tile.classList.add('is-compact-1');
      } else if (rect.height < 78 || rect.width < 120) {
        tile.classList.add('is-compact-2');
      }
    });
  }

  function renderTreemapChart(treemapData, filters, metric) {
    const root = document.getElementById('chart-treemap');
    if (!root) return;

    const activeMetric = metric === 'value' ? 'value' : 'count';
    const isValueMode = activeMetric === 'value';
    const getVal = (item) => (isValueMode ? Number(item.value) || 0 : Number(item.count) || 0);

    const nodes = (treemapData || []).filter((loc) => getVal(loc) > 0);
    const grandTotal = nodes.reduce((s, loc) => s + getVal(loc), 0);
    const isEmpty = nodes.length === 0 || grandTotal <= 0;

    setEmptyOverlay(
      'empty-treemap',
      isEmpty,
      'Không có dữ liệu khu vực & thiết bị',
      'Không tìm thấy giao dịch phù hợp với bộ lọc hiện tại.'
    );

    if (isEmpty) {
      root.innerHTML = '';
      return;
    }

    const { Utils, State } = WalletApp;
    const sortedRegions = nodes
      .slice()
      .sort((a, b) => getVal(b) - getVal(a))
      .map((loc) => ({
        ...loc,
        metricTotal: getVal(loc),
        children: (loc.children || []).filter((d) => getVal(d) > 0).sort((a, b) => getVal(b) - getVal(a))
      }));

    const activeLoc = filters.location || '';
    const activeDev = filters.device || '';
    const hasSelection = Boolean(activeLoc || activeDev);

    // Tính tỷ lệ chiều rộng cột trái (khu vực lớn nhất), giới hạn [35%, 70%] để tránh vỡ layout
    let gridColsStyle = '1fr';
    if (sortedRegions.length > 1) {
      const rawLeftPct = (sortedRegions[0].metricTotal / grandTotal) * 100;
      const leftPct = Math.min(70, Math.max(35, rawLeftPct));
      gridColsStyle = `${leftPct.toFixed(2)}fr ${(100 - leftPct).toFixed(2)}fr`;
    }

    // Tính tỷ lệ chiều cao cột phải (2 khu vực còn lại xếp dọc)
    let rightRowsStyle = '1fr';
    if (sortedRegions.length >= 3) {
      const rightSum = sortedRegions[1].metricTotal + sortedRegions[2].metricTotal;
      const topPct = rightSum > 0 ? (sortedRegions[1].metricTotal / rightSum) * 100 : 50;
      const botPct = 100 - topPct;
      rightRowsStyle = `${topPct.toFixed(2)}fr minmax(104px, ${botPct.toFixed(2)}fr)`;
    }

    function buildTileHtml(dev, regionMetricTotal, rankIdx) {
      const devMetric = getVal(dev);
      const pctInRegion = regionMetricTotal > 0 ? (devMetric / regionMetricTotal) * 100 : 0;
      const pctOverall = grandTotal > 0 ? (devMetric / grandTotal) * 100 : 0;
      const pctRegText = Utils.formatPercent(pctInRegion);
      const pctAllText = Utils.formatPercent(pctOverall);
      const countText = `${Utils.formatNumber(dev.count)} GD`;
      const valueCompact = Utils.formatCurrency(dev.value, true);
      const valueFull = Utils.formatCurrency(dev.value);
      const regionTheme = dev.location.toLowerCase();
      const colorClass = `tm-tile--${regionTheme}-${Math.min(rankIdx, 2)}`;

      const isSelected = hasSelection && (!activeLoc || activeLoc === dev.location) && (!activeDev || activeDev === dev.device);
      const stateClass = hasSelection ? (isSelected ? 'is-selected' : 'is-dimmed') : '';
      const iconHtml = getDeviceIconSvg(dev.device);

      const dataAttrs = [
        `data-location="${Utils.escapeHtml(dev.location)}"`,
        `data-device="${Utils.escapeHtml(dev.device)}"`,
        `data-count="${Utils.escapeHtml(Utils.formatNumber(dev.count))}"`,
        `data-value="${Utils.escapeHtml(valueFull)}"`,
        `data-pct-region="${Utils.escapeHtml(pctRegText)}"`,
        `data-pct-all="${Utils.escapeHtml(pctAllText)}"`
      ].join(' ');

      if (rankIdx === 2) {
        // Thiết bị nhỏ nhất (Web) trải ngang toàn chiều rộng ở cạnh dưới
        const stripText = isValueMode
          ? `${dev.device} • ${valueCompact} (${pctRegText}) • ${countText}`
          : `${dev.device} • ${countText} (${pctRegText}) • ${valueCompact}`;
        return `
          <div class="tm-tile tm-tile--bottom ${colorClass} ${stateClass}" role="button" tabindex="0" ${dataAttrs}>
            <div class="tm-tile-strip">
              ${iconHtml}
              <span class="tm-tile-strip-text num">${Utils.escapeHtml(stripText)}</span>
            </div>
            <div class="tm-tile-compact num">
              ${iconHtml}
              <span>${Utils.escapeHtml(dev.device)} • ${Utils.escapeHtml(pctRegText)}</span>
            </div>
          </div>
        `;
      }

      const line2Html = isValueMode
        ? `<div class="tm-tile-line2 tm-tile-line2--emphasis num">${Utils.escapeHtml(valueCompact)} (${Utils.escapeHtml(pctRegText)})</div>`
        : `<div class="tm-tile-line2 num">${Utils.escapeHtml(countText)} (${Utils.escapeHtml(pctRegText)})</div>`;

      const line3Html = isValueMode
        ? `<div class="tm-tile-line3 tm-tile-line3--muted num">${Utils.escapeHtml(countText)}</div>`
        : `<div class="tm-tile-line3 num">${Utils.escapeHtml(valueCompact)}</div>`;

      return `
        <div class="tm-tile ${colorClass} ${stateClass}" role="button" tabindex="0" ${dataAttrs}>
          <div class="tm-tile-full">
            <div class="tm-tile-line1">
              ${iconHtml}
              <span>${Utils.escapeHtml(dev.device)}</span>
            </div>
            ${line2Html}
            ${line3Html}
          </div>
          <div class="tm-tile-compact num">
            ${iconHtml}
            <span>${Utils.escapeHtml(dev.device)} • ${Utils.escapeHtml(pctRegText)}</span>
          </div>
        </div>
      `;
    }

    function buildRegionHtml(loc) {
      const locLabel = State.LOCATION_SHORT_LABELS[loc.name] || State.LOCATION_LABELS[loc.name] || loc.name;
      const locPct = grandTotal > 0 ? (loc.metricTotal / grandTotal) * 100 : 0;
      const locTotalDisplay = isValueMode
        ? Utils.formatCurrency(loc.value, true)
        : `${Utils.formatNumber(loc.count)} GD`;

      const isRegionMatch = activeLoc === loc.name && !activeDev;
      const isRegionDimmed = hasSelection && activeLoc && activeLoc !== loc.name;
      const regionTheme = loc.name.toLowerCase();
      const regionClasses = [
        'tm-region',
        `tm-region--${regionTheme}`,
        isRegionMatch ? 'is-region-selected' : '',
        isRegionDimmed ? 'is-region-dimmed' : ''
      ]
        .filter(Boolean)
        .join(' ');

      const topDevices = loc.children.slice(0, 2);
      const bottomDevice = loc.children[2] || null;

      let topColsStyle = '1fr';
      if (topDevices.length === 2) {
        const topSum = getVal(topDevices[0]) + getVal(topDevices[1]);
        const d0Pct = topSum > 0 ? (getVal(topDevices[0]) / topSum) * 100 : 50;
        const clampedD0 = Math.min(72, Math.max(28, d0Pct));
        topColsStyle = `${clampedD0.toFixed(2)}fr ${(100 - clampedD0).toFixed(2)}fr`;
      }

      const topHtml = topDevices.map((d, idx) => buildTileHtml(d, loc.metricTotal, idx)).join('');
      const bottomHtml = bottomDevice ? buildTileHtml(bottomDevice, loc.metricTotal, 2) : '';

      return `
        <section class="${regionClasses}" data-region="${Utils.escapeHtml(loc.name)}">
          <div
            class="tm-region-header"
            role="button"
            tabindex="0"
            data-region-header="${Utils.escapeHtml(loc.name)}"
            title="Bấm để lọc toàn khu vực ${Utils.escapeHtml(locLabel)}"
          >
            <span class="tm-region-title">${Utils.escapeHtml(locLabel)} (${Utils.escapeHtml(Utils.formatPercent(locPct))})</span>
            <span class="tm-region-total num">${Utils.escapeHtml(locTotalDisplay)}</span>
          </div>
          <div class="tm-region-body">
            <div class="tm-devices-top" style="grid-template-columns: ${topColsStyle};">
              ${topHtml}
            </div>
            ${bottomHtml}
          </div>
        </section>
      `;
    }

    // Tổng hợp tỷ trọng thiết bị cho thanh chân biểu đồ (sắp xếp giảm dần, bỏ chú thích khu vực thừa)
    const deviceAgg = new Map();
    sortedRegions.forEach((loc) => {
      loc.children.forEach((d) => {
        deviceAgg.set(d.device, (deviceAgg.get(d.device) || 0) + getVal(d));
      });
    });
    const footerDevicesHtml = Array.from(deviceAgg.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([devName, val]) => {
        const share = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
        return `<span>${Utils.escapeHtml(devName)} <span class="num">${Utils.escapeHtml(Utils.formatPercent(share))}</span></span>`;
      })
      .join('<span class="tm-footer-sep" aria-hidden="true">|</span>');

    const leftRegionHtml = buildRegionHtml(sortedRegions[0]);
    const rightRegionsHtml =
      sortedRegions.length > 1
        ? `<div class="tm-right-col" style="grid-template-rows: ${rightRowsStyle};">${sortedRegions.slice(1).map(buildRegionHtml).join('')}</div>`
        : '';

    root.innerHTML = `
      <div class="tm-grid" style="grid-template-columns: ${gridColsStyle};">
        ${leftRegionHtml}
        ${rightRegionsHtml}
      </div>
      <div class="tm-footer">
        <div class="tm-footer-devices" aria-label="Tổng hợp tỷ trọng thiết bị">
          ${footerDevicesHtml}
        </div>
        <span class="tm-footer-hint">Click vào ô để lọc chéo (click lần nữa để bỏ chọn)</span>
      </div>
      <div class="tm-tooltip" id="tm-tooltip" role="tooltip" aria-hidden="true"></div>
    `;

    // Gắn sự kiện click, bàn phím và tooltip thông minh không tràn mép thẻ
    const tooltip = root.querySelector('#tm-tooltip');

    function positionTooltip(clientX, clientY) {
      if (!tooltip) return;
      const rootRect = root.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();
      const offset = 12;

      let left = clientX - rootRect.left + offset;
      let top = clientY - rootRect.top + offset;

      if (left + tipRect.width > rootRect.width - 6) {
        left = clientX - rootRect.left - tipRect.width - offset;
      }
      if (top + tipRect.height > rootRect.height - 6) {
        top = clientY - rootRect.top - tipRect.height - offset;
      }

      left = Math.max(6, Math.min(left, Math.max(6, rootRect.width - tipRect.width - 6)));
      top = Math.max(6, Math.min(top, Math.max(6, rootRect.height - tipRect.height - 6)));

      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    }

    root.querySelectorAll('.tm-tile').forEach((tile) => {
      const loc = tile.getAttribute('data-location');
      const dev = tile.getAttribute('data-device');

      const triggerSelect = () => {
        eventHandlers.onSelectGeoDevice && eventHandlers.onSelectGeoDevice(loc, dev);
      };

      tile.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerSelect();
      });

      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerSelect();
        }
      });

      tile.addEventListener('mouseenter', (e) => {
        if (!tooltip) return;
        const locLabel = State.LOCATION_SHORT_LABELS[loc] || State.LOCATION_LABELS[loc] || loc;
        const isCurrent = activeLoc === loc && activeDev === dev;
        tooltip.innerHTML = `
          <div class="tm-tooltip-title">${Utils.escapeHtml(locLabel)} · ${Utils.escapeHtml(dev)}</div>
          <div class="tm-tooltip-row"><span>Số lượng GD:</span><strong class="num">${Utils.escapeHtml(tile.getAttribute('data-count'))}</strong></div>
          <div class="tm-tooltip-row"><span>Tổng giá trị:</span><strong class="num">${Utils.escapeHtml(tile.getAttribute('data-value'))}</strong></div>
          <div class="tm-tooltip-row"><span>Tỷ trọng khu vực:</span><strong class="num">${Utils.escapeHtml(tile.getAttribute('data-pct-region'))}</strong></div>
          <div class="tm-tooltip-row"><span>Tỷ trọng toàn bộ:</span><strong class="num">${Utils.escapeHtml(tile.getAttribute('data-pct-all'))}</strong></div>
          <div class="tm-tooltip-hint">${isCurrent ? 'Click lần nữa để bỏ chọn' : 'Click để lọc chéo toàn dashboard'}</div>
        `;
        tooltip.classList.add('is-visible');
        tooltip.setAttribute('aria-hidden', 'false');
        positionTooltip(e.clientX, e.clientY);
      });

      tile.addEventListener('mousemove', (e) => {
        positionTooltip(e.clientX, e.clientY);
      });

      tile.addEventListener('mouseleave', () => {
        if (!tooltip) return;
        tooltip.classList.remove('is-visible');
        tooltip.setAttribute('aria-hidden', 'true');
      });
    });

    root.querySelectorAll('.tm-region-header').forEach((header) => {
      const regionName = header.getAttribute('data-region-header');
      const triggerRegion = () => {
        eventHandlers.onSelectGeoDevice && eventHandlers.onSelectGeoDevice(regionName, '');
      };
      header.addEventListener('click', triggerRegion);
      header.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerRegion();
        }
      });
    });

    if (typeof global.requestAnimationFrame === 'function') {
      global.requestAnimationFrame(applyTreemapAdaptiveLayout);
    } else {
      applyTreemapAdaptiveLayout();
    }
  }

  /* =========================================================
     BIỂU ĐỒ 5: DONUT / CỘT CHỒNG TRẠNG THÁI & PHƯƠNG THỨC TT
     ========================================================= */
  function renderStatusPaymentChart(statusDist, paymentBreakdown, tab, filters) {
    const chart = getChart('statusPayment', 'chart-status-payment');
    if (!chart) return;

    const { Utils, State } = WalletApp;
    const totalCount = (statusDist || []).reduce((s, x) => s + x.count, 0);
    const isEmpty = totalCount === 0;
    setEmptyOverlay('empty-status-payment', isEmpty, 'Không có dữ liệu trạng thái', 'Bộ lọc hiện tại không trả về giao dịch nào.');
    if (isEmpty) {
      chart.clear();
      return;
    }

    const statusColors = {
      Successful: COLORS.success,
      Pending: COLORS.warning,
      Failed: COLORS.danger
    };

    if (tab === 'stacked') {
      const methods = (paymentBreakdown || []).map((p) => p.payment_method);
      const option = {
        animationDuration: 320,
        tooltip: {
          ...baseTooltipStyle(),
          trigger: 'axis',
          axisPointer: { type: 'shadow' }
        },
        legend: {
          top: 0,
          left: 'center',
          itemGap: 16,
          textStyle: { color: COLORS.axisLabel, fontSize: 12 }
        },
        grid: { left: 48, right: 16, top: 44, bottom: 32 },
        xAxis: {
          type: 'category',
          data: methods,
          axisLine: { lineStyle: { color: '#E2E8F0' } },
          axisTick: { show: false },
          axisLabel: { color: COLORS.axisLabel, fontSize: 11.5, interval: 0 }
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
          axisLabel: { color: COLORS.axisLabel, fontSize: 11 }
        },
        series: ['Successful', 'Pending', 'Failed'].map((statusKey) => ({
          name: State.STATUS_LABELS[statusKey],
          type: 'bar',
          stack: 'total',
          barMaxWidth: 36,
          cursor: 'pointer',
          itemStyle: {
            color: statusColors[statusKey],
            borderRadius: statusKey === 'Failed' ? [4, 4, 0, 0] : [0, 0, 0, 0]
          },
          data: (paymentBreakdown || []).map((p) => ({
            value: p[statusKey],
            payment_method: p.payment_method,
            status: statusKey
          }))
        }))
      };

      chart.setOption(option, true);
      chart.off('click');
      chart.on('click', (params) => {
        const d = params.data;
        if (d && d.payment_method && eventHandlers.onSelectPaymentMethod) {
          eventHandlers.onSelectPaymentMethod(d.payment_method);
        }
      });
      return;
    }

    // Tab mặc định: Donut trạng thái
    const donutData = (statusDist || [])
      .filter((s) => s.count > 0)
      .map((s) => ({
        name: State.STATUS_LABELS[s.status] || s.status,
        rawStatus: s.status,
        value: s.count,
        amount: s.amount,
        itemStyle: {
          color: statusColors[s.status] || COLORS.slate,
          borderColor: '#FFFFFF',
          borderWidth: 2,
          opacity: filters.status && filters.status !== s.status ? 0.45 : 1
        }
      }));

    const option = {
      animationDuration: 320,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'item',
        formatter(params) {
          const d = params.data;
          return `
            <div style="font-weight:700;margin-bottom:5px;">${Utils.escapeHtml(d.name)}</div>
            <div>Số lượt GD: <strong>${Utils.formatNumber(d.value)}</strong> (${params.percent}%)</div>
            <div>Tổng tiền: <strong>${Utils.formatCurrency(d.amount)}</strong></div>
            <div style="margin-top:5px;color:#93C5FD;font-size:11.5px;">Bấm lát cắt để lọc theo trạng thái</div>
          `;
        }
      },
      legend: {
        bottom: 4,
        left: 'center',
        itemWidth: 12,
        itemHeight: 12,
        textStyle: { color: COLORS.axisLabel, fontSize: 12 }
      },
      series: [
        {
          name: 'Trạng thái giao dịch',
          type: 'pie',
          radius: ['52%', '76%'],
          center: ['50%', '46%'],
          cursor: 'pointer',
          label: {
            show: true,
            formatter: '{b}\n{d}%',
            fontSize: 12,
            color: '#334155'
          },
          data: donutData
        }
      ],
      graphic: [
        {
          type: 'text',
          left: 'center',
          top: '40%',
          style: {
            text: Utils.formatNumber(totalCount),
            textAlign: 'center',
            fill: '#0F172A',
            fontSize: 22,
            fontWeight: 700,
            fontFamily: 'Inter, sans-serif'
          }
        },
        {
          type: 'text',
          left: 'center',
          top: '50%',
          style: {
            text: 'Lượt giao dịch',
            textAlign: 'center',
            fill: '#64748B',
            fontSize: 11.5,
            fontWeight: 500,
            fontFamily: 'Inter, sans-serif'
          }
        }
      ]
    };

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params) => {
      const d = params.data;
      if (d && d.rawStatus && eventHandlers.onSelectStatus) {
        eventHandlers.onSelectStatus(d.rawStatus);
      }
    });
  }

  /* =========================================================
     BIỂU ĐỒ 6: CỘT PHÂN NHÓM QUY MÔ GIÁ TRỊ GIAO DỊCH
     ========================================================= */
  function renderAmountTierChart(tiers, filters) {
    const chart = getChart('amountTier', 'chart-amount-tier');
    if (!chart) return;

    const list = tiers || [];
    const totalCount = list.reduce((s, x) => s + x.tx_count, 0);
    const isEmpty = totalCount === 0;
    setEmptyOverlay('empty-amount-tier', isEmpty, 'Không có dữ liệu quy mô', 'Thử đặt lại bộ lọc để xem phân bổ quy mô giao dịch.');
    if (isEmpty) {
      chart.clear();
      return;
    }

    const { Utils } = WalletApp;
    const option = {
      animationDuration: 320,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter(params) {
          const idx = params[0].dataIndex;
          const t = list[idx];
          return `
            <div style="font-weight:700;margin-bottom:5px;">Nhóm ${Utils.escapeHtml(t.label)}</div>
            <div>Số lượt GD: <strong>${Utils.formatNumber(t.tx_count)}</strong></div>
            <div>Tổng giá trị: <strong>${Utils.formatCurrency(t.total_amount)}</strong></div>
            <div>TB/đơn: <strong>${Utils.formatCurrency(t.avg_amount)}</strong></div>
            <div style="margin-top:5px;color:#93C5FD;font-size:11.5px;">Bấm cột để lọc nhóm quy mô này</div>
          `;
        }
      },
      legend: {
        top: 0,
        left: 'center',
        itemGap: 18,
        textStyle: { color: COLORS.axisLabel, fontSize: 12 }
      },
      grid: { left: 52, right: 60, top: 54, bottom: 28 },
      xAxis: {
        type: 'category',
        data: list.map((t) => t.label),
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisTick: { show: false },
        axisLabel: { color: COLORS.axisLabel, fontSize: 12 }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Số đơn',
          nameGap: 12,
          nameTextStyle: { color: COLORS.axisLabel, fontSize: 11, align: 'right' },
          splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
          axisLabel: { color: COLORS.axisLabel, fontSize: 11 }
        },
        {
          type: 'value',
          name: 'Tổng tiền',
          nameGap: 12,
          nameTextStyle: { color: COLORS.axisLabel, fontSize: 11, align: 'left' },
          splitLine: { show: false },
          axisLabel: { color: COLORS.axisLabel, fontSize: 11, formatter: (v) => Utils.formatCurrency(v, true) }
        }
      ],
      series: [
        {
          name: 'Số lượt GD',
          type: 'bar',
          barMaxWidth: 30,
          cursor: 'pointer',
          itemStyle: {
            borderRadius: [5, 5, 0, 0],
            color: (p) => {
              const t = list[p.dataIndex];
              if (filters.amount_tier && filters.amount_tier !== t.key) return '#BFDBFE';
              return COLORS.primary;
            }
          },
          data: list.map((t) => t.tx_count)
        },
        {
          name: 'Tổng giá trị',
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 30,
          cursor: 'pointer',
          itemStyle: {
            borderRadius: [5, 5, 0, 0],
            color: (p) => {
              const t = list[p.dataIndex];
              if (filters.amount_tier && filters.amount_tier !== t.key) return '#A7F3D0';
              return COLORS.success;
            }
          },
          data: list.map((t) => t.total_amount)
        }
      ]
    };

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params) => {
      const clicked = list[params.dataIndex];
      if (clicked && eventHandlers.onSelectAmountTier) {
        eventHandlers.onSelectAmountTier(clicked.key);
      }
    });
  }

  /* =========================================================
     BIỂU ĐỒ 7: SCATTER PLOT (GIÁ TRỊ vs CASHBACK / ĐIỂM THƯỞNG)
     ========================================================= */
  function renderScatterChart(scatterPoints, metric) {
    const chart = getChart('scatter', 'chart-scatter');
    if (!chart) return;

    const points = scatterPoints || [];
    const isEmpty = points.length === 0;
    setEmptyOverlay('empty-scatter', isEmpty, 'Không có điểm dữ liệu tương quan', 'Bộ lọc hiện tại không có giao dịch để hiển thị.');
    if (isEmpty) {
      chart.clear();
      return;
    }

    const { Utils, State } = WalletApp;
    const isLoyalty = metric === 'loyalty_points';
    const yTitle = isLoyalty ? 'Điểm thưởng (Loyalty)' : 'Hoàn tiền Cashback';

    const grouped = { Successful: [], Pending: [], Failed: [] };
    points.forEach((pt) => {
      const list = grouped[pt.transaction_status] || grouped.Successful;
      list.push({
        value: [pt.product_amount, isLoyalty ? pt.loyalty_points : pt.cashback],
        raw: pt
      });
    });

    const seriesMeta = [
      { key: 'Successful', color: COLORS.success },
      { key: 'Pending', color: COLORS.warning },
      { key: 'Failed', color: COLORS.danger }
    ];

    const option = {
      animationDuration: 300,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'item',
        formatter(params) {
          const pt = params.data.raw;
          return `
            <div style="font-weight:700;margin-bottom:5px;">${Utils.escapeHtml(pt.merchant_name)} · ${Utils.escapeHtml(pt.product_category)}</div>
            <div>Mã GD: <span style="font-family:monospace;">${Utils.escapeHtml(pt.transaction_id.slice(0, 8))}</span></div>
            <div>Giá trị GD: <strong>${Utils.formatCurrency(pt.product_amount)}</strong></div>
            <div>Cashback: <strong>${Utils.formatCurrency(pt.cashback)}</strong> · Điểm: <strong>${Utils.formatNumber(pt.loyalty_points)}</strong></div>
            <div>Trạng thái: <strong>${Utils.escapeHtml(State.STATUS_LABELS[pt.transaction_status] || pt.transaction_status)}</strong></div>
          `;
        }
      },
      legend: {
        top: 0,
        left: 'center',
        itemGap: 16,
        textStyle: { color: COLORS.axisLabel, fontSize: 12 }
      },
      grid: { left: 56, right: 20, top: 52, bottom: 42 },
      xAxis: {
        type: 'value',
        name: 'Giá trị giao dịch',
        nameLocation: 'middle',
        nameGap: 24,
        nameTextStyle: { color: COLORS.axisLabel, fontSize: 11.5 },
        splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
        axisLabel: { color: COLORS.axisLabel, fontSize: 11, formatter: (v) => Utils.formatCurrency(v, true) }
      },
      yAxis: {
        type: 'value',
        name: yTitle,
        nameGap: 12,
        nameTextStyle: { color: COLORS.axisLabel, fontSize: 11, align: 'left', padding: [0, 0, 0, -40] },
        splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
        axisLabel: {
          color: COLORS.axisLabel,
          fontSize: 11,
          formatter: (v) => (isLoyalty ? Utils.formatNumber(v) : Utils.formatCurrency(v))
        }
      },
      series: seriesMeta.map((s) => ({
        name: State.STATUS_LABELS[s.key],
        type: 'scatter',
        symbolSize: 8,
        cursor: 'pointer',
        itemStyle: {
          color: s.color,
          opacity: 0.72
        },
        data: grouped[s.key]
      }))
    };

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params) => {
      const pt = params.data && params.data.raw;
      if (pt && pt.transaction_status && eventHandlers.onSelectStatus) {
        eventHandlers.onSelectStatus(pt.transaction_status);
      }
    });
  }

  /* =========================================================
     BIỂU ĐỒ 8: BIỂU ĐỒ MINI TRONG SIDE DRAWER ĐỐI TÁC
     ========================================================= */
  function renderDrawerChart(merchantDetail, tab) {
    const chart = getChart('drawerBreakdown', 'chart-drawer-breakdown');
    if (!chart || !merchantDetail) return;

    const { Utils, State } = WalletApp;
    const isLocation = tab === 'location';
    const rawItems = isLocation ? merchantDetail.by_location : merchantDetail.by_device;
    const list = (rawItems || []).slice().reverse();

    if (list.length === 0) {
      chart.clear();
      return;
    }

    const option = {
      animationDuration: 260,
      tooltip: {
        ...baseTooltipStyle(),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter(params) {
          const item = list[params[0].dataIndex];
          const label = isLocation ? State.LOCATION_LABELS[item.name] || item.name : item.name;
          return `
            <div style="font-weight:700;margin-bottom:4px;">${Utils.escapeHtml(label)}</div>
            <div>Tổng tiền: <strong>${Utils.formatCurrency(item.total_amount)}</strong></div>
            <div>Số lượt GD: <strong>${Utils.formatNumber(item.tx_count)}</strong></div>
          `;
        }
      },
      grid: { left: 95, right: 24, top: 10, bottom: 20 },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: COLORS.gridLine, type: 'dashed' } },
        axisLabel: { color: COLORS.axisLabel, fontSize: 10.5, formatter: (v) => Utils.formatCurrency(v, true) }
      },
      yAxis: {
        type: 'category',
        data: list.map((x) => (isLocation ? (State.LOCATION_LABELS[x.name] || x.name).replace(/\s*\(.+\)/, '') : x.name)),
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisTick: { show: false },
        axisLabel: { color: COLORS.axisLabel, fontSize: 11.5 }
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: {
            borderRadius: [0, 5, 5, 0],
            color: isLocation ? COLORS.success : COLORS.primary
          },
          data: list.map((x) => x.total_amount)
        }
      ]
    };

    chart.setOption(option, true);
  }

  function resizeAll() {
    Object.values(instances).forEach((inst) => {
      if (inst && !inst.isDisposed()) {
        inst.resize();
      }
    });
    applyTreemapAdaptiveLayout();
  }

  function resizeDrawerChart() {
    if (instances.drawerBreakdown && !instances.drawerBreakdown.isDisposed()) {
      instances.drawerBreakdown.resize();
    }
  }

  const Charts = {
    init(handlers) {
      eventHandlers = handlers || {};
      global.addEventListener(
        'resize',
        WalletApp.Utils.debounce(() => {
          resizeAll();
        }, 120)
      );
    },
    renderTrendChart,
    renderCumulativeChart,
    renderCategoryChart,
    renderTreemapChart,
    renderStatusPaymentChart,
    renderAmountTierChart,
    renderScatterChart,
    renderDrawerChart,
    resizeAll,
    resizeDrawerChart
  };

  WalletApp.Charts = Charts;
})(window);
