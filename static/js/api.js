/**
 * api.js
 * Lớp giao tiếp API với Flask backend (/api/dashboard-summary, /api/drilldown,
 * /api/transactions, /api/merchant-detail).
 * Tích hợp sẵn cờ USE_MOCK_DATA = true với 1.200 giao dịch mẫu chuẩn schema wallet.db.
 */
(function (global) {
  'use strict';

  const WalletApp = (global.WalletApp = global.WalletApp || {});

  // Đổi thành false khi chạy cùng Python Flask backend phục vụ SQLite wallet.db
  const USE_MOCK_DATA = true;
  const API_BASE_URL = '';

  /* =========================================================
     BỘ SINH DỮ LIỆU MẪU THỰC TẾ (CHUẨN SCHEMA WALLET.DB)
     ========================================================= */
  function createSeededRng(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const CATALOG = [
    {
      category: 'Rent Payment',
      products: ['1BHK Apartment Rent', '2BHK Flat Deposit', 'Co-working Space', 'Commercial Space Rent', 'PG Accommodation'],
      merchants: [
        { id: 'MERCH_0083', name: 'Airbnb' },
        { id: 'MERCH_0112', name: 'NoBroker' },
        { id: 'MERCH_0118', name: 'MagicBricks' }
      ],
      amountRange: [3200, 9950]
    },
    {
      category: 'Flight Booking',
      products: ['Delhi to Mumbai', 'Bangalore to Kolkata', 'Chennai to Hyderabad', 'Pune to Goa', 'Ahmedabad to Jaipur'],
      merchants: [
        { id: 'MERCH_0201', name: 'MakeMyTrip' },
        { id: 'MERCH_0204', name: 'Cleartrip' },
        { id: 'MERCH_0209', name: 'Ixigo' }
      ],
      amountRange: [2400, 9600]
    },
    {
      category: 'Education Fee',
      products: ['Data Science Bootcamp', 'Python Programming Course', 'IELTS Training', 'MBA Entrance Prep', 'Digital Marketing Certification'],
      merchants: [
        { id: 'MERCH_0301', name: 'Unacademy' },
        { id: 'MERCH_0305', name: 'Coursera' },
        { id: 'MERCH_0308', name: 'Udemy' }
      ],
      amountRange: [1500, 9200]
    },
    {
      category: 'Online Shopping',
      products: ['Smart LED TV', 'Wireless Earbuds', 'Fitness Tracker', 'Laptop Backpack', 'Steel Toe Shoes'],
      merchants: [
        { id: 'MERCH_0401', name: 'Flipkart' },
        { id: 'MERCH_0403', name: 'Amazon Pay' },
        { id: 'MERCH_0407', name: 'Myntra' }
      ],
      amountRange: [650, 9400]
    },
    {
      category: 'Hotel Booking',
      products: ['Deluxe Room', 'Suite', 'Villa', 'Service Apartment', 'Dormitory Bed'],
      merchants: [
        { id: 'MERCH_0083', name: 'Airbnb' },
        { id: 'MERCH_0201', name: 'MakeMyTrip' },
        { id: 'MERCH_0450', name: 'OYO Rooms' }
      ],
      amountRange: [1200, 8900]
    },
    {
      category: 'Insurance Premium',
      products: ['Health Insurance', 'Term Life Policy', 'Motor Insurance', 'Home Insurance', 'Travel Insurance'],
      merchants: [
        { id: 'MERCH_0501', name: 'Max Life' },
        { id: 'MERCH_0504', name: 'PolicyBazaar' },
        { id: 'MERCH_0509', name: 'HDFC ERGO' }
      ],
      amountRange: [1800, 8700]
    },
    {
      category: 'Electricity Bill',
      products: ['Residential Bill', 'Commercial Bill', 'Industrial Bill', 'Agricultural Bill', 'Temporary Connection Bill'],
      merchants: [
        { id: 'MERCH_0601', name: 'CESC' },
        { id: 'MERCH_0604', name: 'Tata Power' },
        { id: 'MERCH_0608', name: 'BESCOM' }
      ],
      amountRange: [450, 6200]
    },
    {
      category: 'Gas Bill',
      products: ['Commercial Gas Connection', 'Piped Natural Gas', 'Domestic LPG Cylinder', 'Auto LPG', 'Industrial Gas Supply'],
      merchants: [
        { id: 'MERCH_0163', name: 'Adani Gas' },
        { id: 'MERCH_0612', name: 'Mahanagar Gas' },
        { id: 'MERCH_0615', name: 'Indane Gas' }
      ],
      amountRange: [420, 4800]
    },
    {
      category: 'Water Bill',
      products: ['Residential Connection', 'Commercial Property', 'Tanker Supply', 'Borewell Charges', 'Industrial Use'],
      merchants: [
        { id: 'MERCH_0701', name: 'Mumbai Water' },
        { id: 'MERCH_0702', name: 'Bangalore Water Supply' },
        { id: 'MERCH_0705', name: 'Delhi Jal Board' }
      ],
      amountRange: [180, 3900]
    },
    {
      category: 'Streaming Service',
      products: ['Premium Plan', 'Family Subscription', 'Standard Plan', 'Basic Plan', 'Student Offer'],
      merchants: [
        { id: 'MERCH_0801', name: 'Netflix' },
        { id: 'MERCH_0802', name: 'Hotstar' },
        { id: 'MERCH_0805', name: 'Spotify' }
      ],
      amountRange: [149, 2400]
    },
    {
      category: 'Food Delivery',
      products: ['Pizza Margherita', 'Butter Chicken', 'Vegetable Biryani', 'Masala Dosa', 'Chilli Paneer'],
      merchants: [
        { id: 'MERCH_0901', name: "Domino's" },
        { id: 'MERCH_0903', name: 'Zomato' },
        { id: 'MERCH_0906', name: 'Swiggy' }
      ],
      amountRange: [120, 2200]
    },
    {
      category: 'Movie Ticket',
      products: ['Avengers: Endgame', '3 Idiots', 'Baahubali 2', 'Dangal', 'PK'],
      merchants: [
        { id: 'MERCH_0951', name: 'Carnival Cinemas' },
        { id: 'MERCH_0952', name: 'Cinepolis' },
        { id: 'MERCH_0955', name: 'PVR Cinemas' }
      ],
      amountRange: [180, 1950]
    }
  ];

  const MONTHS = [
    '2023-09', '2023-10', '2023-11', '2023-12',
    '2024-01', '2024-02', '2024-03', '2024-04',
    '2024-05', '2024-06', '2024-07', '2024-08'
  ];

  const MONTH_WEIGHTS = [74, 82, 98, 118, 92, 86, 95, 102, 108, 112, 119, 114];
  const PAYMENT_METHODS = ['UPI', 'Debit Card', 'Credit Card', 'Bank Transfer', 'Wallet Balance'];

  function pickWeighted(rng, items, weights) {
    const total = weights.reduce((s, w) => s + w, 0);
    let threshold = rng() * total;
    for (let i = 0; i < items.length; i++) {
      threshold -= weights[i];
      if (threshold <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function makeUuid(rng, idx) {
    const hex = () => Math.floor(rng() * 0x10000).toString(16).padStart(4, '0');
    const tail = String(idx).padStart(4, '0');
    return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-8${hex().slice(1)}-${hex()}${hex()}${tail}`;
  }

  function daysInMonth(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }

  function generateMockTransactions() {
    const rng = createSeededRng(20261215);
    const rows = [];
    const totalCount = 1200;

    for (let i = 1; i <= totalCount; i++) {
      const month = pickWeighted(rng, MONTHS, MONTH_WEIGHTS);
      const maxDay = daysInMonth(month);
      const day = String(Math.floor(rng() * maxDay) + 1).padStart(2, '0');
      const hour = String(Math.floor(rng() * 24)).padStart(2, '0');
      const minute = String(Math.floor(rng() * 60)).padStart(2, '0');
      const txDate = `${month}-${day} ${hour}:${minute}`;

      const catEntry = CATALOG[Math.floor(rng() * CATALOG.length)];
      const productName = catEntry.products[Math.floor(rng() * catEntry.products.length)];
      const merchant = catEntry.merchants[Math.floor(rng() * catEntry.merchants.length)];

      // Phân bố khu vực & thiết bị sát dữ liệu gốc
      const location = pickWeighted(rng, ['Urban', 'Suburban', 'Rural'], [0.68, 0.21, 0.11]);
      const device = pickWeighted(rng, ['Android', 'iOS', 'Web'], [0.58, 0.31, 0.11]);
      const paymentMethod = pickWeighted(rng, PAYMENT_METHODS, [0.24, 0.21, 0.20, 0.18, 0.17]);

      // Tỷ lệ lỗi cao hơn nhẹ trên Bank Transfer / Web để biểu đồ có insight rõ ràng
      let failProb = 0.042;
      let pendingProb = 0.025;
      if (paymentMethod === 'Bank Transfer') {
        failProb = 0.085;
        pendingProb = 0.055;
      } else if (device === 'Web') {
        failProb = 0.068;
      }
      const rStatus = rng();
      let status = 'Successful';
      if (rStatus < failProb) status = 'Failed';
      else if (rStatus < failProb + pendingProb) status = 'Pending';

      const [minAmt, maxAmt] = catEntry.amountRange;
      // Tạo phân tầng đa dạng nhỏ / vừa / lớn
      const skew = Math.pow(rng(), 0.92);
      const amount = Number((minAmt + skew * (maxAmt - minAmt)).toFixed(2));
      const feeRate = paymentMethod === 'Credit Card' ? 0.012 : paymentMethod === 'UPI' ? 0.002 : 0.006;
      const fee = Number(Math.min(49.99, Math.max(0.5, amount * feeRate + rng() * 14)).toFixed(2));

      // Cashback có tương quan nhẹ với giá trị giao dịch
      const cbBase = status === 'Failed' ? rng() * 10 : (amount / 10000) * 68 + rng() * 32;
      const cashback = Number(Math.min(100, Math.max(0, cbBase)).toFixed(2));
      const loyaltyPoints = Math.min(999, Math.max(10, Math.round((amount / 10000) * 680 + rng() * 320)));

      const userNum = String(Math.floor(rng() * 480) + 101).padStart(5, '0');

      rows.push({
        idx: i,
        transaction_id: makeUuid(rng, i),
        user_id: `USER_${userNum}`,
        transaction_date: txDate,
        transaction_month: month,
        product_category: catEntry.category,
        product_name: productName,
        merchant_name: merchant.name,
        product_amount: amount,
        transaction_fee: fee,
        cashback,
        loyalty_points: loyaltyPoints,
        payment_method: paymentMethod,
        transaction_status: status,
        merchant_id: merchant.id,
        device_type: device,
        location
      });
    }

    // Sắp xếp mới nhất lên trước theo mặc định
    rows.sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1));
    return rows;
  }

  const MOCK_TRANSACTIONS = generateMockTransactions();

  /* =========================================================
     HÀM LỌC & TỔNG HỢP DỮ LIỆU CHO CHẾ ĐỘ MOCK
     ========================================================= */
  function matchesFilters(tx, filters, ignoreKeys) {
    const ignored = new Set(ignoreKeys || []);

    if (!ignored.has('month') && filters.month && tx.transaction_month !== filters.month) {
      return false;
    }
    if (!ignored.has('month_from') && filters.month_from && tx.transaction_month < filters.month_from) {
      return false;
    }
    if (!ignored.has('month_to') && filters.month_to && tx.transaction_month > filters.month_to) {
      return false;
    }
    if (!ignored.has('category') && filters.category && tx.product_category !== filters.category) {
      return false;
    }
    if (!ignored.has('service') && filters.service && tx.product_name !== filters.service) {
      return false;
    }
    if (!ignored.has('location') && filters.location && tx.location !== filters.location) {
      return false;
    }
    if (!ignored.has('device') && filters.device && tx.device_type !== filters.device) {
      return false;
    }
    if (!ignored.has('status') && filters.status && tx.transaction_status !== filters.status) {
      return false;
    }
    if (!ignored.has('payment_method') && filters.payment_method && tx.payment_method !== filters.payment_method) {
      return false;
    }
    if (!ignored.has('merchant') && filters.merchant && tx.merchant_name !== filters.merchant) {
      return false;
    }
    if (!ignored.has('amount_tier') && filters.amount_tier) {
      const tier = WalletApp.Utils.getTierByAmount(tx.product_amount);
      if (tier !== filters.amount_tier) return false;
    }
    return true;
  }

  function filterDataset(filters, ignoreKeys) {
    return MOCK_TRANSACTIONS.filter((tx) => matchesFilters(tx, filters || {}, ignoreKeys));
  }

  function buildMockSummary(filters) {
    const rows = filterDataset(filters);

    // Metadata dùng cho các dropdown bộ lọc trên Header
    const meta = {
      availableMonths: [...MONTHS],
      availableCategories: CATALOG.map((c) => c.category).sort(),
      availableLocations: ['Urban', 'Suburban', 'Rural'],
      availableDevices: ['Android', 'iOS', 'Web'],
      availableStatuses: ['Successful', 'Pending', 'Failed']
    };

    let totalAmount = 0;
    let totalCashback = 0;
    let totalFee = 0;
    let successCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    const userSet = new Set();
    const merchantSet = new Set();

    rows.forEach((tx) => {
      totalAmount += tx.product_amount;
      totalCashback += tx.cashback;
      totalFee += tx.transaction_fee;
      if (tx.transaction_status === 'Successful') successCount += 1;
      else if (tx.transaction_status === 'Pending') pendingCount += 1;
      else failedCount += 1;
      userSet.add(tx.user_id);
      merchantSet.add(tx.merchant_name);
    });

    const totalTx = rows.length;
    const kpis = {
      total_amount: Number(totalAmount.toFixed(2)),
      total_transactions: totalTx,
      avg_amount: totalTx ? Number((totalAmount / totalTx).toFixed(2)) : 0,
      success_rate: totalTx ? Number(((successCount / totalTx) * 100).toFixed(1)) : 0,
      total_cashback: Number(totalCashback.toFixed(2)),
      total_fee: Number(totalFee.toFixed(2)),
      success_count: successCount,
      pending_count: pendingCount,
      failed_count: failedCount,
      unique_users: userSet.size,
      unique_merchants: merchantSet.size
    };

    // Biểu đồ 1 & 2: Theo tháng hoặc từng ngày (khi drill-down 1 tháng)
    const granularity = filters.month ? 'day' : 'month';
    const trendMap = new Map();
    rows.forEach((tx) => {
      const key = granularity === 'day' ? tx.transaction_date.slice(0, 10) : tx.transaction_month;
      if (!trendMap.has(key)) {
        trendMap.set(key, { label: key, total_amount: 0, tx_count: 0, cashback: 0 });
      }
      const bucket = trendMap.get(key);
      bucket.total_amount += tx.product_amount;
      bucket.tx_count += 1;
      bucket.cashback += tx.cashback;
    });

    const sortedTrendKeys = Array.from(trendMap.keys()).sort();
    let runningAmount = 0;
    let runningCashback = 0;
    const trendItems = sortedTrendKeys.map((k) => {
      const item = trendMap.get(k);
      runningAmount += item.total_amount;
      runningCashback += item.cashback;
      return {
        label: item.label,
        total_amount: Number(item.total_amount.toFixed(2)),
        tx_count: item.tx_count,
        cashback: Number(item.cashback.toFixed(2)),
        cumulative_amount: Number(runningAmount.toFixed(2)),
        cumulative_cashback: Number(runningCashback.toFixed(2))
      };
    });

    // Biểu đồ 4: Treemap Khu vực -> Thiết bị
    // Bỏ qua bộ lọc location/device để giữ nguyên toàn bộ bối cảnh so sánh khi người dùng click lọc chéo trên chính Treemap
    const treemapRows = filterDataset(filters, ['location', 'device']);
    const geoMap = new Map();
    treemapRows.forEach((tx) => {
      if (!geoMap.has(tx.location)) {
        geoMap.set(tx.location, { name: tx.location, value: 0, count: 0, devices: new Map() });
      }
      const locNode = geoMap.get(tx.location);
      locNode.value += tx.product_amount;
      locNode.count += 1;

      if (!locNode.devices.has(tx.device_type)) {
        locNode.devices.set(tx.device_type, {
          name: tx.device_type,
          location: tx.location,
          device: tx.device_type,
          value: 0,
          count: 0
        });
      }
      const devNode = locNode.devices.get(tx.device_type);
      devNode.value += tx.product_amount;
      devNode.count += 1;
    });

    const treemap = Array.from(geoMap.values()).map((locNode) => ({
      name: locNode.name,
      value: Number(locNode.value.toFixed(2)),
      count: locNode.count,
      children: Array.from(locNode.devices.values()).map((d) => ({
        name: d.name,
        location: d.location,
        device: d.device,
        value: Number(d.value.toFixed(2)),
        count: d.count
      }))
    }));

    // Biểu đồ 5: Donut trạng thái & Stacked Bar theo phương thức thanh toán
    const statusMap = new Map([
      ['Successful', { status: 'Successful', count: 0, amount: 0 }],
      ['Pending', { status: 'Pending', count: 0, amount: 0 }],
      ['Failed', { status: 'Failed', count: 0, amount: 0 }]
    ]);
    const payMap = new Map();
    PAYMENT_METHODS.forEach((pm) => {
      payMap.set(pm, { payment_method: pm, Successful: 0, Pending: 0, Failed: 0, total_amount: 0 });
    });

    rows.forEach((tx) => {
      const sObj = statusMap.get(tx.transaction_status);
      if (sObj) {
        sObj.count += 1;
        sObj.amount += tx.product_amount;
      }
      const pObj = payMap.get(tx.payment_method);
      if (pObj) {
        pObj[tx.transaction_status] += 1;
        pObj.total_amount += tx.product_amount;
      }
    });

    // Biểu đồ 6: Quy mô giao dịch
    const tiers = {
      small: { key: 'small', label: 'Nhỏ (< 2.000)', tx_count: 0, total_amount: 0 },
      medium: { key: 'medium', label: 'Vừa (2.000 – 6.000)', tx_count: 0, total_amount: 0 },
      large: { key: 'large', label: 'Lớn (> 6.000)', tx_count: 0, total_amount: 0 }
    };
    rows.forEach((tx) => {
      const tKey = WalletApp.Utils.getTierByAmount(tx.product_amount);
      tiers[tKey].tx_count += 1;
      tiers[tKey].total_amount += tx.product_amount;
    });
    const amountTiers = ['small', 'medium', 'large'].map((k) => ({
      ...tiers[k],
      total_amount: Number(tiers[k].total_amount.toFixed(2)),
      avg_amount: tiers[k].tx_count ? Number((tiers[k].total_amount / tiers[k].tx_count).toFixed(2)) : 0
    }));

    // Biểu đồ 7: Scatter Plot (giữ tối đa 320 điểm đại diện phân tầng để render mượt)
    const maxScatter = 320;
    const step = rows.length > maxScatter ? Math.ceil(rows.length / maxScatter) : 1;
    const scatter = [];
    for (let i = 0; i < rows.length; i += step) {
      const tx = rows[i];
      scatter.push({
        transaction_id: tx.transaction_id,
        merchant_name: tx.merchant_name,
        product_category: tx.product_category,
        product_amount: tx.product_amount,
        cashback: tx.cashback,
        loyalty_points: tx.loyalty_points,
        transaction_status: tx.transaction_status
      });
    }

    // Bảng 2: Top 10 Đối tác theo tổng tiền
    const merchMap = new Map();
    rows.forEach((tx) => {
      if (!merchMap.has(tx.merchant_name)) {
        merchMap.set(tx.merchant_name, {
          merchant_name: tx.merchant_name,
          merchant_id: tx.merchant_id,
          categories: new Map(),
          tx_count: 0,
          total_amount: 0,
          total_cashback: 0,
          success_count: 0
        });
      }
      const m = merchMap.get(tx.merchant_name);
      m.tx_count += 1;
      m.total_amount += tx.product_amount;
      m.total_cashback += tx.cashback;
      if (tx.transaction_status === 'Successful') m.success_count += 1;
      m.categories.set(tx.product_category, (m.categories.get(tx.product_category) || 0) + 1);
    });

    const topMerchants = Array.from(merchMap.values())
      .sort((a, b) => b.total_amount - a.total_amount)
      .slice(0, 10)
      .map((m, idx) => {
        const primaryCategory = Array.from(m.categories.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
        return {
          rank: idx + 1,
          merchant_name: m.merchant_name,
          merchant_id: m.merchant_id,
          primary_category: primaryCategory,
          tx_count: m.tx_count,
          total_amount: Number(m.total_amount.toFixed(2)),
          total_cashback: Number(m.total_cashback.toFixed(2)),
          success_rate: m.tx_count ? Number(((m.success_count / m.tx_count) * 100).toFixed(1)) : 0
        };
      });

    return {
      meta,
      kpis,
      trend: { granularity, items: trendItems },
      treemap,
      statusDistribution: Array.from(statusMap.values()).map((s) => ({
        ...s,
        amount: Number(s.amount.toFixed(2))
      })),
      paymentStatusBreakdown: Array.from(payMap.values()).map((p) => ({
        ...p,
        total_amount: Number(p.total_amount.toFixed(2))
      })),
      amountTiers,
      scatter,
      topMerchants
    };
  }

  function buildMockDrilldown(level, parentValue, filters) {
    // Khi xem ở cấp service thuộc 1 category, không bị lọc mất các service anh em trừ khi đang filter khác
    const effectiveFilters = { ...filters };
    if (level === 'service' && parentValue) {
      effectiveFilters.category = parentValue;
    }
    const rows = filterDataset(effectiveFilters, level === 'service' ? ['service'] : ['category', 'service']);
    const groupMap = new Map();
    let grandTotal = 0;

    rows.forEach((tx) => {
      const groupKey = level === 'service' ? tx.product_name : tx.product_category;
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, {
          name: groupKey,
          tx_count: 0,
          total_amount: 0,
          total_cashback: 0,
          failed_count: 0
        });
      }
      const g = groupMap.get(groupKey);
      g.tx_count += 1;
      g.total_amount += tx.product_amount;
      g.total_cashback += tx.cashback;
      if (tx.transaction_status === 'Failed') g.failed_count += 1;
      grandTotal += tx.product_amount;
    });

    const items = Array.from(groupMap.values())
      .map((g) => ({
        name: g.name,
        tx_count: g.tx_count,
        total_amount: Number(g.total_amount.toFixed(2)),
        total_cashback: Number(g.total_cashback.toFixed(2)),
        failed_count: g.failed_count,
        error_rate: g.tx_count ? Number(((g.failed_count / g.tx_count) * 100).toFixed(1)) : 0,
        share_pct: grandTotal ? Number(((g.total_amount / grandTotal) * 100).toFixed(1)) : 0
      }))
      .sort((a, b) => b.total_amount - a.total_amount);

    return {
      level,
      parent_value: parentValue || '',
      grand_total: Number(grandTotal.toFixed(2)),
      items
    };
  }

  function buildMockTransactions(filters, tableParams) {
    let rows = filterDataset(filters);
    const search = (tableParams.search || '').trim().toLowerCase();

    if (search) {
      rows = rows.filter(
        (tx) =>
          tx.transaction_id.toLowerCase().includes(search) ||
          tx.merchant_name.toLowerCase().includes(search) ||
          tx.product_name.toLowerCase().includes(search) ||
          tx.product_category.toLowerCase().includes(search) ||
          tx.user_id.toLowerCase().includes(search)
      );
    }

    const sortBy = tableParams.sort_by || 'transaction_date';
    const sortDir = tableParams.sort_dir === 'asc' ? 1 : -1;

    rows = rows.slice().sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * sortDir;
      }
      return String(av).localeCompare(String(bv)) * sortDir;
    });

    const total = rows.length;
    const limit = Math.max(1, Number(tableParams.limit) || 10);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, Number(tableParams.page) || 1), totalPages);
    const start = (page - 1) * limit;

    return {
      rows: rows.slice(start, start + limit),
      total,
      page,
      limit,
      total_pages: totalPages
    };
  }

  function buildMockMerchantDetail(merchantName, filters) {
    const rows = filterDataset({ ...filters, merchant: merchantName });
    let totalAmount = 0;
    let totalCashback = 0;
    let totalFee = 0;
    let successCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let merchantId = '';

    const catMap = new Map();
    const devMap = new Map();
    const locMap = new Map();
    const serviceMap = new Map();

    rows.forEach((tx) => {
      merchantId = merchantId || tx.merchant_id;
      totalAmount += tx.product_amount;
      totalCashback += tx.cashback;
      totalFee += tx.transaction_fee;
      if (tx.transaction_status === 'Successful') successCount += 1;
      else if (tx.transaction_status === 'Pending') pendingCount += 1;
      else failedCount += 1;

      catMap.set(tx.product_category, (catMap.get(tx.product_category) || 0) + 1);

      if (!devMap.has(tx.device_type)) devMap.set(tx.device_type, { name: tx.device_type, tx_count: 0, total_amount: 0 });
      const d = devMap.get(tx.device_type);
      d.tx_count += 1;
      d.total_amount += tx.product_amount;

      if (!locMap.has(tx.location)) locMap.set(tx.location, { name: tx.location, tx_count: 0, total_amount: 0 });
      const l = locMap.get(tx.location);
      l.tx_count += 1;
      l.total_amount += tx.product_amount;

      const sKey = `${tx.product_category}::${tx.product_name}`;
      if (!serviceMap.has(sKey)) {
        serviceMap.set(sKey, {
          product_name: tx.product_name,
          product_category: tx.product_category,
          tx_count: 0,
          total_amount: 0
        });
      }
      const s = serviceMap.get(sKey);
      s.tx_count += 1;
      s.total_amount += tx.product_amount;
    });

    const totalTx = rows.length;
    const primaryCategory = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Đa danh mục';

    return {
      merchant_name: merchantName,
      merchant_id: merchantId || 'MERCH_N/A',
      primary_category: primaryCategory,
      kpis: {
        total_amount: Number(totalAmount.toFixed(2)),
        tx_count: totalTx,
        avg_amount: totalTx ? Number((totalAmount / totalTx).toFixed(2)) : 0,
        success_rate: totalTx ? Number(((successCount / totalTx) * 100).toFixed(1)) : 0,
        total_cashback: Number(totalCashback.toFixed(2)),
        total_fee: Number(totalFee.toFixed(2)),
        pending_count: pendingCount,
        failed_count: failedCount
      },
      by_device: Array.from(devMap.values()).sort((a, b) => b.total_amount - a.total_amount),
      by_location: Array.from(locMap.values()).sort((a, b) => b.total_amount - a.total_amount),
      top_services: Array.from(serviceMap.values())
        .sort((a, b) => b.total_amount - a.total_amount)
        .slice(0, 5)
    };
  }

  /* =========================================================
     CỔNG GIAO TIẾP API CHÍNH THỨC CHO TOÀN DASHBOARD
     ========================================================= */
  async function requestJson(endpoint, queryString) {
    const url = `${API_BASE_URL}${endpoint}${queryString ? '?' + queryString : ''}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: Không thể tải dữ liệu từ ${endpoint}`);
    }
    return response.json();
  }

  function simulateLatency(result) {
    return new Promise((resolve) => {
      setTimeout(() => resolve(result), 110);
    });
  }

  const API = {
    USE_MOCK_DATA,

    async fetchDashboardSummary(filters) {
      if (USE_MOCK_DATA) {
        return simulateLatency(buildMockSummary(filters));
      }
      const qs = WalletApp.State.buildQueryString();
      return requestJson('/api/dashboard-summary', qs);
    },

    async fetchDrilldown(level, parentValue, filters) {
      if (USE_MOCK_DATA) {
        return simulateLatency(buildMockDrilldown(level, parentValue, filters));
      }
      const qs = WalletApp.State.buildQueryString({
        level: level || 'category',
        parent_value: parentValue || ''
      });
      return requestJson('/api/drilldown', qs);
    },

    async fetchTransactions(filters, tableParams) {
      if (USE_MOCK_DATA) {
        return simulateLatency(buildMockTransactions(filters, tableParams));
      }
      const qs = WalletApp.State.buildQueryString({
        search: tableParams.search || '',
        sort_by: tableParams.sort_by || 'transaction_date',
        sort_dir: tableParams.sort_dir || 'desc',
        page: tableParams.page || 1,
        limit: tableParams.limit || 10
      });
      return requestJson('/api/transactions', qs);
    },

    async fetchMerchantDetail(merchantName, filters) {
      if (USE_MOCK_DATA) {
        return simulateLatency(buildMockMerchantDetail(merchantName, filters));
      }
      const qs = WalletApp.State.buildQueryString({
        merchant_name: merchantName
      });
      return requestJson('/api/merchant-detail', qs);
    },

    /**
     * Xuất toàn bộ dữ liệu theo bộ lọc hiện tại sang chuỗi CSV (có UTF-8 BOM để mở mượt bằng Excel).
     */
    async exportFilteredCSV(filters, search) {
      let exportRows = [];
      if (USE_MOCK_DATA) {
        const res = buildMockTransactions(filters, {
          search,
          sort_by: 'transaction_date',
          sort_dir: 'desc',
          page: 1,
          limit: 100000
        });
        exportRows = res.rows;
      } else {
        const res = await this.fetchTransactions(filters, {
          search,
          sort_by: 'transaction_date',
          sort_dir: 'desc',
          page: 1,
          limit: 50000
        });
        exportRows = res.rows || [];
      }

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
