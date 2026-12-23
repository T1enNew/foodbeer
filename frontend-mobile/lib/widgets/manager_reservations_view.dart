import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Module Quản lý Đặt bàn tách riêng trên Flutter Mobile (đồng bộ 100% với Web ManagerReservationsModule):
/// - Thống kê 4 chỉ số (Tổng lịch, Bàn thường, Bàn + Món, Cọc VietQR đã thu)
/// - Bộ lọc nhanh + ô tìm kiếm theo mã/tên/SĐT
/// - 2 thiết kế thẻ khác biệt hoàn toàn giữa Đặt bàn thường (viền Espresso gọn nhẹ)
///   và Đặt bàn + Chọn món (viền Terracotta nổi bật có danh sách món, trạng thái cọc QR & số tiền còn thu)
class ManagerReservationsView extends StatefulWidget {
  final ApiClient api;
  /// Quản lý/Admin có đầy đủ quyền xếp bàn, gia hạn, nhả bàn, cọc, hủy; Nhân viên chỉ xem & check-in đón khách
  final bool isManager;
  final List<dynamic> reservations;
  final List<dynamic> tables;
  final List<dynamic> staffUsers;
  final List<dynamic> schedules;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const ManagerReservationsView({
    super.key,
    required this.api,
    this.isManager = true,
    required this.reservations,
    this.tables = const [],
    this.staffUsers = const [],
    this.schedules = const [],
    required this.onRefresh,
    required this.onSnack,
  });

  @override
  State<ManagerReservationsView> createState() => _ManagerReservationsViewState();
}

class _ManagerReservationsViewState extends State<ManagerReservationsView> {
  String _filter = 'ALL'; // ALL | STANDARD | PRE_ORDER | PENDING_DEPOSIT | CONFIRMED
  String _search = '';
  String? _busyId;
  final Set<String> _expandedIds = {};

  void _toggleExpand(String id) {
    setState(() {
      if (_expandedIds.contains(id)) {
        _expandedIds.remove(id);
      } else {
        _expandedIds.add(id);
      }
    });
  }

  String _statusLabel(String status, bool isPreOrder) {
    if (status == 'PENDING_DEPOSIT') return 'Chờ cọc QR';
    if (status == 'CONFIRMED') return isPreOrder ? 'Đã cọc QR' : 'Đã xác nhận';
    if (status == 'CHECKED_IN') return 'Đã nhận bàn';
    if (status == 'NO_SHOW') return 'Không đến';
    if (status == 'CANCELLED') return 'Đã hủy';
    return status;
  }

  String? _dispositionLabel(dynamic disp) {
    final s = disp?.toString();
    if (s == 'PRESERVED') return 'Đã nhả bàn • Bảo lưu cọc';
    if (s == 'FORFEITED') return 'Không hoàn cọc (No-show)';
    if (s == 'PARTIAL_REFUND') return 'Giữ 30% phí NL • Hoàn 70%';
    if (s == 'REFUNDED') return 'Hoàn cọc 100%';
    return null;
  }

