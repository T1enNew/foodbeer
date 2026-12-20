import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../widgets/manager_reservations_view.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/table_widgets.dart';
import '../widgets/web_chrome.dart';
import 'profile_screen.dart';
import 'table_detail_screen.dart';

/// Giao diện RIÊNG cho vai trò STAFF (Nhân viên phục vụ / Thu ngân):
/// - Tab 0: Sơ đồ bàn trực quan (Mở bàn, Order hộ, Tạm tính 80mm, Thu tiền — KHÔNG có quyền thêm/xóa bàn)
/// - Tab 1: Xác nhận món giá cao (Lọc ngầm) & Khách gọi hỗ trợ 1 chạm
/// - Tab 2: Lịch ca làm việc cá nhân
class StaffWorkspaceScreen extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic> user;
  final void Function(Map<String, dynamic> updatedUser) onUserUpdated;
  final VoidCallback onLogout;

  const StaffWorkspaceScreen({
    super.key,
    required this.api,
    required this.user,
    required this.onUserUpdated,
    required this.onLogout,
  });

  @override
  State<StaffWorkspaceScreen> createState() => _StaffWorkspaceScreenState();
}

class _StaffWorkspaceScreenState extends State<StaffWorkspaceScreen> {
  // null = Dashboard Hub; 'floor' | 'reservations' | 'alerts' | 'shifts'
  String? _activeModule;
  List<dynamic> _tables = [];
  List<dynamic> _menu = [];
  List<dynamic> _requests = [];
  List<dynamic> _reservations = [];
  List<dynamic> _mySchedules = [];
  bool _loading = true;
  Timer? _poller;

  @override
  void initState() {
    super.initState();
    _refresh();
    _poller = Timer.periodic(const Duration(seconds: 5), (_) => _refresh(silent: true));
  }

