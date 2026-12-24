import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/table_widgets.dart';

class TableDetailScreen extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic> table;
  final List<dynamic> menu;
  final List<String> existingZones;
  final bool canManageTables;
  final VoidCallback onChanged;

  const TableDetailScreen({
    super.key,
    required this.api,
    required this.table,
    required this.menu,
    required this.existingZones,
    required this.canManageTables,
    required this.onChanged,
  });

  @override
  State<TableDetailScreen> createState() => _TableDetailScreenState();
}

class _TableDetailScreenState extends State<TableDetailScreen> {
  late Map<String, dynamic> _table;
  StreamSubscription<RealtimeEvent>? _rtSub;

  @override
  void initState() {
    super.initState();
    _table = Map<String, dynamic>.from(widget.table);
    _rtSub = RealtimeSocketService.instance.stream.listen((ev) {
      if (!mounted) return;
      if (ev.event == 'tables:updated' ||
          ev.event == 'order:updated' ||
          ev.event == 'kds:updated' ||
          ev.event == 'kitchen:item-ready' ||
          ev.event == 'requests:updated' ||
          ev.event == 'approvals:updated' ||
          ev.event == 'connect') {
        _reloadTable();
      }
    });
  }

  @override
  void dispose() {
    _rtSub?.cancel();
    super.dispose();
  }

