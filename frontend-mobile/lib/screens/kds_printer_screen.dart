import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/local_notification_service.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/role_hub_widgets.dart';
import '../widgets/web_chrome.dart';
import 'notifications_screen.dart';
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
  String _statusFilter = 'ALL'; // ALL | SENT_TO_KITCHEN | PREPARING | READY
  List<dynamic> _kdsItems = [];
  List<dynamic> _printJobs = [];
  List<dynamic> _serverNotifications = [];
  bool _loading = true;
  Timer? _poller;
  Timer? _rtDebounce;
  StreamSubscription<RealtimeEvent>? _rtSub;

  @override
  void initState() {
    super.initState();
    _refresh();
    _rtSub = RealtimeSocketService.instance.stream.listen((ev) {
      if (!mounted) return;
      if (ev.event == 'kds:updated' ||
          ev.event == 'print:new' ||
          ev.event == 'order:updated' ||
          ev.event == 'notification:new' ||
          ev.event == 'schedules:updated' ||
          ev.event == 'connect') {
        _rtDebounce?.cancel();
        _rtDebounce = Timer(const Duration(milliseconds: 100), () {
          if (mounted) _refresh(silent: true);
        });
      }
    });
    _poller = Timer.periodic(const Duration(seconds: 30), (_) => _refresh(silent: true));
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
      final kds = await widget.api.get('/orders/kds') as List<dynamic>;
      final jobs = await widget.api.get('/print/jobs') as List<dynamic>;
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
          _kdsItems = kds;
          _printJobs = jobs;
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
    final activeKds = _kdsItems.where((x) => x['status'] != 'SERVED').toList();

    final bottomNav = WebBottomNavBar(
      currentIndex: _activeModule == 'printer'
          ? 2
          : _activeModule == 'kds'
              ? 1
              : 0,
      onTap: (idx) {
        if (idx == 3) {
          _openProfile();
          return;
        }
        setState(() {
          if (idx == 0) {
            _activeModule = null;
          } else if (idx == 1) {
            _activeModule = 'kds';
          } else if (idx == 2) {
            _activeModule = 'printer';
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
          icon: Icons.restaurant_outlined,
          activeIcon: Icons.restaurant_rounded,
          label: 'Khu Bếp',
          badge: activeKds.length,
        ),
        WebNavItem(
          icon: Icons.print_outlined,
          activeIcon: Icons.print_rounded,
          label: 'In 80mm',
          badge: _printJobs.length,
        ),
        const WebNavItem(
          icon: Icons.person_outline_rounded,
          activeIcon: Icons.person_rounded,
          label: 'Hồ sơ',
        ),
      ],
    );

    if (_activeModule != null) {
      final isKds = _activeModule == 'kds';
      return PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) setState(() => _activeModule = null);
        },
        child: Scaffold(
          appBar: ModuleSubAppBar(
            title: isKds ? 'Hàng đợi Khu Bếp' : 'Máy in nhiệt ảo 80mm',
            subtitle: isKds
                ? 'Cập nhật tiến độ món Realtime'
                : 'Xem & in phiếu bếp / tạm tính không cần máy in',
            onBack: () => setState(() => _activeModule = null),
            onRefresh: _refresh,
          ),
          body: isKds ? _buildKdsTab() : _buildPrinterTab(),
          bottomNavigationBar: bottomNav,
        ),
      );
    }

    // MÀN HÌNH CHÍNH: KDS BRIEFING DASHBOARD + HÀNG ĐỢI CHẾ BIẾN ƯU TIÊN
    final queuedItems =
        activeKds.where((x) => x['status'] == 'SENT_TO_KITCHEN').toList();
    final prepItems =
        activeKds.where((x) => x['status'] == 'PREPARING').toList();
    final readyItems = activeKds.where((x) => x['status'] == 'READY').toList();
    final totalActive = activeKds.length;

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
          actionLabel: 'Xem hồ sơ',
          onTap: _openProfile,
        );
      }),
      ...queuedItems.take(5).map((item) {
        final tableName =
            (item['batch']?['order']?['session']?['table']?['name'] ?? 'Bàn').toString();
        return AppNotificationItem(
          id: 'kds-${item['id']}',
          title: 'Món mới: ${item['qty']}x ${item['itemNameSnapshot']}',
          message:
              '$tableName${(item['note'] ?? '').toString().isNotEmpty ? ' • Ghi chú: ${item['note']}' : ''}',
          category: 'urgent',
          timeLabel: 'Chờ chế biến',
          icon: Icons.restaurant_rounded,
          accentColor: FoodBeerColors.terracotta,
          actionLabel: 'Làm ngay',
          onTap: () => setState(() {
            _statusFilter = 'SENT_TO_KITCHEN';
            _activeModule = 'kds';
          }),
        );
      }),
      ..._printJobs.take(3).map((job) => AppNotificationItem(
            id: 'prt-${job['id']}',
            title: (job['title'] ?? 'Phiếu in 80mm').toString(),
            message: 'Loại ${job['type'] ?? ''}',
            category: 'system',
            timeLabel: 'Máy in 80mm',
            icon: Icons.print_rounded,
            accentColor: FoodBeerColors.emerald,
            actionLabel: 'Xem phiếu',
            onTap: () => setState(() => _activeModule = 'printer'),
          )),
    ];

    final unreadBellCount =
        notifications.where((n) => !n.initiallyRead).length;

    void openNotifications() {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => NotificationsScreen(
            roleLabel: 'KHU BẾP (KDS)',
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
        roleEyebrow: 'KDS',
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
                  // 1. Hero Briefing Khu Bếp
                  RoleBriefingHero(
                    badgeText: 'KHU BẾP (KDS)',
                    title: '${vietnameseGreeting()}, $fullName!',
                    subtitle: totalActive > 0
                        ? 'Hiện có ${queuedItems.length} món mới chờ làm • ${prepItems.length} món đang chế biến.'
                        : 'Hàng đợi đang trống — sẵn sàng tiếp nhận order mới từ các bàn.',
                    gradientColors: const [Color(0xFF5A1F10), Color(0xFFA63D17)],
                    badgeAccent: const Color(0xFFFDE68A),
                    metrics: [
                      HubMetricItem(label: 'Chờ làm', value: '${queuedItems.length} món'),
                      HubMetricItem(label: 'Đang làm', value: '${prepItems.length} món'),
                      HubMetricItem(label: 'Sẵn sàng', value: '${readyItems.length} món'),
                    ],
                  ),
                  const SizedBox(height: 18),

                  // 2. Món cần chế biến ngay
                  RoleSectionHeader(
                    title: 'Cần chế biến ngay',
                    badge: '$totalActive món',
                    actionLabel: 'Mở hàng đợi',
                    onAction: () => setState(() {
                      _statusFilter = 'ALL';
                      _activeModule = 'kds';
                    }),
                  ),
                  const SizedBox(height: 10),
                  if (activeKds.isEmpty)
                    RoleTaskTile(
                      icon: Icons.check_circle_rounded,
                      accentColor: FoodBeerColors.emerald,
                      title: 'Chưa có món đang chờ chế biến',
                      subtitle: 'Món khách đặt sẽ xuất hiện tự động kèm âm báo tại đây.',
                      onTap: () => setState(() => _activeModule = 'kds'),
                    )
                  else
                    ...activeKds.take(4).map((item) {
                      final tableName =
                          (item['batch']?['order']?['session']?['table']?['name'] ?? 'Bàn')
                              .toString();
                      final batchNo = item['batch']?['batchNo'] ?? 1;
                      final status = (item['status'] ?? '').toString();
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: RoleTaskTile(
                          icon: Icons.restaurant_rounded,
                          accentColor: status == 'READY'
                              ? FoodBeerColors.emerald
                              : FoodBeerColors.terracotta,
                          title: '${item['qty']}x ${item['itemNameSnapshot']} ($tableName)',
                          subtitle:
                              'Đợt #$batchNo${(item['note'] ?? '').toString().isNotEmpty ? ' • Note: ${item['note']}' : ''}',
                          trailingTag: status == 'SENT_TO_KITCHEN'
                              ? 'Chờ làm'
                              : status == 'PREPARING'
                                  ? 'Đang làm'
                                  : 'Sẵn sàng',
                          onTap: () => setState(() {
                            _statusFilter = 'ALL';
                            _activeModule = 'kds';
                          }),
                        ),
                      );
                    }),

                  const SizedBox(height: 16),

                  // 4. Phiếu in 80mm gần nhất
                  RoleSectionHeader(
                    title: 'Phiếu in nhiệt 80mm mới nhất',
                    badge: '${_printJobs.length}',
                    actionLabel: 'Máy in ảo',
                    onAction: () => setState(() => _activeModule = 'printer'),
                  ),
                  const SizedBox(height: 10),
                  if (_printJobs.isEmpty)
                    RoleTaskTile(
                      icon: Icons.print_outlined,
                      accentColor: FoodBeerColors.subtle,
                      title: 'Chưa có phiếu in mới',
                      subtitle: 'Bấm vào Máy in ảo 80mm để xem hoặc in thử phiếu nhiệt.',
                      onTap: () => setState(() => _activeModule = 'printer'),
                    )
                  else
                    ..._printJobs.take(2).map((job) => Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: RoleTaskTile(
                            icon: Icons.receipt_long_rounded,
                            accentColor: FoodBeerColors.emerald,
                            title: (job['title'] ?? 'Phiếu in 80mm').toString(),
                            subtitle: 'Trạm: ${job['station'] ?? 'KITCHEN'} • ${job['type'] ?? ''}',
                            trailingTag: '80mm',
                            onTap: () => setState(() => _activeModule = 'printer'),
                          ),
                        )),

                  const SizedBox(height: 14),

                  RoleIconGridPanel(
                    title: 'KHU BẾP & MÁY IN',
                    items: [
                      RoleModuleCard(
                        icon: Icons.restaurant_rounded,
                        title: 'Hàng đợi Bếp',
                        badgeCount: totalActive,
                        onTap: () => setState(() {
                          _statusFilter = 'ALL';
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
                    ],
                  ),
                ],
              ),
            ),
      bottomNavigationBar: bottomNav,
    );
  }

  Widget _buildKdsTab() {
    final filtered = _kdsItems.where((item) {
      if (_statusFilter == 'ALL') return true;
      return (item['status'] ?? 'SENT_TO_KITCHEN').toString() == _statusFilter;
    }).toList();

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _filterPill('ALL', 'Tất cả (${_kdsItems.length})'),
                const SizedBox(width: 8),
                _filterPill('SENT_TO_KITCHEN', 'Chờ làm'),
                const SizedBox(width: 8),
                _filterPill('PREPARING', 'Đang làm'),
                const SizedBox(width: 8),
                _filterPill('READY', 'Sẵn sàng'),
              ],
            ),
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
              final batchNo = it['batch']?['batchNo'] ?? 1;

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
                              'Đợt #$batchNo',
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
    final active = _statusFilter == code;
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
      onSelected: (_) => setState(() => _statusFilter = code),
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
