import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/table_widgets.dart';

int _tablePriority(Map<String, dynamic> t) {
  final pending = (t['pendingConfirmCount'] ?? 0) as int;
  final ready = (t['readyCount'] ?? 0) as int;
  final reqs = (t['quickRequests'] as List? ?? []).length;
  if (pending + reqs + ready > 0) return 0;
  final st = (t['status'] ?? 'EMPTY').toString();
  if (st == 'WAITING_PAYMENT') return 1;
  if (st == 'OCCUPIED') return 2;
  if (st == 'EMPTY') return 3;
  return 4; // DISABLED
}

/// Giao diện Sơ đồ Bàn Tổng quan bên ngoài (tối ưu cho 30–50+ bàn trên Mobile):
/// - Tìm nhanh số bàn
/// - Mỗi Loại bàn / Khu vực hiển thị gọn tối đa 6 bàn tiêu biểu (ưu tiên bàn có khách) dạng lưới 3 cột siêu gọn
/// - Bấm vào đầu khu vực hoặc "Xem tất cả (N)" để mở Màn hình riêng (ZoneTablesScreen) chứa toàn bộ bàn khu đó!
class CompactFloorOverview extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> tables;
  final List<dynamic> zones;
  final List<dynamic> menu;
  final List<String> existingZones;
  final bool canManageTables;
  final Future<void> Function() onRefresh;
  final void Function(Map<String, dynamic> table) onOpenTable;
  final VoidCallback? onOpenZones;
  final VoidCallback? onAddTable;
  final void Function(String msg, {bool error}) onSnack;

  const CompactFloorOverview({
    super.key,
    required this.api,
    required this.tables,
    required this.zones,
    required this.menu,
    required this.existingZones,
    required this.canManageTables,
    required this.onRefresh,
    required this.onOpenTable,
    required this.onSnack,
    this.onOpenZones,
    this.onAddTable,
  });

  @override
  State<CompactFloorOverview> createState() => _CompactFloorOverviewState();
}

class _CompactFloorOverviewState extends State<CompactFloorOverview> {
  final _searchCtrl = TextEditingController();
  String _search = '';

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _zoneImage(String zoneName) {
    for (final raw in widget.zones) {
      final z = raw as Map<String, dynamic>;
      if ((z['name'] ?? '').toString() == zoneName) {
        return ApiClient.resolveImageUrl(z['imageUrl']?.toString());
      }
    }
    return '';
  }

  int _zoneDefaultCapacity(String zoneName) {
    for (final raw in widget.zones) {
      final z = raw as Map<String, dynamic>;
      if ((z['name'] ?? '').toString() == zoneName) {
        final text = (z['capacityText'] ?? '').toString();
        final matches = RegExp(r'\d+').allMatches(text).map((m) => int.parse(m.group(0)!)).toList();
        if (matches.isNotEmpty) return matches.last;
      }
    }
    return zoneName.toUpperCase().contains('VIP') ? 12 : 4;
  }

  void _openZoneScreen(String zoneName) {
    Navigator.of(context)
        .push(
          MaterialPageRoute(
            builder: (_) => ZoneTablesScreen(
              api: widget.api,
              zoneName: zoneName,
              zoneImageUrl: _zoneImage(zoneName),
              defaultCapacity: _zoneDefaultCapacity(zoneName),
              initialTables: widget.tables
                  .map((e) => e as Map<String, dynamic>)
                  .where((t) => (t['zone'] ?? 'Khu chung').toString() == zoneName)
                  .toList(),
              existingZones: widget.existingZones,
              canManageTables: widget.canManageTables,
              onOpenTable: widget.onOpenTable,
              onParentRefresh: widget.onRefresh,
              onSnack: widget.onSnack,
            ),
          ),
        )
        .then((_) => widget.onRefresh());
  }

