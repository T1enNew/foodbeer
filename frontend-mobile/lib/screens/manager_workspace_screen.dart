import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/local_notification_service.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/daily_sales_report_view.dart';
import '../widgets/hr_roster_view.dart';
import '../widgets/manager_qr_print_view.dart';
import '../widgets/manager_reservations_view.dart';
import '../widgets/manager_staff_view.dart';
import '../widgets/menu_manage_view.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/table_widgets.dart';
import '../widgets/web_chrome.dart';
import '../widgets/zone_space_manager_sheet.dart';
import 'notifications_screen.dart';
import 'profile_screen.dart';
import 'table_detail_screen.dart';
import 'zone_tables_screen.dart';

/// Giao diện RIÊNG cho vai trò MANAGER (Quản lý ca) — đồng bộ 5 module như Web /manager:
/// - Tab 0: Sơ đồ bàn (Thêm / Sửa / Vô hiệu hóa / Đổi QR / Xóa bàn)
/// - Tab 1: Duyệt ngoại lệ & Xác nhận món giá cao / Gọi hỗ trợ
/// - Tab 2: Thực đơn & Báo hết món (Thêm/Sửa món — ẩn COGS & ẩn Xóa món của Admin)
/// - Tab 3: Nhân sự & Phân ca làm việc
/// - Tab 4: Cấu hình Undo Buffer & Lọc ngầm
class ManagerWorkspaceScreen extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic> user;
  final void Function(Map<String, dynamic> updatedUser) onUserUpdated;
  final VoidCallback onLogout;

  const ManagerWorkspaceScreen({
    super.key,
    required this.api,
    required this.user,
    required this.onUserUpdated,
    required this.onLogout,
  });

  @override
  State<ManagerWorkspaceScreen> createState() => _ManagerWorkspaceScreenState();
}

class _ManagerWorkspaceScreenState extends State<ManagerWorkspaceScreen> {
  // null = Dashboard Hub tổng quan; hoặc 'floor' | 'reservations' | 'approvals' | 'menu' | 'hr'
  String? _activeModule;
  List<dynamic> _tables = [];
  List<dynamic> _menu = [];
  List<dynamic> _requests = [];
  List<dynamic> _staffUsers = [];
  List<dynamic> _schedules = [];
  List<dynamic> _reservations = [];
  List<dynamic> _zones = [];
  Map<String, dynamic>? _dashboard;
  bool _loading = true;
  Timer? _poller;
  Timer? _rtDebounce;
  StreamSubscription<RealtimeEvent>? _rtSub;

  // Cấu hình vận hành (Tab 4)
  final _undoCtrl = TextEditingController(text: '20');
  final _thresholdCtrl = TextEditingController(text: '200.000');
  final _voidLimitCtrl = TextEditingController(text: '2');
  bool _savingConfig = false;
  bool _configLoaded = false;

  @override
  void initState() {
    super.initState();
    _refresh();
    _rtSub = RealtimeSocketService.instance.stream.listen(_onRealtimeEvent);
    // Fallback đồng bộ nền 30s nếu mạng gián đoạn
    _poller = Timer.periodic(
        const Duration(seconds: 30), (_) => _refresh(silent: true));
  }