  String _fmtTimeOnly(String? iso) {
    if (iso == null || iso.isEmpty) return '';
    final d = DateTime.tryParse(iso)?.toLocal();
    if (d == null) return '';
    return '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  }

  Future<void> _extendHold(Map<String, dynamic> r, int minutes) async {
    setState(() => _busyId = r['id'].toString());
    try {
      final res = await widget.api.patch('/reservations/${r['id']}/extend-hold', {
        'minutes': minutes,
      }) as Map<String, dynamic>;
      final untilStr = _fmtTimeOnly(res['holdUntil']?.toString());
      widget.onSnack(
        'Đã gia hạn +${minutes}p cho ${r['guestName']} đến $untilStr!',
      );
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _releaseTableOnly(Map<String, dynamic> r) async {
    setState(() => _busyId = r['id'].toString());
    try {
      await widget.api.post('/reservations/${r['id']}/release-table', {});
      widget.onSnack(
        'Đã nhả bàn cho khách vãng lai — vẫn bảo lưu đơn & tiền cọc của ${r['guestName']}!',
      );
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _executeMarkNoShow(
    Map<String, dynamic> r, {
    String? disposition,
    String? reason,
  }) async {
    setState(() => _busyId = r['id'].toString());
    try {
      await widget.api.post('/reservations/${r['id']}/no-show', {
        if (disposition != null) 'depositDisposition': disposition,
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      widget.onSnack('Đã đánh dấu không đến (No-show) & nhả bàn cho ${r['code']}.');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _handleNoShowTap(Map<String, dynamic> r) async {
    final isPaid =
        r['isPaidPreOrder'] == true || (r['type'] == 'PRE_ORDER' && r['depositPaidAt'] != null);
    if (!isPaid) {
      await _executeMarkNoShow(r);
      return;
    }

    String selected = r['isFullyPrepaid'] == true ? 'PARTIAL_REFUND' : 'FORFEITED';
    final reasonCtrl = TextEditingController();
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          Widget optionTile(String val, String title, String sub) {
            final active = selected == val;
            return InkWell(
              onTap: () => setSheetState(() => selected = val),
              borderRadius: BorderRadius.circular(14),
              child: Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: active ? const Color(0xFFFFF8F3) : Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: active ? FoodBeerColors.terracotta : FoodBeerColors.border,
                    width: active ? 1.5 : 1,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      sub,
                      style: const TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
                    ),
                  ],
                ),
              ),
            );
          }

          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                18,
                14,
                18,
                MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Xác nhận Không đến (No-show)',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${r['code']} • ${r['guestName']} • Đã cọc ${formatVnd((r['depositAmount'] ?? 0) as num)}',
                    style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                  ),
                  const SizedBox(height: 12),
                  optionTile(
                    'FORFEITED',
                    'Không hoàn cọc (mất cọc giữ chỗ)',
                    'Chuẩn cho đơn cọc 30% sau khi đã quá giờ ân hạn.',
                  ),
                  optionTile(
                    'PARTIAL_REFUND',
                    'Giữ 30% phí nguyên liệu • Hoàn 70%',
                    'Dùng khi khách đã thanh toán 100% trước nhưng bếp chưa ra món.',
                  ),
                  optionTile(
                    'REFUNDED',
                    'Hoàn cọc 100% (duyệt ngoại lệ)',
                    'Quản lý đồng ý hoàn đủ trong tình huống bất khả kháng.',
                  ),
                  TextField(
                    controller: reasonCtrl,
                    decoration: const InputDecoration(
                      hintText: 'Ghi chú (VD: Gọi 3 lần không bắt máy sau 19:30)...',
                      contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    ),
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.rose,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: const Text('Xác nhận No-show & Nhả bàn'),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    final reasonText = reasonCtrl.text;
    reasonCtrl.dispose();
    if (confirmed == true) {
      await _executeMarkNoShow(r, disposition: selected, reason: reasonText);
    }
  }

  String _fmtDateTime(String iso) {
    final d = DateTime.tryParse(iso)?.toLocal();
    if (d == null) return iso;
    final hh = d.hour.toString().padLeft(2, '0');
    final mm = d.minute.toString().padLeft(2, '0');
    final dd = d.day.toString().padLeft(2, '0');
    final mo = d.month.toString().padLeft(2, '0');
    return '$hh:$mm • $dd/$mo';
  }

  Future<void> _updateStatus(Map<String, dynamic> r, String status) async {
    setState(() => _busyId = r['id'].toString());
    try {
      await widget.api.patch('/reservations/${r['id']}/status', {
        'status': status,
        if (status == 'CANCELLED') 'reason': 'Quản lý hủy lịch trên App Mobile',
      });
      widget.onSnack(
        status == 'CHECKED_IN'
            ? 'Đã check-in khách ${r['guestName']} (${r['code']})!'
            : 'Đã hủy lịch đặt bàn ${r['code']}.',
      );
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _executeCheckIn(Map<String, dynamic> r, String tableId) async {
    setState(() => _busyId = r['id'].toString());
    try {
      final res = await widget.api.post('/reservations/${r['id']}/check-in', {
        'tableId': tableId,
      }) as Map<String, dynamic>;
      final tblName = (res['table']?['name'] ?? 'bàn').toString();
      final preCount = (res['preOrderItemCount'] ?? 0) as int;
      final dep = (res['depositDeducted'] ?? 0) as num;
      final extras = <String>[
        if (preCount > 0) 'đã đổ $preCount món sang bếp',
        if (dep > 0) 'trừ cọc ${formatVnd(dep)}',
      ];
      widget.onSnack(
        'Đã check-in ${r['guestName']} vào $tblName${extras.isNotEmpty ? ' (${extras.join(' • ')})' : ''}!',
      );
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _handleCheckInTap(Map<String, dynamic> r) async {
    final assignedId = r['assignedTableId']?.toString();
    if (assignedId != null && assignedId.isNotEmpty) {
      for (final raw in widget.tables) {
        final t = raw as Map<String, dynamic>;
        if (t['id']?.toString() == assignedId && t['status'] == 'EMPTY') {
          await _executeCheckIn(r, assignedId);
          return;
        }
      }
    }

    // Nếu chưa xếp bàn hoặc bàn giữ chỗ đang có khách -> mở chọn nhanh bàn trống
    final emptyTables = widget.tables
        .map((e) => e as Map<String, dynamic>)
        .where((t) => t['status'] == 'EMPTY')
        .toList();
    final reqZone = (r['zone'] ?? '').toString();
    emptyTables.sort((a, b) {
      final aMatch = (a['zone'] ?? '').toString() == reqZone ? 0 : 1;
      final bMatch = (b['zone'] ?? '').toString() == reqZone ? 0 : 1;
      return aMatch.compareTo(bMatch);
    });

    final chosenId = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Chọn bàn trống đón ${r['guestName']}',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w900,
                  color: FoodBeerColors.espresso,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '${r['code']} • ${r['guestCount']} khách • Khu $reqZone',
                style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
              ),
              const SizedBox(height: 12),
              if (emptyTables.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 20),
                  child: Center(
                    child: Text(
                      'Hiện chưa có bàn trống nào khả dụng.',
                      style: TextStyle(color: FoodBeerColors.muted),
                    ),
                  ),
                )
              else
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 280),
                  child: GridView.builder(
                    shrinkWrap: true,
                    itemCount: emptyTables.length,
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisSpacing: 8,
                      crossAxisSpacing: 8,
                      childAspectRatio: 2.1,
                    ),
                    itemBuilder: (_, idx) {
                      final t = emptyTables[idx];
                      final inZone = (t['zone'] ?? '').toString() == reqZone;
                      return InkWell(
                        onTap: () => Navigator.pop(ctx, t['id'].toString()),
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: inZone ? FoodBeerColors.emerald : FoodBeerColors.border,
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(
                                (t['name'] ?? '').toString(),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w900,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              Text(
                                '${t['zone']} • ${t['capacity']} chỗ',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: FoodBeerColors.muted,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    if (chosenId != null && chosenId.isNotEmpty) {
      await _executeCheckIn(r, chosenId);
    }
  }

  Future<void> _confirmDeposit(Map<String, dynamic> r) async {
    setState(() => _busyId = r['id'].toString());
    try {
      await widget.api.post('/reservations/${r['code']}/pay-deposit', {
        'providerRef': 'MGR-MOB-${DateTime.now().millisecondsSinceEpoch}',
      });
      widget.onSnack('Đã xác nhận nhận cọc VietQR cho ${r['code']}!');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _openAssignTableSheet(Map<String, dynamic> r) async {
    bool showAllZones = false;
    bool saving = false;
    String? errorMsg;
    final reqZone = (r['zone'] ?? '').toString();
    final guestCount = (r['guestCount'] ?? 4) as int;
    String? pickedTableId = r['assignedTableId']?.toString();
    String? pickedStaffId = r['assignedStaffId']?.toString();

    final resDate = DateTime.tryParse((r['reservedAt'] ?? '').toString())?.toLocal();
    final resDateIso = resDate != null
        ? '${resDate.year}-${resDate.month.toString().padLeft(2, '0')}-${resDate.day.toString().padLeft(2, '0')}'
        : '';

    final shiftByUser = <String, String>{};
    for (final raw in widget.schedules) {
      final s = raw as Map<String, dynamic>;
      if ((s['workDate'] ?? '').toString() == resDateIso) {
        final uid = (s['userId'] ?? s['user']?['id'] ?? '').toString();
        if (uid.isNotEmpty && !shiftByUser.containsKey(uid)) {
          shiftByUser[uid] = '${s['startTime'] ?? ''}–${s['endTime'] ?? ''}';
        }
      }
    }

    final eligibleStaff = widget.staffUsers
        .map((e) => e as Map<String, dynamic>)
        .where((u) => u['isActive'] != false && u['role'] == 'STAFF')
        .toList()
      ..sort((a, b) {
        final aHas = shiftByUser.containsKey((a['id'] ?? '').toString()) ? 0 : 1;
        final bHas = shiftByUser.containsKey((b['id'] ?? '').toString()) ? 0 : 1;
        if (aHas != bHas) return aHas.compareTo(bHas);
        return (a['fullName'] ?? '').toString().compareTo((b['fullName'] ?? '').toString());
      });

    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final activeTables = widget.tables
              .map((e) => e as Map<String, dynamic>)
              .where((t) => t['status'] != 'DISABLED')
              .toList();
          final zoneTables =
              activeTables.where((t) => (t['zone'] ?? '').toString() == reqZone).toList();
          final listToShow =
              (showAllZones || zoneTables.isEmpty) ? activeTables : zoneTables;

          Future<void> saveAssign(String? tableId, String? staffId) async {
            setSheetState(() {
              saving = true;
              errorMsg = null;
            });
            try {
              final res = await widget.api.patch('/reservations/${r['id']}/assign-table', {
                'tableId': tableId,
                'assignedStaffId': staffId,
              }) as Map<String, dynamic>;
              final assigned = res['assignedTable'] as Map<String, dynamic>?;
              final assignedStaff = res['assignedStaff'] as Map<String, dynamic>?;
              if (assigned != null) {
                final staffNote = assignedStaff != null
                    ? ' • NV: ${assignedStaff['fullName']}'
                    : '';
                widget.onSnack(
                  'Đã xếp ${r['guestName']} vào ${assigned['name']} (${assigned['zone']})$staffNote!',
                );
              } else {
                widget.onSnack('Đã bỏ giữ chỗ bàn cho ${r['code']}.');
              }
              if (ctx.mounted) Navigator.pop(ctx, true);
            } catch (e) {
              setSheetState(() {
                saving = false;
                errorMsg = e.toString().replaceFirst('Exception: ', '');
              });
            }
          }

          return ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.of(ctx).size.height * 0.86,
            ),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 12, 18, 24),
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
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Xếp bàn giữ chỗ • ${r['guestName']}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w900,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            Text(
                              '${r['code']} • $guestCount khách • Khu $reqZone',
                              style: const TextStyle(
                                fontSize: 12,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        icon: const Icon(Icons.close_rounded),
                      ),
                    ],
                  ),
                  if (errorMsg != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF1F2),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFFECDD3)),
                      ),
                      child: Text(
                        errorMsg!,
                        style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.rose),
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Expanded(
                    child: SingleChildScrollView(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                showAllZones
                                    ? '1. Chọn bàn (Tất cả ${activeTables.length} bàn)'
                                    : '1. Chọn bàn khu $reqZone (${zoneTables.length})',
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              TextButton(
                                onPressed: () =>
                                    setSheetState(() => showAllZones = !showAllZones),
                                child: Text(
                                  showAllZones ? 'Chỉ khu $reqZone' : 'Tất cả khu',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          if (listToShow.isEmpty)
                            const Padding(
                              padding: EdgeInsets.all(20),
                              child: Center(
                                child: Text(
                                  'Chưa có bàn khả dụng trong khu này.',
                                  style: TextStyle(color: FoodBeerColors.muted),
                                ),
                              ),
                            )
                          else
                            GridView.builder(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              itemCount: listToShow.length,
                              gridDelegate:
                                  const SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: 2,
                                mainAxisSpacing: 8,
                                crossAxisSpacing: 8,
                                childAspectRatio: 1.55,
                              ),
                              itemBuilder: (_, idx) {
                                final t = listToShow[idx];
                                final tId = (t['id'] ?? '').toString();
                                final isPicked = pickedTableId == tId;
                                final cap = (t['capacity'] ?? 4) as int;
                                final fits = cap >= guestCount;
                                final held = t['heldReservation'] as Map<String, dynamic>?;
                                final heldByOther = held != null &&
                                    held['id']?.toString() != r['id']?.toString();

                                return InkWell(
                                  onTap: saving
                                      ? null
                                      : () => setSheetState(() => pickedTableId = tId),
                                  borderRadius: BorderRadius.circular(16),
                                  child: Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: isPicked
                                          ? const Color(0xFFFFF8F3)
                                          : heldByOther
                                              ? const Color(0xFFFFFBEB)
                                              : Colors.white,
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(
                                        color: isPicked
                                            ? FoodBeerColors.terracotta
                                            : heldByOther
                                                ? FoodBeerColors.amber
                                                : FoodBeerColors.border,
                                        width: isPicked ? 1.8 : 1,
                                      ),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                (t['name'] ?? '').toString(),
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  fontSize: 14,
                                                  fontWeight: FontWeight.w900,
                                                  color: FoodBeerColors.espresso,
                                                ),
                                              ),
                                            ),
                                            if (isPicked)
                                              const Icon(
                                                Icons.check_circle_rounded,
                                                size: 16,
                                                color: FoodBeerColors.terracotta,
                                              ),
                                          ],
                                        ),
                                        Text(
                                          '${t['zone']} • $cap chỗ ${fits ? '(Đủ)' : '(Nhỏ)'}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: fits
                                                ? FoodBeerColors.emerald
                                                : FoodBeerColors.amber,
                                          ),
                                        ),
                                        Text(
                                          isPicked
                                              ? 'Đang chọn giữ chỗ'
                                              : heldByOther
                                                  ? 'Giữ: ${held['guestName']}'
                                                  : (t['status'] == 'EMPTY'
                                                      ? 'Bàn trống'
                                                      : 'Đang có khách'),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w700,
                                            color: FoodBeerColors.muted,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),

                          if (eligibleStaff.isNotEmpty) ...[
                            const SizedBox(height: 16),
                            const Text(
                              '2. Nhân viên phụ trách (Tùy chọn)',
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                _staffChoicePill(
                                  label: 'Mặc định (Ai rảnh đón)',
                                  subLabel: null,
                                  selected: pickedStaffId == null,
                                  onTap: () => setSheetState(() => pickedStaffId = null),
                                ),
                                ...eligibleStaff.map((u) {
                                  final uid = (u['id'] ?? '').toString();
                                  final shiftStr = shiftByUser[uid];
                                  return _staffChoicePill(
                                    label: (u['fullName'] ?? '').toString(),
                                    subLabel: shiftStr != null ? 'Có ca $shiftStr' : null,
                                    selected: pickedStaffId == uid,
                                    onTap: () => setSheetState(() => pickedStaffId = uid),
                                  );
                                }),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      if (r['assignedTableId'] != null) ...[
                        OutlinedButton(
                          onPressed: saving ? null : () => saveAssign(null, null),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: FoodBeerColors.rose,
                            side: const BorderSide(color: Color(0xFFFECDD3)),
                            padding:
                                const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14)),
                          ),
                          child: const Text('Bỏ giữ chỗ',
                              style: TextStyle(fontWeight: FontWeight.w700)),
                        ),
                        const SizedBox(width: 8),
                      ],
                      Expanded(
                        child: FilledButton(
                          onPressed: (saving || pickedTableId == null)
                              ? null
                              : () => saveAssign(pickedTableId, pickedStaffId),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.terracotta,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14)),
                          ),
                          child: Text(
                            saving ? 'Đang lưu...' : 'Lưu xếp bàn',
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    if (changed == true) {
      await widget.onRefresh();
    }
  }

  Widget _staffChoicePill({
    required String label,
    required String? subLabel,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? FoodBeerColors.terracottaSoft : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? FoodBeerColors.terracotta : FoodBeerColors.border,
            width: selected ? 1.5 : 1,
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: selected ? FoodBeerColors.terracotta : FoodBeerColors.espresso,
              ),
            ),
            if (subLabel != null)
              Text(
                subLabel,
                style: const TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w700,
                  color: FoodBeerColors.emerald,
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final active = widget.reservations
        .where((r) => r['status'] != 'CANCELLED' && r['status'] != 'NO_SHOW')
        .toList();
    final overdueCount = active
        .where((r) => r['holdState'] == 'OVERDUE_HOLD' || r['holdState'] == 'GRACE_PERIOD')
        .length;
    final standardCount = active.where((r) => r['type'] == 'STANDARD').length;
    final preOrderCount = active.where((r) => r['type'] == 'PRE_ORDER').length;
    num paidDepositSum = 0;
    for (final r in widget.reservations) {
      if (r['type'] == 'PRE_ORDER' &&
          r['depositPaidAt'] != null &&
          r['status'] != 'CANCELLED' &&
          r['depositDisposition'] != 'REFUNDED') {
        paidDepositSum += (r['depositAmount'] ?? 0) as num;
      }
    }

    final filtered = widget.reservations.where((r) {
      if (_filter == 'OVERDUE' &&
          r['holdState'] != 'OVERDUE_HOLD' &&
          r['holdState'] != 'GRACE_PERIOD') {
        return false;
      }
      if (_filter == 'STANDARD' && r['type'] != 'STANDARD') return false;
      if (_filter == 'PRE_ORDER' && r['type'] != 'PRE_ORDER') return false;
      if (_filter == 'PENDING_DEPOSIT' && r['status'] != 'PENDING_DEPOSIT') return false;
      if (_filter == 'CONFIRMED' && r['status'] != 'CONFIRMED') return false;
      if (_filter == 'NO_SHOW' && r['status'] != 'NO_SHOW') return false;
      if (_search.trim().isNotEmpty) {
        final q = _search.trim().toLowerCase();
        final hit = (r['code'] ?? '').toString().toLowerCase().contains(q) ||
            (r['guestName'] ?? '').toString().toLowerCase().contains(q) ||
            (r['guestPhone'] ?? '').toString().toLowerCase().contains(q);
        if (!hit) return false;
      }
      return true;
    }).toList();

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          // Chỉ số thống kê: Quản lý thấy doanh thu cọc QR; Nhân viên thấy tổng lịch cần đón
          if (widget.isManager)
            Row(
              children: [
                Expanded(child: _kpiMini('Bàn thường', '$standardCount', FoodBeerColors.espresso)),
                const SizedBox(width: 8),
                Expanded(child: _kpiMini('Bàn + Món', '$preOrderCount', FoodBeerColors.terracotta)),
                const SizedBox(width: 8),
                Expanded(
                  flex: 2,
                  child: _kpiMini('Cọc QR đã thu', formatVnd(paidDepositSum), FoodBeerColors.emerald),
                ),
              ],
            )
          else
            Row(
              children: [
                Expanded(child: _kpiMini('Lịch sắp đến', '${active.length}', FoodBeerColors.espresso)),
                const SizedBox(width: 8),
                Expanded(child: _kpiMini('Bàn thường', '$standardCount', FoodBeerColors.espresso)),
                const SizedBox(width: 8),
                Expanded(child: _kpiMini('Bàn + Món', '$preOrderCount', FoodBeerColors.terracotta)),
              ],
            ),

          const SizedBox(height: 12),

          // Tìm kiếm
          TextField(
            onChanged: (v) => setState(() => _search = v),
            decoration: const InputDecoration(
              hintText: 'Tìm mã RES, tên khách, SĐT...',
              prefixIcon: Icon(Icons.search_rounded, size: 20),
              contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            ),
          ),

          const SizedBox(height: 10),

          // Thanh lọc theo loại đặt bàn
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _filterPill('ALL', 'Tất cả (${widget.reservations.length})'),
                if (overdueCount > 0) ...[
                  const SizedBox(width: 6),
                  _filterPill(
                    'OVERDUE',
                    '⚠️ Trễ / Quá giờ ($overdueCount)',
                    accent: FoodBeerColors.rose,
                  ),
                ],
                const SizedBox(width: 6),
                _filterPill('STANDARD', '🪑 Bàn thường'),
                const SizedBox(width: 6),
                _filterPill('PRE_ORDER', '🍽️ Bàn + Món', accent: FoodBeerColors.terracotta),
                if (widget.isManager) ...[
                  const SizedBox(width: 6),
                  _filterPill('PENDING_DEPOSIT', '⏳ Chờ cọc'),
                ],
                const SizedBox(width: 6),
                _filterPill('CONFIRMED', '✅ Đã xác nhận'),
                if (widget.isManager) ...[
                  const SizedBox(width: 6),
                  _filterPill('NO_SHOW', '🚫 Không đến'),
                ],
              ],
            ),
          ),

          const SizedBox(height: 14),

          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(26),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Không có lịch đặt bàn phù hợp.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
              ),
            )
          else
            ...filtered.map((raw) {
              final r = raw as Map<String, dynamic>;
              final isPreOrder = r['type'] == 'PRE_ORDER';
              return isPreOrder ? _buildPreOrderCard(r) : _buildStandardCard(r);
            }),
        ],
      ),
    );
  }

  /// Thanh nút quản lý quá giờ / giữ bàn dùng chung cho cả Standard & Pre-order
  Widget _buildHoldControls(Map<String, dynamic> r, bool busy) {
    final assignedTable = r['assignedTable'] as Map<String, dynamic>?;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          OutlinedButton(
            onPressed: busy ? null : () => _extendHold(r, 15),
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFFB45309),
              backgroundColor: const Color(0xFFFFFBEB),
              side: const BorderSide(color: Color(0xFFFDE68A)),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              minimumSize: const Size(0, 34),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            child: const Text('+15p gia hạn', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
          ),
          OutlinedButton(
            onPressed: busy ? null : () => _extendHold(r, 30),
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFFB45309),
              backgroundColor: const Color(0xFFFFFBEB),
              side: const BorderSide(color: Color(0xFFFDE68A)),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              minimumSize: const Size(0, 34),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            child: const Text('+30p', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
          ),
          if (assignedTable != null)
            OutlinedButton(
              onPressed: busy ? null : () => _releaseTableOnly(r),
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xFF6D28D9),
                backgroundColor: const Color(0xFFF5F3FF),
                side: const BorderSide(color: Color(0xFFDDD6FE)),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                minimumSize: const Size(0, 34),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              child: const Text('Nhả bàn (giữ cọc)', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
            ),
          OutlinedButton(
            onPressed: busy ? null : () => _handleNoShowTap(r),
            style: OutlinedButton.styleFrom(
              foregroundColor: FoodBeerColors.espresso,
              backgroundColor: FoodBeerColors.cream,
              side: const BorderSide(color: FoodBeerColors.border),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              minimumSize: const Size(0, 34),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            child: const Text('Không đến', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }

  /// CARD 1: ĐẶT BÀN THƯỜNG — GỌN 1 HÀNG, BẤM VÀO MỞ ĐẦY ĐỦ THÔNG TIN & THAO TÁC
  Widget _buildStandardCard(Map<String, dynamic> r) {
    final id = (r['id'] ?? '').toString();
    final status = (r['status'] ?? '').toString();
    final busy = _busyId == id;
    final expanded = _expandedIds.contains(id);
    final assignedTable = r['assignedTable'] as Map<String, dynamic>?;
    final assignedStaff = r['assignedStaff'] as Map<String, dynamic>?;
    final holdState = (r['holdState'] ?? '').toString();
    final holdUntilStr = _fmtTimeOnly(r['holdUntil']?.toString());
    final extMin = (r['extendedMinutes'] ?? 0) as int;
    final isActive = status != 'CANCELLED' && status != 'CHECKED_IN' && status != 'NO_SHOW';
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: holdState == 'OVERDUE_HOLD'
              ? const Color(0xFFFDA4AF)
              : FoodBeerColors.border,
        ),
      ),
      child: Stack(
        children: [
          Positioned(
            left: 0,
            top: 0,
            bottom: 0,
            width: 4.5,
            child: Container(
              color: holdState == 'OVERDUE_HOLD'
                  ? FoodBeerColors.rose
                  : FoodBeerColors.espresso,
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(left: 4.5),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
          InkWell(
            onTap: () => _toggleExpand(id),
            borderRadius: BorderRadius.circular(18),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              (r['code'] ?? '').toString(),
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 12.5,
                                fontWeight: FontWeight.w900,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1.5),
                              decoration: BoxDecoration(
                                color: FoodBeerColors.cream,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: const Text(
                                'Bàn thường',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                holdState == 'GRACE_PERIOD'
                                    ? 'Ân hạn đến $holdUntilStr'
                                    : holdState == 'OVERDUE_HOLD'
                                        ? 'Trễ ${r['minutesOverdue'] ?? 15}p'
                                        : _statusLabel(status, false),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: holdState == 'OVERDUE_HOLD' || status == 'CANCELLED'
                                      ? FoodBeerColors.rose
                                      : holdState == 'GRACE_PERIOD'
                                          ? FoodBeerColors.amber
                                          : status == 'NO_SHOW'
                                              ? FoodBeerColors.muted
                                              : FoodBeerColors.emerald,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${r['guestName']} • ${_fmtDateTime((r['reservedAt'] ?? '').toString())} • ${r['guestCount']}k (${r['zone']})${assignedTable != null ? ' • Giữ ${assignedTable['name']}' : ''}${assignedStaff != null ? ' • NV: ${assignedStaff['fullName']}' : ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Icon(
                    expanded
                        ? Icons.keyboard_arrow_up_rounded
                        : Icons.keyboard_arrow_down_rounded,
                    color: FoodBeerColors.muted,
                  ),
                ],
              ),
            ),
          ),
          if (expanded) ...[
            const Divider(height: 1, color: FoodBeerColors.borderSoft),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'SĐT: ${r['guestPhone']} • ${r['guestCount']} khách • Khu ${r['zone']}${isActive && holdUntilStr.isNotEmpty ? ' • Giữ đến $holdUntilStr${extMin > 0 ? ' (+${extMin}p)' : ''}' : ''}',
                    style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
                  ),
                  if (r['note'] != null && r['note'].toString().isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Ghi chú: ${r['note']}',
                      style: const TextStyle(fontSize: 12, color: FoodBeerColors.espresso),
                    ),
                  ],
                  if (r['cancelReason'] != null && r['cancelReason'].toString().isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Lý do: ${r['cancelReason']}',
                      style: const TextStyle(fontSize: 12, color: FoodBeerColors.rose),
                    ),
                  ],
                  if (isActive) ...[
                    const SizedBox(height: 10),
                    if (widget.isManager) ...[
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: busy ? null : () => _openAssignTableSheet(r),
                          icon: const Icon(Icons.table_restaurant_outlined, size: 16),
                          label: Text(
                            assignedTable != null
                                ? 'Đổi bàn giữ chỗ (${assignedTable['name']})'
                                : 'Xếp bàn giữ chỗ',
                          ),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: assignedTable != null
                                ? const Color(0xFF0369A1)
                                : FoodBeerColors.terracotta,
                            backgroundColor: assignedTable != null
                                ? const Color(0xFFF0F9FF)
                                : FoodBeerColors.terracottaSoft,
                            side: BorderSide(
                              color: assignedTable != null
                                  ? const Color(0xFFBAE6FD)
                                  : FoodBeerColors.terracotta.withValues(alpha: 0.4),
                            ),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                      _buildHoldControls(r, busy),
                      const SizedBox(height: 8),
                    ],
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton(
                            onPressed: busy ? null : () => _handleCheckInTap(r),
                            style: FilledButton.styleFrom(
                              backgroundColor: FoodBeerColors.emerald,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Khách đã đến'),
                          ),
                        ),
                        if (widget.isManager) ...[
                          const SizedBox(width: 8),
                          OutlinedButton(
                            onPressed: busy ? null : () => _updateStatus(r, 'CANCELLED'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: FoodBeerColors.rose,
                              side: const BorderSide(color: Color(0xFFFECDD3)),
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Hủy'),
                          ),
                        ],
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
            ),
          ),
        ],
      ),
    );
  }

  /// CARD 2: ĐẶT BÀN + CHỌN MÓN — GỌN 1 HÀNG, BẤM VÀO BUNG ĐẦY ĐỦ MÓN & CỌC VIETQR
  Widget _buildPreOrderCard(Map<String, dynamic> r) {
    final id = (r['id'] ?? '').toString();
    final status = (r['status'] ?? '').toString();
    final busy = _busyId == id;
    final expanded = _expandedIds.contains(id);
    final items = (r['items'] as List? ?? []);
    final total = (r['preOrderTotal'] ?? 0) as num;
    final deposit = (r['depositAmount'] ?? 0) as num;
    final remaining = (total - deposit) < 0 ? 0 : (total - deposit);
    final assignedTable = r['assignedTable'] as Map<String, dynamic>?;
    final assignedStaff = r['assignedStaff'] as Map<String, dynamic>?;
    final holdState = (r['holdState'] ?? '').toString();
    final holdUntilStr = _fmtTimeOnly(r['holdUntil']?.toString());
    final extMin = (r['extendedMinutes'] ?? 0) as int;
    final isPaid = r['isPaidPreOrder'] == true || r['depositPaidAt'] != null;
    final isOverduePaid = holdState == 'OVERDUE_HOLD' && isPaid;
    final dispLabel = _dispositionLabel(r['depositDisposition']);
    final isActive = status != 'CANCELLED' && status != 'CHECKED_IN' && status != 'NO_SHOW';

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: isOverduePaid ? const Color(0xFFFDA4AF) : const Color(0xFFF0CCB5),
          width: isOverduePaid ? 1.5 : 1,
        ),
      ),
      child: Stack(
        children: [
          Positioned(
            left: 0,
            top: 0,
            bottom: 0,
            width: 4.5,
            child: Container(
              color: isOverduePaid ? FoodBeerColors.rose : FoodBeerColors.terracotta,
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(left: 4.5),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
          InkWell(
            onTap: () => _toggleExpand(id),
            borderRadius: BorderRadius.circular(18),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              (r['code'] ?? '').toString(),
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 12.5,
                                fontWeight: FontWeight.w900,
                                color: FoodBeerColors.terracotta,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1.5),
                              decoration: BoxDecoration(
                                color: FoodBeerColors.terracotta,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: const Text(
                                'Bàn + Món',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                isOverduePaid
                                    ? '⚠️ Trễ ${r['minutesOverdue'] ?? 15}p • Đã cọc'
                                    : holdState == 'GRACE_PERIOD'
                                        ? 'Ân hạn đến $holdUntilStr'
                                        : _statusLabel(status, true),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: isOverduePaid || status == 'CANCELLED'
                                      ? FoodBeerColors.rose
                                      : status == 'PENDING_DEPOSIT' || holdState == 'GRACE_PERIOD'
                                          ? FoodBeerColors.amber
                                          : status == 'NO_SHOW'
                                              ? FoodBeerColors.muted
                                              : FoodBeerColors.emerald,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${r['guestName']} • ${_fmtDateTime((r['reservedAt'] ?? '').toString())} • ${items.length} món (${formatVnd(total)})${assignedTable != null ? ' • Giữ ${assignedTable['name']}' : ''}${assignedStaff != null ? ' • NV: ${assignedStaff['fullName']}' : ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Icon(
                    expanded
                        ? Icons.keyboard_arrow_up_rounded
                        : Icons.keyboard_arrow_down_rounded,
                    color: FoodBeerColors.terracotta,
                  ),
                ],
              ),
            ),
          ),
          if (expanded) ...[
            const Divider(height: 1, color: Color(0xFFF0E2D4)),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isOverduePaid) ...[
                    Container(
                      width: double.infinity,
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF1F2),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFFECDD3)),
                      ),
                      child: Text(
                        '⚠️ Khách trễ ${r['minutesOverdue']}p nhưng đã cọc ${formatVnd(deposit)} — hệ thống KHÔNG tự hủy. Vui lòng gọi ${r['guestPhone']} để gia hạn hoặc nhả bàn bảo lưu cọc.',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.rose,
                        ),
                      ),
                    ),
                  ],
                  Text(
                    'SĐT: ${r['guestPhone']} • ${r['guestCount']} khách • Khu ${r['zone']}${isActive && holdUntilStr.isNotEmpty ? ' • Giữ đến $holdUntilStr${extMin > 0 ? ' (+${extMin}p)' : ''}' : ''}',
                    style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                  ),
                  if (dispLabel != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Xử lý cọc: $dispLabel',
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                  ],
                  if (r['cancelReason'] != null && r['cancelReason'].toString().isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Lý do: ${r['cancelReason']}',
                      style: const TextStyle(fontSize: 12, color: FoodBeerColors.rose),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFFAF5),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFFF0E2D4)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'MÓN BẾP CHUẨN BỊ TRƯỚC (${items.length})',
                          style: const TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                        const SizedBox(height: 6),
                        ...items.map((it) => Padding(
                              padding: const EdgeInsets.only(bottom: 3),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${it['qty']}x ${it['itemNameSnapshot']}',
                                      style: const TextStyle(
                                          fontSize: 12.5, fontWeight: FontWeight.w600),
                                    ),
                                  ),
                                  Text(
                                    formatVnd(((it['unitPriceSnapshot'] ?? 0) as num) *
                                        ((it['qty'] ?? 1) as num)),
                                    style: const TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w700,
                                      fontFeatures: [FontFeature.tabularFigures()],
                                    ),
                                  ),
                                ],
                              ),
                            )),
                        const Divider(height: 14, color: FoodBeerColors.borderSoft),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('Tổng: ${formatVnd(total)}',
                                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                            Text('Cọc: ${formatVnd(deposit)}',
                                style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w900,
                                    color: FoodBeerColors.terracotta)),
                            Text('Còn: ${formatVnd(remaining)}',
                                style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: FoodBeerColors.emerald)),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (isActive) ...[
                    const SizedBox(height: 10),
                    if (widget.isManager) ...[
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: busy ? null : () => _openAssignTableSheet(r),
                          icon: const Icon(Icons.table_restaurant_outlined, size: 16),
                          label: Text(
                            assignedTable != null
                                ? 'Đổi bàn giữ chỗ (${assignedTable['name']})'
                                : 'Xếp bàn giữ chỗ',
                          ),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: assignedTable != null
                                ? const Color(0xFF0369A1)
                                : FoodBeerColors.terracotta,
                            backgroundColor: assignedTable != null
                                ? const Color(0xFFF0F9FF)
                                : FoodBeerColors.terracottaSoft,
                            side: BorderSide(
                              color: assignedTable != null
                                  ? const Color(0xFFBAE6FD)
                                  : FoodBeerColors.terracotta.withValues(alpha: 0.4),
                            ),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                      _buildHoldControls(r, busy),
                      const SizedBox(height: 8),
                    ],
                    Row(
                      children: [
                        if (widget.isManager && status == 'PENDING_DEPOSIT') ...[
                          Expanded(
                            child: FilledButton(
                              onPressed: busy ? null : () => _confirmDeposit(r),
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.amber,
                                foregroundColor: Colors.white,
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(12)),
                              ),
                              child: const Text('Đã nhận cọc', style: TextStyle(fontSize: 12.5)),
                            ),
                          ),
                          const SizedBox(width: 6),
                        ],
                        Expanded(
                          child: FilledButton(
                            onPressed: busy ? null : () => _handleCheckInTap(r),
                            style: FilledButton.styleFrom(
                              backgroundColor: FoodBeerColors.emerald,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Khách đã đến', style: TextStyle(fontSize: 12.5)),
                          ),
                        ),
                        if (widget.isManager) ...[
                          const SizedBox(width: 6),
                          OutlinedButton(
                            onPressed: busy ? null : () => _updateStatus(r, 'CANCELLED'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: FoodBeerColors.rose,
                              side: const BorderSide(color: Color(0xFFFECDD3)),
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Hủy', style: TextStyle(fontSize: 12.5)),
                          ),
                        ],
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _kpiMini(String label, String value, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 11, color: FoodBeerColors.muted)),
          const SizedBox(height: 3),
          Align(
            alignment: Alignment.centerRight,
            child: Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w900,
                fontFeatures: const [FontFeature.tabularFigures()],
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _filterPill(String key, String label, {Color accent = FoodBeerColors.espresso}) {
    final active = _filter == key;
    return InkWell(
      onTap: () => setState(() => _filter = key),
      borderRadius: BorderRadius.circular(99),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: active ? accent : Colors.white,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(color: active ? accent : FoodBeerColors.border),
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
}
