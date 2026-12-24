import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import 'menu_image_lightbox.dart';

/// Khối Đặt bàn đa dạng trên Flutter Mobile — đồng bộ 100% với Web ReservationSection:
/// - 2 thẻ chọn hình thức khác biệt rõ ràng:
///   + Đặt bàn thường (UI tối giản Espresso/Trắng, 0đ cọc, 1 bước nhanh gọn)
///   + Đặt bàn + Chọn món (UI Terracotta ấm 3 bước: Thông tin bàn -> Chọn món -> Bảng cọc VietQR 30% & khóa hủy 2h)
/// - Tra cứu / Hủy đặt bàn riêng ở góc phải
class GuestBookingCard extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> menuItems;
  final List<dynamic> zones;
  final String initialZone;
  final int initialMode; // 0: STANDARD, 1: PRE_ORDER, 2: LOOKUP

  const GuestBookingCard({
    super.key,
    required this.api,
    required this.menuItems,
    this.zones = const [],
    required this.initialZone,
    this.initialMode = 0,
  });

  @override
  State<GuestBookingCard> createState() => _GuestBookingCardState();
}

class _GuestBookingCardState extends State<GuestBookingCard> {
  static const List<Map<String, String>> _zoneMetaList = [
    {
      'name': 'Sân vườn',
      'tag': 'Phổ biến',
      'capacity': '4 – 8 khách',
      'short': 'Ngoài trời, đèn vàng mát',
      'desc':
          'Không gian ngoài trời rộng rãi dưới ánh đèn vàng ấm áp, đón gió tự nhiên — rất hợp tụ họp nhóm bạn thưởng thức bia thủ công & đồ nướng.',
      'image':
          'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
    },
    {
      'name': 'Phòng lạnh',
      'tag': 'Gia đình',
      'capacity': '4 – 10 khách',
      'short': 'Máy lạnh mát, ấm cúng',
      'desc':
          'Không gian trong nhà máy lạnh êm dịu, bàn ghế gỗ ấm cúng, ánh sáng dịu nhẹ — lý tưởng cho gia đình, hẹn hò hoặc đồng nghiệp.',
      'image':
          'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=800&q=80',
    },
    {
      'name': 'Phòng VIP',
      'tag': 'Riêng tư',
      'capacity': '10 – 16 khách',
      'short': 'Cách âm, phục vụ riêng',
      'desc':
          'Phòng kín sang trọng cách âm tốt với bàn tiệc lớn 10–16 khách, có nhân viên chăm sóc riêng — hoàn hảo cho tiếp đối tác hoặc tiệc sinh nhật.',
      'image':
          'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=800&q=80',
    },
  ];

  int _mode = 0; // 0: STANDARD, 1: PRE_ORDER, 2: LOOKUP
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();
  final _lookupCtrl = TextEditingController();

  int _guests = 4;
  late String _zone;
  int _dayOffset = 0; // 0: Hôm nay, 1: Ngày mai
  String _timeSlot = '20:00';
  bool _agreePolicy = true;

  final Map<String, int> _preOrderQty = {};

  bool _submitting = false;
  bool _paying = false;
  String? _cancellingCode;
  bool _searching = false;

  Map<String, dynamic>? _activeReservation;
  List<dynamic> _lookupResults = [];

  @override
  void initState() {
    super.initState();
    _mode = widget.initialMode;
    _zone = widget.initialZone;
    final target = DateTime.now().add(const Duration(hours: 3));
    if (target.hour >= 22 || target.hour < 10) {
      _dayOffset = 1;
      _timeSlot = '19:00';
    } else {
      final hh = target.hour.toString().padLeft(2, '0');
      _timeSlot = '$hh:00';
    }
  }

