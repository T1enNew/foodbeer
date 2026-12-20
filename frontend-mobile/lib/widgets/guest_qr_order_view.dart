import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Màn hình Khách quét QR đặt món tại bàn (đồng bộ 100% với /menu/:qrToken trên Web):
/// - Chọn bàn (giả lập quét QR 0 PIN)
/// - Gọi phục vụ nhanh 1 chạm
/// - Giỏ hàng + Xem lại giỏ & Ghi chú từng món trước khi xác nhận đặt
/// - Thanh Hoàn tác (Undo 15-30s) đếm ngược trực tiếp
/// - Xem hóa đơn tạm tính & Giả lập thanh toán VietQR
class GuestQrOrderView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> menuItems;
  final List<dynamic> tables;
  final Future<void> Function() onRefreshParent;

  const GuestQrOrderView({
    super.key,
    required this.api,
    required this.menuItems,
    required this.tables,
    required this.onRefreshParent,
  });

  @override
  State<GuestQrOrderView> createState() => _GuestQrOrderViewState();
}

class _GuestQrOrderViewState extends State<GuestQrOrderView> {
  String? _selectedQrToken;
  Map<String, dynamic>? _publicTableData;
  bool _loadingTable = false;
  int _subTab = 0; // 0: Gọi món, 1: Hóa đơn & VietQR
  String _selectedCat = 'Tất cả';

  // Giỏ hàng kèm ghi chú từng món
  final Map<String, int> _cartQty = {};
  final Map<String, String> _cartNotes = {};

  // Thanh hoàn tác Undo Buffer
  String? _pendingBatchId;
  DateTime? _undoDeadline;
  int _undoSecondsLeft = 0;
  Timer? _undoTimer;
  Timer? _poller;
  bool _placingOrder = false;

  @override
  void initState() {
    super.initState();
    _autoSelectInitialTable();
    _poller = Timer.periodic(const Duration(seconds: 5), (_) {
      if (_selectedQrToken != null) _loadPublicTable(_selectedQrToken!, silent: true);
    });
  }