  Future<void> _reloadTable() async {
    final tables = await widget.api.get('/tables') as List<dynamic>;
    final found = tables.firstWhere(
      (t) => t['id'] == _table['id'],
      orElse: () => _table,
    );
    if (mounted) setState(() => _table = Map<String, dynamic>.from(found));
    widget.onChanged();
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

  String _statusLabel(String status) {
    switch (status) {
      case 'PENDING_UNDO':
        return 'Khách đang chờ gửi';
      case 'AWAIT_STAFF_CONFIRM':
        return 'Chờ xác nhận';
      case 'SENT_TO_KITCHEN':
        return 'Đã chuyển bếp';
      case 'PREPARING':
        return 'Bếp đang làm';
      case 'READY':
        return 'Sẵn sàng bưng!';
      case 'SERVED':
        return 'Đã phục vụ';
      case 'VOIDED':
        return 'Đã hủy';
      default:
        return status;
    }
  }

  Future<void> _markItemsServed(List<String> itemIds) async {
    if (itemIds.isEmpty) return;
    try {
      if (itemIds.length == 1) {
        await widget.api.patch('/orders/items/${itemIds.first}/status', {'status': 'SERVED'});
      } else {
        await widget.api.patch('/orders/kds/bulk-status', {
          'itemIds': itemIds,
          'status': 'SERVED',
        });
      }
      _snack('Đã xác nhận bưng ${itemIds.length} món ra bàn!');
      await _reloadTable();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _openTable() async {
    try {
      await widget.api.post('/tables/${_table['id']}/open', {});
      _snack('Đã mở phiên bàn!');
      await _reloadTable();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _closeEmptyTable() async {
    try {
      await widget.api.post('/tables/${_table['id']}/close');
      _snack('Đã đóng phiên bàn trống!');
      widget.onChanged();
      if (mounted) Navigator.pop(context);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _toggleDisable() async {
    try {
      final res = await widget.api.patch('/tables/${_table['id']}/toggle-disable');
      _snack(res['status'] == 'DISABLED' ? 'Đã vô hiệu hóa bàn!' : 'Đã kích hoạt lại bàn!');
      await _reloadTable();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _regenerateQr() async {
    try {
      await widget.api.post('/tables/${_table['id']}/regenerate-qr');
      _snack('Đã cấp lại mã QR mới cho ${_table['name']}!');
      await _reloadTable();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _editTable() async {
    final saved = await showTableFormSheet(
      context: context,
      api: widget.api,
      existingZones: widget.existingZones,
      initialTable: _table,
    );
    if (saved == true) {
      _snack('Đã cập nhật thông tin bàn!');
      await _reloadTable();
    }
  }

  Future<void> _deleteTable() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Xóa ${_table['name']}?'),
        content: const Text('Chỉ có thể xóa bàn đang trống hoặc đã vô hiệu hóa.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: FoodBeerColors.rose),
            child: const Text('Xóa bàn'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await widget.api.delete('/tables/${_table['id']}');
      _snack('Đã xóa ${_table['name']}!');
      widget.onChanged();
      if (mounted) Navigator.pop(context);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _openStaffOrderSheet() async {
    final qtyMap = <String, int>{};
    String search = '';
    bool reviewStep = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final availableMenu = widget.menu.where((m) => m['isAvailable'] != false).toList();
          final filtered = availableMenu.where((m) {
            if (search.trim().isEmpty) return true;
            return (m['name'] ?? '').toString().toLowerCase().contains(search.trim().toLowerCase());
          }).toList();

          final selectedEntries = qtyMap.entries.where((e) => e.value > 0).toList();
          final totalQty = selectedEntries.fold<int>(0, (s, e) => s + e.value);
          num totalAmount = 0;
          for (final entry in selectedEntries) {
            final item = widget.menu.firstWhere(
              (m) => m['id'] == entry.key,
              orElse: () => null,
            );
            if (item != null) {
              totalAmount += ((item['price'] ?? 0) as num) * entry.value;
            }
          }

          return SizedBox(
            height: MediaQuery.of(ctx).size.height * 0.84,
            child: Column(
              children: [
                const SizedBox(height: 10),
                Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: FoodBeerColors.border,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 12, 12, 8),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            reviewStep
                                ? 'Xem lại giỏ món — ${_table['name']}'
                                : 'Order hộ — ${_table['name']}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 17,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          Text(
                            reviewStep
                                ? 'Kiểm tra lại các món đã chọn trước khi gửi bếp'
                                : 'Chọn món rồi bấm Xem giỏ để xác nhận',
                            style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                          ),
                        ],
                      ),
                      IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                    ],
                  ),
                ),
                if (!reviewStep) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                    child: TextField(
                      onChanged: (v) => setSheetState(() => search = v),
                      decoration: const InputDecoration(
                        hintText: 'Tìm nhanh món ăn, bia...',
                        prefixIcon: Icon(Icons.search, size: 20),
                        contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      ),
                    ),
                  ),
                  Expanded(
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
                      itemCount: filtered.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, idx) {
                        final m = filtered[idx];
                        final q = qtyMap[m['id']] ?? 0;
                        return Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: q > 0 ? FoodBeerColors.terracotta : FoodBeerColors.border,
                            ),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      (m['name'] ?? '').toString(),
                                      style: const TextStyle(
                                        fontSize: 14.5,
                                        fontWeight: FontWeight.w700,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${formatVnd(m['price'] as num)} • ${m['category'] ?? ''}',
                                      style: const TextStyle(
                                        color: FoodBeerColors.terracotta,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 12.5,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (q > 0)
                                    IconButton(
                                      icon: const Icon(Icons.remove_circle_outline,
                                          color: FoodBeerColors.muted),
                                      onPressed: () => setSheetState(() {
                                        if (q <= 1) {
                                          qtyMap.remove(m['id']);
                                        } else {
                                          qtyMap[m['id']] = q - 1;
                                        }
                                      }),
                                    ),
                                  if (q > 0)
                                    Text(
                                      '$q',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 15,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                  IconButton(
                                    icon: const Icon(Icons.add_circle,
                                        color: FoodBeerColors.terracotta, size: 28),
                                    onPressed: () => setSheetState(() => qtyMap[m['id']] = q + 1),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                ] else ...[
                  Expanded(
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                      children: selectedEntries.map((entry) {
                        final m = widget.menu.firstWhere((x) => x['id'] == entry.key);
                        final lineTotal = ((m['price'] ?? 0) as num) * entry.value;
                        return Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: FoodBeerColors.border),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${entry.value}x ${m['name']}',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 14.5,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    Text(
                                      'Đơn giá: ${formatVnd(m['price'] as num)}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Text(
                                formatVnd(lineTotal),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 14.5,
                                  fontFeatures: [FontFeature.tabularFigures()],
                                  color: FoodBeerColors.terracotta,
                                ),
                              ),
                            ],
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ],
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    border: Border(top: BorderSide(color: FoodBeerColors.border)),
                  ),
                  child: Row(
                    children: [
                      if (reviewStep) ...[
                        OutlinedButton(
                          onPressed: () => setSheetState(() => reviewStep = false),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: const Text('Chọn thêm'),
                        ),
                        const SizedBox(width: 10),
                      ],
                      Expanded(
                        child: FilledButton(
                          onPressed: totalQty == 0
                              ? null
                              : () async {
                                  if (!reviewStep) {
                                    setSheetState(() => reviewStep = true);
                                    return;
                                  }
                                  final items = selectedEntries
                                      .map((e) => {'menuItemId': e.key, 'qty': e.value})
                                      .toList();
                                  await widget.api.post('/orders/staff', {
                                    'tableId': _table['id'],
                                    'items': items,
                                  });
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  _snack('Đã bắn $totalQty món thẳng xuống Bếp!');
                                  _reloadTable();
                                },
                          style: FilledButton.styleFrom(
                            backgroundColor:
                                reviewStep ? FoodBeerColors.terracotta : FoodBeerColors.espresso,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: Text(
                            reviewStep
                                ? 'Xác nhận gửi bếp • ${formatVnd(totalAmount)}'
                                : 'Xem giỏ ($totalQty món) • ${formatVnd(totalAmount)}',
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Future<void> _printPreBill() async {
    final order = _table['activeOrder'];
    if (order == null) return;
    try {
      await widget.api.post('/orders/${order['id']}/pre-bill');
      _snack('Đã xuất tạm tính 80mm sang KDS/Virtual Printer & khóa tự hủy NV!');
      _reloadTable();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _payCash() async {
    final order = _table['activeOrder'];
    if (order == null) return;
    final total = (order['total'] ?? 0) as num;
    final paidAmt = (order['paidAmount'] ?? 0) as num;
    final due = (order['remainingDue'] ?? (total - paidAmt)) as num;
    final payAmount = due > 0 ? due : 0;

    final phoneCtrl = TextEditingController();
    final voucherCtrl = TextEditingController();
    Map<String, dynamic>? memberData;
    bool lookingUp = false;
    bool paying = false;

    final paid = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final activeVouchers =
              (memberData?['activeVouchers'] as List? ?? []);
          final matchedVoucher = activeVouchers.cast<Map<String, dynamic>?>().firstWhere(
                (v) =>
                    v != null &&
                    (v['code'] ?? '').toString().toUpperCase() ==
                        voucherCtrl.text.trim().toUpperCase(),
                orElse: () => null,
              );
          final previewDiscount = matchedVoucher != null &&
                  payAmount >= ((matchedVoucher['minOrderAmount'] ?? 0) as num)
              ? (((matchedVoucher['discountAmount'] ?? 0) as num)
                  .clamp(0, payAmount))
              : 0;
          final finalPay = (payAmount - previewDiscount).clamp(0, payAmount);

          Future<void> lookup() async {
            final clean = phoneCtrl.text.trim();
            if (clean.length < 9) {
              setSheetState(() => memberData = null);
              return;
            }
            setSheetState(() => lookingUp = true);
            try {
              final res = await widget.api.get(
                '/customers/lookup-phone?phone=${Uri.encodeComponent(clean)}',
              ) as Map<String, dynamic>;
              setSheetState(() {
                memberData = res;
                lookingUp = false;
              });
            } catch (_) {
              setSheetState(() {
                memberData = null;
                lookingUp = false;
              });
            }
          }

          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              14,
              18,
              MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Xác nhận Thanh toán',
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      icon: const Icon(Icons.close_rounded),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: phoneCtrl,
                        keyboardType: TextInputType.phone,
                        decoration: const InputDecoration(
                          labelText: 'SĐT thành viên (tích điểm)',
                          hintText: 'Tùy chọn...',
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    SizedBox(
                      height: 48,
                      child: OutlinedButton(
                        onPressed: lookingUp ? null : lookup,
                        child: Text(lookingUp ? '...' : 'Tìm'),
                      ),
                    ),
                  ],
                ),
                if (memberData?['found'] == true && memberData?['customer'] != null) ...[
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                    decoration: BoxDecoration(
                      color: const Color(0xFFECFDF5),
                      borderRadius: BorderRadius.circular(9),
                    ),
                    child: Text(
                      'Hội viên: ${memberData!['customer']['fullName']} • ${memberData!['customer']['points']} điểm',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: FoodBeerColors.emerald,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                TextField(
                  controller: voucherCtrl,
                  textCapitalization: TextCapitalization.characters,
                  onChanged: (_) => setSheetState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Mã Voucher giảm giá (tùy chọn)',
                    hintText: 'VD: FB30K-A1B2',
                  ),
                ),
                if (activeVouchers.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: activeVouchers.map((raw) {
                      final v = raw as Map<String, dynamic>;
                      final code = (v['code'] ?? '').toString();
                      final eligible =
                          payAmount >= ((v['minOrderAmount'] ?? 0) as num);
                      final selected = voucherCtrl.text.trim().toUpperCase() == code;
                      return ChoiceChip(
                        label: Text(
                          '$code (-${formatVnd((v['discountAmount'] ?? 0) as num)})',
                          style: const TextStyle(fontSize: 11.5),
                        ),
                        selected: selected,
                        onSelected: eligible
                            ? (_) => setSheetState(() {
                                  voucherCtrl.text = selected ? '' : code;
                                })
                            : null,
                      );
                    }).toList(),
                  ),
                ],
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFAF8F5),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Khách cần thanh toán',
                        style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                      ),
                      Text(
                        formatVnd(finalPay),
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.emerald,
                          fontFeatures: [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  height: 48,
                  child: FilledButton(
                    onPressed: paying
                        ? null
                        : () async {
                            setSheetState(() => paying = true);
                            try {
                              final res = await widget.api.post('/payments/pay', {
                                'orderId': order['id'],
                                'method': 'CASH',
                                'amount': finalPay,
                                if (phoneCtrl.text.trim().isNotEmpty)
                                  'customerPhone': phoneCtrl.text.trim(),
                                if (voucherCtrl.text.trim().isNotEmpty)
                                  'voucherCode': voucherCtrl.text.trim().toUpperCase(),
                              }) as Map<String, dynamic>;
                              final loyalty = res['loyalty'];
                              final bonus = loyalty is Map
                                  ? ' • +${loyalty['pointsEarned']}đ cho ${loyalty['customerName']}'
                                  : '';
                              _snack('Đã thu ${formatVnd(finalPay)} & đóng bàn!$bonus');
                              if (ctx.mounted) Navigator.pop(ctx, true);
                            } catch (e) {
                              setSheetState(() => paying = false);
                              _snack(
                                e.toString().replaceFirst('Exception: ', ''),
                                error: true,
                              );
                            }
                          },
                    style: FilledButton.styleFrom(
                      backgroundColor: FoodBeerColors.emerald,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                    child: Text(
                      paying ? 'Đang xử lý...' : 'Thu tiền & Đóng bàn',
                      style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );

    if (paid == true) {
      widget.onChanged();
      if (mounted) Navigator.pop(context);
    }
  }

  Future<void> _voidItem(String itemId) async {
    try {
      final res = await widget.api.post('/orders/items/$itemId/adjust', {
        'action': 'VOID',
        'reasonCode': 'KHACH_BAM_NHAM',
        'note': 'Yêu cầu từ App Mobile',
      });
      _snack(res['message'] ?? 'Đã xử lý!');
      _reloadTable();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final status = (_table['status'] ?? 'EMPTY').toString();
    final order = _table['activeOrder'] as Map<String, dynamic>?;
    final batches = (order?['batches'] as List? ?? []);
    final isEmpty = status == 'EMPTY';
    final isDisabled = status == 'DISABLED';
    final total = (order?['total'] ?? 0) as num;
    final paidAmount = (order?['paidAmount'] ?? 0) as num;
    final remainingDue =
        (order?['remainingDue'] ?? ((total - paidAmount) > 0 ? (total - paidAmount) : 0)) as num;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              (_table['name'] ?? '').toString(),
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            Text(
              '${_table['zone']} • ${_table['capacity']} chỗ',
              style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
            ),
          ],
        ),
        actions: [
          IconButton(onPressed: _reloadTable, icon: const Icon(Icons.refresh)),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _reloadTable,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          children: [
            // Thẻ tổng quan hóa đơn / trạng thái bàn
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: isDisabled
                  ? Column(
                      children: [
                        const Icon(Icons.block_rounded, size: 32, color: FoodBeerColors.subtle),
                        const SizedBox(height: 8),
                        const Text(
                          'Bàn đang bị vô hiệu hóa',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Khách không thể quét QR hoặc đặt món tại bàn này cho đến khi kích hoạt lại.',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
                        ),
                        if (widget.canManageTables) ...[
                          const SizedBox(height: 14),
                          SizedBox(
                            width: double.infinity,
                            child: FilledButton(
                              onPressed: _toggleDisable,
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.emerald,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(vertical: 13),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14)),
                              ),
                              child: const Text('Kích hoạt lại bàn',
                                  style: TextStyle(fontWeight: FontWeight.w700)),
                            ),
                          ),
                        ],
                      ],
                    )
                  : isEmpty
                      ? Column(
                          children: [
                            Text(
                              widget.canManageTables
                                  ? 'Bàn đang trống — Mã QR chỉ cho xem thực đơn.'
                                  : 'Bàn đang trống — sẵn sàng đón khách.',
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontSize: 13.5, color: FoodBeerColors.muted),
                            ),
                            const SizedBox(height: 14),
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                onPressed: _openTable,
                                icon: Icon(widget.canManageTables
                                    ? Icons.qr_code_2_rounded
                                    : Icons.table_restaurant_rounded),
                                label: const Text('Mở phiên bàn & Đón khách'),
                                style: FilledButton.styleFrom(
                                  backgroundColor: FoodBeerColors.espresso,
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(vertical: 14),
                                  shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(14)),
                                ),
                              ),
                            ),
                          ],
                        )
                      : Column(
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'Mã hóa đơn',
                                      style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                                    ),
                                    Text(
                                      (order?['orderCode'] ?? 'Đang phục vụ').toString(),
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w800,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                  ],
                                ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      paidAmount > 0 ? 'Còn phải thu' : 'Tạm tính',
                                      style: const TextStyle(
                                          fontSize: 12, color: FoodBeerColors.muted),
                                    ),
                                    Text(
                                      formatVnd(paidAmount > 0 ? remainingDue : total),
                                      style: const TextStyle(
                                        fontSize: 22,
                                        fontWeight: FontWeight.w900,
                                        fontFeatures: [FontFeature.tabularFigures()],
                                        color: FoodBeerColors.terracotta,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            if (paidAmount > 0) ...[
                              const SizedBox(height: 10),
                              Container(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFECFDF5),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: const Color(0xFFA7F3D0)),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text(
                                      'Tổng món: ${formatVnd(total)}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    Text(
                                      'Đã cọc: -${formatVnd(paidAmount)}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w900,
                                        color: FoodBeerColors.emerald,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            const SizedBox(height: 14),
                            Row(
                              children: [
                                Expanded(
                                  child: FilledButton.icon(
                                    onPressed: _openStaffOrderSheet,
                                    icon: const Icon(Icons.add_shopping_cart, size: 18),
                                    label: const Text('Order hộ'),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: FoodBeerColors.terracotta,
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(vertical: 12),
                                      shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(12)),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: OutlinedButton.icon(
                                    onPressed: order != null ? _printPreBill : null,
                                    icon: const Icon(Icons.receipt_long, size: 18),
                                    label: const Text('Tạm tính 80mm'),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: FoodBeerColors.espresso,
                                      side: const BorderSide(color: FoodBeerColors.border),
                                      padding: const EdgeInsets.symmetric(vertical: 12),
                                      shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(12)),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            if (total > 0)
                              SizedBox(
                                width: double.infinity,
                                child: FilledButton.icon(
                                  onPressed: _payCash,
                                  icon: const Icon(Icons.payments_outlined, size: 18),
                                  label: Text(
                                    'Thu tiền mặt (${formatVnd(remainingDue)})',
                                  ),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: FoodBeerColors.emerald,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 13),
                                    shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12)),
                                  ),
                                ),
                              )
                            else
                              SizedBox(
                                width: double.infinity,
                                child: OutlinedButton(
                                  onPressed: _closeEmptyTable,
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: FoodBeerColors.muted,
                                    side: const BorderSide(color: FoodBeerColors.border),
                                    padding: const EdgeInsets.symmetric(vertical: 12),
                                    shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12)),
                                  ),
                                  child: const Text('Đóng bàn trống'),
                                ),
                              ),
                          ],
                        ),
            ),

            // Danh sách món đã gọi
            if (!isEmpty && !isDisabled) ...[
              const SizedBox(height: 18),
              Builder(
                builder: (_) {
                  final readyIds = <String>[];
                  for (final b in batches) {
                    for (final it in (b['items'] as List? ?? [])) {
                      if (it['status'] == 'READY') {
                        readyIds.add(it['id'].toString());
                      }
                    }
                  }
                  if (readyIds.isEmpty) return const SizedBox.shrink();
                  return Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFFBEB),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFFF59E0B)),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.room_service_rounded,
                            color: Color(0xFFD97706), size: 20),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Bếp đã xong ${readyIds.length} món — Bưng ra bàn ngay!',
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF92400E),
                            ),
                          ),
                        ),
                        FilledButton(
                          onPressed: () => _markItemsServed(readyIds),
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFD97706),
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(9)),
                          ),
                          child: const Text(
                            'Đã bưng hết',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
              const Text(
                'DANH SÁCH MÓN TẠI BÀN',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.7,
                  color: FoodBeerColors.muted,
                ),
              ),
              const SizedBox(height: 10),
              if (batches.isEmpty)
                Container(
                  padding: const EdgeInsets.all(22),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: const Text(
                    'Chưa có món nào được đặt. Bấm "Order hộ" hoặc chờ khách đặt từ Web QR.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
                  ),
                )
              else
                ...batches.map((b) {
                  final items = (b['items'] as List? ?? []);
                  return Container(
                    margin: const EdgeInsets.only(bottom: 12),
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
                          'Đợt #${b['batchNo']} • ${b['source'] == 'STAFF' || b['source'] == 'STAFF_APP' ? 'Nhân viên order' : 'Khách quét QR'}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.muted,
                          ),
                        ),
                        const Divider(color: FoodBeerColors.borderSoft),
                        ...items.map((it) {
                          final itemStatus = (it['status'] ?? '').toString();
                          final isVoided = itemStatus == 'VOIDED';
                          final isReady = itemStatus == 'READY';
                          return Padding(
                            padding: const EdgeInsets.symmetric(vertical: 6),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${it['qty']}x ${it['itemNameSnapshot']}',
                                        style: TextStyle(
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w700,
                                          color: isVoided
                                              ? FoodBeerColors.subtle
                                              : FoodBeerColors.espresso,
                                          decoration:
                                              isVoided ? TextDecoration.lineThrough : null,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '${_statusLabel(itemStatus)} • ${formatVnd(it['unitPriceSnapshot'] as num)}',
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w700,
                                          color: isReady
                                              ? const Color(0xFFD97706)
                                              : itemStatus == 'AWAIT_STAFF_CONFIRM'
                                                  ? FoodBeerColors.terracotta
                                                  : itemStatus == 'SERVED'
                                                      ? FoodBeerColors.emerald
                                                      : FoodBeerColors.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                if (isReady)
                                  FilledButton(
                                    onPressed: () => _markItemsServed([it['id'].toString()]),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: FoodBeerColors.emerald,
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(horizontal: 12),
                                      shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(9)),
                                    ),
                                    child: const Text(
                                      'Đã bưng',
                                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                                    ),
                                  )
                                else if (itemStatus == 'AWAIT_STAFF_CONFIRM')
                                  FilledButton(
                                    onPressed: () async {
                                      await widget.api.post('/orders/items/${it['id']}/confirm');
                                      _snack('Đã duyệt món thả bếp!');
                                      _reloadTable();
                                    },
                                    style: FilledButton.styleFrom(
                                      backgroundColor: FoodBeerColors.terracotta,
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(horizontal: 14),
                                    ),
                                    child: const Text('Duyệt'),
                                  )
                                else if (!isVoided && itemStatus != 'PENDING_UNDO')
                                  TextButton(
                                    onPressed: () => _voidItem(it['id']),
                                    child: const Text(
                                      'Hủy',
                                      style: TextStyle(
                                        color: FoodBeerColors.rose,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          );
                        }),
                      ],
                    ),
                  );
                }),
            ],

            // Quản lý cấu hình bàn cho Manager / Admin (đồng bộ Web)
            if (widget.canManageTables) ...[
              const SizedBox(height: 18),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'QUẢN LÝ CẤU HÌNH BÀN',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.7,
                        color: FoodBeerColors.subtle,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _editTable,
                            icon: const Icon(Icons.edit_outlined, size: 16),
                            label: const Text('Sửa bàn'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: FoodBeerColors.espresso,
                              side: const BorderSide(color: FoodBeerColors.border),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: (isEmpty || isDisabled) ? _toggleDisable : null,
                            icon: Icon(
                              isDisabled ? Icons.check_circle_outline : Icons.block_outlined,
                              size: 16,
                            ),
                            label: Text(isDisabled ? 'Mở lại bàn' : 'Vô hiệu hóa'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: isDisabled
                                  ? FoodBeerColors.emerald
                                  : FoodBeerColors.amber,
                              side: const BorderSide(color: FoodBeerColors.border),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _regenerateQr,
                            icon: const Icon(Icons.qr_code_rounded, size: 16),
                            label: const Text('Đổi mã QR'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: FoodBeerColors.espresso,
                              side: const BorderSide(color: FoodBeerColors.border),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: (isEmpty || isDisabled) ? _deleteTable : null,
                            icon: const Icon(Icons.delete_outline, size: 16),
                            label: const Text('Xóa bàn'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: FoodBeerColors.rose,
                              side: const BorderSide(color: Color(0xFFFECDD3)),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
