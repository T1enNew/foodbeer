import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/realtime_socket_service.dart';

/// Màn hình Thống kê Doanh thu trong ngày, Món khách đã gọi & Lịch sử giao dịch trên Mobile
/// (Dùng chung cho cả Manager và Admin — tự động ẩn COGS & Lãi gộp đối với Manager).
class DailySalesReportView extends StatefulWidget {
  final ApiClient api;
  final bool isAdmin;
  final void Function(String msg, {bool error}) onSnack;

  const DailySalesReportView({
    super.key,
    required this.api,
    required this.isAdmin,
    required this.onSnack,
  });

  @override
  State<DailySalesReportView> createState() => _DailySalesReportViewState();
}

class _DailySalesReportViewState extends State<DailySalesReportView> {
  String _range = 'today'; // today | 7d | 30d | all
  String? _pickedDateIso;
  int _sectionTab = 0; // 0: Món khách đã gọi, 1: Lịch sử giao dịch
  String _stationFilter = 'ALL'; // ALL | KITCHEN | BAR
  String _methodFilter = 'ALL'; // ALL | CASH | VIETQR | DEPOSIT
  String _search = '';

  Map<String, dynamic>? _report;
  bool _loading = true;
  final Set<String> _expandedTxIds = {};
  StreamSubscription<RealtimeEvent>? _rtSub;
  Timer? _rtDebounce;

  @override
  void initState() {
    super.initState();
    _loadReport();
    _rtSub = RealtimeSocketService.instance.stream.listen((evt) {
      if (evt.event == 'order:updated' ||
          evt.event == 'tables:updated' ||
          evt.event == 'reservations:updated') {
        _rtDebounce?.cancel();
        _rtDebounce = Timer(const Duration(milliseconds: 220), () {
          if (mounted) _loadReport(silent: true);
        });
      }
    });
  }

  @override
  void dispose() {
    _rtDebounce?.cancel();
    _rtSub?.cancel();
    super.dispose();
  }