  @override
  void didUpdateWidget(covariant GuestQrOrderView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_selectedQrToken == null && widget.tables.isNotEmpty) {
      _autoSelectInitialTable();
    }
  }

  @override
  void dispose() {
    _undoTimer?.cancel();
    _poller?.cancel();
    super.dispose();
  }

  void _autoSelectInitialTable() {
    final activeTables = widget.tables.where((t) => t['status'] != 'DISABLED').toList();
    if (activeTables.isEmpty) return;
    // Ưu tiên chọn bàn đang có khách (QR đang mở), nếu không thì chọn bàn đầu tiên
    final occupied = activeTables.where(
      (t) => t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT',
    );
    final chosen = occupied.isNotEmpty ? occupied.first : activeTables.first;
    final token = (chosen['qrToken'] ?? '').toString();
    if (token.isNotEmpty) {
      _selectedQrToken = token;
      _loadPublicTable(token);
    }
  }

  Future<void> _loadPublicTable(String qrToken, {bool silent = false}) async {
    if (!silent) setState(() => _loadingTable = true);
    try {
      final data = await widget.api.get('/tables/public/$qrToken') as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _publicTableData = data;
          _loadingTable = false;
        });
      }
    } catch (_) {
      if (mounted && !silent) setState(() => _loadingTable = false);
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

  void _startUndoCountdown(String batchId, DateTime deadline) {
    _undoTimer?.cancel();
    setState(() {
      _pendingBatchId = batchId;
      _undoDeadline = deadline;
      _undoSecondsLeft = deadline.difference(DateTime.now()).inSeconds.clamp(0, 60);
    });
    _undoTimer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted || _undoDeadline == null) {
        t.cancel();
        return;
      }
      final left = _undoDeadline!.difference(DateTime.now()).inSeconds;
      if (left <= 0) {
        t.cancel();
        setState(() {
          _pendingBatchId = null;
          _undoDeadline = null;
          _undoSecondsLeft = 0;
        });
        if (_selectedQrToken != null) _loadPublicTable(_selectedQrToken!, silent: true);
      } else {
        setState(() => _undoSecondsLeft = left);
      }
    });
  }

  Future<void> _sendQuickRequest(String type) async {
    if (_selectedQrToken == null) return;
    try {
      await widget.api.post('/tables/public/$_selectedQrToken/quick-request', {'type': type});
      _snack('Đã gửi yêu cầu "$type" tới nhân viên phục vụ!');
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _cancelUndoBatch() async {
    if (_pendingBatchId == null) return;
    try {
      await widget.api.post('/orders/batches/$_pendingBatchId/cancel');
      _undoTimer?.cancel();
      setState(() {
        _pendingBatchId = null;
        _undoDeadline = null;
        _undoSecondsLeft = 0;
      });
      _snack('Đã hoàn tác hủy đợt gọi món thành công!');
      if (_selectedQrToken != null) _loadPublicTable(_selectedQrToken!);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _sendUndoNow() async {
    if (_pendingBatchId == null) return;
    try {
      await widget.api.post('/orders/batches/$_pendingBatchId/send-now');
      _undoTimer?.cancel();
      setState(() {
        _pendingBatchId = null;
        _undoDeadline = null;
        _undoSecondsLeft = 0;
      });
      _snack('Đã chuyển đơn xuống Bếp/Bar ngay lập tức!');
      if (_selectedQrToken != null) _loadPublicTable(_selectedQrToken!);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _simulateVietQrPay(String orderCode, num amount) async {
    try {
      await widget.api.post('/payments/webhook/vietqr', {
        'orderCode': orderCode,
        'amount': amount,
        'transactionId': 'MOB-${DateTime.now().millisecondsSinceEpoch}',
      });
      _snack('Thanh toán VietQR thành công! Cảm ơn quý khách.');
      if (_selectedQrToken != null) await _loadPublicTable(_selectedQrToken!);
      await widget.onRefreshParent();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _pickTableSheet() async {
    await widget.onRefreshParent();
    if (!mounted) return;
    final visibleTables = widget.tables.where((t) => t['status'] != 'DISABLED').toList();

    await showModalBottomSheet(
      context: context,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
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
              'Chọn bàn (Giả lập quét mã QR)',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: FoodBeerColors.espresso,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'Bàn đang mở phiên sẽ cho phép đặt món 0 PIN ngay lập tức.',
              style: TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
            ),
            const SizedBox(height: 14),
            Flexible(
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: visibleTables.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, idx) {
                  final t = visibleTables[idx] as Map<String, dynamic>;
                  final token = (t['qrToken'] ?? '').toString();
                  final isOpen = t['status'] == 'OCCUPIED' || t['status'] == 'WAITING_PAYMENT';
                  final selected = token == _selectedQrToken;
                  return InkWell(
                    onTap: () {
                      Navigator.pop(ctx);
                      setState(() {
                        _selectedQrToken = token;
                        _cartQty.clear();
                        _cartNotes.clear();
                      });
                      _loadPublicTable(token);
                    },
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: selected ? FoodBeerColors.terracotta : FoodBeerColors.border,
                          width: selected ? 1.8 : 1,
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.qr_code_2_rounded,
                            color: isOpen ? FoodBeerColors.emerald : FoodBeerColors.subtle,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${t['name']} (${t['zone']})',
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w800,
                                    color: FoodBeerColors.espresso,
                                  ),
                                ),
                                Text(
                                  '${t['capacity']} chỗ • ${isOpen ? 'QR Đang mở — Gọi món 0 PIN' : 'Bàn trống — Chỉ xem thực đơn'}',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: isOpen ? FoodBeerColors.emerald : FoodBeerColors.muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (selected)
                            const Icon(Icons.check_circle, color: FoodBeerColors.terracotta, size: 20),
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
    );
  }

  /// Bottom Sheet Xem lại giỏ hàng & Ghi chú từng món trước khi xác nhận đặt
  Future<void> _openCartReviewSheet(bool canOrder) async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final entries = _cartQty.entries.where((e) => e.value > 0).toList();
          num totalAmount = 0;
          int totalCount = 0;
          for (final e in entries) {
            final item = widget.menuItems.firstWhere((m) => m['id'] == e.key, orElse: () => null);
            if (item != null) {
              totalAmount += ((item['price'] ?? 0) as num) * e.value;
              totalCount += e.value;
            }
          }

          Future<void> confirmOrder() async {
            if (_selectedQrToken == null || entries.isEmpty || _placingOrder) return;
            setSheetState(() => _placingOrder = true);
            try {
              final itemsPayload = entries.map((e) {
                final note = (_cartNotes[e.key] ?? '').trim();
                return {
                  'menuItemId': e.key,
                  'qty': e.value,
                  if (note.isNotEmpty) 'note': note,
                };
              }).toList();

              final res = await widget.api.post('/orders/qr', {
                'qrToken': _selectedQrToken,
                'items': itemsPayload,
              }) as Map<String, dynamic>;

              if (mounted) {
                setState(() {
                  _cartQty.clear();
                  _cartNotes.clear();
                  _placingOrder = false;
                });
              }
              if (ctx.mounted) Navigator.pop(ctx);

              final batch = res['batch'] as Map<String, dynamic>?;
              final deadlineRaw = (res['undoDeadline'] ?? batch?['undoDeadline'])?.toString();
              if (batch != null && deadlineRaw != null) {
                final deadline = DateTime.tryParse(deadlineRaw);
                if (deadline != null && deadline.isAfter(DateTime.now())) {
                  _startUndoCountdown(batch['id'].toString(), deadline);
                }
              }
              _snack('Đã đặt $totalCount món! Bạn có thể hoàn tác trong vài giây.');
              if (_selectedQrToken != null) _loadPublicTable(_selectedQrToken!);
            } catch (e) {
              setSheetState(() => _placingOrder = false);
              _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
            }
          }

          return SizedBox(
            height: MediaQuery.of(ctx).size.height * 0.8,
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
                  padding: const EdgeInsets.fromLTRB(20, 14, 12, 8),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Giỏ món đã chọn ($totalCount)',
                            style: const TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const Text(
                            'Kiểm tra số lượng & thêm ghi chú trước khi đặt',
                            style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                          ),
                        ],
                      ),
                      IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                    ],
                  ),
                ),
                const Divider(height: 1, color: FoodBeerColors.border),
                Expanded(
                  child: entries.isEmpty
                      ? const Center(
                          child: Text(
                            'Giỏ hàng đang trống.',
                            style: TextStyle(color: FoodBeerColors.muted, fontSize: 14),
                          ),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: entries.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (_, idx) {
                            final e = entries[idx];
                            final m = widget.menuItems.firstWhere((x) => x['id'] == e.key);
                            final img = ApiClient.resolveImageUrl(m['imageUrl']?.toString());
                            final lineTotal = ((m['price'] ?? 0) as num) * e.value;
                            return Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(color: FoodBeerColors.border),
                              ),
                              child: Column(
                                children: [
                                  Row(
                                    children: [
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(12),
                                        child: Container(
                                          width: 52,
                                          height: 52,
                                          color: FoodBeerColors.cream,
                                          child: img.isNotEmpty
                                              ? Image.network(img, fit: BoxFit.cover)
                                              : const Icon(Icons.restaurant_menu,
                                                  color: FoodBeerColors.subtle),
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (m['name'] ?? '').toString(),
                                              style: const TextStyle(
                                                fontSize: 14.5,
                                                fontWeight: FontWeight.w800,
                                                color: FoodBeerColors.espresso,
                                              ),
                                            ),
                                            Text(
                                              formatVnd(lineTotal),
                                              style: const TextStyle(
                                                fontSize: 13.5,
                                                fontWeight: FontWeight.w800,
                                                fontFeatures: [FontFeature.tabularFigures()],
                                                color: FoodBeerColors.terracotta,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          IconButton(
                                            icon: const Icon(Icons.remove_circle_outline,
                                                color: FoodBeerColors.muted),
                                            onPressed: () {
                                              setState(() {
                                                if (e.value <= 1) {
                                                  _cartQty.remove(e.key);
                                                  _cartNotes.remove(e.key);
                                                } else {
                                                  _cartQty[e.key] = e.value - 1;
                                                }
                                              });
                                              setSheetState(() {});
                                            },
                                          ),
                                          Text(
                                            '${e.value}',
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w800,
                                              fontSize: 15,
                                            ),
                                          ),
                                          IconButton(
                                            icon: const Icon(Icons.add_circle,
                                                color: FoodBeerColors.terracotta),
                                            onPressed: () {
                                              setState(() => _cartQty[e.key] = e.value + 1);
                                              setSheetState(() {});
                                            },
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  TextFormField(
                                    initialValue: _cartNotes[e.key] ?? '',
                                    onChanged: (v) => _cartNotes[e.key] = v,
                                    style: const TextStyle(fontSize: 13),
                                    decoration: const InputDecoration(
                                      hintText: 'Ghi chú (VD: Ít cay, không hành, nhiều đá...)',
                                      isDense: true,
                                      contentPadding:
                                          EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                ),
                Container(
                  padding: const EdgeInsets.fromLTRB(18, 12, 18, 24),
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    border: Border(top: BorderSide(color: FoodBeerColors.border)),
                  ),
                  child: Column(
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Text(
                            'Tổng đợt gọi món này',
                            style: TextStyle(fontSize: 14, color: FoodBeerColors.muted),
                          ),
                          Text(
                            formatVnd(totalAmount),
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w900,
                              fontFeatures: [FontFeature.tabularFigures()],
                              color: FoodBeerColors.terracotta,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton(
                          onPressed: (!canOrder || entries.isEmpty || _placingOrder)
                              ? null
                              : confirmOrder,
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.terracotta,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 15),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: Text(
                            !canOrder
                                ? 'Bàn chưa được nhân viên mở phiên'
                                : (_placingOrder
                                    ? 'Đang gửi đơn...'
                                    : 'Xác nhận đặt $totalCount món'),
                            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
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

  @override
  Widget build(BuildContext context) {
    final table = _publicTableData?['table'] as Map<String, dynamic>?;
    final order = _publicTableData?['activeOrder'] as Map<String, dynamic>?;
    final branch = _publicTableData?['branch'] as Map<String, dynamic>?;
    final status = (table?['status'] ?? 'EMPTY').toString();
    final canOrder = status == 'OCCUPIED' || status == 'WAITING_PAYMENT';

    final cartCount = _cartQty.values.fold<int>(0, (a, b) => a + b);
    num cartTotal = 0;
    for (final e in _cartQty.entries) {
      final item = widget.menuItems.firstWhere((m) => m['id'] == e.key, orElse: () => null);
      if (item != null) cartTotal += ((item['price'] ?? 0) as num) * e.value;
    }

    final cats = <String>[
      'Tất cả',
      ...widget.menuItems.map((m) => (m['category'] ?? '').toString()).where((c) => c.isNotEmpty).toSet(),
    ];

    final filteredMenu = widget.menuItems.where((m) {
      return _selectedCat == 'Tất cả' || (m['category'] ?? '').toString() == _selectedCat;
    }).toList();

    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: () async {
            await widget.onRefreshParent();
            if (_selectedQrToken != null) await _loadPublicTable(_selectedQrToken!);
          },
          child: ListView(
            padding: EdgeInsets.fromLTRB(14, 12, 14, cartCount > 0 ? 105 : 28),
            children: [
              // Thanh chọn bàn / trạng thái QR 0 PIN
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: canOrder ? const Color(0xFFECFDF5) : FoodBeerColors.cream,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Icon(
                        Icons.qr_code_scanner_rounded,
                        color: canOrder ? FoodBeerColors.emerald : FoodBeerColors.muted,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            table != null ? '${table['name']} • ${table['zone']}' : 'Chọn bàn để gọi món',
                            style: const TextStyle(
                              fontSize: 15.5,
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _loadingTable
                                ? 'Đang kết nối bàn...'
                                : canOrder
                                    ? 'QR Đang mở • Gọi món không cần PIN'
                                    : 'Bàn trống • Chỉ xem thực đơn (chọn bàn đang mở)',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: canOrder ? FoodBeerColors.emerald : FoodBeerColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    OutlinedButton(
                      onPressed: _pickTableSheet,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: FoodBeerColors.terracotta,
                        side: const BorderSide(color: FoodBeerColors.border),
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: const Text('Đổi bàn', style: TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ],
                ),
              ),

              // Thanh Undo Buffer đếm ngược trực tiếp
              if (_pendingBatchId != null && _undoSecondsLeft > 0) ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.espresso,
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Đang giữ đơn ${_undoSecondsLeft}s trước khi chuyển bếp...',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _cancelUndoBatch,
                              style: OutlinedButton.styleFrom(
                                foregroundColor: Colors.white,
                                side: const BorderSide(color: Colors.white38),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(10)),
                              ),
                              child: const Text('Hủy hoàn tác'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton(
                              onPressed: _sendUndoNow,
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.terracotta,
                                foregroundColor: Colors.white,
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(10)),
                              ),
                              child: const Text('Gửi bếp ngay'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],

              // Gọi phục vụ nhanh 1 chạm
              if (canOrder) ...[
                const SizedBox(height: 14),
                const Text(
                  'GỌI PHỤC VỤ NHANH 1 CHẠM',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.7,
                    color: FoodBeerColors.muted,
                  ),
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: ['Thêm đá', 'Khăn lạnh', 'Thêm ly/chén', 'Gọi nhân viên']
                        .map(
                          (req) => Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ActionChip(
                              label: Text(req),
                              backgroundColor: Colors.white,
                              side: const BorderSide(color: FoodBeerColors.border),
                              labelStyle: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso,
                              ),
                              onPressed: () => _sendQuickRequest(req),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
              ],

              const SizedBox(height: 14),

              // Chuyển tab: Chọn món | Hóa đơn & VietQR
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Row(
                  children: [
                    Expanded(child: _subTabBtn(0, 'Chọn món tại bàn')),
                    Expanded(
                      child: _subTabBtn(
                        1,
                        order != null
                            ? 'Hóa đơn • ${formatVnd(order['total'] as num)}'
                            : 'Hóa đơn & VietQR',
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 14),

              if (_subTab == 0) ...[
                // Lọc danh mục
                SizedBox(
                  height: 38,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: cats.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 8),
                    itemBuilder: (_, idx) {
                      final c = cats[idx];
                      final active = _selectedCat == c;
                      return ChoiceChip(
                        label: Text(c),
                        selected: active,
                        selectedColor: FoodBeerColors.espresso,
                        backgroundColor: Colors.white,
                        side: BorderSide(
                            color: active ? FoodBeerColors.espresso : FoodBeerColors.border),
                        labelStyle: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                          color: active ? Colors.white : FoodBeerColors.muted,
                        ),
                        onSelected: (_) => setState(() => _selectedCat = c),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 12),
                ...filteredMenu.map((raw) {
                  final m = raw as Map<String, dynamic>;
                  final id = m['id'].toString();
                  final qty = _cartQty[id] ?? 0;
                  final available = m['isAvailable'] != false;
                  final img = ApiClient.resolveImageUrl(m['imageUrl']?.toString());

                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(
                        color: qty > 0 ? FoodBeerColors.terracotta : FoodBeerColors.border,
                      ),
                    ),
                    child: Row(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(14),
                          child: Container(
                            width: 66,
                            height: 66,
                            color: FoodBeerColors.cream,
                            child: img.isNotEmpty
                                ? Image.network(
                                    img,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) => const Icon(
                                      Icons.restaurant_menu,
                                      color: FoodBeerColors.subtle,
                                    ),
                                  )
                                : const Icon(Icons.restaurant_menu, color: FoodBeerColors.subtle),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                (m['station'] == 'BAR' ? 'QUẦY BAR' : 'BẾP NÓNG'),
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.7,
                                  color: FoodBeerColors.terracotta,
                                ),
                              ),
                              Text(
                                (m['name'] ?? '').toString(),
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              if ((m['description'] ?? '').toString().isNotEmpty)
                                Text(
                                  m['description'].toString(),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                                ),
                              const SizedBox(height: 4),
                              Text(
                                '${formatVnd(m['price'] as num)} / ${m['unit'] ?? 'Phần'}',
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w800,
                                  fontFeatures: [FontFeature.tabularFigures()],
                                  color: FoodBeerColors.terracotta,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (!available)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF3EFEA),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Text(
                              'Hết món',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.subtle,
                              ),
                            ),
                          )
                        else
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (qty > 0)
                                IconButton(
                                  icon: const Icon(Icons.remove_circle_outline,
                                      color: FoodBeerColors.muted),
                                  onPressed: () => setState(() {
                                    if (qty <= 1) {
                                      _cartQty.remove(id);
                                      _cartNotes.remove(id);
                                    } else {
                                      _cartQty[id] = qty - 1;
                                    }
                                  }),
                                ),
                              if (qty > 0)
                                Text(
                                  '$qty',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 15,
                                  ),
                                ),
                              IconButton(
                                icon: const Icon(Icons.add_circle,
                                    color: FoodBeerColors.terracotta, size: 28),
                                onPressed: () => setState(() => _cartQty[id] = qty + 1),
                              ),
                            ],
                          ),
                      ],
                    ),
                  );
                }),
              ] else ...[
                // TAB HÓA ĐƠN & VIETQR
                if (order == null)
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: const Text(
                      'Chưa có hóa đơn đang mở cho bàn này.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: FoodBeerColors.muted, fontSize: 14),
                    ),
                  )
                else ...[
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
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'Hóa đơn ${order['orderCode']}',
                              style: const TextStyle(
                                fontSize: 15.5,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            Text(
                              formatVnd(order['total'] as num),
                              style: const TextStyle(
                                fontSize: 19,
                                fontWeight: FontWeight.w900,
                                fontFeatures: [FontFeature.tabularFigures()],
                                color: FoodBeerColors.terracotta,
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 22, color: FoodBeerColors.borderSoft),
                        ...(order['batches'] as List? ?? []).expand((b) {
                          return (b['items'] as List? ?? []).map((it) {
                            final isVoided = it['status'] == 'VOIDED';
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          '${it['qty']}x ${it['itemNameSnapshot']}',
                                          style: TextStyle(
                                            fontSize: 14,
                                            fontWeight: FontWeight.w700,
                                            color: isVoided
                                                ? FoodBeerColors.subtle
                                                : FoodBeerColors.espresso,
                                            decoration:
                                                isVoided ? TextDecoration.lineThrough : null,
                                          ),
                                        ),
                                        Text(
                                          (it['status'] ?? '').toString(),
                                          style: const TextStyle(
                                              fontSize: 11.5, color: FoodBeerColors.muted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Text(
                                    formatVnd(((it['unitPriceSnapshot'] ?? 0) as num) *
                                        ((it['qty'] ?? 1) as num)),
                                    style: const TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w700,
                                      fontFeatures: [FontFeature.tabularFigures()],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          });
                        }),
                      ],
                    ),
                  ),
                  if ((order['total'] as num) > 0) ...[
                    const SizedBox(height: 12),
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
                            'Thanh toán chuyển khoản VietQR',
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Ngân hàng: ${branch?['bankName'] ?? 'Vietcombank'} • STK: ${branch?['bankAccount'] ?? '1023456789'} • Nội dung: ${order['orderCode']}',
                            style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
                          ),
                          const SizedBox(height: 12),
                          SizedBox(
                            width: double.infinity,
                            child: FilledButton.icon(
                              onPressed: () => _simulateVietQrPay(
                                order['orderCode'].toString(),
                                order['total'] as num,
                              ),
                              icon: const Icon(Icons.qr_code_2_rounded, size: 18),
                              label: Text(
                                'Giả lập thanh toán VietQR (${formatVnd(order['total'] as num)})',
                              ),
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.emerald,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(vertical: 14),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14)),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ],
            ],
          ),
        ),

        // Thanh nổi Xem giỏ hàng (khi có món trong giỏ ở tab Chọn món)
        if (_subTab == 0 && cartCount > 0)
          Positioned(
            left: 14,
            right: 14,
            bottom: 14,
            child: FilledButton(
              onPressed: () => _openCartReviewSheet(canOrder),
              style: FilledButton.styleFrom(
                backgroundColor: FoodBeerColors.terracotta,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 15),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                elevation: 4,
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.22),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          '$cartCount',
                          style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13),
                        ),
                      ),
                      const SizedBox(width: 10),
                      const Text(
                        'Xem giỏ & Đặt món',
                        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                    ],
                  ),
                  Text(
                    formatVnd(cartTotal),
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 15.5,
                      fontFeatures: [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _subTabBtn(int idx, String label) {
    final active = _subTab == idx;
    return InkWell(
      onTap: () => setState(() => _subTab = idx),
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.espresso : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.muted,
          ),
        ),
      ),
    );
  }
}
