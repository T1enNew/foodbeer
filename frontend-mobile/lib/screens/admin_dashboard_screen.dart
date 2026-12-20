import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../widgets/menu_manage_view.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/web_chrome.dart';
import '../widgets/zone_space_manager_sheet.dart';
import 'profile_screen.dart';

/// Giao diện RIÊNG cho vai trò ADMIN (Chủ quán — Executive Portal) đồng bộ Web /admin:
/// - Tab 0: Dashboard Doanh thu, Giá vốn (COGS), Lợi nhuận gộp & Đơn hàng
/// - Tab 1: Quản lý Thực đơn, Giá vốn COGS & Xóa món
/// - Tab 2: Quản lý Tài khoản & Phân quyền RBAC (Tạo / Khóa mở khóa)
/// - Tab 3: Cấu hình Ngân hàng VietQR & Nhật ký kiểm toán (Audit Log)
class AdminDashboardScreen extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic> user;
  final void Function(Map<String, dynamic> updatedUser) onUserUpdated;
  final VoidCallback onLogout;

  const AdminDashboardScreen({
    super.key,
    required this.api,
    required this.user,
    required this.onUserUpdated,
    required this.onLogout,
  });

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  // null = Admin Executive Dashboard Hub; 'finance' | 'cogs' | 'users' | 'system'
  String? _activeModule;
  Map<String, dynamic>? _dashboard;
  List<dynamic> _menu = [];
  List<dynamic> _users = [];
  List<dynamic> _auditLogs = [];
  bool _loading = true;
  Timer? _poller;

  final _bankCodeCtrl = TextEditingController();
  final _bankAccCtrl = TextEditingController();
  final _bankNameCtrl = TextEditingController();
  bool _bankLoaded = false;
  bool _savingBank = false;

  @override
  void initState() {
    super.initState();
    _refresh();
    _poller = Timer.periodic(const Duration(seconds: 8), (_) => _refresh(silent: true));
  }

  @override
  void dispose() {
    _poller?.cancel();
    _bankCodeCtrl.dispose();
    _bankAccCtrl.dispose();
    _bankNameCtrl.dispose();
    super.dispose();
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final dash = await widget.api.get('/admin/dashboard') as Map<String, dynamic>;
      final menu = await widget.api.get('/menu/internal') as List<dynamic>;
      final users = await widget.api.get('/admin/users') as List<dynamic>;
      final logs = await widget.api.get('/admin/audit-logs?limit=30') as List<dynamic>;
      if (mounted) {
        setState(() {
          _dashboard = dash;
          _menu = menu;
          _users = users;
          _auditLogs = logs;
          _loading = false;
          if (!_bankLoaded && dash['branch'] != null) {
            final b = dash['branch'] as Map<String, dynamic>;
            _bankCodeCtrl.text = (b['bankCode'] ?? 'VCB').toString();
            _bankAccCtrl.text = (b['bankAccount'] ?? '').toString();
            _bankNameCtrl.text = (b['bankAccountName'] ?? '').toString();
            _bankLoaded = true;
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

  Future<void> _toggleUserLock(Map<String, dynamic> u) async {
    try {
      await widget.api.patch('/admin/users/${u['id']}/toggle');
      _snack('Đã cập nhật trạng thái tài khoản @${u['username']}');
      _refresh();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _openCreateUserSheet() async {
    final userCtrl = TextEditingController();
    final passCtrl = TextEditingController(text: '123456');
    final nameCtrl = TextEditingController();
    String role = 'STAFF';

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
            padding: EdgeInsets.fromLTRB(20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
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
                    'Tạo tài khoản nhân sự mới',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(error!, style: const TextStyle(color: FoodBeerColors.rose, fontSize: 13)),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(labelText: 'Họ và tên *'),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: userCtrl,
                          decoration: const InputDecoration(labelText: 'Tên đăng nhập *'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: passCtrl,
                          decoration: const InputDecoration(labelText: 'Mật khẩu *'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: role,
                    decoration: const InputDecoration(labelText: 'Vai trò RBAC'),
                    items: const [
                      DropdownMenuItem(value: 'STAFF', child: Text('STAFF (Nhân viên phục vụ)')),
                      DropdownMenuItem(value: 'MANAGER', child: Text('MANAGER (Quản lý ca)')),
                      DropdownMenuItem(value: 'KDS', child: Text('KDS (Bếp & Quầy Bar)')),
                      DropdownMenuItem(value: 'ADMIN', child: Text('ADMIN (Chủ quán)')),
                    ],
                    onChanged: (v) {
                      if (v != null) setSheetState(() => role = v);
                    },
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (userCtrl.text.trim().isEmpty || nameCtrl.text.trim().isEmpty) {
                                setSheetState(() => error = 'Vui lòng nhập đầy đủ thông tin.');
                                return;
                              }
                              setSheetState(() {
                                saving = true;
                                error = null;
                              });
                              try {
                                await widget.api.post('/admin/users', {
                                  'username': userCtrl.text.trim(),
                                  'password': passCtrl.text,
                                  'fullName': nameCtrl.text.trim(),
                                  'role': role,
                                });
                                if (ctx.mounted) Navigator.pop(ctx, true);
                              } catch (e) {
                                setSheetState(() {
                                  saving = false;
                                  error = e.toString().replaceFirst('Exception: ', '');
                                });
                              }
                            },
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                      child: Text(
                        saving ? 'Đang tạo...' : 'Tạo tài khoản',
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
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
      _snack('Đã tạo tài khoản mới thành công!');
      _refresh();
    }
  }

  Future<void> _saveBankConfig() async {
    setState(() => _savingBank = true);
    try {
      await widget.api.patch('/admin/config', {
        'bankCode': _bankCodeCtrl.text.trim(),
        'bankAccount': _bankAccCtrl.text.trim(),
        'bankAccountName': _bankNameCtrl.text.trim(),
      });
      _snack('Đã lưu cấu hình ngân hàng VietQR!');
      _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _savingBank = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final fullName = (widget.user['fullName'] ?? widget.user['username'] ?? '').toString();
    final initials = getCleanInitials(fullName, (widget.user['username'] ?? '').toString());

    if (_activeModule != null) {
      final titles = <String, List<String>>{
        'finance': ['Báo cáo Doanh thu & Lợi nhuận', 'Thực thu, COGS & Top món sinh lời'],
        'cogs': ['Thực đơn & Giá vốn COGS', 'Thêm/sửa giá bán, giá vốn & xóa món'],
        'users': ['Tài khoản & Phân quyền RBAC', 'Tạo nhân sự mới, khóa/mở khóa quyền'],
        'system': ['VietQR & Nhật ký Kiểm toán', 'Ngân hàng nhận tiền & Audit Log bất biến'],
      };
      final meta = titles[_activeModule] ?? ['Admin', ''];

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
          body: _activeModule == 'finance'
              ? _buildFinanceTab()
              : _activeModule == 'cogs'
                  ? MenuManageView(
                      api: widget.api,
                      menuItems: _menu,
                      isAdmin: true,
                      onRefresh: () => _refresh(),
                      onSnack: _snack,
                    )
                  : _activeModule == 'users'
                      ? _buildUsersTab()
                      : _buildSystemTab(),
        ),
      );
    }

    // MÀN HÌNH CHÍNH: ADMIN SOFT-UI ICON DASHBOARD
    final summary = (_dashboard?['summary'] as Map<String, dynamic>?) ?? {};
    final cogs = (_dashboard?['cogsSummary'] as Map<String, dynamic>?) ?? {};
    final paid = (summary['paidRevenue'] ?? 0) as num;
    final provisional = (summary['provisionalRevenue'] ?? 0) as num;
    final totalCogs = (cogs['totalCogs'] ?? 0) as num;
    final grossProfit = (cogs['grossProfit'] ?? (paid - totalCogs)) as num;

    return Scaffold(
      appBar: WebRoleAppBar(
        roleEyebrow: 'ADMIN',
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
                        label: 'Thực thu',
                        value: formatVnd(paid),
                        color: FoodBeerColors.emerald,
                      ),
                      HubMetricItem(
                        label: 'Lợi nhuận',
                        value: formatVnd(grossProfit),
                        color: FoodBeerColors.espresso,
                      ),
                      HubMetricItem(
                        label: 'Tạm tính',
                        value: formatVnd(provisional),
                        color: FoodBeerColors.terracotta,
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  RoleIconGridPanel(
                    title: 'QUẢN TRỊ HỆ THỐNG',
                    items: [
                      RoleModuleCard(
                        icon: Icons.bar_chart_rounded,
                        title: 'Doanh thu',
                        accentColor: FoodBeerColors.emerald,
                        iconBgColor: const Color(0xFFECFDF5),
                        onTap: () => setState(() => _activeModule = 'finance'),
                      ),
                      RoleModuleCard(
                        icon: Icons.inventory_2_rounded,
                        title: 'COGS & Món',
                        accentColor: FoodBeerColors.terracotta,
                        iconBgColor: FoodBeerColors.terracottaSoft,
                        onTap: () => setState(() => _activeModule = 'cogs'),
                      ),
                      RoleModuleCard(
                        icon: Icons.manage_accounts_rounded,
                        title: 'Tài khoản',
                        accentColor: FoodBeerColors.espresso,
                        iconBgColor: FoodBeerColors.cream,
                        onTap: () => setState(() => _activeModule = 'users'),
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
                        icon: Icons.admin_panel_settings_rounded,
                        title: 'Hệ thống',
                        accentColor: FoodBeerColors.amber,
                        iconBgColor: const Color(0xFFFFFBEB),
                        onTap: () => setState(() => _activeModule = 'system'),
                      ),
                      RoleModuleCard(
                        icon: Icons.person_outline_rounded,
                        title: 'Hồ sơ',
                        accentColor: FoodBeerColors.muted,
                        iconBgColor: FoodBeerColors.cream,
                        onTap: _openProfile,
                      ),
                    ],
                  ),
                ],
              ),
            ),
    );
  }

  Widget _buildFinanceTab() {
    final summary = (_dashboard?['summary'] as Map<String, dynamic>?) ?? {};
    final cogs = (_dashboard?['cogsSummary'] as Map<String, dynamic>?) ?? {};
    final paid = (summary['paidRevenue'] ?? 0) as num;
    final provisional = (summary['provisionalRevenue'] ?? 0) as num;
    final totalCogs = (cogs['totalCogs'] ?? 0) as num;
    final grossProfit = (cogs['grossProfit'] ?? (paid - totalCogs)) as num;
    final marginPct = paid > 0 ? ((grossProfit / paid) * 100).toStringAsFixed(1) : '0.0';
    final breakdown = (_dashboard?['paymentBreakdown'] as Map<String, dynamic>?) ?? {};
    final cashPay = (breakdown['CASH'] ?? 0) as num;
    final qrPay = (breakdown['VIETQR'] ?? 0) as num;
    final cardPay = (breakdown['CARD'] ?? 0) as num;
    final walletPay = (breakdown['WALLET'] ?? 0) as num;
    final totalPay = cashPay + qrPay + cardPay + walletPay;
    final maxFinVal = [paid, provisional, totalCogs, grossProfit, 1]
        .reduce((a, b) => a > b ? a : b);

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          // Banner tài chính đặc quyền Admin
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: FoodBeerColors.espresso,
              borderRadius: BorderRadius.circular(24),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'LỢI NHUẬN GỘP THỰC THU (ADMIN ONLY)',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.9,
                    color: Color(0xFFFFB28F),
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  formatVnd(grossProfit),
                  style: const TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w900,
                    fontFeatures: [FontFeature.tabularFigures()],
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Biên lợi nhuận gộp: $marginPct% • Giá vốn COGS: ${formatVnd(totalCogs)}',
                  style: const TextStyle(fontSize: 12.5, color: Color(0xFFD6C9BD)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _kpiCard('Doanh thu đã thu', formatVnd(paid), FoodBeerColors.emerald),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _kpiCard(
                    'Tạm tính đang ăn', formatVnd(provisional), FoodBeerColors.terracotta),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _kpiCard('Tổng giá vốn COGS', formatVnd(totalCogs), FoodBeerColors.amber),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _kpiCard(
                  'Tổng tài khoản',
                  '${_users.length} nhân sự',
                  FoodBeerColors.espresso,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          // Biểu đồ cột so sánh tài chính đồng bộ với Web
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
                  'Biểu đồ So sánh Tài chính hôm nay',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 2),
                const Text(
                  'Tạm tính • Thực thu • Giá vốn COGS • Lãi gộp',
                  style: TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  height: 146,
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      _verticalBarCol('Tạm tính', provisional, maxFinVal, FoodBeerColors.terracotta),
                      _verticalBarCol('Thực thu', paid, maxFinVal, FoodBeerColors.emerald),
                      _verticalBarCol('COGS', totalCogs, maxFinVal, const Color(0xFF94A3B8)),
                      _verticalBarCol('Lãi gộp', grossProfit, maxFinVal, FoodBeerColors.espresso),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          // Biểu đồ thanh phân tách phương thức thanh toán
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
                  'Cơ cấu Dòng tiền thanh toán',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 12),
                _ratioRow('Tiền mặt', cashPay, totalPay, FoodBeerColors.emerald),
                const SizedBox(height: 8),
                _ratioRow('VietQR tự động', qrPay, totalPay, FoodBeerColors.terracotta),
                const SizedBox(height: 8),
                _ratioRow('Thẻ POS / Ví ĐT', cardPay + walletPay, totalPay, const Color(0xFF0EA5E9)),
              ],
            ),
          ),
          const SizedBox(height: 18),
          const Text(
            'Top món có biên lợi nhuận cao',
            style: TextStyle(
              fontSize: 15.5,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 10),
          ..._menu.take(5).map((raw) {
            final m = raw as Map<String, dynamic>;
            final price = (m['price'] ?? 0) as num;
            final cost = (m['costCogs'] ?? 0) as num;
            final profit = price - cost;
            final itemMargin = price > 0 ? ((profit / price) * 100).round() : 0;
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              (m['name'] ?? '').toString(),
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            Text(
                              'Bán: ${formatVnd(price)} • Vốn: ${formatVnd(cost)}',
                              style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            '+${formatVnd(profit)}',
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w900,
                              fontFeatures: [FontFeature.tabularFigures()],
                              color: FoodBeerColors.emerald,
                            ),
                          ),
                          Text(
                            'Biên $itemMargin%',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(
                      value: (itemMargin / 100).clamp(0.03, 1.0),
                      minHeight: 5,
                      backgroundColor: const Color(0xFFF3ECE1),
                      valueColor: const AlwaysStoppedAnimation<Color>(FoodBeerColors.emerald),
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

  Widget _verticalBarCol(String label, num value, num maxVal, Color color) {
    final ratio = maxVal > 0 ? (value / maxVal).clamp(0.0, 1.0) : 0.0;
    final barHeight = value > 0 ? (ratio * 84).clamp(10.0, 84.0) : 4.0;
    final shortVal = value >= 1000000
        ? '${(value / 1000000).toStringAsFixed(1)}tr'
        : value >= 1000
            ? '${(value / 1000).round()}k'
            : '${value.round()}đ';
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 5),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            Text(
              shortVal,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                fontFeatures: [FontFeature.tabularFigures()],
                color: FoodBeerColors.espresso,
              ),
            ),
            const SizedBox(height: 6),
            Container(
              height: 86,
              width: 34,
              alignment: Alignment.bottomCenter,
              decoration: BoxDecoration(
                color: FoodBeerColors.cream,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Container(
                height: barHeight,
                width: 34,
                decoration: BoxDecoration(
                  color: color,
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: FoodBeerColors.muted,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _ratioRow(String label, num value, num total, Color color) {
    final pct = total > 0 ? ((value / total) * 100).round() : 0;
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: FoodBeerColors.espresso,
              ),
            ),
            Text(
              '${formatVnd(value)} ($pct%)',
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
            value: total > 0 ? (value / total).clamp(0.0, 1.0) : 0.0,
            minHeight: 7,
            backgroundColor: const Color(0xFFF3ECE1),
            valueColor: AlwaysStoppedAnimation<Color>(color),
          ),
        ),
      ],
    );
  }

  Widget _buildUsersTab() {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Tài khoản RBAC (${_users.length})',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              FilledButton.icon(
                onPressed: _openCreateUserSheet,
                icon: const Icon(Icons.person_add_alt_1_rounded, size: 17),
                label: const Text('Thêm TK'),
                style: FilledButton.styleFrom(
                  backgroundColor: FoodBeerColors.terracotta,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          ..._users.map((raw) {
            final u = raw as Map<String, dynamic>;
            final active = u['isActive'] != false;
            final isMe = u['id'] == widget.user['id'];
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
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: active ? FoodBeerColors.terracottaSoft : const Color(0xFFF3EFEA),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      getCleanInitials(
                        (u['fullName'] ?? '').toString(),
                        (u['username'] ?? '').toString(),
                      ),
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 13,
                        color: active ? FoodBeerColors.terracotta : FoodBeerColors.subtle,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (u['fullName'] ?? '').toString(),
                          style: const TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w800,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                        Text(
                          '@${u['username']} • ${u['role']}${active ? '' : ' • Đã khóa'}',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: active ? FoodBeerColors.muted : FoodBeerColors.rose,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (!isMe)
                    OutlinedButton(
                      onPressed: () => _toggleUserLock(u),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: active ? FoodBeerColors.rose : FoodBeerColors.emerald,
                        side: const BorderSide(color: FoodBeerColors.border),
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      child: Text(active ? 'Khóa' : 'Mở khóa',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildSystemTab() {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Container(
            margin: const EdgeInsets.only(bottom: 14),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Row(
              children: [
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Hình ảnh & Không gian Khu vực',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      SizedBox(height: 2),
                      Text(
                        'Thêm/sửa ảnh Sân vườn, Phòng lạnh, VIP hiển thị khi đặt bàn',
                        style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: () => showZoneSpaceManagerSheet(
                    context: context,
                    api: widget.api,
                    onSnack: _snack,
                  ),
                  icon: const Icon(Icons.photo_library_outlined, size: 16),
                  label: const Text('Quản lý'),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Cấu hình Ngân hàng VietQR',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _bankCodeCtrl,
                  decoration: const InputDecoration(labelText: 'Mã ngân hàng (VD: VCB, MB, TCB)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _bankAccCtrl,
                  decoration: const InputDecoration(labelText: 'Số tài khoản'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _bankNameCtrl,
                  decoration: const InputDecoration(labelText: 'Tên chủ tài khoản'),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _savingBank ? null : _saveBankConfig,
                    style: FilledButton.styleFrom(
                      backgroundColor: FoodBeerColors.espresso,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(_savingBank ? 'Đang lưu...' : 'Lưu thông tin VietQR'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          Text(
            'Nhật ký kiểm toán bất biến (${_auditLogs.length})',
            style: const TextStyle(
              fontSize: 15.5,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 10),
          ..._auditLogs.map((raw) {
            final log = raw as Map<String, dynamic>;
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        (log['action'] ?? '').toString(),
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.terracotta,
                        ),
                      ),
                      Text(
                        (log['actor']?['username'] ?? 'system').toString(),
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontFamily: 'monospace',
                          color: FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Text(
                    '${log['entity']} • ${log['entityId'] ?? ''}',
                    style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _kpiCard(String title, String value, Color accent) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted)),
          const SizedBox(height: 6),
          Align(
            alignment: Alignment.centerRight,
            child: Text(
              value,
              style: TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.w900,
                fontFeatures: const [FontFeature.tabularFigures()],
                color: accent,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
