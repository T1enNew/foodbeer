import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/local_notification_service.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/menu_manage_view.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/web_chrome.dart';
import 'notifications_screen.dart';
import 'profile_screen.dart';
import 'table_detail_screen.dart';
import 'zone_tables_screen.dart';

/// Không gian tác nghiệp riêng cho NHÂN VIÊN PHỤC VỤ (STAFF) trên Mobile:
/// - Tab 0 (Trang chủ): Ca trực hôm nay + chấm công 1 chạm, lịch tuần 7 ngày tương tác,
///   hàng đợi việc cần làm ngay (Khách gọi -> Bếp ra món chờ bưng -> Duyệt món -> Thu tiền),
///   và danh sách bàn đang có khách.
/// - Tab 1 (Bàn): Sơ đồ bàn phục vụ (mở bàn, order hộ, bưng món, tạm tính, thanh toán).
/// - Tab 2 (Thực đơn): Tra cứu thực đơn realtime (còn/hết món, giá bán, xem ảnh).
/// - Tab 3 (Lịch ca): Lịch làm việc đồng bộ với Quản lý & chấm công Vào ca / Kết ca.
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
  int _tabIdx = 0; // 0: Trang chủ, 1: Bàn, 2: Thực đơn, 3: Lịch ca
  String _queueFilter = 'ALL'; // ALL | REQUESTS | READY | CONFIRM | PAYMENT
  int _weekOffset = 0;
  late String _pickedYmd;

  List<dynamic> _tables = [];
  List<dynamic> _menu = [];
  List<dynamic> _requests = [];
  List<dynamic> _mySchedules = [];
  List<dynamic> _serverNotifications = [];

  bool _loading = true;
  String? _busyKey;
  Timer? _poller;
  Timer? _rtDebounce;
  StreamSubscription<RealtimeEvent>? _rtSub;

  @override
  void initState() {
    super.initState();
    _pickedYmd = todayIsoDate();
    _refresh();
    _rtSub = RealtimeSocketService.instance.stream.listen(_onRealtimeEvent);
    _poller = Timer.periodic(
      const Duration(seconds: 25),
      (_) => _refresh(silent: true),
    );
  }

  void _onRealtimeEvent(RealtimeEvent ev) {
    if (!mounted) return;
    if (ev.event == 'requests:updated' && ev.payload is Map) {
      if (ev.payload['status'] == 'PENDING') {
        final tbl = (ev.payload['table']?['name'] ?? 'Bàn').toString();
        final type = (ev.payload['type'] ?? '').toString();
        _snack('$tbl vừa gọi: $type');
      }
    } else if (ev.event == 'kitchen:item-ready' && ev.payload is Map) {
      final tbl = (ev.payload['tableName'] ?? 'Bàn').toString();
      final count = (ev.payload['count'] ?? 1).toString();
      final items = (ev.payload['items'] as List? ?? []);
      final names = items
          .take(2)
          .map((e) => '${e['qty']}x ${e['name']}')
          .join(', ');
      final msg = names.isNotEmpty ? '$tbl: $names' : '$tbl có $count món sẵn sàng';
      _snack('Bếp vừa xong món — $msg');
      LocalNotificationService.instance.showSystemBanner(
        id: ('ready-$tbl-${DateTime.now().minute}').hashCode & 0x7fffffff,
        title: 'Món bếp vừa ra — Bưng ngay!',
        body: msg,
      );
    }
    _rtDebounce?.cancel();
    _rtDebounce = Timer(const Duration(milliseconds: 120), () {
      if (mounted) _refresh(silent: true);
    });
  }

  @override
  void dispose() {
    _rtSub?.cancel();
    _rtDebounce?.cancel();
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
      List<dynamic> serverNotifs = _serverNotifications;
      try {
        final notifRes =
            await widget.api.get('/notifications/me') as Map<String, dynamic>;
        serverNotifs = (notifRes['items'] as List? ?? []);
        final uid = (widget.user['id'] ?? '').toString();
        if (uid.isNotEmpty) {
          await LocalNotificationService.instance
              .syncUserNotifications(uid, serverNotifs);
        }
      } catch (_) {}
      if (mounted) {
        setState(() {
          _tables = tables;
          _menu = menu;
          _requests = reqs;
          _mySchedules = (me['schedules'] as List? ?? []);
          _serverNotifications = serverNotifs;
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

  String _initials(String name) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.length >= 2) {
      return '${parts.first[0]}${parts.last[0]}'.toUpperCase();
    }
    return (parts.isNotEmpty ? parts.first : 'NV')
        .substring(0, parts.isNotEmpty && parts.first.length >= 2 ? 2 : 1)
        .toUpperCase();
  }

  String _toYmd(DateTime d) {
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  DateTime _mondayOfWeek(int offsetWeeks) {
    final now = DateTime.now();
    final base = DateTime(now.year, now.month, now.day);
    final diff = base.weekday - DateTime.monday;
    return base.subtract(Duration(days: diff)).add(Duration(days: offsetWeeks * 7));
  }

  String _formatViDate(String ymd) {
    final parts = ymd.split('-');
    if (parts.length != 3) return ymd;
    final y = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final d = int.tryParse(parts[2]);
    if (y == null || m == null || d == null) return ymd;
    final dt = DateTime(y, m, d);
    const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
    final wd = weekdays[(dt.weekday - 1).clamp(0, 6)];
    return '$wd, ${d.toString().padLeft(2, '0')}/${m.toString().padLeft(2, '0')}/$y';
  }

  // Gom các món Bếp đã xong (READY) theo từng bàn
  List<Map<String, dynamic>> get _readyByTable {
    final result = <Map<String, dynamic>>[];
    for (final t in _tables) {
      final order = t['activeOrder'];
      if (order == null) continue;
      final readyItems = <Map<String, dynamic>>[];
      for (final b in (order['batches'] as List? ?? [])) {
        for (final it in (b['items'] as List? ?? [])) {
          if (it['status'] == 'READY') {
            readyItems.add(Map<String, dynamic>.from(it as Map));
          }
        }
      }
      if (readyItems.isNotEmpty) {
        result.add({'table': t, 'items': readyItems});
      }
    }
    return result;
  }

  List<Map<String, dynamic>> get _pendingHighValueItems {
    final result = <Map<String, dynamic>>[];
    for (final t in _tables) {
      final order = t['activeOrder'];
      if (order == null) continue;
      for (final b in (order['batches'] as List? ?? [])) {
        for (final it in (b['items'] as List? ?? [])) {
          if (it['status'] == 'AWAIT_STAFF_CONFIRM') {
            result.add({'table': t, 'tableName': t['name'], 'item': it});
          }
        }
      }
    }
    return result;
  }

  Future<void> _serveItems(List<String> itemIds, String tableName) async {
    if (itemIds.isEmpty) return;
    setState(() => _busyKey = 'serve-${itemIds.first}');
    try {
      if (itemIds.length == 1) {
        await widget.api.patch('/orders/items/${itemIds.first}/status', {'status': 'SERVED'});
      } else {
        await widget.api.patch('/orders/kds/bulk-status', {
          'itemIds': itemIds,
          'status': 'SERVED',
        });
      }
      _snack('Đã bưng ${itemIds.length} món ra $tableName!');
      await _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }

  Future<void> _confirmHighValue(String itemId) async {
    setState(() => _busyKey = 'hv-$itemId');
    try {
      await widget.api.post('/orders/items/$itemId/confirm');
      _snack('Đã xác nhận món & chuyển xuống Bếp!');
      await _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }

  Future<void> _markRequestDone(String id) async {
    setState(() => _busyKey = 'req-$id');
    try {
      await widget.api.patch('/tables/quick-requests/$id', {'status': 'DONE'});
      _snack('Đã hoàn tất yêu cầu của khách.');
      await _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }

  Future<void> _updateSelfShiftStatus(String scheduleId, String nextStatus) async {
    setState(() => _busyKey = 'shift-$scheduleId');
    try {
      await widget.api.patch('/admin/schedules/$scheduleId/self-status', {
        'status': nextStatus,
      });
      _snack(nextStatus == 'CHECKED_IN'
          ? 'Đã chấm công Vào ca thành công!'
          : 'Đã ghi nhận Kết ca làm việc!');
      await _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyKey = null);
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
              canManageTables: false,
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

  String _shiftStatusLabel(String status) {
    switch (status) {
      case 'CHECKED_IN':
        return 'Đang trong ca';
      case 'COMPLETED':
        return 'Đã kết ca';
      case 'OFF':
        return 'Nghỉ phép';
      default:
        return 'Đã xếp ca';
    }
  }

  @override
  Widget build(BuildContext context) {
    final fullName =
        (widget.user['fullName'] ?? widget.user['username'] ?? 'Nhân viên').toString();
    final todayStr = todayIsoDate();

    final operationalTables =
        _tables.where((t) => t['status'] != 'DISABLED').toList();
    final activeTables = operationalTables
        .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .toList();
    final waitingPayTables = operationalTables
        .where((t) => t['status'] == 'WAITING_PAYMENT')
        .toList();

    final readyGroups = _readyByTable;
    final totalReadyDishes = readyGroups.fold<int>(
      0,
      (sum, g) => sum + (g['items'] as List).length,
    );
    final pendingConfirm = _pendingHighValueItems;
    final totalUrgent =
        _requests.length + readyGroups.length + pendingConfirm.length + waitingPayTables.length;

    final todayShifts = _mySchedules
        .where((s) => (s['workDate'] ?? '').toString() == todayStr && s['status'] != 'OFF')
        .toList();
    final upcomingShifts = _mySchedules
        .where((s) =>
            (s['workDate'] ?? '').toString().compareTo(todayStr) > 0 &&
            s['status'] != 'OFF')
        .toList()
      ..sort((a, b) =>
          (a['workDate'] ?? '').toString().compareTo((b['workDate'] ?? '').toString()));

    final activeShiftToday = todayShifts.cast<Map<String, dynamic>?>().firstWhere(
          (s) => s?['status'] == 'CHECKED_IN',
          orElse: () => todayShifts.cast<Map<String, dynamic>?>().firstWhere(
                (s) => s?['status'] == 'SCHEDULED',
                orElse: () => todayShifts.isNotEmpty
                    ? Map<String, dynamic>.from(todayShifts.first as Map)
                    : null,
              ),
        );

    final notifications = <AppNotificationItem>[
      ..._serverNotifications.map((raw) {
        final n = raw as Map<String, dynamic>;
        final type = (n['type'] ?? '').toString();
        final isDeleted = type == 'SHIFT_DELETED';
        final dt = DateTime.tryParse((n['createdAt'] ?? '').toString())?.toLocal();
        final timeStr = dt != null
            ? '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')} • ${dt.day}/${dt.month}'
            : 'Mới nhận';
        return AppNotificationItem(
          id: 'srv-${n['id']}',
          title: (n['title'] ?? 'Thông báo lịch làm việc').toString(),
          message: (n['body'] ?? '').toString(),
          category: 'schedule',
          timeLabel: timeStr,
          initiallyRead: n['isRead'] == true,
          icon: isDeleted ? Icons.event_busy_rounded : Icons.calendar_month_rounded,
          accentColor: isDeleted ? FoodBeerColors.rose : FoodBeerColors.terracotta,
          actionLabel: 'Xem lịch ca',
          onTap: () => setState(() => _tabIdx = 3),
        );
      }),
      ..._requests.map((r) => AppNotificationItem(
            id: 'staff-req-${r['id']}',
            title: '${r['table']?['name'] ?? 'Bàn'} đang gọi phục vụ',
            message: 'Yêu cầu: ${r['type'] ?? 'Hỗ trợ tại bàn'}',
            category: 'urgent',
            timeLabel: 'Ngay lúc này',
            icon: Icons.notifications_active_rounded,
            accentColor: FoodBeerColors.rose,
            actionLabel: 'Xử lý ngay',
            onTap: () => setState(() {
              _tabIdx = 0;
              _queueFilter = 'REQUESTS';
            }),
          )),
      ...readyGroups.map((g) {
        final tbl = g['table'] as Map<String, dynamic>;
        final items = g['items'] as List;
        return AppNotificationItem(
          id: 'staff-ready-${tbl['id']}',
          title: 'Bếp đã xong ${items.length} món • ${tbl['name']}',
          message: items.map((i) => '${i['qty']}x ${i['itemNameSnapshot']}').join(', '),
          category: 'urgent',
          timeLabel: 'Bưng ngay',
          icon: Icons.room_service_rounded,
          accentColor: FoodBeerColors.amber,
          actionLabel: 'Mở bàn',
          onTap: () => _openTableDetail(tbl),
        );
      }),
      ...pendingConfirm.map((e) => AppNotificationItem(
            id: 'staff-hv-${e['item']['id']}',
            title: 'Xác nhận món • ${e['tableName']}',
            message: '${e['item']['qty']}x ${e['item']['itemNameSnapshot']}',
            category: 'urgent',
            timeLabel: 'Chờ thả bếp',
            icon: Icons.verified_rounded,
            accentColor: FoodBeerColors.terracotta,
            actionLabel: 'Duyệt ngay',
            onTap: () => setState(() {
              _tabIdx = 0;
              _queueFilter = 'CONFIRM';
            }),
          )),
    ];

    final unreadBellCount = notifications.where((n) => !n.initiallyRead).length;

    void openNotifications() {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => NotificationsScreen(
            roleLabel: 'PHỤC VỤ',
            items: notifications,
            onMarkRead: (id) async {
              if (id.startsWith('srv-')) {
                try {
                  await widget.api.patch('/notifications/${id.substring(4)}/read', {});
                  _refresh(silent: true);
                } catch (_) {}
              }
            },
            onMarkAllRead: () async {
              try {
                await widget.api.post('/notifications/read-all');
                _refresh(silent: true);
              } catch (_) {}
            },
          ),
        ),
      );
    }

    return Scaffold(
      appBar: WebRoleAppBar(
        roleEyebrow: 'PHỤC VỤ',
        subtitle: fullName,
        avatarInitials: _initials(fullName),
        onAvatarTap: _openProfile,
        notificationCount: unreadBellCount,
        onNotificationTap: openNotifications,
        onRefresh: _refresh,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _tabIdx == 0
              ? _buildHomeTab(
                  fullName: fullName,
                  todayStr: todayStr,
                  operationalTables: operationalTables,
                  activeTables: activeTables,
                  waitingPayTables: waitingPayTables,
                  readyGroups: readyGroups,
                  totalReadyDishes: totalReadyDishes,
                  pendingConfirm: pendingConfirm,
                  totalUrgent: totalUrgent,
                  activeShiftToday: activeShiftToday,
                  nextShift: upcomingShifts.isNotEmpty
                      ? Map<String, dynamic>.from(upcomingShifts.first as Map)
                      : null,
                )
              : _tabIdx == 1
                  ? _buildFloorTab()
                  : _tabIdx == 2
                      ? MenuManageView(
                          api: widget.api,
                          menuItems: _menu,
                          isAdmin: false,
                          readOnly: true,
                          onRefresh: () => _refresh(),
                          onSnack: _snack,
                        )
                      : _buildMyShiftTab(),
      bottomNavigationBar: WebBottomNavBar(
        currentIndex: _tabIdx,
        onTap: (idx) => setState(() => _tabIdx = idx),
        items: [
          WebNavItem(
            icon: Icons.home_outlined,
            activeIcon: Icons.home_rounded,
            label: 'Trang chủ',
            badge: totalUrgent,
          ),
          WebNavItem(
            icon: Icons.grid_view_outlined,
            activeIcon: Icons.grid_view_rounded,
            label: 'Sơ đồ bàn',
            badge: activeTables.length,
          ),
          const WebNavItem(
            icon: Icons.restaurant_menu_outlined,
            activeIcon: Icons.restaurant_menu_rounded,
            label: 'Thực đơn',
          ),
          WebNavItem(
            icon: Icons.calendar_month_outlined,
            activeIcon: Icons.calendar_month_rounded,
            label: 'Lịch ca',
            badge: todayShifts.where((s) => s['status'] == 'SCHEDULED').length,
          ),
        ],
      ),
    );
  }

  Widget _buildHomeTab({
    required String fullName,
    required String todayStr,
    required List<dynamic> operationalTables,
    required List<dynamic> activeTables,
    required List<dynamic> waitingPayTables,
    required List<Map<String, dynamic>> readyGroups,
    required int totalReadyDishes,
    required List<Map<String, dynamic>> pendingConfirm,
    required int totalUrgent,
    required Map<String, dynamic>? activeShiftToday,
    required Map<String, dynamic>? nextShift,
  }) {
    final isOnShift = activeShiftToday?['status'] == 'CHECKED_IN';
    final shiftStatusText = isOnShift
        ? 'ĐANG TRONG CA'
        : activeShiftToday?['status'] == 'COMPLETED'
            ? 'ĐÃ KẾT CA HÔM NAY'
            : activeShiftToday != null
                ? 'CHỜ VÀO CA'
                : 'HÔM NAY NGHỈ CA';

    final monday = _mondayOfWeek(_weekOffset);
    const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    final weekDays = List.generate(7, (i) {
      final dt = monday.add(Duration(days: i));
      final ymd = _toYmd(dt);
      final shifts = _mySchedules
          .where((s) => (s['workDate'] ?? '').toString() == ymd)
          .toList();
      return {
        'ymd': ymd,
        'dayName': dayLabels[i],
        'dayNum': dt.day,
        'isToday': ymd == todayStr,
        'shifts': shifts,
      };
    });
    final pickedShifts = _mySchedules
        .where((s) => (s['workDate'] ?? '').toString() == _pickedYmd)
        .toList();

    final showReq = _queueFilter == 'ALL' || _queueFilter == 'REQUESTS';
    final showReady = _queueFilter == 'ALL' || _queueFilter == 'READY';
    final showConfirm = _queueFilter == 'ALL' || _queueFilter == 'CONFIRM';
    final showPay = _queueFilter == 'ALL' || _queueFilter == 'PAYMENT';
    final queueEmpty = (!showReq || _requests.isEmpty) &&
        (!showReady || readyGroups.isEmpty) &&
        (!showConfirm || pendingConfirm.isEmpty) &&
        (!showPay || waitingPayTables.isEmpty);

    return RefreshIndicator(
      color: FoodBeerColors.terracotta,
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          // 1. THẺ CA TRỰC HÔM NAY + ĐỒNG HỒ + CHẤM CÔNG 1 CHẠM
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF133026), Color(0xFF1D493A), Color(0xFF265F4C)],
              ),
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF133026).withValues(alpha: 0.22),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(7),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: isOnShift
                                  ? const Color(0xFF6EE7B7)
                                  : const Color(0xFFFCD34D),
                            ),
                          ),
                          const SizedBox(width: 5),
                          Text(
                            shiftStatusText,
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 0.4,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Spacer(),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.22),
                        borderRadius: BorderRadius.circular(7),
                      ),
                      child: const LiveClockBadge(
                        withSeconds: false,
                        iconColor: Color(0xFF6EE7B7),
                        textStyle: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  '${vietnameseGreeting()}, $fullName!',
                  style: const TextStyle(
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                    height: 1.2,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  totalUrgent > 0
                      ? 'Có $totalUrgent đầu việc đang chờ bạn xử lý ngay tại sàn.'
                      : 'Sàn đang ổn định. Kiểm tra ca trực hoặc mở Sơ đồ bàn để đón khách.',
                  style: TextStyle(
                    fontSize: 12.5,
                    color: Colors.white.withValues(alpha: 0.84),
                    height: 1.35,
                  ),
                ),

                const SizedBox(height: 12),

                // Khung Ca trực hôm nay + Nút chấm công
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.24),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                  ),
                  child: activeShiftToday != null
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Ca hôm nay: ${activeShiftToday['shiftName'] ?? 'Ca trực'}',
                                        style: const TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        'Khung giờ: ${activeShiftToday['startTime']} – ${activeShiftToday['endTime']}',
                                        style: const TextStyle(
                                          fontSize: 12,
                                          color: Color(0xFFA7F3D0),
                                          fontFeatures: [FontFeature.tabularFigures()],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.15),
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    _shiftStatusLabel(
                                        (activeShiftToday['status'] ?? '').toString()),
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w600,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            if ((activeShiftToday['note'] ?? '').toString().isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Text(
                                'Ghi chú quản lý: ${activeShiftToday['note']}',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: Colors.white70,
                                ),
                              ),
                            ],
                            if (activeShiftToday['status'] == 'SCHEDULED') ...[
                              const SizedBox(height: 10),
                              SizedBox(
                                width: double.infinity,
                                height: 38,
                                child: FilledButton.icon(
                                  onPressed: _busyKey == 'shift-${activeShiftToday['id']}'
                                      ? null
                                      : () => _updateSelfShiftStatus(
                                            activeShiftToday['id'].toString(),
                                            'CHECKED_IN',
                                          ),
                                  icon: const Icon(Icons.login_rounded, size: 16),
                                  label: const Text(
                                    'Bắt đầu vào ca ngay',
                                    style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                                  ),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: const Color(0xFF34D399),
                                    foregroundColor: const Color(0xFF0A241B),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(9),
                                    ),
                                  ),
                                ),
                              ),
                            ] else if (activeShiftToday['status'] == 'CHECKED_IN') ...[
                              const SizedBox(height: 10),
                              SizedBox(
                                width: double.infinity,
                                height: 38,
                                child: OutlinedButton.icon(
                                  onPressed: _busyKey == 'shift-${activeShiftToday['id']}'
                                      ? null
                                      : () => _updateSelfShiftStatus(
                                            activeShiftToday['id'].toString(),
                                            'COMPLETED',
                                          ),
                                  icon: const Icon(Icons.check_circle_outline_rounded,
                                      size: 16, color: Color(0xFF6EE7B7)),
                                  label: const Text(
                                    'Chấm công Kết ca',
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w700,
                                      color: Colors.white,
                                    ),
                                  ),
                                  style: OutlinedButton.styleFrom(
                                    side: BorderSide(
                                        color: Colors.white.withValues(alpha: 0.3)),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(9),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ],
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Hôm nay bạn không có ca làm việc',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: Colors.white,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              nextShift != null
                                  ? 'Ca gần nhất: ${_formatViDate(nextShift['workDate'].toString())} • ${nextShift['shiftName']} (${nextShift['startTime']}–${nextShift['endTime']})'
                                  : 'Chưa có lịch ca mới trong tuần tới.',
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: Color(0xFFFDE68A),
                              ),
                            ),
                          ],
                        ),
                ),

                const SizedBox(height: 12),

                // 4 chỉ số nhịp độ sàn
                Row(
                  children: [
                    _miniStat(
                      'Có khách',
                      '${activeTables.length}/${operationalTables.length}',
                      onTap: () => setState(() => _tabIdx = 1),
                    ),
                    const SizedBox(width: 6),
                    _miniStat(
                      'Chờ bưng',
                      '$totalReadyDishes món',
                      highlight: totalReadyDishes > 0,
                      onTap: () => setState(() => _queueFilter = 'READY'),
                    ),
                    const SizedBox(width: 6),
                    _miniStat(
                      'Khách gọi',
                      '${_requests.length + pendingConfirm.length}',
                      urgent: (_requests.length + pendingConfirm.length) > 0,
                      onTap: () => setState(() => _queueFilter = 'REQUESTS'),
                    ),
                    const SizedBox(width: 6),
                    _miniStat(
                      'Thu tiền',
                      '${waitingPayTables.length} bàn',
                      onTap: () => setState(() => _queueFilter = 'PAYMENT'),
                    ),
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 2. DẢI LỊCH LÀM VIỆC 7 NGÀY TRONG TUẦN (T2 -> CN)
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Lịch làm việc trong tuần',
                        style: TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: () => setState(() => _weekOffset--),
                      icon: const Icon(Icons.chevron_left_rounded, size: 20),
                    ),
                    GestureDetector(
                      onTap: () => setState(() {
                        _weekOffset = 0;
                        _pickedYmd = todayStr;
                      }),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.cream,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Text(
                          'Hôm nay',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: () => setState(() => _weekOffset++),
                      icon: const Icon(Icons.chevron_right_rounded, size: 20),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: weekDays.map((d) {
                    final ymd = d['ymd'] as String;
                    final shifts = d['shifts'] as List;
                    final workShift = shifts.cast<Map?>().firstWhere(
                          (s) => s?['status'] != 'OFF',
                          orElse: () => null,
                        );
                    final hasWork = workShift != null;
                    final isToday = d['isToday'] == true;
                    final selected = _pickedYmd == ymd;

                    return Expanded(
                      child: GestureDetector(
                        onTap: () => setState(() => _pickedYmd = ymd),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2),
                          decoration: BoxDecoration(
                            color: selected
                                ? FoodBeerColors.espresso
                                : isToday
                                    ? const Color(0xFFFFF5EE)
                                    : hasWork
                                        ? const Color(0xFFECFDF5)
                                        : FoodBeerColors.cream,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: selected
                                  ? FoodBeerColors.espresso
                                  : isToday
                                      ? FoodBeerColors.terracotta
                                      : hasWork
                                          ? const Color(0xFFA7F3D0)
                                          : FoodBeerColors.borderSoft,
                            ),
                          ),
                          child: Column(
                            children: [
                              Text(
                                d['dayName'].toString(),
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w600,
                                  color: selected ? Colors.white70 : FoodBeerColors.muted,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${d['dayNum']}',
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: selected ? Colors.white : FoodBeerColors.espresso,
                                  fontFeatures: const [FontFeature.tabularFigures()],
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                hasWork
                                    ? (workShift['startTime'] ?? 'Ca').toString()
                                    : 'Nghỉ',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w700,
                                  color: selected
                                      ? (hasWork ? const Color(0xFFFCD34D) : Colors.white54)
                                      : (hasWork
                                          ? FoodBeerColors.emerald
                                          : FoodBeerColors.subtle),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(11),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.cream,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              _formatViDate(_pickedYmd),
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                          ),
                          GestureDetector(
                            onTap: () => setState(() => _tabIdx = 3),
                            child: const Text(
                              'Xem tất cả →',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.terracotta,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 5),
                      if (pickedShifts.isEmpty)
                        const Text(
                          'Ngày này bạn không có ca trực được phân công.',
                          style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                        )
                      else
                        ...pickedShifts.map((raw) {
                          final s = raw as Map<String, dynamic>;
                          return Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${s['shiftName']}${(s['note'] ?? '').toString().isNotEmpty ? ' • ${s['note']}' : ''}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      color: FoodBeerColors.espresso,
                                    ),
                                  ),
                                ),
                                Text(
                                  '${s['startTime']} – ${s['endTime']}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: FoodBeerColors.terracotta,
                                    fontFeatures: [FontFeature.tabularFigures()],
                                  ),
                                ),
                              ],
                            ),
                          );
                        }),
                    ],
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 3. HÀNG ĐỢI VIỆC CẦN XỬ LÝ NGAY TẠI SÀN (4 TẦNG ƯU TIÊN)
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Việc cần làm ngay tại sàn',
                  style: TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w700,
                    color: FoodBeerColors.espresso,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: totalUrgent > 0
                      ? FoodBeerColors.terracottaSoft
                      : const Color(0xFFECFDF5),
                  borderRadius: BorderRadius.circular(7),
                ),
                child: Text(
                  totalUrgent > 0 ? '$totalUrgent việc' : 'Sàn gọn',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: totalUrgent > 0
                        ? FoodBeerColors.terracotta
                        : FoodBeerColors.emerald,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),

          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _queueChip('ALL', 'Tất cả', totalUrgent),
                _queueChip('REQUESTS', 'Khách gọi', _requests.length),
                _queueChip('READY', 'Bưng món', readyGroups.length),
                _queueChip('CONFIRM', 'Duyệt món', pendingConfirm.length),
                _queueChip('PAYMENT', 'Thu tiền', waitingPayTables.length),
              ],
            ),
          ),
          const SizedBox(height: 10),

          if (queueEmpty)
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: Column(
                children: [
                  const Icon(
                    Icons.check_circle_outline_rounded,
                    size: 32,
                    color: FoodBeerColors.emerald,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Không có việc gấp nào đang chờ',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Khi khách gọi từ mã QR, bếp ra món mới hoặc có bàn cần thu tiền, hệ thống sẽ báo ngay tại đây.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12, color: FoodBeerColors.muted, height: 1.4),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      FilledButton.icon(
                        onPressed: () => setState(() => _tabIdx = 1),
                        icon: const Icon(Icons.grid_view_rounded, size: 16),
                        label: const Text('Sơ đồ bàn'),
                        style: FilledButton.styleFrom(
                          backgroundColor: FoodBeerColors.espresso,
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(9)),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: () => setState(() => _tabIdx = 2),
                        icon: const Icon(Icons.restaurant_menu_rounded, size: 16),
                        label: const Text('Thực đơn'),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: FoodBeerColors.espresso,
                          side: const BorderSide(color: FoodBeerColors.border),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(9)),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            )
          else ...[
            // Mức 1: Khách gọi phục vụ
            if (showReq)
              ..._requests.map((r) => _actionCard(
                    accent: FoodBeerColors.rose,
                    bg: const Color(0xFFFFF1F2),
                    icon: Icons.notifications_active_rounded,
                    tag: 'KHÁCH GỌI',
                    title: '${r['table']?['name'] ?? 'Bàn'} • ${r['type']}',
                    subtitle: (r['note'] ?? '').toString().isNotEmpty
                        ? r['note'].toString()
                        : 'Khách yêu cầu hỗ trợ trực tiếp tại bàn',
                    actionLabel: 'Đã xong',
                    busy: _busyKey == 'req-${r['id']}',
                    onAction: () => _markRequestDone(r['id'].toString()),
                  )),

            // Mức 2: Món Bếp vừa ra -> Bưng ngay!
            if (showReady)
              ...readyGroups.map((g) {
                final tbl = g['table'] as Map<String, dynamic>;
                final items = g['items'] as List<Map<String, dynamic>>;
                final ids = items.map((e) => e['id'].toString()).toList();
                return _actionCard(
                  accent: const Color(0xFFD97706),
                  bg: const Color(0xFFFFFBEB),
                  icon: Icons.room_service_rounded,
                  tag: 'BƯNG MÓN NGAY',
                  title: '${tbl['name']} (${tbl['zone']})',
                  subtitle: items
                      .map((it) => '${it['qty']}x ${it['itemNameSnapshot']}')
                      .join(' • '),
                  actionLabel: 'Đã bưng (${items.length})',
                  busy: _busyKey == 'serve-${ids.first}',
                  onAction: () => _serveItems(ids, tbl['name'].toString()),
                );
              }),

            // Mức 3: Món giá cao chờ xác nhận thả bếp
            if (showConfirm)
              ...pendingConfirm.map((e) {
                final item = e['item'] as Map<String, dynamic>;
                return _actionCard(
                  accent: FoodBeerColors.terracotta,
                  bg: const Color(0xFFFFF5EE),
                  icon: Icons.verified_user_rounded,
                  tag: 'XÁC NHẬN MÓN',
                  title: '${e['tableName']} • ${item['qty']}x ${item['itemNameSnapshot']}',
                  subtitle: 'Đơn giá ${formatVnd(item['unitPriceSnapshot'] as num)}',
                  actionLabel: 'Duyệt bếp',
                  busy: _busyKey == 'hv-${item['id']}',
                  onAction: () => _confirmHighValue(item['id'].toString()),
                );
              }),

            // Mức 4: Bàn chờ thanh toán
            if (showPay)
              ...waitingPayTables.map((raw) {
                final t = raw as Map<String, dynamic>;
                final due =
                    (t['activeOrder']?['remainingDue'] ?? t['activeOrder']?['total'] ?? 0) as num;
                return _actionCard(
                  accent: FoodBeerColors.emerald,
                  bg: const Color(0xFFECFDF5),
                  icon: Icons.payments_rounded,
                  tag: 'CHỜ THU TIỀN',
                  title: '${t['name']} • ${t['zone']}',
                  subtitle: 'Cần thanh toán: ${formatVnd(due)}',
                  actionLabel: 'Thu tiền',
                  busy: false,
                  onAction: () => _openTableDetail(t),
                );
              }),
          ],

          const SizedBox(height: 16),

          // 4. DANH SÁCH BÀN ĐANG CÓ KHÁCH
          Row(
            children: [
              Expanded(
                child: Text(
                  'Bàn đang có khách (${activeTables.length})',
                  style: const TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w700,
                    color: FoodBeerColors.espresso,
                  ),
                ),
              ),
              GestureDetector(
                onTap: () => setState(() => _tabIdx = 1),
                child: const Text(
                  'Mở sơ đồ →',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: FoodBeerColors.terracotta,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),

          if (activeTables.isEmpty)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Hiện chưa có bàn nào đang ngồi. Chuyển sang tab Sơ đồ bàn để mở bàn mới khi khách đến.',
                style: TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
              ),
            )
          else
            ...activeTables.map((raw) {
              final t = raw as Map<String, dynamic>;
              final ready = (t['readyCount'] ?? 0) as num;
              final isPay = t['status'] == 'WAITING_PAYMENT';
              final due =
                  (t['activeOrder']?['remainingDue'] ?? t['activeOrder']?['total'] ?? 0) as num;
              return GestureDetector(
                onTap: () => _openTableDetail(t),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isPay
                          ? FoodBeerColors.terracotta.withValues(alpha: 0.5)
                          : ready > 0
                              ? const Color(0xFFF59E0B)
                              : FoodBeerColors.border,
                    ),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Text(
                                  (t['name'] ?? '').toString(),
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                    color: FoodBeerColors.espresso,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  '• ${t['zone'] ?? ''}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: FoodBeerColors.muted,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 3),
                            Text(
                              ready > 0
                                  ? 'Bếp đã xong $ready món — bấm để bưng'
                                  : isPay
                                      ? 'Khách đang chờ thanh toán'
                                      : 'Đang phục vụ tại bàn',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: ready > 0
                                    ? const Color(0xFFB45309)
                                    : isPay
                                        ? FoodBeerColors.terracotta
                                        : FoodBeerColors.emerald,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Text(
                        formatVnd(due),
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                          fontFeatures: [FontFeature.tabularFigures()],
                        ),
                      ),
                      const SizedBox(width: 4),
                      const Icon(Icons.chevron_right_rounded,
                          size: 18, color: FoodBeerColors.subtle),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _miniStat(
    String label,
    String value, {
    bool highlight = false,
    bool urgent = false,
    required VoidCallback onTap,
  }) {
    final bg = urgent
        ? FoodBeerColors.rose.withValues(alpha: 0.28)
        : highlight
            ? const Color(0xFFF59E0B).withValues(alpha: 0.28)
            : Colors.white.withValues(alpha: 0.12);
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 8),
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w800,
                  color: highlight ? const Color(0xFFFDE68A) : Colors.white,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              const SizedBox(height: 1),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 10, color: Colors.white70),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _queueChip(String id, String label, int count) {
    final active = _queueFilter == id;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: GestureDetector(
        onTap: () => setState(() => _queueFilter = id),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
          decoration: BoxDecoration(
            color: active ? FoodBeerColors.espresso : Colors.white,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
              color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: active ? Colors.white : FoodBeerColors.espresso,
                ),
              ),
              if (count > 0) ...[
                const SizedBox(width: 5),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                  decoration: BoxDecoration(
                    color: active
                        ? Colors.white.withValues(alpha: 0.2)
                        : FoodBeerColors.terracottaSoft,
                    borderRadius: BorderRadius.circular(5),
                  ),
                  child: Text(
                    '$count',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      color: active ? Colors.white : FoodBeerColors.terracotta,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _actionCard({
    required Color accent,
    required Color bg,
    required IconData icon,
    required String tag,
    required String title,
    required String subtitle,
    required String actionLabel,
    required bool busy,
    required VoidCallback onAction,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: accent.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: accent,
              borderRadius: BorderRadius.circular(9),
            ),
            child: Icon(icon, color: Colors.white, size: 18),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tag,
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.4,
                    color: accent,
                  ),
                ),
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  subtitle,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(
            onPressed: busy ? null : onAction,
            style: FilledButton.styleFrom(
              backgroundColor: accent,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
              minimumSize: const Size(0, 34),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
            child: Text(
              busy ? '...' : actionLabel,
              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFloorTab() {
    final existingZones = _tables
        .map((t) => (t['zone'] ?? 'Khu chung').toString())
        .toSet()
        .toList();
    return CompactFloorOverview(
      api: widget.api,
      tables: _tables,
      zones: const [],
      menu: _menu,
      existingZones: existingZones,
      canManageTables: false,
      onRefresh: () => _refresh(),
      onOpenTable: _openTableDetail,
      onSnack: _snack,
    );
  }

  Widget _buildMyShiftTab() {
    final todayStr = todayIsoDate();
    final sorted = List<Map<String, dynamic>>.from(
      _mySchedules.map((e) => Map<String, dynamic>.from(e as Map)),
    )..sort((a, b) {
        final da = (a['workDate'] ?? '').toString();
        final db = (b['workDate'] ?? '').toString();
        final aToday = da == todayStr ? 0 : (da.compareTo(todayStr) > 0 ? 1 : 2);
        final bToday = db == todayStr ? 0 : (db.compareTo(todayStr) > 0 ? 1 : 2);
        if (aToday != bToday) return aToday.compareTo(bToday);
        return da.compareTo(db);
      });

    return RefreshIndicator(
      color: FoodBeerColors.terracotta,
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          const Text(
            'Lịch làm việc của tôi',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 3),
          const Text(
            'Đồng bộ trực tiếp với bảng xếp ca của Quản lý. Chạm Vào ca hoặc Kết ca khi bắt đầu và kết thúc ca trực.',
            style: TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
          ),
          const SizedBox(height: 12),
          if (sorted.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Chưa có lịch ca làm việc nào được phân công.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13),
              ),
            )
          else
            ...sorted.map((s) {
              final id = (s['id'] ?? '').toString();
              final workDate = (s['workDate'] ?? '').toString();
              final isToday = workDate == todayStr;
              final status = (s['status'] ?? 'SCHEDULED').toString();
              final busy = _busyKey == 'shift-$id';
              final isCheckedIn = status == 'CHECKED_IN';
              final isCompleted = status == 'COMPLETED';

              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isToday ? const Color(0xFFFFF8F3) : Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: isToday
                        ? FoodBeerColors.terracotta.withValues(alpha: 0.55)
                        : FoodBeerColors.border,
                    width: isToday ? 1.3 : 1,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  if (isToday) ...[
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 7, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: FoodBeerColors.terracotta,
                                        borderRadius: BorderRadius.circular(5),
                                      ),
                                      child: const Text(
                                        'HÔM NAY',
                                        style: TextStyle(
                                          fontSize: 9.5,
                                          fontWeight: FontWeight.w800,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                  ],
                                  Flexible(
                                    child: Text(
                                      '${s['shiftName']} • ${_formatViDate(workDate)}',
                                      style: const TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w700,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${s['startTime']} – ${s['endTime']}${(s['note'] ?? '').toString().isNotEmpty ? ' • ${s['note']}' : ''}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: FoodBeerColors.terracotta,
                                  fontFeatures: [FontFeature.tabularFigures()],
                                ),
                              ),
                            ],
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: isCheckedIn
                                ? const Color(0xFFECFDF5)
                                : isCompleted
                                    ? const Color(0xFFF0F9FF)
                                    : FoodBeerColors.cream,
                            borderRadius: BorderRadius.circular(7),
                          ),
                          child: Text(
                            _shiftStatusLabel(status),
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                              color: isCheckedIn
                                  ? FoodBeerColors.emerald
                                  : isCompleted
                                      ? const Color(0xFF0369A1)
                                      : FoodBeerColors.muted,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (isToday && status == 'SCHEDULED') ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        height: 40,
                        child: FilledButton.icon(
                          onPressed:
                              busy ? null : () => _updateSelfShiftStatus(id, 'CHECKED_IN'),
                          icon: const Icon(Icons.login_rounded, size: 16),
                          label: const Text('Bắt đầu vào ca'),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.emerald,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10)),
                          ),
                        ),
                      ),
                    ] else if (isCheckedIn) ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        height: 40,
                        child: FilledButton.icon(
                          onPressed:
                              busy ? null : () => _updateSelfShiftStatus(id, 'COMPLETED'),
                          icon: const Icon(Icons.logout_rounded, size: 16),
                          label: const Text('Kết thúc ca làm việc'),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.espresso,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10)),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }
}
