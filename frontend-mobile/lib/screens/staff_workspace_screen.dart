import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/local_notification_service.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/manager_reservations_view.dart';
import '../widgets/menu_image_lightbox.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/web_chrome.dart';
import 'notifications_screen.dart';
import 'profile_screen.dart';
import 'table_detail_screen.dart';
import 'zone_tables_screen.dart';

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
  // null = Dashboard Hub; 'floor' | 'reservations' | 'alerts' | 'menu' | 'shifts'
  String? _activeModule;
  List<dynamic> _tables = [];
  List<dynamic> _menu = [];
  List<dynamic> _requests = [];
  List<dynamic> _reservations = [];
  List<dynamic> _mySchedules = [];
  List<dynamic> _serverNotifications = [];
  bool _loading = true;
  String? _busyScheduleId;
  String _menuSearch = '';
  String _menuCategory = 'ALL';
  Timer? _poller;
  Timer? _rtDebounce;
  StreamSubscription<RealtimeEvent>? _rtSub;

  @override
  void initState() {
    super.initState();
    _refresh();
    _rtSub = RealtimeSocketService.instance.stream.listen(_onRealtimeEvent);
    _poller = Timer.periodic(const Duration(seconds: 30), (_) => _refresh(silent: true));
  }

  void _onRealtimeEvent(RealtimeEvent ev) {
    if (!mounted) return;
    if (ev.event == 'reservations:updated' && ev.payload is Map) {
      final action = (ev.payload['action'] ?? '').toString();
      final r = ev.payload['reservation'];
      if (r is Map && action == 'created') {
        final msg =
            '${r['code']} • ${r['guestName']} (${r['guestCount']} khách • ${r['zone']})';
        _snack('🔔 Đặt bàn mới: $msg');
        LocalNotificationService.instance.showSystemBanner(
          id: ('stf-res-${r['code']}').hashCode & 0x7fffffff,
          title: 'Đặt bàn mới',
          body: msg,
        );
      }
    } else if (ev.event == 'requests:updated' && ev.payload is Map) {
      if (ev.payload['status'] == 'PENDING') {
        final tbl = (ev.payload['table']?['name'] ?? 'Bàn').toString();
        final type = (ev.payload['type'] ?? '').toString();
        _snack('🔔 $tbl vừa gọi: $type');
      }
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
      List<dynamic> resList = _reservations;
      List<dynamic> serverNotifs = _serverNotifications;
      try {
        resList = await widget.api.get('/reservations') as List<dynamic>;
      } catch (_) {}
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
          _reservations = resList;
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
      _snack('Đã xác nhận món giá cao & chuyển xuống Bếp!');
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

  Future<void> _updateSelfShiftStatus(String scheduleId, String nextStatus) async {
    setState(() => _busyScheduleId = scheduleId);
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
      if (mounted) setState(() => _busyScheduleId = null);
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

    final bottomNav = WebBottomNavBar(
      currentIndex: _activeModule == 'floor'
          ? 1
          : _activeModule == 'reservations'
              ? 2
              : _activeModule == 'alerts'
                  ? 3
                  : 0,
      onTap: (idx) {
        if (idx == 4) {
          _openProfile();
          return;
        }
        setState(() {
          if (idx == 0) {
            _activeModule = null;
          } else if (idx == 1) {
            _activeModule = 'floor';
          } else if (idx == 2) {
            _activeModule = 'reservations';
          } else if (idx == 3) {
            _activeModule = 'alerts';
          }
        });
      },
      items: [
        const WebNavItem(
          icon: Icons.dashboard_outlined,
          activeIcon: Icons.dashboard_rounded,
          label: 'Tổng quan',
        ),
        const WebNavItem(
          icon: Icons.grid_view_outlined,
          activeIcon: Icons.grid_view_rounded,
          label: 'Bàn',
        ),
        WebNavItem(
          icon: Icons.calendar_today_outlined,
          activeIcon: Icons.calendar_month_rounded,
          label: 'Đặt bàn',
          badge: activeResCount,
        ),
        WebNavItem(
          icon: Icons.notifications_none_rounded,
          activeIcon: Icons.notifications_active_rounded,
          label: 'Xác nhận',
          badge: alertCount,
        ),
        const WebNavItem(
          icon: Icons.person_outline_rounded,
          activeIcon: Icons.person_rounded,
          label: 'Hồ sơ',
        ),
      ],
    );

    if (_activeModule != null) {
      final titles = <String, List<String>>{
        'floor': ['Sơ đồ Bàn phục vụ', 'Mở bàn, Order hộ, Tạm tính & Thu tiền'],
        'reservations': ['Lịch đón khách đặt bàn', 'Check-in khách đến & xem món đặt trước'],
        'alerts': ['Xác nhận & Gọi hỗ trợ', 'Duyệt món giá cao & yêu cầu từ bàn'],
        'menu': ['Thực đơn quán', 'Tra cứu giá bán & tình trạng món hiện tại (chỉ xem)'],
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
                      isManager: false,
                      reservations: _reservations,
                      tables: _tables,
                      onRefresh: () => _refresh(),
                      onSnack: _snack,
                    )
                  : _activeModule == 'alerts'
                      ? _buildAlertsTab(pendingConfirm)
                      : _activeModule == 'menu'
                          ? _buildReadOnlyMenuTab()
                          : _buildMyShiftTab(),
          bottomNavigationBar: bottomNav,
        ),
      );
    }

    // MÀN HÌNH CHÍNH: STAFF BRIEFING DASHBOARD + CA TRỰC + ĐẦU VIỆC TẠI SÀN
    final activeTables = _tables.where((t) => t['status'] != 'DISABLED').toList();
    final occupied = activeTables
        .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;
    final waitingPayTables =
        activeTables.where((t) => t['status'] == 'WAITING_PAYMENT').toList();

    final todayStr = todayIsoDate();
    final todayShifts = _mySchedules
        .where((s) => (s['workDate'] ?? '').toString() == todayStr)
        .toList();
    final upcomingShifts = _mySchedules
        .where((s) => (s['workDate'] ?? '').toString().compareTo(todayStr) > 0)
        .toList()
      ..sort((a, b) =>
          (a['workDate'] ?? '').toString().compareTo((b['workDate'] ?? '').toString()));

    final upcomingRes = _reservations
        .where((r) => r['status'] == 'PENDING_DEPOSIT' || r['status'] == 'CONFIRMED')
        .toList()
      ..sort((a, b) =>
          (a['reservedAt'] ?? '').toString().compareTo((b['reservedAt'] ?? '').toString()));

    // Thông báo realtime cho Staff (gồm thông báo phân ca từ server + cảnh báo sàn)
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
          icon: isDeleted
              ? Icons.event_busy_rounded
              : Icons.calendar_month_rounded,
          accentColor:
              isDeleted ? FoodBeerColors.rose : FoodBeerColors.terracotta,
          actionLabel: 'Xem lịch ca',
          onTap: () => setState(() => _activeModule = 'shifts'),
        );
      }),
      ..._requests.map((r) => AppNotificationItem(
            id: 'staff-req-${r['id']}',
            title: '${r['table']?['name'] ?? 'Bàn'} đang gọi bạn!',
            message: 'Khách yêu cầu: ${r['type'] ?? 'Hỗ trợ tại bàn'}',
            category: 'urgent',
            timeLabel: 'Ngay lúc này',
            icon: Icons.ring_volume_rounded,
            accentColor: FoodBeerColors.rose,
            actionLabel: 'Xử lý ngay',
            onTap: () => setState(() => _activeModule = 'alerts'),
          )),
      ...pendingConfirm.map((e) => AppNotificationItem(
            id: 'staff-hv-${e['item']['id']}',
            title: 'Xác nhận 1 chạm món giá cao',
            message:
                '${e['tableName']}: ${e['item']['qty']}x ${e['item']['itemNameSnapshot']}',
            category: 'urgent',
            timeLabel: 'Chờ thả bếp',
            icon: Icons.verified_rounded,
            accentColor: FoodBeerColors.terracotta,
            actionLabel: 'Xác nhận',
            onTap: () => setState(() => _activeModule = 'alerts'),
          )),
      ...waitingPayTables.map((t) => AppNotificationItem(
            id: 'staff-pay-${t['id']}',
            title: '${t['name']} đang chờ thanh toán',
            message:
                'Tạm tính: ${formatVnd((t['activeOrder']?['total'] ?? 0) as num)} • Khu ${t['zone']}',
            category: 'urgent',
            timeLabel: 'Thu tiền',
            icon: Icons.payments_rounded,
            accentColor: FoodBeerColors.amber,
            actionLabel: 'Mở bàn',
            onTap: () => _openTableDetail(t as Map<String, dynamic>),
          )),
      ...upcomingRes.take(3).map((r) => AppNotificationItem(
            id: 'staff-res-${r['id']}',
            title: 'Đón khách đặt bàn: ${r['guestName']}',
            message:
                '${r['guestCount']} khách • Khu ${r['zone']} • ${r['type'] == 'PRE_ORDER' ? 'Có đặt món trước' : 'Bàn thường'}',
            category: 'booking',
            timeLabel: 'Sắp đến',
            icon: Icons.event_available_rounded,
            accentColor: FoodBeerColors.emerald,
            actionLabel: 'Xem lịch',
            onTap: () => setState(() => _activeModule = 'reservations'),
          )),
      ...todayShifts.map((s) => AppNotificationItem(
            id: 'staff-shift-${s['id']}',
            title: 'Ca trực hôm nay: ${s['shiftName'] ?? 'Ca làm việc'}',
            message: 'Khung giờ ${s['startTime']} – ${s['endTime']}',
            category: 'schedule',
            timeLabel: 'Hôm nay',
            icon: Icons.schedule_rounded,
            accentColor: FoodBeerColors.espresso,
            actionLabel: 'Xem lịch ca',
            onTap: () => setState(() => _activeModule = 'shifts'),
          )),
    ];

    final unreadBellCount =
        notifications.where((n) => !n.initiallyRead).length;

    void openNotifications() {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => NotificationsScreen(
            roleLabel: 'STAFF',
            items: notifications,
            onMarkRead: (id) async {
              if (id.startsWith('srv-')) {
                try {
                  await widget.api
                      .patch('/notifications/${id.substring(4)}/read', {});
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
        roleEyebrow: 'STAFF',
        subtitle: fullName,
        notificationCount: unreadBellCount,
        onNotificationTap: openNotifications,
        onRefresh: _refresh,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
                children: [
                  // 1. Hero Briefing Phục vụ
                  RoleBriefingHero(
                    badgeText: 'PHỤC VỤ TẠI SÀN',
                    title: '${vietnameseGreeting()}, $fullName!',
                    subtitle: alertCount > 0
                        ? 'Có $alertCount yêu cầu từ bàn cần xác nhận ngay • ${waitingPayTables.length} bàn chờ thanh toán.'
                        : 'Sàn đang hoạt động ổn định • Chúc bạn có một ca làm việc thật nhiều năng lượng!',
                    gradientColors: const [Color(0xFF12372A), Color(0xFF1F5B45)],
                    badgeAccent: const Color(0xFF6EE7B7),
                    metrics: [
                      HubMetricItem(
                        label: 'Bàn có khách',
                        value: '$occupied/${activeTables.length}',
                      ),
                      HubMetricItem(
                        label: 'Cần xác nhận',
                        value: '$alertCount mục',
                      ),
                      HubMetricItem(
                        label: 'Đặt bàn',
                        value: '${upcomingRes.length} lịch',
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),

                  // 2. Ca làm việc hôm nay & Sắp tới của nhân viên
                  RoleSectionHeader(
                    title: 'Lịch ca của bạn',
                    badge: todayShifts.isNotEmpty ? 'Có ca hôm nay' : 'Lịch trực',
                    actionLabel: 'Xem tất cả',
                    onAction: () => setState(() => _activeModule = 'shifts'),
                  ),
                  const SizedBox(height: 10),
                  if (todayShifts.isNotEmpty)
                    ...todayShifts.map((s) => Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: RoleTaskTile(
                            icon: Icons.access_time_filled_rounded,
                            accentColor: FoodBeerColors.emerald,
                            title: 'Hôm nay: ${s['shiftName'] ?? 'Ca làm việc'}',
                            subtitle:
                                'Giờ trực: ${s['startTime']} – ${s['endTime']}${(s['note'] ?? '').toString().isNotEmpty ? ' • ${s['note']}' : ''}',
                            trailingTag: 'Đang trực',
                            onTap: () => setState(() => _activeModule = 'shifts'),
                          ),
                        ))
                  else if (upcomingShifts.isNotEmpty)
                    RoleTaskTile(
                      icon: Icons.calendar_month_rounded,
                      accentColor: FoodBeerColors.espresso,
                      title: 'Ca sắp tới: ${upcomingShifts.first['shiftName']}',
                      subtitle:
                          'Ngày ${upcomingShifts.first['workDate']} • ${upcomingShifts.first['startTime']} – ${upcomingShifts.first['endTime']}',
                      trailingTag: 'Sắp tới',
                      onTap: () => setState(() => _activeModule = 'shifts'),
                    )
                  else
                    RoleTaskTile(
                      icon: Icons.event_busy_rounded,
                      accentColor: FoodBeerColors.amber,
                      title: 'Chưa có lịch ca được phân hôm nay',
                      subtitle: 'Liên hệ Quản lý ca nếu bạn cần cập nhật lịch làm việc.',
                      onTap: () => setState(() => _activeModule = 'shifts'),
                    ),

                  const SizedBox(height: 16),

                  // 3. Việc cần làm ngay tại sàn
                  RoleSectionHeader(
                    title: 'Cần xử lý ngay tại sàn',
                    badge: (alertCount + waitingPayTables.length) > 0
                        ? '${alertCount + waitingPayTables.length} việc'
                        : 'Sạch việc',
                  ),
                  const SizedBox(height: 10),
                  if (_requests.isNotEmpty) ...[
                    RoleTaskTile(
                      icon: Icons.notifications_active_rounded,
                      accentColor: FoodBeerColors.rose,
                      title: '${_requests.length} bàn đang gọi hỗ trợ',
                      subtitle: _requests
                          .take(3)
                          .map((r) => '${r['table']?['name'] ?? 'Bàn'}: ${r['type']}')
                          .join(' • '),
                      trailingTag: 'Phục vụ',
                      onTap: () => setState(() => _activeModule = 'alerts'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (pendingConfirm.isNotEmpty) ...[
                    RoleTaskTile(
                      icon: Icons.verified_user_rounded,
                      accentColor: FoodBeerColors.terracotta,
                      title: '${pendingConfirm.length} món giá cao chờ xác nhận bếp',
                      subtitle: pendingConfirm
                          .take(2)
                          .map((e) =>
                              '${e['tableName']}: ${e['item']['qty']}x ${e['item']['itemNameSnapshot']}')
                          .join(' • '),
                      trailingTag: '1 chạm',
                      onTap: () => setState(() => _activeModule = 'alerts'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (waitingPayTables.isNotEmpty) ...[
                    RoleTaskTile(
                      icon: Icons.payments_rounded,
                      accentColor: FoodBeerColors.amber,
                      title: '${waitingPayTables.length} bàn đang chờ thu tiền',
                      subtitle: waitingPayTables
                          .map((t) =>
                              '${t['name']} (${formatVnd((t['activeOrder']?['total'] ?? 0) as num)})')
                          .join(' • '),
                      trailingTag: 'Mở bàn',
                      onTap: () => _openTableDetail(
                          waitingPayTables.first as Map<String, dynamic>),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (_requests.isEmpty &&
                      pendingConfirm.isEmpty &&
                      waitingPayTables.isEmpty)
                    RoleTaskTile(
                      icon: Icons.thumb_up_alt_rounded,
                      accentColor: FoodBeerColors.emerald,
                      title: 'Không có yêu cầu gấp nào đang chờ',
                      subtitle: 'Mở Sơ đồ bàn để theo dõi khách đang ăn hoặc mở bàn mới.',
                      onTap: () => setState(() => _activeModule = 'floor'),
                    ),

                  const SizedBox(height: 16),

                  // 4. Khách đặt bàn sắp đến
                  RoleSectionHeader(
                    title: 'Khách đặt bàn sắp tới',
                    badge: '${upcomingRes.length}',
                    actionLabel: 'Xem hết',
                    onAction: () => setState(() => _activeModule = 'reservations'),
                  ),
                  const SizedBox(height: 10),
                  if (upcomingRes.isEmpty)
                    RoleTaskTile(
                      icon: Icons.event_available_rounded,
                      accentColor: FoodBeerColors.subtle,
                      title: 'Chưa có lịch hẹn đón khách mới',
                      subtitle: 'Lịch đặt bàn của khách sẽ hiển thị tự động tại đây.',
                      onTap: () => setState(() => _activeModule = 'reservations'),
                    )
                  else
                    ...upcomingRes.take(2).map((r) {
                      final isPre = r['type'] == 'PRE_ORDER';
                      final dt = DateTime.tryParse((r['reservedAt'] ?? '').toString())?.toLocal();
                      final timeStr = dt != null
                          ? '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}'
                          : '';
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: RoleTaskTile(
                          icon: Icons.event_seat_rounded,
                          accentColor:
                              isPre ? FoodBeerColors.terracotta : FoodBeerColors.emerald,
                          title: '${r['guestName']} • ${r['guestCount']} khách ($timeStr)',
                          subtitle:
                              'Chuẩn bị khu ${r['zone']} • ${isPre ? 'Có đặt món trước' : 'Bàn thường'}',
                          trailingTag: 'Đón khách',
                          onTap: () => setState(() => _activeModule = 'reservations'),
                        ),
                      );
                    }),

                  const SizedBox(height: 14),

                  RoleGroupedMenuCard(
                    groups: [
                      RoleMenuGroup(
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
                            title: 'Đón khách',
                            accentColor: FoodBeerColors.emerald,
                            iconBgColor: const Color(0xFFECFDF5),
                            badgeCount: activeResCount,
                            onTap: () =>
                                setState(() => _activeModule = 'reservations'),
                          ),
                          RoleModuleCard(
                            icon: Icons.restaurant_menu_rounded,
                            title: 'Thực đơn',
                            accentColor: FoodBeerColors.terracotta,
                            iconBgColor: FoodBeerColors.terracottaSoft,
                            onTap: () => setState(() => _activeModule = 'menu'),
                          ),
                          RoleModuleCard(
                            icon: Icons.calendar_month_rounded,
                            title: 'Lịch ca',
                            accentColor: FoodBeerColors.espresso,
                            iconBgColor: FoodBeerColors.cream,
                            onTap: () => setState(() => _activeModule = 'shifts'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
      bottomNavigationBar: bottomNav,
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

  Widget _buildReadOnlyMenuTab() {
    final categories = <String>{};
    for (final raw in _menu) {
      final cat = (raw['category'] ?? '').toString().trim();
      if (cat.isNotEmpty) categories.add(cat);
    }
    final sortedCats = categories.toList()..sort();

    final q = _menuSearch.trim().toLowerCase();
    final filtered = _menu.where((raw) {
      if (_menuCategory != 'ALL' && (raw['category'] ?? '').toString() != _menuCategory) {
        return false;
      }
      if (q.isNotEmpty) {
        final name = (raw['name'] ?? '').toString().toLowerCase();
        final cat = (raw['category'] ?? '').toString().toLowerCase();
        if (!name.contains(q) && !cat.contains(q)) return false;
      }
      return true;
    }).toList();

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          TextField(
            onChanged: (v) => setState(() => _menuSearch = v),
            decoration: const InputDecoration(
              hintText: 'Tìm nhanh tên món ăn, bia, danh mục...',
              prefixIcon: Icon(Icons.search_rounded, size: 20),
              contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            ),
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _menuCatChip('ALL', 'Tất cả (${_menu.length})'),
                ...sortedCats.map((c) => Padding(
                      padding: const EdgeInsets.only(left: 6),
                      child: _menuCatChip(c, c),
                    )),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Không tìm thấy món nào phù hợp.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
              ),
            )
          else
            Container(
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: Column(
                children: [
                  for (int i = 0; i < filtered.length; i++) ...[
                    if (i > 0)
                      const Divider(height: 1, color: FoodBeerColors.borderSoft),
                    Builder(
                      builder: (_) {
                        final m = filtered[i] as Map<String, dynamic>;
                        final avail = m['isAvailable'] != false;
                        final imgUrl =
                            ApiClient.resolveImageUrl(m['imageUrl']?.toString());
                        return Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 11),
                          child: Row(
                            children: [
                              GestureDetector(
                                onTap: () => showMenuImagePreview(context, m),
                                child: Stack(
                                  children: [
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(12),
                                      child: Container(
                                        width: 52,
                                        height: 52,
                                        color: FoodBeerColors.cream,
                                        child: imgUrl.isNotEmpty
                                            ? Image.network(
                                                imgUrl,
                                                fit: BoxFit.cover,
                                                errorBuilder: (_, __, ___) =>
                                                    const Icon(
                                                  Icons.restaurant_menu,
                                                  size: 20,
                                                  color: FoodBeerColors.subtle,
                                                ),
                                              )
                                            : const Icon(
                                                Icons.restaurant_menu,
                                                size: 20,
                                                color: FoodBeerColors.subtle,
                                              ),
                                      ),
                                    ),
                                    Positioned(
                                      right: 3,
                                      bottom: 3,
                                      child: Container(
                                        padding: const EdgeInsets.all(2),
                                        decoration: BoxDecoration(
                                          color: Colors.black
                                              .withValues(alpha: 0.52),
                                          borderRadius:
                                              BorderRadius.circular(5),
                                        ),
                                        child: const Icon(
                                          Icons.zoom_in_rounded,
                                          size: 11,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      (m['name'] ?? '').toString(),
                                      style: TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w800,
                                        color: avail
                                            ? FoodBeerColors.espresso
                                            : FoodBeerColors.muted,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${m['category'] ?? 'Món ăn'} • ${formatVnd((m['price'] ?? 0) as num)} / ${m['unit'] ?? 'Phần'}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        color: FoodBeerColors.terracotta,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 5),
                                decoration: BoxDecoration(
                                  color: avail
                                      ? const Color(0xFFECFDF5)
                                      : const Color(0xFFFFF1F2),
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: Text(
                                  avail ? 'Đang bán' : 'Tạm hết',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                    color: avail
                                        ? FoodBeerColors.emerald
                                        : FoodBeerColors.rose,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _menuCatChip(String key, String label) {
    final active = _menuCategory == key;
    return InkWell(
      borderRadius: BorderRadius.circular(99),
      onTap: () => setState(() => _menuCategory = key),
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

  String _shiftStatusLabel(String status) {
    switch (status) {
      case 'CHECKED_IN':
        return 'Đang trong ca';
      case 'COMPLETED':
        return 'Đã kết ca';
      case 'ABSENT':
        return 'Vắng mặt';
      default:
        return 'Đã xếp lịch';
    }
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
            'Đồng bộ trực tiếp với bảng xếp ca của Quản lý. Bạn có thể bấm Vào ca / Kết ca ngay khi trực.',
            style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
          ),
          const SizedBox(height: 14),
          if (sorted.isEmpty)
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
            ...sorted.map((s) {
              final id = (s['id'] ?? '').toString();
              final workDate = (s['workDate'] ?? '').toString();
              final isToday = workDate == todayStr;
              final status = (s['status'] ?? 'SCHEDULED').toString();
              final busy = _busyScheduleId == id;
              final isCheckedIn = status == 'CHECKED_IN';
              final isCompleted = status == 'COMPLETED';
              final isAbsent = status == 'ABSENT';

              final badgeBg = isCheckedIn
                  ? const Color(0xFFECFDF5)
                  : isCompleted
                      ? const Color(0xFFF0F9FF)
                      : isAbsent
                          ? const Color(0xFFFFF1F2)
                          : FoodBeerColors.cream;
              final badgeFg = isCheckedIn
                  ? FoodBeerColors.emerald
                  : isCompleted
                      ? const Color(0xFF0369A1)
                      : isAbsent
                          ? FoodBeerColors.rose
                          : FoodBeerColors.muted;

              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isToday ? const Color(0xFFFFF8F3) : Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: isToday
                        ? FoodBeerColors.terracotta.withValues(alpha: 0.5)
                        : FoodBeerColors.border,
                    width: isToday ? 1.4 : 1,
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
                                          horizontal: 8, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: FoodBeerColors.terracotta,
                                        borderRadius: BorderRadius.circular(99),
                                      ),
                                      child: const Text(
                                        'HÔM NAY',
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w800,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                  ],
                                  Flexible(
                                    child: Text(
                                      '${s['shiftName']} • $workDate',
                                      style: const TextStyle(
                                        fontSize: 14.5,
                                        fontWeight: FontWeight.w800,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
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
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: badgeBg,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            _shiftStatusLabel(status),
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: badgeFg,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (isToday && status == 'SCHEDULED') ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          onPressed: busy
                              ? null
                              : () => _updateSelfShiftStatus(id, 'CHECKED_IN'),
                          icon: const Icon(Icons.login_rounded, size: 17),
                          label: const Text('Vào ca làm việc'),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.emerald,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                    ] else if (isCheckedIn) ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          onPressed: busy
                              ? null
                              : () => _updateSelfShiftStatus(id, 'COMPLETED'),
                          icon: const Icon(Icons.logout_rounded, size: 17),
                          label: const Text('Kết ca làm việc'),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.espresso,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12)),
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
