import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../widgets/manager_reservations_view.dart';
import '../widgets/menu_manage_view.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/table_widgets.dart';
import '../widgets/web_chrome.dart';
import '../widgets/zone_space_manager_sheet.dart';
import 'profile_screen.dart';
import 'table_detail_screen.dart';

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
  String? _zoneFilter;
  Map<String, dynamic>? _dashboard;
  bool _loading = true;
  Timer? _poller;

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
    _poller = Timer.periodic(
        const Duration(seconds: 5), (_) => _refresh(silent: true));
  }

  @override
  void dispose() {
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
    if (_staffUsers.isEmpty) return;
    String selectedUserId = (_staffUsers.first['id'] ?? '').toString();
    final today = DateTime.now();
    final dateStr =
        '${today.year}-${today.month.toString().padLeft(2, '0')}-${today.day.toString().padLeft(2, '0')}';
    final dateCtrl = TextEditingController(text: dateStr);
    final shiftCtrl = TextEditingController(text: 'Ca tối');
    final startCtrl = TextEditingController(text: '16:00');
    final endCtrl = TextEditingController(text: '23:00');
    final noteCtrl = TextEditingController();

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) {
        bool saving = false;
        String? error;
        return StatefulBuilder(
          builder: (ctx, setSheetState) => Padding(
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
                    'Phân ca làm việc nhân viên',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(error!,
                        style: const TextStyle(
                            color: FoodBeerColors.rose, fontSize: 13)),
                  ],
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    initialValue: selectedUserId,
                    decoration: const InputDecoration(labelText: 'Nhân viên'),
                    items: _staffUsers.map<DropdownMenuItem<String>>((u) {
                      return DropdownMenuItem(
                        value: u['id'].toString(),
                        child: Text('${u['fullName']} (${u['role']})'),
                      );
                    }).toList(),
                    onChanged: (v) {
                      if (v != null) setSheetState(() => selectedUserId = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: dateCtrl,
                          decoration: const InputDecoration(
                              labelText: 'Ngày (YYYY-MM-DD)'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: shiftCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Tên ca'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: startCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Bắt đầu'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: endCtrl,
                          decoration:
                              const InputDecoration(labelText: 'Kết thúc'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: noteCtrl,
                    decoration:
                        const InputDecoration(labelText: 'Ghi chú (tùy chọn)'),
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              setSheetState(() {
                                saving = true;
                                error = null;
                              });
                              try {
                                await widget.api.post('/admin/schedules', {
                                  'userId': selectedUserId,
                                  'workDate': dateCtrl.text.trim(),
                                  'shiftName': shiftCtrl.text.trim(),
                                  'startTime': startCtrl.text.trim(),
                                  'endTime': endCtrl.text.trim(),
                                  if (noteCtrl.text.trim().isNotEmpty)
                                    'note': noteCtrl.text.trim(),
                                });
                                if (ctx.mounted) Navigator.pop(ctx, true);
                              } catch (e) {
                                setSheetState(() {
                                  saving = false;
                                  error = e
                                      .toString()
                                      .replaceFirst('Exception: ', '');
                                });
                              }
                            },
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14)),
                      ),
                      child: Text(
                        saving ? 'Đang lưu...' : 'Lưu lịch làm việc',
                        style: const TextStyle(
                            fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );

    if (saved == true) {
      _snack('Đã thêm lịch ca mới!');
      _refresh();
    }
  }

  Future<void> _deleteSchedule(String id) async {
    try {
      await widget.api.delete('/admin/schedules/$id');
      _snack('Đã xóa lịch ca.');
      _refresh();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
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
    final initials =
        getCleanInitials(fullName, (widget.user['username'] ?? '').toString());
    final approvals = (_dashboard?['pendingApprovals'] as List? ?? []);
    final pendingConfirm = _pendingHighValueItems;
    final alertBadge =
        approvals.length + pendingConfirm.length + _requests.length;
    final activeResCount = _reservations
        .where((r) =>
            r['status'] == 'PENDING_DEPOSIT' || r['status'] == 'CONFIRMED')
        .length;

    if (_activeModule != null) {
      final titles = <String, List<String>>{
        'analytics': [
          'Biểu đồ Vận hành Ca trực',
          'Công suất bàn, khu vực & đặt bàn (ẩn COGS)'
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
        'menu': ['Thực đơn & Báo hết món', 'Thêm/sửa món realtime (ẩn COGS)'],
        'hr': ['Nhân sự & Phân ca', 'Lịch làm việc nhân viên theo ca'],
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
              ? _buildAnalyticsTab()
              : _activeModule == 'floor'
                  ? _buildFloorPlanTab()
              : _activeModule == 'reservations'
                  ? ManagerReservationsView(
                      api: widget.api,
                      reservations: _reservations,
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
                          : _buildHrTab(),
        ),
      );
    }

    // MÀN HÌNH CHÍNH: MANAGER SOFT-UI ICON DASHBOARD
    final occupiedCount = _tables
        .where((t) =>
            t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;

    return Scaffold(
      appBar: WebRoleAppBar(
        roleEyebrow: 'MANAGER',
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
                        label: 'Có khách',
                        value: '$occupiedCount/${_tables.length}',
                        color: FoodBeerColors.emerald,
                      ),
                      HubMetricItem(
                        label: 'Đặt bàn',
                        value: '$activeResCount',
                        color: FoodBeerColors.terracotta,
                      ),
                      HubMetricItem(
                        label: 'Cần duyệt',
                        value: '$alertBadge',
                        color: alertBadge > 0 ? FoodBeerColors.rose : FoodBeerColors.espresso,
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  RoleIconGridPanel(
                    title: 'CHỨC NĂNG QUẢN LÝ',
                    items: [
                      RoleModuleCard(
                        icon: Icons.bar_chart_rounded,
                        title: 'Biểu đồ ca',
                        accentColor: const Color(0xFF7C3AED),
                        iconBgColor: const Color(0xFFF5F3FF),
                        onTap: () => setState(() => _activeModule = 'analytics'),
                      ),
                      RoleModuleCard(
                        icon: Icons.grid_view_rounded,
                        title: 'Sơ đồ Bàn',
                        badgeCount: _requests.length,
                        onTap: () => setState(() => _activeModule = 'floor'),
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
                      RoleModuleCard(
                        icon: Icons.restaurant_menu_rounded,
                        title: 'Thực đơn',
                        accentColor: FoodBeerColors.amber,
                        iconBgColor: const Color(0xFFFFFBEB),
                        onTap: () => setState(() => _activeModule = 'menu'),
                      ),
                      RoleModuleCard(
                        icon: Icons.badge_rounded,
                        title: 'Nhân sự',
                        accentColor: FoodBeerColors.espresso,
                        iconBgColor: FoodBeerColors.cream,
                        onTap: () => setState(() => _activeModule = 'hr'),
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
                        icon: Icons.tune_rounded,
                        title: 'Cấu hình',
                        accentColor: FoodBeerColors.muted,
                        iconBgColor: FoodBeerColors.cream,
                        onTap: _openConfigSheet,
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

  Widget _floorFilterPill({
    required String label,
    required bool active,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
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
            fontSize: 12.5,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.espresso,
          ),
        ),
      ),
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

  Widget _floorFilterPill({
    required String label,
    required bool active,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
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
            fontSize: 12.5,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.espresso,
          ),
        ),
      ),
    );
  }

  Widget _buildFloorPlanTab() {
    final tableCounts = <String, int>{};
    for (final raw in _tables) {
      final z = (raw['zone'] ?? 'Khu chung').toString();
      tableCounts[z] = (tableCounts[z] ?? 0) + 1;
    }

    final visibleTables = _zoneFilter == null
        ? _tables
        : _tables
            .where((t) => (t['zone'] ?? '').toString() == _zoneFilter)
            .toList();

    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final raw in visibleTables) {
      final t = raw as Map<String, dynamic>;
      grouped
          .putIfAbsent((t['zone'] ?? 'Khu chung').toString(), () => [])
          .add(t);
    }
    final occupied = _tables
        .where((t) =>
            t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT')
        .length;
    final disabled = _tables.where((t) => t['status'] == 'DISABLED').length;

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 28),
        children: [
          // Thanh lọc Khu vực gọn 1 hàng giống Web
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _floorFilterPill(
                  label: 'Tất cả (${_tables.length})',
                  active: _zoneFilter == null,
                  onTap: () => setState(() => _zoneFilter = null),
                ),
                ..._zones.map((raw) {
                  final z = raw as Map<String, dynamic>;
                  final zName = (z['name'] ?? '').toString();
                  final cnt = tableCounts[zName] ?? 0;
                  final active = _zoneFilter == zName;
                  return Padding(
                    padding: const EdgeInsets.only(left: 8),
                    child: _floorFilterPill(
                      label: '$zName ($cnt)',
                      active: active,
                      onTap: () => setState(() => _zoneFilter = active ? null : zName),
                    ),
                  );
                }),
              ],
            ),
          ),
          const SizedBox(height: 10),
          // Thanh thao tác gọn: số liệu + Ảnh Khu vực + Thêm bàn
          Row(
            children: [
              Expanded(
                child: Text(
                  'Có khách: $occupied/${_tables.length}${disabled > 0 ? ' • Tắt: $disabled' : ''}',
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
              ),
              OutlinedButton.icon(
                onPressed: () async {
                  await showZoneSpaceManagerSheet(
                    context: context,
                    api: widget.api,
                    onSnack: _snack,
                  );
                  _refresh(silent: true);
                },
                icon: const Icon(Icons.photo_library_outlined, size: 15),
                label: const Text('Khu vực'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: FoodBeerColors.espresso,
                  side: const BorderSide(color: FoodBeerColors.border),
                  backgroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton.icon(
                onPressed: _addNewTable,
                icon: const Icon(Icons.add, size: 16),
                label: const Text('Thêm bàn'),
                style: FilledButton.styleFrom(
                  backgroundColor: FoodBeerColors.terracotta,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          ...grouped.entries.map((entry) {
            final zoneTables = entry.value;
            final activeInZone = zoneTables
                .where((t) =>
                    t['status'] == 'OCCUPIED' ||
                    t['status'] == 'WAITING_PAYMENT')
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
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 2),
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
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                      childAspectRatio: 0.96,
                    ),
                    itemCount: zoneTables.length,
                    itemBuilder: (_, idx) => VisualTableCard(
                      table: zoneTables[idx],
                      onTap: () => _openTableDetail(zoneTables[idx]),
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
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

  Widget _buildHrTab() {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Lịch làm việc nhân sự (${_schedules.length})',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              FilledButton.icon(
                onPressed: _openCreateScheduleSheet,
                icon: const Icon(Icons.add, size: 17),
                label: const Text('Phân ca'),
                style: FilledButton.styleFrom(
                  backgroundColor: FoodBeerColors.terracotta,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (_schedules.isEmpty)
            _emptyCard('Chưa có lịch ca làm việc nào.')
          else
            ..._schedules.map((sc) {
              final u = sc['user'] as Map<String, dynamic>?;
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
                            '${u?['fullName'] ?? 'Nhân viên'} • ${sc['shiftName']}',
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            '${sc['workDate']} • ${sc['startTime']} – ${sc['endTime']}',
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.terracotta,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => _deleteSchedule(sc['id']),
                      icon: const Icon(Icons.delete_outline,
                          color: FoodBeerColors.rose, size: 20),
                    ),
                  ],
                ),
              );
            }),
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