  @override
  void didUpdateWidget(covariant GuestBookingCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialZone != widget.initialZone) {
      _zone = widget.initialZone;
    }
    if (oldWidget.initialMode != widget.initialMode) {
      _mode = widget.initialMode;
      _activeReservation = null;
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _noteCtrl.dispose();
    _lookupCtrl.dispose();
    super.dispose();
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

  num get _preOrderTotal {
    num total = 0;
    for (final e in _preOrderQty.entries) {
      if (e.value <= 0) continue;
      final found = widget.menuItems
          .firstWhere((m) => m['id'] == e.key, orElse: () => null);
      if (found != null) total += ((found['price'] ?? 0) as num) * e.value;
    }
    return total;
  }

  int get _preOrderCount => _preOrderQty.values.fold<int>(0, (a, b) => a + b);

  int get _estimatedDeposit {
    final t = _preOrderTotal.round();
    if (t <= 0) return 0;
    final raw = ((t * 0.3) / 1000).round() * 1000;
    final clamped = raw < 50000 ? 50000 : raw;
    return clamped > t ? t : clamped;
  }

  int get _remainingAtTable {
    final rem = _preOrderTotal.round() - _estimatedDeposit;
    return rem < 0 ? 0 : rem;
  }

  DateTime _buildReservedAt() {
    final now = DateTime.now().add(Duration(days: _dayOffset));
    final parts = _timeSlot.split(':');
    final h = int.tryParse(parts[0]) ?? 19;
    final m = parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0;
    return DateTime(now.year, now.month, now.day, h, m);
  }

  String _formatDateTime(String iso) {
    final d = DateTime.tryParse(iso)?.toLocal();
    if (d == null) return iso;
    final hh = d.hour.toString().padLeft(2, '0');
    final mm = d.minute.toString().padLeft(2, '0');
    final dd = d.day.toString().padLeft(2, '0');
    final mo = d.month.toString().padLeft(2, '0');
    return '$hh:$mm • $dd/$mo/${d.year}';
  }

  Future<void> _openPreOrderPickerSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (_) => _PreOrderMenuPickerSheet(
        menuItems: widget.menuItems,
        initialQuantities: _preOrderQty,
        onQuantityChanged: (id, nextQty) {
          setState(() {
            if (nextQty <= 0) {
              _preOrderQty.remove(id);
            } else {
              _preOrderQty[id] = nextQty;
            }
          });
        },
      ),
    );
  }

  Future<void> _submitBooking() async {
    if (_nameCtrl.text.trim().isEmpty || _phoneCtrl.text.trim().isEmpty) {
      _snack('Vui lòng nhập Họ tên và Số điện thoại.', error: true);
      return;
    }
    final isPreOrder = _mode == 1;
    if (isPreOrder && _preOrderCount == 0) {
      _snack('Vui lòng chọn ít nhất 1 món ăn/đồ uống đặt trước.', error: true);
      return;
    }
    if (isPreOrder && !_agreePolicy) {
      _snack('Vui lòng đồng ý chính sách cọc 30% và khóa hủy trước 2 giờ.',
          error: true);
      return;
    }

    setState(() => _submitting = true);
    try {
      final reservedAt = _buildReservedAt();
      final res = await widget.api.post('/reservations', {
        'type': isPreOrder ? 'PRE_ORDER' : 'STANDARD',
        'guestName': _nameCtrl.text.trim(),
        'guestPhone': _phoneCtrl.text.trim(),
        'guestCount': _guests,
        'zone': _zone,
        'reservedAt': reservedAt.toUtc().toIso8601String(),
        if (_noteCtrl.text.trim().isNotEmpty) 'note': _noteCtrl.text.trim(),
        if (isPreOrder)
          'items': _preOrderQty.entries
              .where((e) => e.value > 0)
              .map((e) => {'menuItemId': e.key, 'qty': e.value})
              .toList(),
      }) as Map<String, dynamic>;

      setState(() {
        _activeReservation = res;
        _preOrderQty.clear();
      });
      _snack(isPreOrder
          ? 'Đã tạo đơn ${res['code']} — Vui lòng chuyển cọc VietQR để bếp chốt món!'
          : 'Giữ bàn thành công! Mã đặt bàn: ${res['code']}');
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _payDeposit(String code) async {
    setState(() => _paying = true);
    try {
      final updated = await widget.api.post('/reservations/$code/pay-deposit', {
        'providerRef': 'MOB-VQR-${DateTime.now().millisecondsSinceEpoch}',
      }) as Map<String, dynamic>;
      setState(() {
        if (_activeReservation?['code'] == code) _activeReservation = updated;
        _lookupResults =
            _lookupResults.map((r) => r['code'] == code ? updated : r).toList();
      });
      _snack(
          'Đã xác nhận nhận cọc VietQR ${formatVnd(updated['depositAmount'] as num)}!');
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  Future<void> _cancelReservation(String code) async {
    setState(() => _cancellingCode = code);
    try {
      final resp = await widget.api.post('/reservations/$code/cancel', {
        'reason': 'Khách tự hủy trên App Mobile',
      }) as Map<String, dynamic>;
      final updated = resp['reservation'] as Map<String, dynamic>;
      setState(() {
        if (_activeReservation?['code'] == code) _activeReservation = updated;
        _lookupResults =
            _lookupResults.map((r) => r['code'] == code ? updated : r).toList();
      });
      _snack((resp['message'] ?? 'Đã hủy đặt bàn thành công.').toString());
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _cancellingCode = null);
    }
  }

  Future<void> _lookup() async {
    final q = _lookupCtrl.text.trim();
    if (q.isEmpty) return;
    setState(() => _searching = true);
    try {
      final list = await widget.api
              .get('/reservations/lookup?query=${Uri.encodeComponent(q)}')
          as List<dynamic>;
      setState(() => _lookupResults = list);
      if (list.isEmpty)
        _snack('Không tìm thấy lịch đặt bàn nào phù hợp.', error: true);
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isPreOrder = _mode == 1;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: isPreOrder
            ? const LinearGradient(
                colors: [Color(0xFFFFFBF7), Color(0xFFFFF2E8)],
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
              )
            : null,
        color: isPreOrder ? null : Colors.white,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(
          color: isPreOrder ? const Color(0xFFF0C6AE) : FoodBeerColors.border,
        ),
        boxShadow: [
          BoxShadow(
            color: FoodBeerColors.espresso.withValues(alpha: 0.03),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header + nút Tra cứu / Hủy gọn ở góc phải
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isPreOrder ? 'ĐẶT BÀN KÈM CHỌN MÓN' : 'ĐẶT BÀN TRƯỚC',
                      style: const TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1,
                        color: FoodBeerColors.terracotta,
                      ),
                    ),
                    const SizedBox(height: 2),
                    const Text(
                      'Chọn hình thức đặt bàn',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w900,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                  ],
                ),
              ),
              InkWell(
                onTap: () => setState(() {
                  _mode = _mode == 2 ? 0 : 2;
                }),
                borderRadius: BorderRadius.circular(99),
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                  decoration: BoxDecoration(
                    color: _mode == 2
                        ? FoodBeerColors.espresso
                        : FoodBeerColors.cream,
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        _mode == 2
                            ? Icons.arrow_back_rounded
                            : Icons.search_rounded,
                        size: 14,
                        color:
                            _mode == 2 ? Colors.white : FoodBeerColors.espresso,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        _mode == 2 ? 'Đặt bàn' : 'Tra cứu',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: _mode == 2
                              ? Colors.white
                              : FoodBeerColors.espresso,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),

          // 2 THẺ CHỌN HÌNH THỨC KHÁC BIỆT HOÀN TOÀN
          if (_mode != 2) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: _typeChoiceCard(
                    selected: _mode == 0,
                    title: 'Bàn thường',
                    badge: '0đ cọc',
                    subtitle: 'Chỉ giữ chỗ, đến quán gọi món',
                    accent: FoodBeerColors.espresso,
                    badgeBg: const Color(0xFFECFDF5),
                    badgeColor: FoodBeerColors.emerald,
                    onTap: () => setState(() {
                      _mode = 0;
                      _activeReservation = null;
                    }),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _typeChoiceCard(
                    selected: _mode == 1,
                    title: 'Bàn + Món',
                    badge: 'Cọc 30%',
                    subtitle: 'Bếp nấu sẵn • Khóa hủy 2h',
                    accent: FoodBeerColors.terracotta,
                    badgeBg: FoodBeerColors.terracottaSoft,
                    badgeColor: FoodBeerColors.terracotta,
                    onTap: () => setState(() {
                      _mode = 1;
                      _activeReservation = null;
                    }),
                  ),
                ),
              ],
            ),
          ],

          const SizedBox(height: 16),

          if (_mode == 2)
            _buildLookupMode()
          else if (_activeReservation != null)
            Column(
              children: [
                _buildReservationResultCard(_activeReservation!),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () => setState(() => _activeReservation = null),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: FoodBeerColors.espresso,
                      side: const BorderSide(color: FoodBeerColors.border),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12)),
                    ),
                    child: const Text('+ Tạo lịch đặt bàn mới'),
                  ),
                ),
              ],
            )
          else if (_mode == 0)
            _buildStandardForm()
          else
            _buildPreOrderForm(),
        ],
      ),
    );
  }

  Widget _typeChoiceCard({
    required bool selected,
    required String title,
    required String badge,
    required String subtitle,
    required Color accent,
    required Color badgeBg,
    required Color badgeColor,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: selected ? accent : FoodBeerColors.border,
            width: selected ? 2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
              decoration: BoxDecoration(
                color: badgeBg,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                badge,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                  color: badgeColor,
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w900,
                color: selected ? accent : FoodBeerColors.espresso,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              subtitle,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 11.5, color: FoodBeerColors.muted, height: 1.3),
            ),
          ],
        ),
      ),
    );
  }

  /// UI 1: ĐẶT BÀN THƯỜNG — NHANH GỌN, TỐI GIẢN, TONE ESPRESSO
  Widget _buildStandardForm() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: FoodBeerColors.cream,
            borderRadius: BorderRadius.circular(12),
          ),
          child: const Text(
            '✓ Không cần đặt cọc  •  ✓ Giữ bàn 15p  •  ✓ Hủy miễn phí',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: FoodBeerColors.emerald,
            ),
          ),
        ),
        const SizedBox(height: 14),
        _sharedTableFields(accent: FoodBeerColors.espresso),
        const SizedBox(height: 14),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: _submitting ? null : _submitBooking,
            style: FilledButton.styleFrom(
              backgroundColor: FoodBeerColors.espresso,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 15),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14)),
            ),
            child: Text(
              _submitting ? 'Đang giữ bàn...' : 'Giữ bàn ngay • Miễn phí 0đ',
              style:
                  const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800),
            ),
          ),
        ),
      ],
    );
  }

  /// UI 2: ĐẶT BÀN + CHỌN MÓN — 3 BƯỚC RÕ RÀNG, TONE TERRACOTTA + BẢNG CỌC 30%
  Widget _buildPreOrderForm() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Bước 1
        _stepCard(
          step: '1',
          title: 'THÔNG TIN BÀN & GIỜ VÀO TIỆC',
          child: _sharedTableFields(accent: FoodBeerColors.terracotta),
        ),
        const SizedBox(height: 12),

        // Bước 2: Chọn món (có xem danh sách món đã chọn ngay trong Bước 2)
        _stepCard(
          step: '2',
          title: 'CHỌN MÓN BẾP CHUẨN BỊ TRƯỚC',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              InkWell(
                onTap: _openPreOrderPickerSheet,
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.cream,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: _preOrderCount > 0
                          ? FoodBeerColors.terracotta
                          : FoodBeerColors.border,
                    ),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: FoodBeerColors.terracottaSoft,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(Icons.restaurant_menu_rounded,
                            color: FoodBeerColors.terracotta, size: 20),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _preOrderCount > 0
                                  ? 'Đã chọn $_preOrderCount phần • ${formatVnd(_preOrderTotal)}'
                                  : 'Bấm để mở thực đơn chọn món *',
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            Text(
                              _preOrderCount > 0
                                  ? 'Bấm để chọn thêm hoặc chỉnh số lượng'
                                  : 'Bếp chuẩn bị sẵn, vào bàn thưởng thức ngay',
                              style: const TextStyle(
                                  fontSize: 12, color: FoodBeerColors.muted),
                            ),
                          ],
                        ),
                      ),
                      const Icon(Icons.chevron_right_rounded,
                          color: FoodBeerColors.terracotta),
                    ],
                  ),
                ),
              ),
              if (_preOrderCount > 0) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFF8F3),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFF2CEB8)),
                  ),
                  child: Column(
                    children:
                        _preOrderQty.entries.where((e) => e.value > 0).map((e) {
                      final m = widget.menuItems.firstWhere(
                        (x) => x['id'] == e.key,
                        orElse: () => null,
                      );
                      if (m == null) return const SizedBox.shrink();
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 3),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                '${e.value}x ${m['name']}',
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
                              formatVnd(((m['price'] ?? 0) as num) * e.value),
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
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
            ],
          ),
        ),
        const SizedBox(height: 12),

        // Bước 3: Bảng tính cọc 30% & khóa hủy 2h
        _stepCard(
          step: '3',
          title: 'CỌC VIETQR (30%) & QUY ĐỊNH HỦY',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: FoodBeerColors.cream,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: _moneyMiniCol('Tổng món',
                          formatVnd(_preOrderTotal), FoodBeerColors.espresso),
                    ),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            vertical: 6, horizontal: 6),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.terracottaSoft,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: _moneyMiniCol(
                          'Cọc QR 30%',
                          formatVnd(_estimatedDeposit),
                          FoodBeerColors.terracotta,
                        ),
                      ),
                    ),
                    Expanded(
                      child: _moneyMiniCol(
                        'Trả tại quán',
                        formatVnd(_remainingAtTable),
                        FoodBeerColors.emerald,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFBEB),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFDE68A)),
                ),
                child: const Text(
                  '• Hoàn cọc 100% nếu hủy trước giờ hẹn ≥ 2 tiếng.\n• Trong vòng 2 tiếng trước giờ hẹn: khóa tự hủy vì bếp đã sơ chế nguyên liệu.',
                  style: TextStyle(
                      fontSize: 11.5,
                      height: 1.45,
                      color: FoodBeerColors.espresso),
                ),
              ),
              CheckboxListTile(
                value: _agreePolicy,
                contentPadding: EdgeInsets.zero,
                dense: true,
                activeColor: FoodBeerColors.terracotta,
                title: const Text(
                  'Tôi đồng ý cọc 30% VietQR & quy định khóa hủy trước 2h.',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                ),
                onChanged: (v) => setState(() => _agreePolicy = v ?? false),
              ),
              const SizedBox(height: 4),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _submitting ? null : _submitBooking,
                  icon: const Icon(Icons.qr_code_2_rounded, size: 18),
                  label: Text(
                    _submitting
                        ? 'Đang tạo mã VietQR...'
                        : 'Chốt món & Lấy mã cọc (${formatVnd(_estimatedDeposit)})',
                    style: const TextStyle(
                        fontSize: 14, fontWeight: FontWeight.w800),
                  ),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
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
    );
  }

  Widget _stepCard(
      {required String step, required String title, required Widget child}) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFF2CEB8)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 20,
                height: 20,
                decoration: const BoxDecoration(
                  color: FoodBeerColors.terracotta,
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: Text(
                  step,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                title,
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.5,
                  color: FoodBeerColors.terracotta,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }

  Widget _moneyMiniCol(String label, String val, Color color) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Text(label,
            style:
                const TextStyle(fontSize: 10.5, color: FoodBeerColors.muted)),
        const SizedBox(height: 2),
        Text(
          val,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w900,
            fontFeatures: const [FontFeature.tabularFigures()],
            color: color,
          ),
        ),
      ],
    );
  }

  void _showZonePreviewDialog(Map<String, String> z) {
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: FoodBeerColors.cream,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        clipBehavior: Clip.antiAlias,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Stack(
              children: [
                SizedBox(
                  height: 200,
                  width: double.infinity,
                  child: Image.network(
                    z['image']!,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) =>
                        Container(color: FoodBeerColors.border),
                  ),
                ),
                Positioned(
                  top: 10,
                  right: 10,
                  child: InkWell(
                    onTap: () => Navigator.pop(ctx),
                    child: Container(
                      width: 32,
                      height: 32,
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.55),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.close,
                          color: Colors.white, size: 17),
                    ),
                  ),
                ),
                Positioned(
                  bottom: 10,
                  left: 12,
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: FoodBeerColors.terracotta,
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      '${z['tag']} • ${z['capacity']}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Khu vực ${z['name']}',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    z['desc']!,
                    style: const TextStyle(
                      fontSize: 13,
                      height: 1.45,
                      color: FoodBeerColors.muted,
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () {
                        setState(() => _zone = z['name']!);
                        Navigator.pop(ctx);
                      },
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12)),
                      ),
                      child: Text(
                        'Chọn khu vực ${z['name']}',
                        style: const TextStyle(fontWeight: FontWeight.w800),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Map<String, String>> get _resolvedZones {
    if (widget.zones.isNotEmpty) {
      return widget.zones.map<Map<String, String>>((raw) {
        final z = raw as Map<String, dynamic>;
        return {
          'name': (z['name'] ?? '').toString(),
          'tag': (z['tag'] ?? 'Không gian').toString(),
          'capacity': (z['capacityText'] ?? '4 – 8 khách').toString(),
          'short': (z['shortDesc'] ?? z['description'] ?? '').toString(),
          'desc': (z['description'] ?? z['shortDesc'] ?? '').toString(),
          'image': ApiClient.resolveImageUrl(z['imageUrl']?.toString()),
        };
      }).toList();
    }
    return _zoneMetaList;
  }

  Widget _sharedTableFields({required Color accent}) {
    final timeSlots = ['11:30', '18:00', '19:00', '20:00'];
    final zonesList = _resolvedZones;
    final currentZoneMeta = zonesList.firstWhere(
      (z) => z['name'] == _zone,
      orElse: () => zonesList.first,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: FoodBeerColors.cream,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: FoodBeerColors.border),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _circleBtn(Icons.remove,
                  _guests > 1 ? () => setState(() => _guests--) : null),
              Text(
                '$_guests khách',
                style: const TextStyle(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              _circleBtn(Icons.add,
                  _guests < 30 ? () => setState(() => _guests++) : null),
            ],
          ),
        ),
        const SizedBox(height: 12),

        // Chọn khu vực bằng thẻ ảnh trượt ngang sạch gọn, dễ nhìn (lấy live từ Admin/Manager)
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Chọn không gian khu vực',
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: FoodBeerColors.muted,
              ),
            ),
            InkWell(
              onTap: () => _showZonePreviewDialog(currentZoneMeta),
              child: Text(
                'Xem chi tiết →',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: accent,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 136,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: zonesList.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (_, idx) {
              final z = zonesList[idx];
              final name = z['name']!;
              final active = _zone == name;
              final img = z['image']!;
              return InkWell(
                onTap: () => setState(() => _zone = name),
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  width: 152,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: active ? accent : FoodBeerColors.border,
                      width: active ? 2 : 1,
                    ),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Stack(
                        children: [
                          SizedBox(
                            height: 82,
                            width: double.infinity,
                            child: img.isNotEmpty
                                ? Image.network(
                                    img,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) =>
                                        Container(color: FoodBeerColors.cream),
                                  )
                                : Container(
                                    color: FoodBeerColors.cream,
                                    alignment: Alignment.center,
                                    child: Text(name,
                                        style: const TextStyle(
                                            color: FoodBeerColors.subtle)),
                                  ),
                          ),
                          if (active)
                            Positioned(
                              top: 6,
                              right: 6,
                              child: Container(
                                width: 22,
                                height: 22,
                                decoration: BoxDecoration(
                                  color: accent,
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(Icons.check,
                                    color: Colors.white, size: 13),
                              ),
                            ),
                        ],
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(9, 7, 9, 6),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                                color:
                                    active ? accent : FoodBeerColors.espresso,
                              ),
                            ),
                            Text(
                              z['capacity']!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Giờ đến',
              style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: FoodBeerColors.muted),
            ),
            Row(
              children: [
                _miniDayChip('Hôm nay', 0),
                const SizedBox(width: 6),
                _miniDayChip('Ngày mai', 1),
              ],
            ),
          ],
        ),
        const SizedBox(height: 6),
        Row(
          children: timeSlots.map((t) {
            return Expanded(
              child: Padding(
                padding: EdgeInsets.only(right: t == timeSlots.last ? 0 : 8),
                child: _pill(t, _timeSlot == t, accent,
                    () => setState(() => _timeSlot = t)),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _nameCtrl,
          decoration: const InputDecoration(
            hintText: 'Họ và tên *',
            prefixIcon: Icon(Icons.person_outline_rounded, size: 19),
            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 11),
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _phoneCtrl,
          keyboardType: TextInputType.phone,
          decoration: const InputDecoration(
            hintText: 'Số điện thoại *',
            prefixIcon: Icon(Icons.phone_outlined, size: 19),
            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 11),
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _noteCtrl,
          decoration: const InputDecoration(
            hintText: 'Ghi chú (tùy chọn)',
            prefixIcon: Icon(Icons.edit_note_rounded, size: 19),
            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 11),
          ),
        ),
      ],
    );
  }

  Widget _buildLookupMode() {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _lookupCtrl,
                decoration: const InputDecoration(
                  hintText: 'Nhập mã RES-... hoặc SĐT',
                  prefixIcon: Icon(Icons.search_rounded, size: 20),
                  contentPadding:
                      EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                ),
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: _searching ? null : _lookup,
              style: FilledButton.styleFrom(
                backgroundColor: FoodBeerColors.espresso,
                foregroundColor: Colors.white,
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14)),
              ),
              child: Text(_searching ? '...' : 'Tìm'),
            ),
          ],
        ),
        if (_lookupResults.isNotEmpty) ...[
          const SizedBox(height: 12),
          ..._lookupResults.map((r) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _buildReservationResultCard(r as Map<String, dynamic>),
              )),
        ],
      ],
    );
  }

  Widget _buildReservationResultCard(Map<String, dynamic> res) {
    final code = (res['code'] ?? '').toString();
    final status = (res['status'] ?? 'CONFIRMED').toString();
    final isPreOrder = res['type'] == 'PRE_ORDER';
    final canCancel = res['canSelfCancel'] == true;
    final items = (res['items'] as List? ?? []);
    final branch = res['branch'] as Map<String, dynamic>?;
    final bankCode = (branch?['bankCode'] ?? 'MB').toString();
    final bankAccount = (branch?['bankAccount'] ?? '0988888888').toString();
    final bankName =
        (branch?['bankAccountName'] ?? 'FOODBEER QUAN NHAU').toString();
    final deposit = (res['depositAmount'] ?? 0) as num;
    final qrUrl =
        'https://img.vietqr.io/image/${Uri.encodeComponent(bankCode)}-${Uri.encodeComponent(bankAccount)}-compact2.png?amount=${deposit.round()}&addInfo=${Uri.encodeComponent(code)}&accountName=${Uri.encodeComponent(bankName)}';

    final statusLabel = status == 'PENDING_DEPOSIT'
        ? 'Chờ cọc VietQR'
        : status == 'CONFIRMED'
            ? 'Đã xác nhận'
            : status == 'CHECKED_IN'
                ? 'Đã nhận bàn'
                : status == 'NO_SHOW'
                    ? 'Quá giờ (No-show)'
                    : 'Đã hủy';

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isPreOrder ? const Color(0xFFFFF8F2) : FoodBeerColors.cream,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: isPreOrder
              ? FoodBeerColors.terracotta.withValues(alpha: 0.45)
              : FoodBeerColors.border,
          width: 1.2,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                '$code • ${isPreOrder ? 'Bàn + Món' : 'Bàn thường'}',
                style: TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 13.5,
                  fontWeight: FontWeight.w900,
                  color: isPreOrder
                      ? FoodBeerColors.terracotta
                      : FoodBeerColors.espresso,
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Text(
                  statusLabel,
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${res['guestName']} • ${res['guestPhone']}',
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          Text(
            '${_formatDateTime((res['reservedAt'] ?? '').toString())} • ${res['guestCount']} khách • ${res['zone']}',
            style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
          ),
          if (items.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                children: [
                  ...items.map((it) => Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                '${it['qty']}x ${it['itemNameSnapshot']}',
                                style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w600),
                              ),
                            ),
                            Text(
                              formatVnd(
                                  ((it['unitPriceSnapshot'] ?? 0) as num) *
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
                      const Text('Tiền cọc (30%)',
                          style: TextStyle(
                              fontSize: 13, fontWeight: FontWeight.w800)),
                      Text(
                        formatVnd(deposit),
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w900,
                          color: FoodBeerColors.terracotta,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
          if (isPreOrder && status == 'PENDING_DEPOSIT') ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFFFCD34D)),
              ),
              child: Column(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.network(
                      qrUrl,
                      height: 170,
                      fit: BoxFit.contain,
                      errorBuilder: (_, __, ___) =>
                          const Icon(Icons.qr_code_2_rounded, size: 70),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '$bankCode • STK: $bankAccount\nNội dung: $code • Cọc: ${formatVnd(deposit)}',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                        fontSize: 12, color: FoodBeerColors.espresso),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _paying ? null : () => _payDeposit(code),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.emerald,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12)),
                      ),
                      child: Text(
                        _paying
                            ? 'Đang xác nhận...'
                            : 'Giả lập đã chuyển cọc ${formatVnd(deposit)}',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
          if (status != 'CANCELLED' && status != 'CHECKED_IN' && status != 'NO_SHOW') ...[
            const SizedBox(height: 10),
            Text(
              isPreOrder
                  ? (canCancel
                      ? 'Hạn chót tự hủy hoàn cọc 100%: ${_formatDateTime((res['cancelDeadline'] ?? '').toString())}'
                      : 'Đã khóa tự hủy (trong vòng 2 tiếng trước giờ hẹn). Vui lòng gọi Hotline 0909 888 666.')
                  : 'Đặt bàn thường: Được hủy miễn phí trước giờ hẹn.',
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: canCancel ? FoodBeerColors.muted : FoodBeerColors.rose,
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                onPressed: (!canCancel || _cancellingCode == code)
                    ? null
                    : () => _cancelReservation(code),
                style: OutlinedButton.styleFrom(
                  foregroundColor: FoodBeerColors.rose,
                  side: const BorderSide(color: Color(0xFFFECDD3)),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12)),
                ),
                child: Text(
                  _cancellingCode == code
                      ? 'Đang hủy...'
                      : canCancel
                          ? 'Hủy đặt bàn'
                          : 'Đã quá hạn tự hủy',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _circleBtn(IconData icon, VoidCallback? onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(99),
      child: Container(
        width: 32,
        height: 32,
        decoration: BoxDecoration(
          color: onTap != null ? Colors.white : Colors.transparent,
          shape: BoxShape.circle,
          border: Border.all(
              color:
                  onTap != null ? FoodBeerColors.border : Colors.transparent),
        ),
        child: Icon(icon,
            size: 17,
            color: onTap != null
                ? FoodBeerColors.espresso
                : FoodBeerColors.subtle),
      ),
    );
  }

  Widget _pill(String label, bool active, Color accent, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: active ? accent : FoodBeerColors.cream,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: active ? accent : FoodBeerColors.border),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.espresso,
          ),
        ),
      ),
    );
  }

  Widget _miniDayChip(String label, int offset) {
    final active = _dayOffset == offset;
    return InkWell(
      onTap: () => setState(() => _dayOffset = offset),
      borderRadius: BorderRadius.circular(99),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.terracottaSoft : FoodBeerColors.cream,
          borderRadius: BorderRadius.circular(99),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: active ? FoodBeerColors.terracotta : FoodBeerColors.muted,
          ),
        ),
      ),
    );
  }
}