  @override
  Widget build(BuildContext context) {
    final allTables = widget.tables
        .map((e) => e as Map<String, dynamic>)
        .where((t) => widget.canManageTables || t['status'] != 'DISABLED')
        .toList();

    final occupied = allTables
        .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;
    final empty = allTables.where((t) => t['status'] == 'EMPTY').length;

    final q = _search.trim().toLowerCase();
    final searchMatches = q.isEmpty
        ? <Map<String, dynamic>>[]
        : allTables
            .where((t) =>
                (t['name'] ?? '').toString().toLowerCase().contains(q) ||
                (t['zone'] ?? '').toString().toLowerCase().contains(q))
            .toList();

    // Nhóm bàn theo khu vực
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final t in allTables) {
      final z = (t['zone'] ?? 'Khu chung').toString();
      grouped.putIfAbsent(z, () => []).add(t);
    }

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 28),
        children: [
          // 1. Thanh tìm nhanh số bàn + Nút quản lý Khu vực / Thêm bàn
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  onChanged: (v) => setState(() => _search = v),
                  style: const TextStyle(fontSize: 13.5),
                  decoration: InputDecoration(
                    hintText: 'Tìm nhanh số bàn (${allTables.length} bàn)...',
                    prefixIcon: const Icon(Icons.search_rounded,
                        size: 19, color: FoodBeerColors.muted),
                    suffixIcon: _search.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.close_rounded, size: 17),
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() => _search = '');
                            },
                          )
                        : null,
                    isDense: true,
                    contentPadding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  ),
                ),
              ),
              if (widget.canManageTables && widget.onAddTable != null) ...[
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: widget.onAddTable,
                  icon: const Icon(Icons.add_rounded, size: 17),
                  label: const Text('Bàn'),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                    textStyle: const TextStyle(
                        fontSize: 12.5, fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 10),

          // 2. Dải tóm tắt siêu gọn + nút quản lý ảnh Khu vực
          Row(
            children: [
              _miniLegendDot(FoodBeerColors.emerald, 'Có khách: $occupied'),
              const SizedBox(width: 12),
              _miniLegendDot(const Color(0xFFCBC0B1), 'Trống: $empty'),
              const Spacer(),
              if (widget.canManageTables && widget.onOpenZones != null)
                InkWell(
                  onTap: widget.onOpenZones,
                  borderRadius: BorderRadius.circular(99),
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.photo_library_outlined,
                            size: 14, color: FoodBeerColors.espresso),
                        SizedBox(width: 5),
                        Text(
                          'Khu vực & Ảnh',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),

          // 3A. Nếu đang tìm kiếm: hiển thị kết quả lưới 3 cột ngay lập tức
          if (q.isNotEmpty) ...[
            if (searchMatches.isEmpty)
              Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: const Text(
                  'Không tìm thấy bàn khớp từ khóa.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: FoodBeerColors.muted, fontSize: 13),
                ),
              )
            else
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: searchMatches.length,
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 3,
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  childAspectRatio: 0.96,
                ),
                itemBuilder: (_, idx) {
                  final t = searchMatches[idx];
                  return CompactTableTile(
                    table: t,
                    onTap: () => widget.onOpenTable(t),
                  );
                },
              ),
          ] else ...[
            // 3B. Danh sách các Loại bàn / Khu vực (Preview tối đa 6 bàn + Bấm mở màn riêng xem trọn 30–50+ bàn!)
            ...grouped.entries.map((entry) {
              final zoneName = entry.key;
              final zoneTables = List<Map<String, dynamic>>.from(entry.value)
                ..sort((a, b) {
                  final p = _tablePriority(a).compareTo(_tablePriority(b));
                  if (p != 0) return p;
                  return (a['name'] ?? '')
                      .toString()
                      .compareTo((b['name'] ?? '').toString());
                });
              final busyCount = zoneTables
                  .where((t) =>
                      t['status'] == 'OCCUPIED' ||
                      t['status'] == 'WAITING_PAYMENT')
                  .length;
              final img = _zoneImage(zoneName);
              const previewLimit = 6;
              final previewList = zoneTables.take(previewLimit).toList();
              final hiddenCount = zoneTables.length - previewList.length;

              return Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: FoodBeerColors.border),
                  boxShadow: [
                    BoxShadow(
                      color: FoodBeerColors.espresso.withValues(alpha: 0.03),
                      blurRadius: 10,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Header Khu vực — bấm vào mở Màn hình riêng cho toàn bộ loại bàn này!
                    InkWell(
                      onTap: () => _openZoneScreen(zoneName),
                      borderRadius: BorderRadius.circular(14),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 2),
                        child: Row(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(11),
                              child: Container(
                                width: 38,
                                height: 38,
                                color: FoodBeerColors.cream,
                                child: img.isNotEmpty
                                    ? Image.network(
                                        img,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, __, ___) => const Icon(
                                          Icons.table_restaurant_rounded,
                                          size: 18,
                                          color: FoodBeerColors.terracotta,
                                        ),
                                      )
                                    : const Icon(
                                        Icons.table_restaurant_rounded,
                                        size: 18,
                                        color: FoodBeerColors.terracotta,
                                      ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    zoneName,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w900,
                                      color: FoodBeerColors.espresso,
                                    ),
                                  ),
                                  Text(
                                    '$busyCount/${zoneTables.length} bàn đang có khách',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: busyCount > 0
                                          ? FoodBeerColors.emerald
                                          : FoodBeerColors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 10, vertical: 6),
                              decoration: BoxDecoration(
                                color: FoodBeerColors.terracottaSoft,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    'Xem (${zoneTables.length})',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                      color: FoodBeerColors.terracotta,
                                    ),
                                  ),
                                  const SizedBox(width: 2),
                                  const Icon(
                                    Icons.chevron_right_rounded,
                                    size: 16,
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),

                    // Preview tối đa 6 bàn dạng lưới 3 cột siêu gọn
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: previewList.length,
                      gridDelegate:
                          const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 3,
                        mainAxisSpacing: 8,
                        crossAxisSpacing: 8,
                        childAspectRatio: 1.0,
                      ),
                      itemBuilder: (_, idx) {
                        final t = previewList[idx];
                        return CompactTableTile(
                          table: t,
                          onTap: () => widget.onOpenTable(t),
                        );
                      },
                    ),

                    if (hiddenCount > 0) ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: TextButton(
                          onPressed: () => _openZoneScreen(zoneName),
                          style: TextButton.styleFrom(
                            backgroundColor: FoodBeerColors.cream,
                            foregroundColor: FoodBeerColors.espresso,
                            padding: const EdgeInsets.symmetric(vertical: 9),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12)),
                          ),
                          child: Text(
                            '+ Còn $hiddenCount bàn nữa • Mở toàn bộ $zoneName →',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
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

  Widget _miniLegendDot(Color color, String text) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 5),
        Text(
          text,
          style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: FoodBeerColors.espresso,
          ),
        ),
      ],
    );
  }
}

