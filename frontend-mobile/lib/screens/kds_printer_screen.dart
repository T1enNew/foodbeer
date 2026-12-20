import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/web_chrome.dart';
import 'profile_screen.dart';

/// Giao diện RIÊNG cho vai trò KDS (Bếp nóng / Quầy Bar & Máy in nhiệt ảo 80mm), đồng bộ Web /kds
class KdsPrinterScreen extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic> user;
  final void Function(Map<String, dynamic> updatedUser) onUserUpdated;
  final VoidCallback onLogout;

  const KdsPrinterScreen({
    super.key,
    required this.api,
    required this.user,
    required this.onUserUpdated,
    required this.onLogout,
  });

  @override
  State<KdsPrinterScreen> createState() => _KdsPrinterScreenState();
}

class _KdsPrinterScreenState extends State<KdsPrinterScreen> {
  // null = KDS Hub; 'kds' | 'printer'
  String? _activeModule;
  String _stationFilter = 'ALL'; // ALL | KITCHEN | BAR
  List<dynamic> _kdsItems = [];
  List<dynamic> _printJobs = [];
  bool _loading = true;
  Timer? _poller;

  @override
  void initState() {
    super.initState();
    _refresh();
    _poller = Timer.periodic(const Duration(seconds: 4), (_) => _refresh(silent: true));
  }