/// Bottom Sheet Chọn món đặt trước hiện đại:
/// - Gom món rõ ràng theo từng mục tổng (Danh mục)
/// - Thanh pill danh mục rộng rãi, tự trượt ngang nhảy theo mục khi cuộn xuống & bấm vào nhảy thẳng xuống mục đó
/// - Thẻ chọn món gọn gàng: chạm ảnh phóng to xem chi tiết, nút '+' tròn tối giản, nổi bật các món đã chọn
/// - Thanh tổng kết phía dưới hiển thị số món, tổng tiền & tiền cọc 30% trực tiếp
class _PreOrderMenuPickerSheet extends StatefulWidget {
  final List<dynamic> menuItems;
  final Map<String, int> initialQuantities;
  final void Function(String id, int nextQty) onQuantityChanged;

  const _PreOrderMenuPickerSheet({
    required this.menuItems,
    required this.initialQuantities,
    required this.onQuantityChanged,
  });

  @override
  State<_PreOrderMenuPickerSheet> createState() =>
      _PreOrderMenuPickerSheetState();
}

class _PreOrderMenuPickerSheetState extends State<_PreOrderMenuPickerSheet> {
  final ScrollController _listCtrl = ScrollController();
  final ScrollController _tabCtrl = ScrollController();
  final TextEditingController _searchCtrl = TextEditingController();
  final Map<String, GlobalKey> _sectionKeys = {};
  final Map<String, GlobalKey> _pillKeys = {};
  final GlobalKey _viewportKey = GlobalKey();
  final GlobalKey _tabBarKey = GlobalKey();