  void _onRealtimeEvent(RealtimeEvent ev) {
    if (!mounted) return;
    if (ev.event == 'reservations:updated' && ev.payload is Map) {
      final action = (ev.payload['action'] ?? '').toString();
      final r = ev.payload['reservation'];
      if (r is Map) {
        final code = (r['code'] ?? '').toString();
        final guest = (r['guestName'] ?? '').toString();
        final count = r['guestCount'] ?? '';
        final zone = (r['zone'] ?? '').toString();
        if (action == 'created') {
          final msg = '$code • $guest ($count khách • $zone)';
          _snack('🔔 Đặt bàn mới: $msg');
          LocalNotificationService.instance.showSystemBanner(
            id: ('res-new-$code').hashCode & 0x7fffffff,
            title: 'Đặt bàn mới',
            body: msg,
          );
        } else if (action == 'deposit_confirmed') {
          final msg = '$guest đã cọc VietQR ($code)';
          _snack('✅ $msg');
          LocalNotificationService.instance.showSystemBanner(
            id: ('res-dep-$code').hashCode & 0x7fffffff,
            title: 'Đã nhận cọc đặt bàn',
            body: msg,
          );
        } else if (action == 'cancelled_by_guest') {
          _snack('⚠️ Khách $guest vừa hủy lịch đặt bàn $code');
        }
      }
    } else if (ev.event == 'requests:updated' && ev.payload is Map) {
      if (ev.payload['status'] == 'PENDING') {
        final tbl = (ev.payload['table']?['name'] ?? 'Bàn').toString();
        final type = (ev.payload['type'] ?? '').toString();
        final msg = '$tbl vừa gọi: $type';
        _snack('🔔 $msg');
        LocalNotificationService.instance.showSystemBanner(
          id: ('req-${ev.payload['id']}').hashCode & 0x7fffffff,
          title: 'Khách gọi phục vụ',
          body: msg,
        );
      }
    } else if (ev.event == 'approvals:updated') {
      _snack('🔔 Có yêu cầu ngoại lệ mới cần duyệt');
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
    _undoCtrl.dispose();
    _thresholdCtrl.dispose();
    _voidLimitCtrl.dispose();
    super.dispose();
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final tables = await widget.api.get('/tables') as List<dynamic>;
      final menu = await widget.api.get('/menu/internal') as List<dynamic>;
      final reqs =
          await widget.api.get('/tables/quick-requests') as List<dynamic>;
      final dash =
          await widget.api.get('/admin/dashboard') as Map<String, dynamic>;
      final users = await widget.api.get('/admin/users') as List<dynamic>;
      final schedules =
          await widget.api.get('/admin/schedules') as List<dynamic>;
      List<dynamic> reservations = _reservations;
      List<dynamic> zones = _zones;
      try {
        reservations = await widget.api.get('/reservations') as List<dynamic>;
      } catch (_) {}
      try {
        zones = await widget.api.get('/zones') as List<dynamic>;
      } catch (_) {}
      if (mounted) {
        setState(() {
          _tables = tables;
          _menu = menu;
          _requests = reqs;
          _dashboard = dash;
          _staffUsers = users;
          _schedules = schedules;
          _reservations = reservations;
          _zones = zones;
          _loading = false;
          if (!_configLoaded && dash['branch'] != null) {
            final b = dash['branch'] as Map<String, dynamic>;
            _undoCtrl.text = (b['undoSeconds'] ?? 20).toString();
            _thresholdCtrl.text =
                formatNumber((b['highValueThreshold'] ?? 200000) as num);
            _voidLimitCtrl.text = (b['staffVoidLimit'] ?? 2).toString();
            _configLoaded = true;
          }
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

  List<String> get _existingZones => {
        ..._zones.map((z) => (z['name'] ?? '').toString()),
        ..._tables.map((t) => (t['zone'] ?? '').toString()),
      }.where((z) => z.isNotEmpty).toList();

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

  Future<void> _addNewTable() async {
    final saved = await showTableFormSheet(
      context: context,
      api: widget.api,
      existingZones: _existingZones,
    );
    if (saved == true) {
      _snack('Đã thêm bàn mới & sinh mã QR!');
      _refresh();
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
              existingZones: _existingZones,
              canManageTables: true,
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

  Future<void> _reviewApproval(String id, bool approve) async {
    try {
      await widget.api.post('/orders/adjustments/$id/review', {
        'approve': approve,
        'approvalNote':
            approve ? 'Duyệt từ App Quản lý' : 'Từ chối từ App Quản lý',
      });
      _snack(approve ? 'Đã duyệt ngoại lệ!' : 'Đã từ chối ngoại lệ!');
      _refresh();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _confirmHighValue(String itemId) async {
    try {
      await widget.api.post('/orders/items/$itemId/confirm');
      _snack('Đã xác nhận món giá cao!');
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

  Future<void> _openCreateScheduleSheet() async {
    final staffPool = _staffUsers
        .map((e) => e as Map<String, dynamic>)
        .where((u) =>
            u['isActive'] != false &&
            (u['role'] == 'STAFF' || u['role'] == 'KDS'))
        .toList();
    final subScheds = _schedules
        .map((e) => e as Map<String, dynamic>)
        .where((s) {
          final r = (s['user']?['role'] ?? '').toString();
          return r == 'STAFF' || r == 'KDS';
        })
        .toList();
    final ok = await showHrScheduleSheet(
      context: context,
      api: widget.api,
      staffPool: staffPool,
      allSchedules: subScheds,
    );
    if (ok == true) {
      _snack('Đã phân ca & gửi thông báo đến nhân viên!');
      _refresh();
    }
  }

  void _openConfigSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(
            20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: FoodBeerColors.border,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Cấu hình Undo Buffer & Lọc ngầm',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _undoCtrl,
                keyboardType: TextInputType.number,
                textAlign: TextAlign.right,
                decoration: const InputDecoration(
                  labelText: 'Thời gian chờ Hoàn tác (Undo)',
                  suffixText: 'giây',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _thresholdCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [ThousandsInputFormatter()],
                textAlign: TextAlign.right,
                decoration: const InputDecoration(
                  labelText: 'Ngưỡng món giá cao (Lọc ngầm)',
                  suffixText: 'VNĐ',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _voidLimitCtrl,
                keyboardType: TextInputType.number,
                textAlign: TextAlign.right,
                decoration: const InputDecoration(
                  labelText: 'Hạn mức tự hủy món NV / ca',
                  suffixText: 'lần',
                ),
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _savingConfig
                      ? null
                      : () async {
                          await _saveConfig();
                          if (ctx.mounted) Navigator.pop(ctx);
                        },
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                  child: const Text(
                    'Lưu cấu hình vận hành',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _saveConfig() async {
    setState(() => _savingConfig = true);
    try {
      await widget.api.patch('/admin/config', {
        'undoSeconds': (int.tryParse(_undoCtrl.text.trim()) ?? 20).clamp(0, 60),
        'highValueThreshold': parseFormattedNumber(_thresholdCtrl.text),
        'staffVoidLimit': int.tryParse(_voidLimitCtrl.text.trim()) ?? 2,
      });
      _snack('Đã lưu cấu hình vận hành Undo & Lọc ngầm!');
      _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _savingConfig = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final fullName =
        (widget.user['fullName'] ?? widget.user['username'] ?? '').toString();
    final approvals = (_dashboard?['pendingApprovals'] as List? ?? []);
    final pendingConfirm = _pendingHighValueItems;
    final alertBadge =
        approvals.length + pendingConfirm.length + _requests.length;
    final activeResCount = _reservations
        .where((r) =>
            r['status'] == 'PENDING_DEPOSIT' || r['status'] == 'CONFIRMED')
        .length;

    final bottomNav = WebBottomNavBar(
      currentIndex: _activeModule == 'floor'
          ? 1
          : _activeModule == 'reservations'
              ? 2
              : _activeModule == 'approvals'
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
            _activeModule = 'approvals';
          }
        });
      },
      items: [
        const WebNavItem(
          icon: Icons.dashboard_outlined,
          activeIcon: Icons.dashboard_rounded,
          label: 'Tổng quan',
        ),
        WebNavItem(
          icon: Icons.grid_view_outlined,
          activeIcon: Icons.grid_view_rounded,
          label: 'Bàn',
          badge: _requests.length,
        ),
        WebNavItem(
          icon: Icons.calendar_today_outlined,
          activeIcon: Icons.calendar_month_rounded,
          label: 'Đặt bàn',
          badge: activeResCount,
        ),
        WebNavItem(
          icon: Icons.fact_check_outlined,
          activeIcon: Icons.fact_check_rounded,
          label: 'Duyệt',
          badge: alertBadge,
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
        'analytics': [
          'Doanh thu & Giao dịch',
          'Thống kê ngày, món khách gọi & lịch sử thu'
        ],
        'floor': [
          'Sơ đồ Bàn trực quan',
          'Mở/đóng bàn, thêm, sửa, vô hiệu hóa & QR'
        ],
        'reservations': [
          'Quản lý Đặt bàn',
          'Đặt bàn thường & Chọn món cọc VietQR'
        ],
        'approvals': [
          'Duyệt Ngoại lệ & Hỗ trợ',
          'Hủy/giảm giá, lọc ngầm & khách gọi'
        ],
        'menu': ['Quản lý Thực đơn', 'Thiết lập món, trạng thái phục vụ & lọc ngầm'],
        'staff': ['Quản lý Nhân sự', 'Danh sách & thêm nhân viên dưới quyền'],
        'hr': ['Phân lịch làm việc', 'Xếp ca tay, sửa & xóa lịch trực'],
        'qr': ['In mã QR Bàn', 'Xem thẻ QR, đổi mã & gửi máy in 80mm'],
      };
      final meta = titles[_activeModule] ?? ['Quản lý', ''];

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
          body: _activeModule == 'analytics'
              ? DefaultTabController(
                  length: 2,
                  child: Column(
                    children: [
                      Container(
                        color: Colors.white,
                        child: const TabBar(
                          labelColor: FoodBeerColors.terracotta,
                          unselectedLabelColor: FoodBeerColors.muted,
                          indicatorColor: FoodBeerColors.terracotta,
                          labelStyle: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                          ),
                          tabs: [
                            Tab(text: 'Doanh thu & Giao dịch'),
                            Tab(text: 'Công suất bàn & Khu'),
                          ],
                        ),
                      ),
                      Expanded(
                        child: TabBarView(
                          children: [
                            DailySalesReportView(
                              api: widget.api,
                              isAdmin: false,
                              onSnack: _snack,
                            ),
                            _buildAnalyticsTab(),
                          ],
                        ),
                      ),
                    ],
                  ),
                )
              : _activeModule == 'floor'
                  ? _buildFloorPlanTab()
              : _activeModule == 'reservations'
                  ? ManagerReservationsView(
                      api: widget.api,
                      reservations: _reservations,
                      tables: _tables,
                      staffUsers: _staffUsers,
                      schedules: _schedules,
                      onRefresh: () => _refresh(),
                      onSnack: _snack,
                    )
                  : _activeModule == 'approvals'
                      ? _buildApprovalsTab(approvals, pendingConfirm)
                      : _activeModule == 'menu'
                          ? MenuManageView(
                              api: widget.api,
                              menuItems: _menu,
                              isAdmin: false,
                              onRefresh: () => _refresh(),
                              onSnack: _snack,
                            )
                          : _activeModule == 'staff'
                              ? ManagerStaffView(
                                  api: widget.api,
                                  staffUsers: _staffUsers,
                                  onRefresh: () => _refresh(),
                                  onSnack: _snack,
                                )
                              : _activeModule == 'qr'
                                  ? ManagerQrPrintView(
                                      api: widget.api,
                                      tables: _tables,
                                      onRefresh: () => _refresh(),
                                      onSnack: _snack,
                                    )
                                  : HrRosterView(
                                  api: widget.api,
                                  staffUsers: _staffUsers,
                                  schedules: _schedules,
                                  onRefresh: () => _refresh(),
                                  onSnack: _snack,
                                ),
          bottomNavigationBar: bottomNav,
        ),
      );
    }

    // MÀN HÌNH CHÍNH: MANAGER BRIEFING DASHBOARD + LỐI TẮT QUẢN LÝ
    final occupiedCount = _tables
        .where((t) =>
            t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;
    final waitingPayTables =
        _tables.where((t) => t['status'] == 'WAITING_PAYMENT').toList();
    final emptyCount = _tables.where((t) => t['status'] == 'EMPTY').length;
    final soldOutCount = _menu.where((m) => m['isAvailable'] == false).length;

    // Nhân sự chưa được xếp lịch hôm nay
    final todayStr = todayIsoDate();
    final scheduledTodayUserIds = _schedules
        .where((s) => (s['workDate'] ?? '').toString() == todayStr)
        .map((s) => (s['userId'] ?? s['user']?['id'] ?? '').toString())
        .toSet();
    final operableStaff = _staffUsers
        .where((u) =>
            u['isActive'] != false &&
            (u['role'] == 'STAFF' || u['role'] == 'KDS'))
        .toList();
    final unscheduledStaff = operableStaff
        .where((u) => !scheduledTodayUserIds.contains((u['id'] ?? '').toString()))
        .toList();

    // Lịch đặt bàn sắp tới (PENDING_DEPOSIT / CONFIRMED)
    final upcomingRes = _reservations
        .where((r) =>
            r['status'] == 'PENDING_DEPOSIT' || r['status'] == 'CONFIRMED')
        .toList()
      ..sort((a, b) =>
          (a['reservedAt'] ?? '').toString().compareTo((b['reservedAt'] ?? '').toString()));
    final pendingDepositRes =
        upcomingRes.where((r) => r['status'] == 'PENDING_DEPOSIT').toList();

    // Danh sách thông báo realtime dành riêng cho Manager
    final notifications = <AppNotificationItem>[
      ..._requests.map((r) => AppNotificationItem(
            id: 'req-${r['id']}',
            title: '${r['table']?['name'] ?? 'Bàn'} gọi hỗ trợ nhanh',
            message: 'Yêu cầu: ${r['type'] ?? 'Phục vụ'} — cần nhân sự phản hồi ngay.',
            category: 'urgent',
            timeLabel: 'Đang chờ xử lý',
            icon: Icons.notifications_active_rounded,
            accentColor: FoodBeerColors.rose,
            actionLabel: 'Xem ngay',
            onTap: () => setState(() => _activeModule = 'approvals'),
          )),
      ...pendingConfirm.map((e) => AppNotificationItem(
            id: 'hv-${e['item']['id']}',
            title: 'Món giá cao chờ duyệt thả bếp',
            message:
                '${e['tableName']}: ${e['item']['qty']}x ${e['item']['itemNameSnapshot']}',
            category: 'urgent',
            timeLabel: 'Lọc ngầm',
            icon: Icons.verified_user_rounded,
            accentColor: FoodBeerColors.terracotta,
            actionLabel: 'Duyệt bếp',
            onTap: () => setState(() => _activeModule = 'approvals'),
          )),
      ...approvals.map((a) => AppNotificationItem(
            id: 'adj-${a['id']}',
            title: 'Yêu cầu ngoại lệ ${a['type'] ?? 'Hủy/Giảm giá'}',
            message:
                'Lý do: ${a['reason'] ?? 'Cần quản lý phê duyệt'} • ${a['order']?['orderNumber'] ?? ''}',
            category: 'urgent',
            timeLabel: 'Chờ phê duyệt',
            icon: Icons.gavel_rounded,
            accentColor: FoodBeerColors.rose,
            actionLabel: 'Phê duyệt',
            onTap: () => setState(() => _activeModule = 'approvals'),
          )),
      if (unscheduledStaff.isNotEmpty)
        AppNotificationItem(
          id: 'unsched-$todayStr',
          title: '${unscheduledStaff.length} nhân sự chưa có lịch hôm nay',
          message: unscheduledStaff
              .map((u) => (u['fullName'] ?? u['username'] ?? '').toString())
              .join(', '),
          category: 'schedule',
          timeLabel: 'Hôm nay ($todayStr)',
          icon: Icons.calendar_today_rounded,
          accentColor: FoodBeerColors.amber,
          actionLabel: 'Xếp ca ngay',
          onTap: _openCreateScheduleSheet,
        ),
      ...upcomingRes.take(4).map((r) {
        final isPre = r['type'] == 'PRE_ORDER';
        return AppNotificationItem(
          id: 'res-${r['id']}',
          title:
              'Đặt bàn ${r['code']} • ${r['guestName']} (${r['guestCount']} khách)',
          message:
              'Khu ${r['zone']} • ${isPre ? 'Kèm món (Cọc ${formatVnd((r['depositAmount'] ?? 0) as num)})' : 'Bàn thường 0đ'}',
          category: 'booking',
          timeLabel: (r['status'] == 'PENDING_DEPOSIT') ? 'Chờ chuyển cọc' : 'Đã xác nhận',
          icon: Icons.event_available_rounded,
          accentColor: isPre ? FoodBeerColors.terracotta : FoodBeerColors.emerald,
          actionLabel: 'Quản lý đặt bàn',
          onTap: () => setState(() => _activeModule = 'reservations'),
        );
      }),
      if (soldOutCount > 0)
        AppNotificationItem(
          id: 'soldout-$soldOutCount',
          title: '$soldOutCount món đang tạm hết hàng',
          message: 'Kiểm tra lại kho bếp để mở bán lại kịp thời cho khách.',
          category: 'system',
          timeLabel: 'Thực đơn',
          icon: Icons.restaurant_menu_rounded,
          accentColor: FoodBeerColors.muted,
          actionLabel: 'Mở thực đơn',
          onTap: () => setState(() => _activeModule = 'menu'),
        ),
    ];

    void openNotifications() {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => NotificationsScreen(
            roleLabel: 'MANAGER',
            items: notifications,
          ),
        ),
      );
    }

    final totalTodayTasks = alertBadge + unscheduledStaff.length + pendingDepositRes.length;

    return Scaffold(
      appBar: WebRoleAppBar(
        roleEyebrow: 'MANAGER',
        subtitle: fullName,
        notificationCount: notifications.length,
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
                  // 1. Hero Briefing Ca trực
                  RoleBriefingHero(
                    badgeText: 'ĐIỀU HÀNH CA TRỰC',
                    title: '${vietnameseGreeting()}, $fullName!',
                    subtitle: totalTodayTasks > 0
                        ? 'Hiện có $totalTodayTasks đầu việc cần chú ý • ${upcomingRes.length} lịch đặt bàn sắp tới.'
                        : 'Ca trực đang vận hành mượt mà • $emptyCount bàn trống sẵn sàng đón khách.',
                    gradientColors: const [Color(0xFF2B1E18), Color(0xFF5A301F)],
                    badgeAccent: const Color(0xFFFFA577),
                    metrics: [
                      HubMetricItem(
                        label: 'Bàn có khách',
                        value: '$occupiedCount/${_tables.length}',
                      ),
                      HubMetricItem(
                        label: 'Đặt bàn',
                        value: '${upcomingRes.length} lịch',
                      ),
                      HubMetricItem(
                        label: 'Cần xử lý',
                        value: '$alertBadge mục',
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),

                  // 2. Hôm nay cần làm gì (Ưu tiên xử lý + Nhân sự chưa xếp lịch)
                  RoleSectionHeader(
                    title: 'Hôm nay cần làm gì',
                    badge: totalTodayTasks > 0 ? '$totalTodayTasks việc' : 'Ổn định',
                    actionLabel: alertBadge > 0 ? 'Duyệt tất cả' : null,
                    onAction: alertBadge > 0
                        ? () => setState(() => _activeModule = 'approvals')
                        : null,
                  ),
                  const SizedBox(height: 10),

                  // Cảnh báo Nhân sự chưa xếp lịch hôm nay
                  if (unscheduledStaff.isNotEmpty) ...[
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: const Color(0xFFFDE68A)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Container(
                                width: 34,
                                height: 34,
                                decoration: BoxDecoration(
                                  color: FoodBeerColors.amber.withValues(alpha: 0.18),
                                  borderRadius: BorderRadius.circular(11),
                                ),
                                child: const Icon(
                                  Icons.person_search_rounded,
                                  color: Color(0xFFB45309),
                                  size: 19,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${unscheduledStaff.length} nhân sự chưa có lịch hôm nay',
                                      style: const TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w800,
                                        color: Color(0xFF78350F),
                                      ),
                                    ),
                                    const Text(
                                      'Kiểm tra và phân ca để đảm bảo đủ người trực',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        color: Color(0xFF92400E),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              FilledButton(
                                onPressed: _openCreateScheduleSheet,
                                style: FilledButton.styleFrom(
                                  backgroundColor: FoodBeerColors.espresso,
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 12, vertical: 6),
                                  minimumSize: Size.zero,
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                ),
                                child: const Text(
                                  '+ Xếp lịch',
                                  style: TextStyle(
                                      fontSize: 11.5, fontWeight: FontWeight.w800),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: unscheduledStaff.take(5).map((u) {
                              return Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(99),
                                  border: Border.all(
                                      color: const Color(0xFFFCD34D)),
                                ),
                                child: Text(
                                  '${u['fullName'] ?? u['username']} (${u['role']})',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: FoodBeerColors.espresso,
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],

                  if (alertBadge > 0) ...[
                    RoleTaskTile(
                      icon: Icons.fact_check_rounded,
                      accentColor: FoodBeerColors.rose,
                      title: 'Duyệt ngoại lệ & Yêu cầu tại bàn',
                      subtitle:
                          '${approvals.length} ngoại lệ hủy/giảm giá • ${pendingConfirm.length} món giá cao • ${_requests.length} khách gọi nhanh',
                      trailingTag: '$alertBadge chờ',
                      onTap: () => setState(() => _activeModule = 'approvals'),
                    ),
                    const SizedBox(height: 8),
                  ],

                  if (waitingPayTables.isNotEmpty) ...[
                    RoleTaskTile(
                      icon: Icons.payments_rounded,
                      accentColor: FoodBeerColors.terracotta,
                      title: '${waitingPayTables.length} bàn đang chờ thanh toán',
                      subtitle: waitingPayTables
                          .map((t) =>
                              '${t['name']} (${formatVnd((t['activeOrder']?['total'] ?? 0) as num)})')
                          .join(' • '),
                      trailingTag: 'Thu tiền',
                      onTap: () => setState(() => _activeModule = 'floor'),
                    ),
                    const SizedBox(height: 8),
                  ],

                  if (soldOutCount > 0) ...[
                    RoleTaskTile(
                      icon: Icons.no_meals_rounded,
                      accentColor: FoodBeerColors.amber,
                      title: '$soldOutCount món đang báo hết hàng',
                      subtitle: 'Mở Thực đơn để cập nhật lại khi bếp đã bổ sung nguyên liệu',
                      trailingTag: 'Cập nhật',
                      onTap: () => setState(() => _activeModule = 'menu'),
                    ),
                    const SizedBox(height: 8),
                  ],

                  if (alertBadge == 0 &&
                      unscheduledStaff.isEmpty &&
                      waitingPayTables.isEmpty &&
                      soldOutCount == 0)
                    RoleTaskTile(
                      icon: Icons.check_circle_rounded,
                      accentColor: FoodBeerColors.emerald,
                      title: 'Mọi đầu việc ca hôm nay đã đầy đủ',
                      subtitle:
                          'Nhân sự đã xếp ca đủ • Không có ngoại lệ hay yêu cầu tồn đọng.',
                      onTap: () => setState(() => _activeModule = 'floor'),
                    ),

                  const SizedBox(height: 18),

                  // 3. Tình hình Bàn ăn & Công suất từng khu vực
                  RoleSectionHeader(
                    title: 'Tình hình Bàn ăn & Khu vực',
                    actionLabel: 'Sơ đồ bàn',
                    onAction: () => setState(() => _activeModule = 'floor'),
                  ),
                  const SizedBox(height: 10),
                  InkWell(
                    onTap: () => setState(() => _activeModule = 'floor'),
                    borderRadius: BorderRadius.circular(22),
                    child: Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(22),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                'Đang phục vụ $occupiedCount/${_tables.length} bàn',
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              Text(
                                '$emptyCount bàn trống',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.emerald,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(99),
                            child: LinearProgressIndicator(
                              value: _tables.isEmpty
                                  ? 0
                                  : (occupiedCount / _tables.length).clamp(0.0, 1.0),
                              minHeight: 8,
                              backgroundColor: const Color(0xFFF3ECE1),
                              valueColor: const AlwaysStoppedAnimation<Color>(
                                  FoodBeerColors.emerald),
                            ),
                          ),
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: _existingZones.map((z) {
                              final zTables =
                                  _tables.where((t) => (t['zone'] ?? '') == z).toList();
                              final zBusy = zTables
                                  .where((t) =>
                                      t['status'] == 'OCCUPIED' ||
                                      t['status'] == 'WAITING_PAYMENT')
                                  .length;
                              return Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: zBusy > 0
                                      ? const Color(0xFFECFDF5)
                                      : FoodBeerColors.cream,
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color: zBusy > 0
                                        ? const Color(0xFFA7F3D0)
                                        : FoodBeerColors.borderSoft,
                                  ),
                                ),
                                child: Text(
                                  '$z: $zBusy/${zTables.length}',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                    color: zBusy > 0
                                        ? FoodBeerColors.emerald
                                        : FoodBeerColors.espresso,
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),

                  // 4. Lịch Đặt bàn sắp tới
                  RoleSectionHeader(
                    title: 'Đặt bàn sắp tới',
                    badge: '${upcomingRes.length}',
                    actionLabel: 'Quản lý',
                    onAction: () => setState(() => _activeModule = 'reservations'),
                  ),
                  const SizedBox(height: 10),
                  if (upcomingRes.isEmpty)
                    RoleTaskTile(
                      icon: Icons.event_available_rounded,
                      accentColor: FoodBeerColors.subtle,
                      title: 'Chưa có lịch đặt bàn sắp tới',
                      subtitle: 'Khi khách đặt bàn thường hoặc đặt kèm món cọc 30% sẽ hiện ngay tại đây.',
                      onTap: () => setState(() => _activeModule = 'reservations'),
                    )
                  else
                    ...upcomingRes.take(3).map((r) {
                      final isPre = r['type'] == 'PRE_ORDER';
                      final dt = DateTime.tryParse((r['reservedAt'] ?? '').toString())?.toLocal();
                      final timeStr = dt != null
                          ? '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')} • ${dt.day}/${dt.month}'
                          : '';
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: RoleTaskTile(
                          icon: isPre
                              ? Icons.restaurant_rounded
                              : Icons.table_restaurant_rounded,
                          accentColor: isPre
                              ? FoodBeerColors.terracotta
                              : FoodBeerColors.emerald,
                          title: '${r['guestName']} • ${r['guestCount']} khách (${r['zone']})',
                          subtitle:
                              '$timeStr • ${isPre ? 'Kèm món (Cọc ${formatVnd((r['depositAmount'] ?? 0) as num)})' : 'Đặt bàn thường 0đ'}',
                          trailingTag: r['status'] == 'PENDING_DEPOSIT'
                              ? 'Chờ cọc'
                              : (isPre ? 'Đã cọc' : 'Giữ chỗ'),
                          onTap: () => setState(() => _activeModule = 'reservations'),
                        ),
                      );
                    }),

                  const SizedBox(height: 14),

                  // 5. Khung chức năng Quản lý hợp nhất 4 cột siêu gọn (không thừa hàng lẻ)
                  RoleGroupedMenuCard(
                    groups: [
                      RoleMenuGroup(
                        title: 'VẬN HÀNH PHỤC VỤ',
                        items: [
                          RoleModuleCard(
                            icon: Icons.receipt_long_rounded,
                            title: 'Doanh thu',
                            accentColor: const Color(0xFF7C3AED),
                            iconBgColor: const Color(0xFFF5F3FF),
                            onTap: () =>
                                setState(() => _activeModule = 'analytics'),
                          ),
                          RoleModuleCard(
                            icon: Icons.grid_view_rounded,
                            title: 'Sơ đồ Bàn',
                            badgeCount: _requests.length,
                            onTap: () =>
                                setState(() => _activeModule = 'floor'),
                          ),
                          RoleModuleCard(
                            icon: Icons.event_available_rounded,
                            title: 'Đặt bàn',
                            accentColor: FoodBeerColors.emerald,
                            iconBgColor: const Color(0xFFECFDF5),
                            badgeCount: activeResCount,
                            onTap: () =>
                                setState(() => _activeModule = 'reservations'),
                          ),
                          RoleModuleCard(
                            icon: Icons.fact_check_rounded,
                            title: 'Duyệt đơn',
                            accentColor: FoodBeerColors.rose,
                            iconBgColor: const Color(0xFFFFF1F2),
                            badgeCount: alertBadge,
                            onTap: () =>
                                setState(() => _activeModule = 'approvals'),
                          ),
                        ],
                      ),
                      RoleMenuGroup(
                        title: 'QUẢN LÝ & NHÂN SỰ',
                        items: [
                          RoleModuleCard(
                            icon: Icons.restaurant_menu_rounded,
                            title: 'Thực đơn',
                            accentColor: FoodBeerColors.amber,
                            iconBgColor: const Color(0xFFFFFBEB),
                            onTap: () => setState(() => _activeModule = 'menu'),
                          ),
                          RoleModuleCard(
                            icon: Icons.photo_library_outlined,
                            title: 'Khu vực',
                            accentColor: const Color(0xFF0284C7),
                            iconBgColor: const Color(0xFFF0F9FF),
                            onTap: () => showZoneSpaceManagerSheet(
                              context: context,
                              api: widget.api,
                              onSnack: _snack,
                            ),
                          ),
                          RoleModuleCard(
                            icon: Icons.badge_rounded,
                            title: 'Nhân sự',
                            accentColor: FoodBeerColors.espresso,
                            iconBgColor: FoodBeerColors.cream,
                            onTap: () =>
                                setState(() => _activeModule = 'staff'),
                          ),
                          RoleModuleCard(
                            icon: Icons.calendar_month_rounded,
                            title: 'Phân ca',
                            accentColor: const Color(0xFF059669),
                            iconBgColor: const Color(0xFFECFDF5),
                            onTap: () => setState(() => _activeModule = 'hr'),
                          ),
                        ],
                      ),
                    ],
                    footerActions: [
                      RoleCompactFooterAction(
                        icon: Icons.qr_code_2_rounded,
                        label: 'In mã QR bàn',
                        accentColor: FoodBeerColors.terracotta,
                        iconBgColor: FoodBeerColors.terracottaSoft,
                        onTap: () => setState(() => _activeModule = 'qr'),
                      ),
                      RoleCompactFooterAction(
                        icon: Icons.tune_rounded,
                        label: 'Cấu hình quán',
                        accentColor: FoodBeerColors.espresso,
                        iconBgColor: Colors.white,
                        onTap: _openConfigSheet,
                      ),
                    ],
                  ),
                ],
              ),
            ),
      bottomNavigationBar: bottomNav,
    );
  }

  Widget _buildAnalyticsTab() {
    final totalTables = _tables.length;
    final occupied = _tables.where((t) => t['status'] == 'OCCUPIED').length;
    final waiting = _tables.where((t) => t['status'] == 'WAITING_PAYMENT').length;
    final empty = _tables.where((t) => t['status'] == 'EMPTY').length;
    final disabled = _tables.where((t) => t['status'] == 'DISABLED').length;

    final standardRes = _reservations.where((r) => r['type'] == 'STANDARD').length;
    final preOrderRes = _reservations.where((r) => r['type'] == 'PRE_ORDER').length;
    final totalRes = _reservations.length;

    final zoneNames = _existingZones;
    final zoneStats = zoneNames.map((z) {
      final zTables = _tables.where((t) => (t['zone'] ?? '') == z).toList();
      final zBusy = zTables
          .where((t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
          .length;
      return {'name': z, 'busy': zBusy, 'total': zTables.length};
    }).toList();
    final maxZoneTotal = zoneStats.isEmpty
        ? 1
        : zoneStats.map((z) => (z['total'] as int)).reduce((a, b) => a > b ? a : b);

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          // Biểu đồ Trạng thái Bàn trực tiếp
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Trạng thái Sơ đồ Bàn',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    Text(
                      '${occupied + waiting}/$totalTables có khách',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.emerald,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                _mgrProgressRow('Đang phục vụ', occupied, totalTables, FoodBeerColors.emerald),
                const SizedBox(height: 8),
                _mgrProgressRow('Chờ thanh toán', waiting, totalTables, FoodBeerColors.amber),
                const SizedBox(height: 8),
                _mgrProgressRow('Bàn trống', empty, totalTables, const Color(0xFFA8A29E)),
                if (disabled > 0) ...[
                  const SizedBox(height: 8),
                  _mgrProgressRow('Vô hiệu hóa', disabled, totalTables, FoodBeerColors.rose),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),
          // Biểu đồ Công suất theo Khu vực
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Công suất theo Khu vực',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 2),
                const Text(
                  'Số bàn đang phục vụ trên tổng bàn mỗi khu',
                  style: TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
                ),
                const SizedBox(height: 14),
                if (zoneStats.isEmpty)
                  const Text(
                    'Chưa có khu vực nào.',
                    style: TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
                  )
                else
                  ...zoneStats.map((z) {
                    final busy = z['busy'] as int;
                    final total = z['total'] as int;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _mgrProgressRow(
                        '${z['name']} ($busy/$total bàn)',
                        busy,
                        maxZoneTotal > 0 ? total : 1,
                        FoodBeerColors.terracotta,
                      ),
                    );
                  }),
              ],
            ),
          ),
          const SizedBox(height: 12),
          // Biểu đồ Cơ cấu Đặt bàn
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Cơ cấu Đặt bàn hôm nay',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 12),
                _mgrProgressRow('Đặt bàn thường (0đ)', standardRes, totalRes, FoodBeerColors.espresso),
                const SizedBox(height: 8),
                _mgrProgressRow('Đặt bàn + Chọn món (Cọc 30%)', preOrderRes, totalRes, FoodBeerColors.terracotta),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _mgrProgressRow(String label, int val, int total, Color color) {
    final pct = total > 0 ? ((val / total) * 100).round() : 0;
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: FoodBeerColors.espresso,
                ),
              ),
            ),
            Text(
              '$val ($pct%)',
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w800,
                fontFeatures: [FontFeature.tabularFigures()],
                color: FoodBeerColors.espresso,
              ),
            ),
          ],
        ),
        const SizedBox(height: 5),
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(
            value: total > 0 ? (val / total).clamp(0.0, 1.0) : 0.0,
            minHeight: 7,
            backgroundColor: const Color(0xFFF3ECE1),
            valueColor: AlwaysStoppedAnimation<Color>(color),
          ),
        ),
      ],
    );
  }

  Widget _buildFloorPlanTab() {
    return CompactFloorOverview(
      api: widget.api,
      tables: _tables,
      zones: _zones,
      menu: _menu,
      existingZones: _existingZones,
      canManageTables: true,
      onRefresh: () => _refresh(),
      onOpenTable: _openTableDetail,
      onAddTable: _addNewTable,
      onSnack: _snack,
    );
  }

  Widget _buildApprovalsTab(
    List<dynamic> approvals,
    List<Map<String, dynamic>> pendingConfirm,
  ) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Text(
            'Ngoại lệ Hủy / Giảm giá chờ duyệt (${approvals.length})',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15.5,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 8),
          if (approvals.isEmpty)
            _emptyCard('Không có yêu cầu ngoại lệ nào đang chờ duyệt.')
          else
            ...approvals.map((adj) {
              final item = adj['orderItem'];
              final tableName =
                  item['batch']['order']['session']['table']['name'];
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '$tableName • ${adj['action']} — ${item['itemNameSnapshot']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 14.5,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'NV: ${adj['requestedBy']['fullName']} • Lý do: ${adj['reasonCode']}',
                      style: const TextStyle(
                          fontSize: 12.5, color: FoodBeerColors.muted),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton(
                            onPressed: () => _reviewApproval(adj['id'], true),
                            style: FilledButton.styleFrom(
                              backgroundColor: FoodBeerColors.emerald,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Duyệt ngay'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () => _reviewApproval(adj['id'], false),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: FoodBeerColors.rose,
                              side: const BorderSide(color: Color(0xFFFECDD3)),
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Từ chối'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              );
            }),
          const SizedBox(height: 18),
          Text(
            'Món giá cao chờ xác nhận (${pendingConfirm.length})',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15.5,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 8),
          if (pendingConfirm.isEmpty)
            _emptyCard('Không có món giá cao chờ xác nhận.')
          else
            ...pendingConfirm.map((e) {
              final item = e['item'] as Map<String, dynamic>;
              return Container(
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
                            '${e['tableName']} — ${item['qty']}x ${item['itemNameSnapshot']}',
                            style: const TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 14),
                          ),
                          Text(
                            formatVnd(item['unitPriceSnapshot'] as num),
                            style: const TextStyle(
                              color: FoodBeerColors.terracotta,
                              fontWeight: FontWeight.w700,
                              fontSize: 12.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    FilledButton(
                      onPressed: () => _confirmHighValue(item['id']),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                      ),
                      child: const Text('Duyệt bếp'),
                    ),
                  ],
                ),
              );
            }),
          const SizedBox(height: 18),
          Text(
            'Gọi phục vụ nhanh (${_requests.length})',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15.5,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 8),
          if (_requests.isEmpty)
            _emptyCard('Không có yêu cầu gọi hỗ trợ nào.')
          else
            ..._requests.map((r) => Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${r['table']?['name']} — ${r['type']}',
                          style: const TextStyle(
                              fontWeight: FontWeight.w700, fontSize: 14),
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

  Widget _emptyCard(String text) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Text(text,
          style: const TextStyle(color: FoodBeerColors.muted, fontSize: 13.5)),
    );
  }
}