  @override
  void dispose() {
    _poller?.cancel();
    super.dispose();
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final kds = await widget.api.get('/orders/kds') as List<dynamic>;
      final jobs = await widget.api.get('/print/jobs') as List<dynamic>;
      if (mounted) {
        setState(() {
          _kdsItems = kds;
          _printJobs = jobs;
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

  Future<void> _updateStatus(String itemId, String nextStatus) async {
    try {
      await widget.api.patch('/orders/items/$itemId/status', {'status': nextStatus});
      _snack('Đã chuyển trạng thái → $nextStatus');
      _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _testPrint() async {
    try {
      await widget.api.post('/print/test');
      _snack('Đã phát phiếu in thử 80mm!');
      _refresh(silent: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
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
    final fullName = (widget.user['fullName'] ?? widget.user['username'] ?? '').toString();
    final initials = getCleanInitials(fullName, (widget.user['username'] ?? '').toString());
    final kitchenCount = _kdsItems
        .where((x) =>
            x['status'] != 'SERVED' &&
            (x['station'] ?? x['menuItem']?['station'] ?? 'KITCHEN') == 'KITCHEN')
        .length;
    final barCount = _kdsItems
        .where((x) =>
            x['status'] != 'SERVED' &&
            (x['station'] ?? x['menuItem']?['station'] ?? 'KITCHEN') == 'BAR')
        .length;

    if (_activeModule != null) {
      final isKds = _activeModule == 'kds';
      return PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) setState(() => _activeModule = null);
        },
        child: Scaffold(
          appBar: ModuleSubAppBar(
            title: isKds ? 'Hàng đợi Chế biến' : 'Máy in nhiệt ảo 80mm',
            subtitle: isKds
                ? 'Cập nhật tiến độ món Realtime'
                : 'Xem & in phiếu bếp/bar/tạm tính không cần máy in',
            onBack: () => setState(() => _activeModule = null),
            onRefresh: _refresh,
          ),
          body: isKds ? _buildKdsTab() : _buildPrinterTab(),
        ),
      );
    }

    // MÀN HÌNH CHÍNH: KDS SOFT-UI ICON DASHBOARD
    return Scaffold(
      appBar: WebRoleAppBar(
        roleEyebrow: 'KDS',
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
                        label: 'Bếp nóng',
                        value: '$kitchenCount món',
                        color: FoodBeerColors.terracotta,
                      ),
                      HubMetricItem(
                        label: 'Quầy Bar',
                        value: '$barCount món',
                        color: FoodBeerColors.amber,
                      ),
                      HubMetricItem(
                        label: 'In 80mm',
                        value: '${_printJobs.length} phiếu',
                        color: FoodBeerColors.emerald,
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  RoleIconGridPanel(
                    title: 'KHU VỰC BẾP & MÁY IN',
                    items: [
                      RoleModuleCard(
                        icon: Icons.local_fire_department_rounded,
                        title: 'Bếp nóng',
                        badgeCount: kitchenCount,
                        onTap: () => setState(() {
                          _stationFilter = 'KITCHEN';
                          _activeModule = 'kds';
                        }),
                      ),
                      RoleModuleCard(
                        icon: Icons.sports_bar_rounded,
                        title: 'Quầy Bar',
                        accentColor: FoodBeerColors.amber,
                        iconBgColor: const Color(0xFFFFFBEB),
                        badgeCount: barCount,
                        onTap: () => setState(() {
                          _stationFilter = 'BAR';
                          _activeModule = 'kds';
                        }),
                      ),
                      RoleModuleCard(
                        icon: Icons.print_rounded,
                        title: 'In 80mm',
                        accentColor: FoodBeerColors.emerald,
                        iconBgColor: const Color(0xFFECFDF5),
                        badgeCount: _printJobs.length,
                        onTap: () => setState(() => _activeModule = 'printer'),
                      ),
                      RoleModuleCard(
                        icon: Icons.person_outline_rounded,
                        title: 'Hồ sơ',
                        accentColor: FoodBeerColors.espresso,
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

  Widget _buildKdsTab() {
    final filtered = _kdsItems.where((item) {
      if (_stationFilter == 'ALL') return true;
      return (item['station'] ?? item['menuItem']?['station'] ?? 'KITCHEN') == _stationFilter;
    }).toList();

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Row(
            children: [
              _filterPill('ALL', 'Tất cả (${_kdsItems.length})'),
              const SizedBox(width: 8),
              _filterPill('KITCHEN', '🔥 Bếp nóng'),
              const SizedBox(width: 8),
              _filterPill('BAR', '🍺 Quầy Bar'),
            ],
          ),
          const SizedBox(height: 14),
          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Hiện chưa có món nào trong hàng đợi chế biến.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 14),
              ),
            )
          else
            ...filtered.map((raw) {
              final it = raw as Map<String, dynamic>;
              final status = (it['status'] ?? 'SENT_TO_KITCHEN').toString();
              final tableName =
                  it['batch']?['order']?['session']?['table']?['name']?.toString() ?? 'Bàn';
              final station = (it['station'] ?? it['menuItem']?['station'] ?? 'KITCHEN').toString();

              String? nextStatus;
              String nextLabel = '';
              Color btnColor = FoodBeerColors.terracotta;
              if (status == 'SENT_TO_KITCHEN') {
                nextStatus = 'PREPARING';
                nextLabel = 'Bắt đầu làm';
                btnColor = FoodBeerColors.amber;
              } else if (status == 'PREPARING') {
                nextStatus = 'READY';
                nextLabel = 'Báo Sẵn sàng';
                btnColor = FoodBeerColors.emerald;
              } else if (status == 'READY') {
                nextStatus = 'SERVED';
                nextLabel = 'Đã lên bàn';
                btnColor = FoodBeerColors.espresso;
              }

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(
                    color: status == 'READY' ? FoodBeerColors.emerald : FoodBeerColors.border,
                    width: status == 'READY' ? 1.6 : 1,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                              decoration: BoxDecoration(
                                color: FoodBeerColors.terracottaSoft,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                tableName,
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.terracotta,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              station == 'BAR' ? 'Quầy Bar' : 'Bếp nóng',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                          ],
                        ),
                        Text(
                          status,
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                            color: status == 'READY'
                                ? FoodBeerColors.emerald
                                : FoodBeerColors.amber,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      '${it['qty']}x ${it['itemNameSnapshot']}',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    if (it['note'] != null && it['note'].toString().isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        'Ghi chú: ${it['note']}',
                        style: const TextStyle(
                          fontSize: 13,
                          fontStyle: FontStyle.italic,
                          color: FoodBeerColors.terracotta,
                        ),
                      ),
                    ],
                    if (nextStatus != null) ...[
                      const SizedBox(height: 12),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton(
                          onPressed: () => _updateStatus(it['id'].toString(), nextStatus!),
                          style: FilledButton.styleFrom(
                            backgroundColor: btnColor,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: Text(
                            nextLabel,
                            style: const TextStyle(fontWeight: FontWeight.w800),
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

  Widget _filterPill(String code, String label) {
    final active = _stationFilter == code;
    return ChoiceChip(
      label: Text(label),
      selected: active,
      selectedColor: FoodBeerColors.espresso,
      backgroundColor: Colors.white,
      side: BorderSide(color: active ? FoodBeerColors.espresso : FoodBeerColors.border),
      labelStyle: TextStyle(
        fontSize: 12.5,
        fontWeight: FontWeight.w700,
        color: active ? Colors.white : FoodBeerColors.muted,
      ),
      onSelected: (_) => setState(() => _stationFilter = code),
    );
  }

  Widget _buildPrinterTab() {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Phiếu nhiệt ảo 80mm (${_printJobs.length})',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              OutlinedButton.icon(
                onPressed: _testPrint,
                icon: const Icon(Icons.print_outlined, size: 16),
                label: const Text('In thử'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: FoodBeerColors.terracotta,
                  backgroundColor: Colors.white,
                  side: const BorderSide(color: FoodBeerColors.border),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (_printJobs.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Chưa có phiếu in 80mm nào được phát.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted),
              ),
            )
          else
            ..._printJobs.map((raw) {
              final job = raw as Map<String, dynamic>;
              return Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFEFA),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${job['type']} • ${job['station'] ?? 'CASHIER'}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                        Text(
                          (job['status'] ?? 'PRINTED').toString(),
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.emerald,
                          ),
                        ),
                      ],
                    ),
                    const Divider(height: 18, color: FoodBeerColors.border),
                    Text(
                      (job['contentText'] ?? job['payload'] ?? '').toString(),
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 12.5,
                        height: 1.45,
                        color: FoodBeerColors.espresso,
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
}