  @override
  void dispose() {
    _poller?.cancel();
    super.dispose();
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final tables = await widget.api.get('/tables') as List<dynamic>;
      final menu = await widget.api.get('/menu/public') as List<dynamic>;
      final reqs = await widget.api.get('/tables/quick-requests') as List<dynamic>;
      final me = await widget.api.get('/auth/me') as Map<String, dynamic>;
      List<dynamic> resList = _reservations;
      try {
        resList = await widget.api.get('/reservations') as List<dynamic>;
      } catch (_) {}
      if (mounted) {
        setState(() {
          _tables = tables;
          _menu = menu;
          _requests = reqs;
          _reservations = resList;
          _mySchedules = (me['schedules'] as List? ?? []);
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted && !silent) setState(() => _loading = false);
    }
  }

  void _snack(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        behavior: SnackBarBehavior.floating,
        backgroundColor: error ? FoodBeerColors.rose : FoodBeerColors.emerald,
      ),
    );
  }

  List<Map<String, dynamic>> get _pendingHighValueItems {
    final result = <Map<String, dynamic>>[];
    for (final t in _tables) {
      final order = t['activeOrder'];
      if (order == null) continue;
      for (final b in (order['batches'] as List? ?? [])) {
        for (final it in (b['items'] as List? ?? [])) {
          if (it['status'] == 'AWAIT_STAFF_CONFIRM') {
            result.add({'tableName': t['name'], 'item': it});
          }
        }
      }
    }
    return result;
  }

  Future<void> _confirmHighValue(String itemId) async {
    try {
      await widget.api.post('/orders/items/$itemId/confirm');
      _snack('Đã xác nhận món giá cao & chuyển xuống Bếp/Bar!');
      _refresh();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _markRequestDone(String id) async {
    try {
      await widget.api.patch('/tables/quick-requests/$id', {'status': 'DONE'});
      _refresh();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  void _openTableDetail(Map<String, dynamic> table) {
    Navigator.of(context)
        .push(
          MaterialPageRoute(
            builder: (_) => TableDetailScreen(
              api: widget.api,
              table: table,
              menu: _menu,
              existingZones: const [],
              canManageTables: false, // STAFF không được sửa/xóa cấu hình bàn
              onChanged: _refresh,
            ),
          ),
        )
        .then((_) => _refresh(silent: true));
  }

  void _openProfile() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProfileScreen(
          api: widget.api,
          user: widget.user,
          onUserUpdated: widget.onUserUpdated,
          onLogout: widget.onLogout,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pendingConfirm = _pendingHighValueItems;
    final alertCount = pendingConfirm.length + _requests.length;
    final activeResCount = _reservations
        .where((r) => r['status'] == 'PENDING_DEPOSIT' || r['status'] == 'CONFIRMED')
        .length;
    final fullName = (widget.user['fullName'] ?? widget.user['username'] ?? '').toString();
    final initials = getCleanInitials(fullName, (widget.user['username'] ?? '').toString());

    if (_activeModule != null) {
      final titles = <String, List<String>>{
        'floor': ['Sơ đồ Bàn phục vụ', 'Mở bàn, Order hộ, Tạm tính & Thu tiền'],
        'reservations': ['Lịch Đặt bàn', 'Check-in khách đến & xem món đặt trước'],
        'alerts': ['Xác nhận & Gọi hỗ trợ', 'Duyệt món giá cao & yêu cầu từ bàn'],
        'shifts': ['Lịch ca của tôi', 'Ca trực được Quản lý phân công'],
      };
      final meta = titles[_activeModule] ?? ['Phục vụ', ''];

      return PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) setState(() => _activeModule = null);
        },
        child: Scaffold(
          appBar: ModuleSubAppBar(
            title: meta[0],
            subtitle: meta[1],
            onBack: () => setState(() => _activeModule = null),
            onRefresh: _refresh,
          ),
          body: _activeModule == 'floor'
              ? _buildFloorTab()
              : _activeModule == 'reservations'
                  ? ManagerReservationsView(
                      api: widget.api,
                      reservations: _reservations,
                      onRefresh: () => _refresh(),
                      onSnack: _snack,
                    )
                  : _activeModule == 'alerts'
                      ? _buildAlertsTab(pendingConfirm)
                      : _buildMyShiftTab(),
        ),
      );
    }

    // MÀN HÌNH CHÍNH: STAFF SOFT-UI ICON DASHBOARD
    final activeTables = _tables.where((t) => t['status'] != 'DISABLED').toList();
    final occupied = activeTables
        .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;

    return Scaffold(
      appBar: WebRoleAppBar(
        roleEyebrow: 'STAFF',
        subtitle: fullName,
        avatarInitials: initials,
        onRefresh: _refresh,
        onAvatarTap: _openProfile,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                children: [
                  HubCompactMetricsRow(
                    metrics: [
                      HubMetricItem(
                        label: 'Đang phục vụ',
                        value: '$occupied/${activeTables.length}',
                        color: FoodBeerColors.emerald,
                      ),
                      HubMetricItem(
                        label: 'Cần xác nhận',
                        value: '$alertCount',
                        color: alertCount > 0 ? FoodBeerColors.rose : FoodBeerColors.espresso,
                      ),
                      HubMetricItem(
                        label: 'Đặt bàn',
                        value: '$activeResCount',
                        color: FoodBeerColors.terracotta,
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  RoleIconGridPanel(
                    title: 'CHỨC NĂNG PHỤC VỤ',
                    items: [
                      RoleModuleCard(
                        icon: Icons.grid_view_rounded,
                        title: 'Sơ đồ Bàn',
                        onTap: () => setState(() => _activeModule = 'floor'),
                      ),
                      RoleModuleCard(
                        icon: Icons.notifications_active_rounded,
                        title: 'Xác nhận',
                        accentColor: FoodBeerColors.rose,
                        iconBgColor: const Color(0xFFFFF1F2),
                        badgeCount: alertCount,
                        onTap: () => setState(() => _activeModule = 'alerts'),
                      ),
                      RoleModuleCard(
                        icon: Icons.event_available_rounded,
                        title: 'Đặt bàn',
                        accentColor: FoodBeerColors.emerald,
                        iconBgColor: const Color(0xFFECFDF5),
                        badgeCount: activeResCount,
                        onTap: () => setState(() => _activeModule = 'reservations'),
                      ),
                      RoleModuleCard(
                        icon: Icons.calendar_month_rounded,
                        title: 'Lịch ca',
                        accentColor: FoodBeerColors.espresso,
                        iconBgColor: FoodBeerColors.cream,
                        onTap: () => setState(() => _activeModule = 'shifts'),
                      ),
                      RoleModuleCard(
                        icon: Icons.person_outline_rounded,
                        title: 'Hồ sơ',
                        accentColor: FoodBeerColors.terracotta,
                        iconBgColor: FoodBeerColors.terracottaSoft,
                        onTap: _openProfile,
                      ),
                    ],
                  ),
                ],
              ),
            ),
    );
  }

  Widget _buildFloorTab() {
    final activeTables = _tables.where((t) => t['status'] != 'DISABLED').toList();
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final raw in activeTables) {
      final t = raw as Map<String, dynamic>;
      final z = (t['zone'] ?? 'Khu chung').toString();
      grouped.putIfAbsent(z, () => []).add(t);
    }

    final occupied = activeTables
        .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Đang phục vụ: $occupied/${activeTables.length} bàn',
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const Text(
                  'Bấm vào bàn để thao tác',
                  style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          ...grouped.entries.map((entry) {
            final zoneTables = entry.value;
            final activeInZone = zoneTables
                .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
                .length;
            return Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFF5EFE6),
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: const BoxDecoration(
                          color: FoodBeerColors.terracotta,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        entry.key,
                        style: const TextStyle(
                          fontSize: 15.5,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          '$activeInZone/${zoneTables.length} có khách',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.muted,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                      childAspectRatio: 0.96,
                    ),
                    itemCount: zoneTables.length,
                    itemBuilder: (_, idx) {
                      final t = zoneTables[idx];
                      return VisualTableCard(
                        table: t,
                        onTap: () => _openTableDetail(t),
                      );
                    },
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildAlertsTab(List<Map<String, dynamic>> pendingConfirm) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          const Text(
            'Món giá cao chờ xác nhận 1 chạm',
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15.5,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 8),
          if (pendingConfirm.isEmpty)
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Không có món giá cao chờ duyệt.',
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
              ),
            )
          else
            ...pendingConfirm.map((entry) {
              final item = entry['item'] as Map<String, dynamic>;
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: FoodBeerColors.terracotta.withValues(alpha: 0.45)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${entry['tableName']} — ${item['qty']}x ${item['itemNameSnapshot']}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14.5,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'Đơn giá khóa: ${formatVnd(item['unitPriceSnapshot'] as num)}',
                            style: const TextStyle(
                              color: FoodBeerColors.terracotta,
                              fontWeight: FontWeight.w700,
                              fontSize: 12.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: () => _confirmHighValue(item['id']),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: const Text('Duyệt bếp'),
                    ),
                  ],
                ),
              );
            }),
          const SizedBox(height: 22),
          const Text(
            'Khách gọi phục vụ nhanh tại bàn',
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15.5,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 8),
          if (_requests.isEmpty)
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Không có yêu cầu gọi hỗ trợ nào.',
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
              ),
            )
          else
            ..._requests.map((r) => Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 38,
                        height: 38,
                        decoration: BoxDecoration(
                          color: FoodBeerColors.terracottaSoft,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(Icons.notifications_active_rounded,
                            color: FoodBeerColors.terracotta, size: 20),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          '${r['table']?['name']} — ${r['type']}',
                          style: const TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ),
                      FilledButton.tonal(
                        onPressed: () => _markRequestDone(r['id']),
                        child: const Text('Đã xong'),
                      ),
                    ],
                  ),
                )),
        ],
      ),
    );
  }

  Widget _buildMyShiftTab() {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          const Text(
            'Lịch ca làm việc của tôi',
            style: TextStyle(
              fontSize: 16.5,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 4),
          const Text(
            'Lịch trực do Quản lý ca phân công cho tài khoản của bạn.',
            style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
          ),
          const SizedBox(height: 14),
          if (_mySchedules.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Chưa có lịch ca làm việc nào được phân công.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
              ),
            )
          else
            ..._mySchedules.map((s) => Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${s['shiftName']} • ${s['workDate']}',
                              style: const TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${s['startTime']} – ${s['endTime']}${s['note'] != null && s['note'].toString().isNotEmpty ? ' • ${s['note']}' : ''}',
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.terracotta,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.cream,
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          (s['status'] ?? 'SCHEDULED').toString(),
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.muted,
                          ),
                        ),
                      ),
                    ],
                  ),
                )),
        ],
      ),
    );
  }
}