/// Màn hình RIÊNG cho từng Loại bàn / Khu vực — thiết kế gọn gàng, chịu tải 30–50+ bàn cực mượt:
/// - Tìm nhanh số bàn
/// - Chuyển mật độ lưới 3 cột / 4 cột siêu gọn (xem 16–24 bàn trong 1 màn hình)
/// - Lọc nhanh trạng thái (Tất cả / Có khách / Chờ TT / Trống / Tắt)
class ZoneTablesScreen extends StatefulWidget {
  final ApiClient api;
  final String zoneName;
  final String zoneImageUrl;
  final int defaultCapacity;
  final List<Map<String, dynamic>> initialTables;
  final List<String> existingZones;
  final bool canManageTables;
  final void Function(Map<String, dynamic> table) onOpenTable;
  final Future<void> Function() onParentRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const ZoneTablesScreen({
    super.key,
    required this.api,
    required this.zoneName,
    required this.zoneImageUrl,
    this.defaultCapacity = 4,
    required this.initialTables,
    required this.existingZones,
    required this.canManageTables,
    required this.onOpenTable,
    required this.onParentRefresh,
    required this.onSnack,
  });

  @override
  State<ZoneTablesScreen> createState() => _ZoneTablesScreenState();
}

class _ZoneTablesScreenState extends State<ZoneTablesScreen> {
  late List<Map<String, dynamic>> _tables;
  String _statusFilter = 'ALL'; // ALL | OCCUPIED | WAITING_PAYMENT | EMPTY | DISABLED
  String _query = '';
  bool _dense4Cols = false; // false = 3 cột gọn; true = 4 cột siêu gọn cho 30–50 bàn
  final _searchCtrl = TextEditingController();
  StreamSubscription<RealtimeEvent>? _rtSub;