  Future<void> _loadReport({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final query = _pickedDateIso != null
          ? 'date=$_pickedDateIso'
          : 'range=$_range';
      final res = await widget.api.get('/admin/daily-report?$query')
          as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _report = res;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loading = false);
        if (!silent) {
          widget.onSnack(
            e.toString().replaceFirst('Exception: ', ''),
            error: true,
          );
        }
      }
    }
  }

  Future<void> _pickCustomDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _pickedDateIso != null
          ? (DateTime.tryParse(_pickedDateIso!) ?? now)
          : now,
      firstDate: DateTime(now.year - 2),
      lastDate: now,
    );
    if (picked == null) return;
    final iso =
        '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
    setState(() => _pickedDateIso = iso);
    await _loadReport();
  }

  String _fmtDateTime(String? iso) {
    if (iso == null || iso.isEmpty) return '';
    final d = DateTime.tryParse(iso)?.toLocal();
    if (d == null) return iso;
    final hh = d.hour.toString().padLeft(2, '0');
    final mm = d.minute.toString().padLeft(2, '0');
    final dd = d.day.toString().padLeft(2, '0');
    final mo = d.month.toString().padLeft(2, '0');
    return '$hh:$mm • $dd/$mo';
  }

  @override
  Widget build(BuildContext context) {
    final summary = (_report?['summary'] as Map<String, dynamic>?) ?? {};
    final dateLabel = (_report?['dateLabel'] ?? 'Hôm nay').toString();
    final orderedItems =
        (_report?['orderedItems'] as List? ?? []).cast<Map<String, dynamic>>();
    final transactions =
        (_report?['transactions'] as List? ?? []).cast<Map<String, dynamic>>();
    final hourly =
        (_report?['hourlyRevenue'] as List? ?? []).cast<Map<String, dynamic>>();

    final paidRev = (summary['paidRevenue'] ?? 0) as num;
    final cashRev = (summary['cashRevenue'] ?? 0) as num;
    final qrRev = (summary['vietQrRevenue'] ?? 0) as num;
    final provRev = (summary['provisionalRevenue'] ?? 0) as num;
    final paidOrdersCount = (summary['paidOrdersCount'] ?? 0) as num;
    final openOrdersCount = (summary['openOrdersCount'] ?? 0) as num;
    final totalItemsQty = (summary['totalItemsQty'] ?? 0) as num;
    final totalGuests = (summary['totalGuests'] ?? 0) as num;
    final totalCogs = (summary['totalCogs'] ?? 0) as num;
    final grossProfit = (summary['grossProfit'] ?? 0) as num;
    final marginPct = (summary['marginPercent'] ?? 0) as num;

    final filteredItems = orderedItems.where((it) {
      if (_stationFilter != 'ALL' &&
          (it['station'] ?? '').toString() != _stationFilter) {
        return false;
      }
      if (_search.trim().isNotEmpty) {
        final name = (it['name'] ?? '').toString().toLowerCase();
        if (!name.contains(_search.trim().toLowerCase())) return false;
      }
      return true;
    }).toList();

    final filteredTx = transactions.where((tx) {
      if (_methodFilter == 'CASH' && tx['method'] != 'CASH') return false;
      if (_methodFilter == 'VIETQR' && tx['method'] != 'VIETQR') return false;
      if (_methodFilter == 'DEPOSIT' && tx['isDeposit'] != true) return false;
      if (_search.trim().isNotEmpty) {
        final q = _search.trim().toLowerCase();
        final hit = (tx['orderNumber'] ?? '').toString().toLowerCase().contains(q) ||
            (tx['tableName'] ?? '').toString().toLowerCase().contains(q) ||
            (tx['providerRef'] ?? '').toString().toLowerCase().contains(q);
        if (!hit) return false;
      }
      return true;
    }).toList();

    num maxHour = 1;
    for (final h in hourly) {
      final v = (h['revenue'] ?? 0) as num;
      if (v > maxHour) maxHour = v;
    }

    return RefreshIndicator(
      onRefresh: () => _loadReport(),
      child: _loading && _report == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 30),
              children: [
                // Thanh lọc ngày / khoảng thời gian
                SizedBox(
                  height: 36,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      _rangeChip('today', 'Hôm nay'),
                      const SizedBox(width: 6),
                      _rangeChip('7d', '7 ngày'),
                      const SizedBox(width: 6),
                      _rangeChip('30d', '30 ngày'),
                      const SizedBox(width: 6),
                      _rangeChip('all', 'Tất cả'),
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: _pickCustomDate,
                        borderRadius: BorderRadius.circular(99),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 11),
                          decoration: BoxDecoration(
                            color: _pickedDateIso != null
                                ? FoodBeerColors.espresso
                                : Colors.white,
                            borderRadius: BorderRadius.circular(99),
                            border: Border.all(
                              color: _pickedDateIso != null
                                  ? FoodBeerColors.espresso
                                  : FoodBeerColors.border,
                            ),
                          ),
                          alignment: Alignment.center,
                          child: Row(
                            children: [
                              Icon(
                                Icons.calendar_today_rounded,
                                size: 13,
                                color: _pickedDateIso != null
                                    ? Colors.white
                                    : FoodBeerColors.espresso,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                _pickedDateIso ?? 'Chọn ngày',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: _pickedDateIso != null
                                      ? Colors.white
                                      : FoodBeerColors.espresso,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 12),

                // Thẻ tổng doanh thu thực thu
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: widget.isAdmin
                          ? const [Color(0xFF1C1410), Color(0xFF3E261B)]
                          : const [Color(0xFF14382A), Color(0xFF1F5D46)],
                    ),
                    borderRadius: BorderRadius.circular(22),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'THỰC THU • ${dateLabel.toUpperCase()}',
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: Colors.white.withValues(alpha: 0.78),
                            ),
                          ),
                          Text(
                            '$paidOrdersCount đơn chốt',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFFA7F3D0),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Align(
                        alignment: Alignment.centerRight,
                        child: Text(
                          formatVnd(paidRev),
                          style: const TextStyle(
                            fontSize: 28,
                            fontWeight: FontWeight.w900,
                            fontFeatures: [FontFeature.tabularFigures()],
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: _heroSubMetric('Tiền mặt', formatVnd(cashRev)),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _heroSubMetric('VietQR', formatVnd(qrRev)),
                          ),
                          if (widget.isAdmin) ...[
                            const SizedBox(width: 8),
                            Expanded(
                              child: _heroSubMetric(
                                'Lãi gộp ($marginPct%)',
                                formatVnd(grossProfit),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 10),

                // 3 ô KPI phụ gọn
                Row(
                  children: [
                    Expanded(
                      child: _kpiBox(
                        'Đang phục vụ',
                        formatVnd(provRev),
                        '$openOrdersCount bàn mở',
                        FoodBeerColors.terracotta,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _kpiBox(
                        'Món đã gọi',
                        '$totalItemsQty',
                        '$totalGuests khách',
                        FoodBeerColors.espresso,
                      ),
                    ),
                    if (widget.isAdmin) ...[
                      const SizedBox(width: 8),
                      Expanded(
                        child: _kpiBox(
                          'Giá vốn COGS',
                          formatVnd(totalCogs),
                          'Biên $marginPct%',
                          FoodBeerColors.amber,
                        ),
                      ),
                    ],
                  ],
                ),

                // Biểu đồ khung giờ gọn (khi có dữ liệu)
                if (hourly.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'DOANH THU THEO KHUNG GIỜ',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.7,
                            color: FoodBeerColors.subtle,
                          ),
                        ),
                        const SizedBox(height: 10),
                        SizedBox(
                          height: 86,
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: hourly.length,
                            separatorBuilder: (_, __) => const SizedBox(width: 8),
                            itemBuilder: (_, i) {
                              final h = hourly[i];
                              final rev = (h['revenue'] ?? 0) as num;
                              final frac = (rev / maxHour).clamp(0.14, 1.0);
                              final shortRev = rev >= 1000000
                                  ? '${(rev / 1000000).toStringAsFixed(1)}tr'
                                  : '${(rev / 1000).round()}k';
                              return SizedBox(
                                width: 44,
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.end,
                                  children: [
                                    Text(
                                      shortRev,
                                      style: const TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w700,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Container(
                                      width: 24,
                                      height: 46 * frac,
                                      decoration: BoxDecoration(
                                        color: FoodBeerColors.terracotta,
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      (h['hour'] ?? '').toString(),
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 14),

                // Chuyển 2 tab: Món khách đã gọi | Lịch sử giao dịch
                Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: _tabBtn(
                          0,
                          'Món đã gọi (${orderedItems.length})',
                        ),
                      ),
                      Expanded(
                        child: _tabBtn(
                          1,
                          'Giao dịch (${transactions.length})',
                        ),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 10),

                // Tìm kiếm + bộ lọc phụ
                TextField(
                  onChanged: (v) => setState(() => _search = v),
                  decoration: InputDecoration(
                    hintText: _sectionTab == 0
                        ? 'Tìm tên món ăn / đồ uống...'
                        : 'Tìm mã đơn, tên bàn...',
                    prefixIcon: const Icon(Icons.search_rounded, size: 19),
                    contentPadding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  ),
                ),

                const SizedBox(height: 8),

                SizedBox(
                  height: 32,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: _sectionTab == 0
                        ? [
                            _subFilterChip('ALL', 'Tất cả', isStation: true),
                            const SizedBox(width: 6),
                            _subFilterChip('KITCHEN', 'Bếp nóng', isStation: true),
                            const SizedBox(width: 6),
                            _subFilterChip('BAR', 'Quầy Bar', isStation: true),
                          ]
                        : [
                            _subFilterChip('ALL', 'Tất cả', isStation: false),
                            const SizedBox(width: 6),
                            _subFilterChip('CASH', 'Tiền mặt', isStation: false),
                            const SizedBox(width: 6),
                            _subFilterChip('VIETQR', 'VietQR', isStation: false),
                            const SizedBox(width: 6),
                            _subFilterChip('DEPOSIT', 'Cọc bàn', isStation: false),
                          ],
                  ),
                ),

                const SizedBox(height: 10),

                // NỘI DUNG TAB 0: MÓN KHÁCH ĐÃ GỌI
                if (_sectionTab == 0) ...[
                  if (filteredItems.isEmpty)
                    _emptyBox('Chưa có món ăn nào được khách gọi trong $dateLabel.')
                  else
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: Column(
                        children: List.generate(filteredItems.length, (i) {
                          final it = filteredItems[i];
                          final isBar = it['station'] == 'BAR';
                          final rev = (it['revenue'] ?? 0) as num;
                          final share = (it['revenueSharePct'] ?? 0) as num;
                          return Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 13,
                              vertical: 11,
                            ),
                            decoration: i > 0
                                ? const BoxDecoration(
                                    border: Border(
                                      top: BorderSide(
                                        color: FoodBeerColors.borderSoft,
                                      ),
                                    ),
                                  )
                                : null,
                            child: Row(
                              children: [
                                Container(
                                  width: 28,
                                  height: 28,
                                  decoration: BoxDecoration(
                                    color: isBar
                                        ? const Color(0xFFFFFBEB)
                                        : FoodBeerColors.terracottaSoft,
                                    borderRadius: BorderRadius.circular(9),
                                  ),
                                  alignment: Alignment.center,
                                  child: Text(
                                    '${i + 1}',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w900,
                                      color: isBar
                                          ? FoodBeerColors.amber
                                          : FoodBeerColors.terracotta,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (it['name'] ?? '').toString(),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w800,
                                          color: FoodBeerColors.espresso,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '${isBar ? 'Bar' : 'Bếp'} • SL: ${it['totalQty']} (đã thu ${it['paidQty']}, đang ăn ${it['servingQty']}) • $share%',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          color: FoodBeerColors.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      formatVnd(rev),
                                      style: const TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w900,
                                        fontFeatures: [
                                          FontFeature.tabularFigures(),
                                        ],
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    if (widget.isAdmin)
                                      Text(
                                        'Lãi ${formatVnd((it['profit'] ?? 0) as num)}',
                                        style: const TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: FoodBeerColors.emerald,
                                        ),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                          );
                        }),
                      ),
                    ),
                ] else ...[
                  // NỘI DUNG TAB 1: LỊCH SỬ GIAO DỊCH
                  if (filteredTx.isEmpty)
                    _emptyBox('Chưa có giao dịch thanh toán nào trong $dateLabel.')
                  else
                    ...filteredTx.map((tx) {
                      final id = (tx['id'] ?? '').toString();
                      final expanded = _expandedTxIds.contains(id);
                      final isCash = tx['method'] == 'CASH';
                      final items = (tx['items'] as List? ?? [])
                          .cast<Map<String, dynamic>>();
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: FoodBeerColors.border),
                        ),
                        child: Column(
                          children: [
                            InkWell(
                              onTap: () => setState(() {
                                if (expanded) {
                                  _expandedTxIds.remove(id);
                                } else {
                                  _expandedTxIds.add(id);
                                }
                              }),
                              borderRadius: BorderRadius.circular(16),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 11,
                                ),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 36,
                                      height: 36,
                                      decoration: BoxDecoration(
                                        color: isCash
                                            ? const Color(0xFFECFDF5)
                                            : const Color(0xFFF0F9FF),
                                        borderRadius: BorderRadius.circular(11),
                                      ),
                                      child: Icon(
                                        isCash
                                            ? Icons.payments_rounded
                                            : Icons.qr_code_2_rounded,
                                        size: 18,
                                        color: isCash
                                            ? FoodBeerColors.emerald
                                            : const Color(0xFF0284C7),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            children: [
                                              Text(
                                                (tx['orderNumber'] ?? '')
                                                    .toString(),
                                                style: const TextStyle(
                                                  fontFamily: 'monospace',
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w900,
                                                  color: FoodBeerColors.espresso,
                                                ),
                                              ),
                                              const SizedBox(width: 6),
                                              Text(
                                                isCash
                                                    ? 'Tiền mặt'
                                                    : (tx['isDeposit'] == true
                                                        ? 'Cọc VietQR'
                                                        : 'VietQR'),
                                                style: TextStyle(
                                                  fontSize: 10.5,
                                                  fontWeight: FontWeight.w800,
                                                  color: isCash
                                                      ? FoodBeerColors.emerald
                                                      : const Color(0xFF0284C7),
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            '${tx['tableName']}${(tx['zone'] ?? '').toString().isNotEmpty ? ' • ${tx['zone']}' : ''} • ${_fmtDateTime(tx['paidAt']?.toString())}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              color: FoodBeerColors.muted,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Column(
                                      crossAxisAlignment: CrossAxisAlignment.end,
                                      children: [
                                        Text(
                                          '+${formatVnd((tx['amount'] ?? 0) as num)}',
                                          style: const TextStyle(
                                            fontSize: 13.5,
                                            fontWeight: FontWeight.w900,
                                            fontFeatures: [
                                              FontFeature.tabularFigures(),
                                            ],
                                            color: FoodBeerColors.emerald,
                                          ),
                                        ),
                                        Text(
                                          '${items.length} món',
                                          style: const TextStyle(
                                            fontSize: 10.5,
                                            color: FoodBeerColors.subtle,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            if (expanded && items.isNotEmpty) ...[
                              const Divider(
                                height: 1,
                                color: FoodBeerColors.borderSoft,
                              ),
                              Padding(
                                padding: const EdgeInsets.fromLTRB(
                                  12,
                                  8,
                                  12,
                                  10,
                                ),
                                child: Column(
                                  children: items
                                      .map(
                                        (it) => Padding(
                                          padding: const EdgeInsets.symmetric(
                                            vertical: 2.5,
                                          ),
                                          child: Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Expanded(
                                                child: Text(
                                                  '${it['qty']}x ${it['name']}',
                                                  style: const TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w600,
                                                  ),
                                                ),
                                              ),
                                              Text(
                                                formatVnd(
                                                  (it['amount'] ?? 0) as num,
                                                ),
                                                style: const TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w700,
                                                  fontFeatures: [
                                                    FontFeature.tabularFigures(),
                                                  ],
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      )
                                      .toList(),
                                ),
                              ),
                            ],
                          ],
                        ),
                      );
                    }),
                ],
              ],
            ),
    );
  }

  Widget _heroSubMetric(String label, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 7),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 10,
              color: Colors.white.withValues(alpha: 0.78),
            ),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w900,
              fontFeatures: [FontFeature.tabularFigures()],
              color: Colors.white,
            ),
          ),
        ],
      ),
    );
  }

  Widget _kpiBox(String label, String value, String sub, Color color) {
    return Container(
      padding: const EdgeInsets.all(11),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 10.5, color: FoodBeerColors.muted),
          ),
          const SizedBox(height: 3),
          Align(
            alignment: Alignment.centerRight,
            child: Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 14.5,
                fontWeight: FontWeight.w900,
                fontFeatures: const [FontFeature.tabularFigures()],
                color: color,
              ),
            ),
          ),
          Align(
            alignment: Alignment.centerRight,
            child: Text(
              sub,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: FoodBeerColors.subtle),
            ),
          ),
        ],
      ),
    );
  }

  Widget _rangeChip(String key, String label) {
    final active = _pickedDateIso == null && _range == key;
    return InkWell(
      onTap: () {
        setState(() {
          _pickedDateIso = null;
          _range = key;
        });
        _loadReport();
      },
      borderRadius: BorderRadius.circular(99),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.terracotta : Colors.white,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(
            color: active ? FoodBeerColors.terracotta : FoodBeerColors.border,
          ),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.muted,
          ),
        ),
      ),
    );
  }

  Widget _tabBtn(int idx, String label) {
    final active = _sectionTab == idx;
    return InkWell(
      onTap: () => setState(() {
        _sectionTab = idx;
        _search = '';
      }),
      borderRadius: BorderRadius.circular(11),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.espresso : Colors.transparent,
          borderRadius: BorderRadius.circular(11),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : FoodBeerColors.muted,
          ),
        ),
      ),
    );
  }

  Widget _subFilterChip(String key, String label, {required bool isStation}) {
    final active = isStation ? _stationFilter == key : _methodFilter == key;
    return InkWell(
      onTap: () => setState(() {
        if (isStation) {
          _stationFilter = key;
        } else {
          _methodFilter = key;
        }
      }),
      borderRadius: BorderRadius.circular(99),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.terracotta : Colors.white,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(
            color: active ? FoodBeerColors.terracotta : FoodBeerColors.border,
          ),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.muted,
          ),
        ),
      ),
    );
  }

  Widget _emptyBox(String msg) {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Text(
        msg,
        textAlign: TextAlign.center,
        style: const TextStyle(color: FoodBeerColors.muted, fontSize: 13),
      ),
    );
  }
}