  late Map<String, int> _qty;
  String _search = '';
  String _selectedCat = '';
  List<String> _sectionOrder = [];
  bool _isJumping = false;
  Timer? _jumpTimer;

  @override
  void initState() {
    super.initState();
    _qty = Map<String, int>.from(widget.initialQuantities);
  }

  @override
  void dispose() {
    _jumpTimer?.cancel();
    _listCtrl.dispose();
    _tabCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  int get _totalCount => _qty.values.fold<int>(0, (a, b) => a + b);

  num get _totalPrice {
    num sum = 0;
    for (final e in _qty.entries) {
      final found = widget.menuItems.firstWhere(
        (m) => m['id']?.toString() == e.key,
        orElse: () => null,
      );
      if (found != null) {
        sum += ((found['price'] ?? 0) as num) * e.value;
      }
    }
    return sum;
  }

  int get _deposit30 => ((_totalPrice * 0.3) / 1000).ceil() * 1000;

  void _setItemQty(String id, int nextQty) {
    setState(() {
      if (nextQty <= 0) {
        _qty.remove(id);
      } else {
        _qty[id] = nextQty;
      }
    });
    widget.onQuantityChanged(id, nextQty);
  }

  void _scrollPillIntoView(String category) {
    if (!_tabCtrl.hasClients) return;
    final pillCtx = _pillKeys[category]?.currentContext;
    final barCtx = _tabBarKey.currentContext;
    if (pillCtx == null || barCtx == null) return;
    final pillBox = pillCtx.findRenderObject() as RenderBox?;
    final barBox = barCtx.findRenderObject() as RenderBox?;
    if (pillBox == null ||
        barBox == null ||
        !pillBox.hasSize ||
        !barBox.hasSize) {
      return;
    }

    final barLeft = barBox.localToGlobal(Offset.zero).dx;
    final pillLeft = pillBox.localToGlobal(Offset.zero).dx;
    final currentOffset = _tabCtrl.offset;
    final delta =
        (pillLeft - barLeft) - (barBox.size.width * 0.28) + (pillBox.size.width * 0.5);
    final maxScroll = _tabCtrl.position.maxScrollExtent;
    final target = (currentOffset + delta).clamp(0.0, maxScroll);

    if ((target - currentOffset).abs() > 2) {
      _tabCtrl.animateTo(
        target,
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOutCubic,
      );
    }
  }

  void _syncActiveCategory() {
    if (_isJumping || !_listCtrl.hasClients || _sectionOrder.isEmpty) return;

    final pos = _listCtrl.position;
    String activeCat = _sectionOrder.first;

    if (pos.maxScrollExtent > 32 && pos.pixels >= pos.maxScrollExtent - 24) {
      activeCat = _sectionOrder.last;
    } else if (pos.pixels > 8) {
      final vpBox =
          _viewportKey.currentContext?.findRenderObject() as RenderBox?;
      if (vpBox != null && vpBox.hasSize) {
        final vpTop = vpBox.localToGlobal(Offset.zero).dy;
        for (final cat in _sectionOrder) {
          final ctx = _sectionKeys[cat]?.currentContext;
          if (ctx == null) continue;
          final box = ctx.findRenderObject() as RenderBox?;
          if (box == null || !box.hasSize) continue;
          final dy = box.localToGlobal(Offset.zero).dy - vpTop;
          if (dy <= 105) {
            activeCat = cat;
          }
        }
      }
    }

    if (activeCat != _selectedCat) {
      setState(() => _selectedCat = activeCat);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _scrollPillIntoView(activeCat);
      });
    }
  }

  void _jumpToCategory(String category) {
    if (_sectionOrder.isEmpty) return;
    setState(() => _selectedCat = category);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _scrollPillIntoView(category);
    });

    _isJumping = true;
    _jumpTimer?.cancel();
    _jumpTimer = Timer(const Duration(milliseconds: 460), () {
      _isJumping = false;
    });

    if (category == _sectionOrder.first) {
      if (_listCtrl.hasClients) {
        _listCtrl.animateTo(
          0,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOutCubic,
        );
      }
      return;
    }

    final ctx = _sectionKeys[category]?.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 340),
        curve: Curves.easeOutCubic,
        alignment: 0.0,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = _search.trim().toLowerCase();
    final availableItems = widget.menuItems.where((m) {
      if (m['isAvailable'] == false) return false;
      if (q.isEmpty) return true;
      final name = (m['name'] ?? '').toString().toLowerCase();
      final desc = (m['description'] ?? '').toString().toLowerCase();
      final cat = (m['category'] ?? '').toString().toLowerCase();
      return name.contains(q) || desc.contains(q) || cat.contains(q);
    }).toList();

    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final raw in availableItems) {
      final m = raw as Map<String, dynamic>;
      final rawCat = (m['category'] ?? 'Món khác').toString().trim();
      final key = rawCat.isEmpty ? 'Món khác' : rawCat;
      grouped.putIfAbsent(key, () => []).add(m);
    }

    final sectionNames = grouped.keys.toList();
    _sectionOrder = sectionNames;
    for (final c in sectionNames) {
      _sectionKeys.putIfAbsent(c, () => GlobalKey());
      _pillKeys.putIfAbsent(c, () => GlobalKey());
    }
    final activeCat = sectionNames.contains(_selectedCat)
        ? _selectedCat
        : (sectionNames.isNotEmpty ? sectionNames.first : '');

    return SizedBox(
      height: MediaQuery.of(context).size.height * 0.88,
      child: Column(
        children: [
          // Header trắng tinh gọn: Grab handle + Tiêu đề + Ô tìm kiếm + Thanh danh mục pill trượt mượt
          Container(
            decoration: const BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
              border: Border(
                bottom: BorderSide(color: FoodBeerColors.border, width: 1),
              ),
            ),
            child: Column(
              children: [
                const SizedBox(height: 10),
                Container(
                  width: 42,
                  height: 4,
                  decoration: BoxDecoration(
                    color: FoodBeerColors.border,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 12, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Text(
                                  'Chọn món đặt trước',
                                  style: TextStyle(
                                    fontSize: 17.5,
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: -0.2,
                                    color: FoodBeerColors.espresso,
                                  ),
                                ),
                                if (_totalCount > 0) ...[
                                  const SizedBox(width: 8),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 2.5),
                                    decoration: BoxDecoration(
                                      color: FoodBeerColors.terracottaSoft,
                                      borderRadius: BorderRadius.circular(99),
                                    ),
                                    child: Text(
                                      '$_totalCount món',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                        color: FoodBeerColors.terracotta,
                                      ),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              _totalCount > 0
                                  ? 'Tạm tính ${formatVnd(_totalPrice)} • Cọc VietQR 30%: ${formatVnd(_deposit30)}'
                                  : 'Chọn trước món để bếp chuẩn bị sẵn khi bạn tới bàn',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: _totalCount > 0
                                    ? FontWeight.w700
                                    : FontWeight.w500,
                                color: _totalCount > 0
                                    ? FoodBeerColors.terracotta
                                    : FoodBeerColors.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      InkWell(
                        onTap: () => Navigator.pop(context),
                        borderRadius: BorderRadius.circular(99),
                        child: Container(
                          width: 34,
                          height: 34,
                          decoration: const BoxDecoration(
                            color: FoodBeerColors.cream,
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(
                            Icons.close_rounded,
                            size: 18,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                // Ô tìm kiếm pill gọn đẹp
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 2, 14, 10),
                  child: Container(
                    height: 39,
                    decoration: BoxDecoration(
                      color: FoodBeerColors.cream,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: TextField(
                      controller: _searchCtrl,
                      onChanged: (v) => setState(() => _search = v),
                      style: const TextStyle(
                          fontSize: 13.5, color: FoodBeerColors.espresso),
                      decoration: InputDecoration(
                        hintText: 'Tìm nhanh món ăn, bia, lẩu...',
                        hintStyle: const TextStyle(
                            fontSize: 12.5, color: FoodBeerColors.subtle),
                        prefixIcon: const Icon(
                          Icons.search_rounded,
                          size: 18,
                          color: FoodBeerColors.muted,
                        ),
                        suffixIcon: _search.isNotEmpty
                            ? IconButton(
                                padding: EdgeInsets.zero,
                                icon: const Icon(Icons.close_rounded, size: 16),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => _search = '');
                                },
                              )
                            : null,
                        border: InputBorder.none,
                        enabledBorder: InputBorder.none,
                        focusedBorder: InputBorder.none,
                        filled: false,
                        contentPadding: const EdgeInsets.symmetric(vertical: 9),
                      ),
                    ),
                  ),
                ),

                // Thanh danh mục pill thoáng rộng — màu Espresso hiện đại, tự nhảy & trượt theo scroll
                if (sectionNames.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: SizedBox(
                      key: _tabBarKey,
                      width: double.infinity,
                      child: SingleChildScrollView(
                        controller: _tabCtrl,
                        scrollDirection: Axis.horizontal,
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        child: Row(
                          children: sectionNames.map((c) {
                            final isActive = activeCat == c;
                            final count = grouped[c]?.length ?? 0;
                            final pickedInCat = grouped[c]!.fold<int>(
                              0,
                              (acc, item) =>
                                  acc + (_qty[item['id'].toString()] ?? 0),
                            );
                            return GestureDetector(
                              key: _pillKeys[c],
                              onTap: () => _jumpToCategory(c),
                              behavior: HitTestBehavior.opaque,
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 200),
                                curve: Curves.easeOutCubic,
                                margin: const EdgeInsets.only(right: 8),
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 13, vertical: 8),
                                decoration: BoxDecoration(
                                  color: isActive
                                      ? FoodBeerColors.espresso
                                      : FoodBeerColors.cream,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: isActive
                                        ? FoodBeerColors.espresso
                                        : FoodBeerColors.border,
                                    width: 1.1,
                                  ),
                                  boxShadow: isActive
                                      ? [
                                          BoxShadow(
                                            color: FoodBeerColors.espresso
                                                .withValues(alpha: 0.16),
                                            blurRadius: 8,
                                            offset: const Offset(0, 3),
                                          ),
                                        ]
                                      : null,
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      c,
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: isActive
                                            ? FontWeight.w800
                                            : FontWeight.w700,
                                        color: isActive
                                            ? Colors.white
                                            : FoodBeerColors.espresso,
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 6, vertical: 1.5),
                                      decoration: BoxDecoration(
                                        color: pickedInCat > 0
                                            ? FoodBeerColors.terracotta
                                            : (isActive
                                                ? Colors.white
                                                    .withValues(alpha: 0.18)
                                                : Colors.white),
                                        borderRadius: BorderRadius.circular(99),
                                      ),
                                      child: Text(
                                        pickedInCat > 0
                                            ? '$pickedInCat/$count'
                                            : '$count',
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w800,
                                          color: pickedInCat > 0 || isActive
                                              ? Colors.white
                                              : FoodBeerColors.muted,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),

          // Danh sách món chia theo từng mục tổng rõ ràng — bắt scroll 60fps để nhảy pill trên
          Expanded(
            child: Container(
              key: _viewportKey,
              color: FoodBeerColors.cream,
              child: NotificationListener<ScrollNotification>(
                onNotification: (notification) {
                  if (notification is ScrollUpdateNotification ||
                      notification is ScrollEndNotification) {
                    _syncActiveCategory();
                  }
                  return false;
                },
                child: SingleChildScrollView(
                  controller: _listCtrl,
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 18),
                  child: sectionNames.isEmpty
                      ? Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(28),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: FoodBeerColors.border),
                          ),
                          child: const Text(
                            'Không tìm thấy món phù hợp.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: FoodBeerColors.muted),
                          ),
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            for (int sIdx = 0;
                                sIdx < sectionNames.length;
                                sIdx++) ...[
                              if (sIdx > 0) const SizedBox(height: 16),
                              // Tiêu đề mục tổng
                              Container(
                                key: _sectionKeys[sectionNames[sIdx]],
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 3.5,
                                      height: 15,
                                      decoration: BoxDecoration(
                                        color: FoodBeerColors.terracotta,
                                        borderRadius: BorderRadius.circular(99),
                                      ),
                                    ),
                                    const SizedBox(width: 7),
                                    Text(
                                      sectionNames[sIdx],
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w900,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    const SizedBox(width: 7),
                                    Text(
                                      '${grouped[sectionNames[sIdx]]!.length} món',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w600,
                                        color: FoodBeerColors.subtle,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              // Thẻ món ăn dạng list hiện đại gọn gàng, tối ưu thao tác chọn số lượng nhanh
                              ...grouped[sectionNames[sIdx]]!.map((m) {
                                final id = m['id'].toString();
                                final qty = _qty[id] ?? 0;
                                final img = ApiClient.resolveImageUrl(
                                    m['imageUrl']?.toString());
                                final desc =
                                    (m['description'] ?? '').toString().trim();

                                return AnimatedContainer(
                                  duration: const Duration(milliseconds: 160),
                                  margin: const EdgeInsets.only(bottom: 9),
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: qty > 0
                                        ? const Color(0xFFFFF8F3)
                                        : Colors.white,
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                      color: qty > 0
                                          ? FoodBeerColors.terracotta
                                          : FoodBeerColors.border,
                                      width: qty > 0 ? 1.3 : 1,
                                    ),
                                  ),
                                  child: Row(
                                    children: [
                                      // Ảnh món bấm phóng to được + badge số lượng nổi bật
                                      GestureDetector(
                                        onTap: () =>
                                            showMenuImagePreview(context, m),
                                        child: Stack(
                                          clipBehavior: Clip.none,
                                          children: [
                                            ClipRRect(
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                              child: Container(
                                                width: 66,
                                                height: 66,
                                                color: FoodBeerColors.cream,
                                                child: img.isNotEmpty
                                                    ? Image.network(
                                                        img,
                                                        fit: BoxFit.cover,
                                                        errorBuilder: (_, __,
                                                                ___) =>
                                                            const Icon(
                                                          Icons
                                                              .restaurant_menu_rounded,
                                                          size: 22,
                                                          color: FoodBeerColors
                                                              .subtle,
                                                        ),
                                                      )
                                                    : const Icon(
                                                        Icons
                                                            .restaurant_menu_rounded,
                                                        size: 22,
                                                        color: FoodBeerColors
                                                            .subtle,
                                                      ),
                                              ),
                                            ),
                                            if (qty > 0)
                                              Positioned(
                                                top: -5,
                                                right: -5,
                                                child: Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                      horizontal: 6,
                                                      vertical: 2),
                                                  decoration: BoxDecoration(
                                                    color: FoodBeerColors
                                                        .terracotta,
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            99),
                                                    border: Border.all(
                                                        color: Colors.white,
                                                        width: 1.5),
                                                  ),
                                                  child: Text(
                                                    '×$qty',
                                                    style: const TextStyle(
                                                      fontSize: 10,
                                                      fontWeight:
                                                          FontWeight.w900,
                                                      color: Colors.white,
                                                    ),
                                                  ),
                                                ),
                                              ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 11),
                                      // Thông tin món gọn thoáng
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (m['name'] ?? '').toString(),
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 13.8,
                                                height: 1.22,
                                                fontWeight: FontWeight.w800,
                                                color: FoodBeerColors.espresso,
                                              ),
                                            ),
                                            if (desc.isNotEmpty) ...[
                                              const SizedBox(height: 2),
                                              Text(
                                                desc,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  fontSize: 11.5,
                                                  color: FoodBeerColors.muted,
                                                ),
                                              ),
                                            ],
                                            const SizedBox(height: 5),
                                            Row(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.baseline,
                                              textBaseline:
                                                  TextBaseline.alphabetic,
                                              children: [
                                                Text(
                                                  formatVnd(
                                                      (m['price'] ?? 0) as num),
                                                  style: const TextStyle(
                                                    fontSize: 14,
                                                    fontWeight: FontWeight.w900,
                                                    fontFeatures: [
                                                      FontFeature
                                                          .tabularFigures()
                                                    ],
                                                    color: FoodBeerColors
                                                        .terracotta,
                                                  ),
                                                ),
                                                const SizedBox(width: 2),
                                                Text(
                                                  '/${m['unit'] ?? 'Phần'}',
                                                  style: const TextStyle(
                                                    fontSize: 11,
                                                    color:
                                                        FoodBeerColors.subtle,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      // Nút '+' tròn tinh gọn hoặc bộ đếm -/+ khi đã chọn
                                      if (qty == 0)
                                        InkWell(
                                          onTap: () => _setItemQty(id, 1),
                                          borderRadius:
                                              BorderRadius.circular(99),
                                          child: Container(
                                            width: 34,
                                            height: 34,
                                            decoration: BoxDecoration(
                                              color: FoodBeerColors
                                                  .terracottaSoft,
                                              shape: BoxShape.circle,
                                              border: Border.all(
                                                color: FoodBeerColors.terracotta
                                                    .withValues(alpha: 0.35),
                                              ),
                                            ),
                                            child: const Icon(
                                              Icons.add_rounded,
                                              size: 20,
                                              color: FoodBeerColors.terracotta,
                                            ),
                                          ),
                                        )
                                      else
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 4, vertical: 3),
                                          decoration: BoxDecoration(
                                            color: Colors.white,
                                            borderRadius:
                                                BorderRadius.circular(99),
                                            border: Border.all(
                                              color: FoodBeerColors.terracotta
                                                  .withValues(alpha: 0.4),
                                            ),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              InkWell(
                                                onTap: () =>
                                                    _setItemQty(id, qty - 1),
                                                borderRadius:
                                                    BorderRadius.circular(99),
                                                child: const Padding(
                                                  padding: EdgeInsets.all(3),
                                                  child: Icon(
                                                    Icons.remove_rounded,
                                                    size: 16,
                                                    color:
                                                        FoodBeerColors.espresso,
                                                  ),
                                                ),
                                              ),
                                              Padding(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                        horizontal: 7),
                                                child: Text(
                                                  '$qty',
                                                  style: const TextStyle(
                                                    fontWeight: FontWeight.w900,
                                                    fontSize: 13.5,
                                                    color:
                                                        FoodBeerColors.espresso,
                                                  ),
                                                ),
                                              ),
                                              InkWell(
                                                onTap: () =>
                                                    _setItemQty(id, qty + 1),
                                                borderRadius:
                                                    BorderRadius.circular(99),
                                                child: Container(
                                                  padding:
                                                      const EdgeInsets.all(3),
                                                  decoration:
                                                      const BoxDecoration(
                                                    color: FoodBeerColors
                                                        .terracotta,
                                                    shape: BoxShape.circle,
                                                  ),
                                                  child: const Icon(
                                                    Icons.add_rounded,
                                                    size: 15,
                                                    color: Colors.white,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                    ],
                                  ),
                                );
                              }),
                            ],
                          ],
                        ),
                ),
              ),
            ),
          ),

          // Thanh tổng kết hiện đại cố định phía dưới
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 22),
            decoration: BoxDecoration(
              color: Colors.white,
              border: const Border(
                top: BorderSide(color: FoodBeerColors.border, width: 1),
              ),
              boxShadow: [
                BoxShadow(
                  color: FoodBeerColors.espresso.withValues(alpha: 0.06),
                  blurRadius: 14,
                  offset: const Offset(0, -4),
                ),
              ],
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        _totalCount > 0
                            ? '$_totalCount món • ${formatVnd(_totalPrice)}'
                            : 'Chưa chọn món nào',
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                          fontFeatures: [FontFeature.tabularFigures()],
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        _totalCount > 0
                            ? 'Tiền cọc 30% ước tính: ${formatVnd(_deposit30)}'
                            : 'Bấm dấu + bên phải món để thêm',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: _totalCount > 0
                              ? FoodBeerColors.terracotta
                              : FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                FilledButton(
                  onPressed: () => Navigator.pop(context),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                        horizontal: 20, vertical: 13),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10)),
                  ),
                  child: Text(
                    _totalCount > 0 ? 'Xác nhận' : 'Đóng',
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