  @override
  void initState() {
    super.initState();
    _tables = List<Map<String, dynamic>>.from(widget.initialTables);
    if (_tables.length >= 16) {
      _dense4Cols = true; // Tự động bật lưới 4 cột nếu khu có nhiều bàn!
    }
    _rtSub = RealtimeSocketService.instance.stream.listen((ev) {
      if (!mounted) return;
      if (ev.event == 'tables:updated' ||
          ev.event == 'order:updated' ||
          ev.event == 'requests:updated' ||
          ev.event == 'zones:updated' ||
          ev.event == 'connect') {
        _reloadZone();
      }
    });
  }

  @override
  void dispose() {
    _rtSub?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _reloadZone() async {
    try {
      final all = await widget.api.get('/tables') as List<dynamic>;
      final next = all
          .map((e) => e as Map<String, dynamic>)
          .where((t) =>
              (t['zone'] ?? 'Khu chung').toString() == widget.zoneName &&
              (widget.canManageTables || t['status'] != 'DISABLED'))
          .toList();
      if (mounted) {
        setState(() => _tables = next);
      }
      widget.onParentRefresh();
    } catch (_) {}
  }

  Future<void> _addTableInZone() async {
    final saved = await showTableFormSheet(
      context: context,
      api: widget.api,
      existingZones: widget.existingZones,
      initialZone: widget.zoneName,
      lockZone: true,
      defaultCapacity: widget.defaultCapacity,
    );
    if (saved == true) {
      widget.onSnack('Đã thêm bàn mới vào ${widget.zoneName}!');
      await _reloadZone();
    }
  }

  @override
  Widget build(BuildContext context) {
    final occCount = _tables.where((t) => t['status'] == 'OCCUPIED').length;
    final waitCount =
        _tables.where((t) => t['status'] == 'WAITING_PAYMENT').length;
    final emptyCount = _tables.where((t) => t['status'] == 'EMPTY').length;
    final disCount = _tables.where((t) => t['status'] == 'DISABLED').length;

    final filtered = _tables.where((t) {
      if (_statusFilter != 'ALL' && (t['status'] ?? 'EMPTY') != _statusFilter) {
        return false;
      }
      final q = _query.trim().toLowerCase();
      if (q.isEmpty) return true;
      return (t['name'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      backgroundColor: FoodBeerColors.cream,
      appBar: AppBar(
        backgroundColor: FoodBeerColors.cream,
        elevation: 0,
        scrolledUnderElevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded,
              size: 19, color: FoodBeerColors.espresso),
          onPressed: () => Navigator.pop(context),
        ),
        titleSpacing: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.zoneName,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w900,
                color: FoodBeerColors.espresso,
              ),
            ),
            Text(
              '${occCount + waitCount}/${_tables.length} có khách • $emptyCount bàn trống',
              style: const TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
            ),
          ],
        ),
        actions: [
          if (widget.canManageTables)
            Padding(
              padding: const EdgeInsets.only(right: 4),
              child: TextButton.icon(
                onPressed: _addTableInZone,
                icon: const Icon(Icons.add_rounded,
                    size: 18, color: FoodBeerColors.terracotta),
                label: const Text(
                  'Thêm bàn',
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.terracotta,
                  ),
                ),
              ),
            ),
          IconButton(
            onPressed: _reloadZone,
            icon: const Icon(Icons.refresh_rounded,
                size: 20, color: FoodBeerColors.espresso),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _reloadZone,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(14, 6, 14, 28),
          children: [
            // 1. Tìm số bàn + Nút đổi mật độ 3 cột / 4 cột (tối ưu cho 30–50 bàn!)
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    onChanged: (v) => setState(() => _query = v),
                    style: const TextStyle(fontSize: 13.5),
                    decoration: InputDecoration(
                      hintText: 'Tìm số bàn trong ${widget.zoneName}...',
                      prefixIcon: const Icon(Icons.search_rounded,
                          size: 18, color: FoodBeerColors.muted),
                      suffixIcon: _query.isNotEmpty
                          ? IconButton(
                              icon: const Icon(Icons.close_rounded, size: 17),
                              onPressed: () {
                                _searchCtrl.clear();
                                setState(() => _query = '');
                              },
                            )
                          : null,
                      isDense: true,
                      contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 10),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                InkWell(
                  onTap: () => setState(() => _dense4Cols = !_dense4Cols),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 11, vertical: 10),
                    decoration: BoxDecoration(
                      color: _dense4Cols ? FoodBeerColors.espresso : Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: _dense4Cols
                            ? FoodBeerColors.espresso
                            : FoodBeerColors.border,
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          _dense4Cols
                              ? Icons.apps_rounded
                              : Icons.grid_view_rounded,
                          size: 17,
                          color: _dense4Cols
                              ? Colors.white
                              : FoodBeerColors.espresso,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          _dense4Cols ? '4 cột' : '3 cột',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: _dense4Cols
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
            const SizedBox(height: 10),

            // 2. Chip lọc trạng thái 1 dòng
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _statusChip('ALL', 'Tất cả (${_tables.length})'),
                  const SizedBox(width: 7),
                  _statusChip('OCCUPIED', 'Có khách ($occCount)'),
                  if (waitCount > 0) ...[
                    const SizedBox(width: 7),
                    _statusChip('WAITING_PAYMENT', 'Chờ TT ($waitCount)'),
                  ],
                  const SizedBox(width: 7),
                  _statusChip('EMPTY', 'Trống ($emptyCount)'),
                  if (disCount > 0) ...[
                    const SizedBox(width: 7),
                    _statusChip('DISABLED', 'Tắt ($disCount)'),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 12),

            // 3. Lưới bàn siêu gọn (3 cột hoặc 4 cột)
            if (filtered.isEmpty)
              Container(
                padding: const EdgeInsets.all(28),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: const Text(
                  'Không có bàn nào khớp bộ lọc.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
                ),
              )
            else
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: filtered.length,
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: _dense4Cols ? 4 : 3,
                  mainAxisSpacing: _dense4Cols ? 7 : 8,
                  crossAxisSpacing: _dense4Cols ? 7 : 8,
                  childAspectRatio: _dense4Cols ? 0.92 : 0.98,
                ),
                itemBuilder: (_, idx) {
                  final t = filtered[idx];
                  return CompactTableTile(
                    table: t,
                    dense: _dense4Cols,
                    onTap: () {
                      widget.onOpenTable(t);
                    },
                  );
                },
              ),
          ],
        ),
      ),
    );
  }

  Widget _statusChip(String id, String label) {
    final active = _statusFilter == id;
    return GestureDetector(
      onTap: () => setState(() => _statusFilter = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.espresso : Colors.white,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(
            color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.espresso,
          ),
        ),
      ),
    );
  }
}
