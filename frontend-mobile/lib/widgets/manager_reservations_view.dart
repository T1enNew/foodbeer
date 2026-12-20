import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Module Quản lý Đặt bàn tách riêng trên Flutter Mobile (đồng bộ 100% với Web ManagerReservationsModule):
/// - Thống kê 4 chỉ số (Tổng lịch, Bàn thường, Bàn + Món, Cọc VietQR đã thu)
/// - Bộ lọc nhanh + ô tìm kiếm theo mã/tên/SĐT
/// - 2 thiết kế thẻ khác biệt hoàn toàn giữa Đặt bàn thường (viền Espresso gọn nhẹ)
///   và Đặt bàn + Chọn món (viền Terracotta nổi bật có danh sách món, trạng thái cọc QR & số tiền còn thu)
class ManagerReservationsView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> reservations;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const ManagerReservationsView({
    super.key,
    required this.api,
    required this.reservations,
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

  @override
  Widget build(BuildContext context) {
    final active = widget.reservations.where((r) => r['status'] != 'CANCELLED').toList();
    final standardCount = active.where((r) => r['type'] == 'STANDARD').length;
    final preOrderCount = active.where((r) => r['type'] == 'PRE_ORDER').length;
    num paidDepositSum = 0;
    for (final r in active) {
      if (r['type'] == 'PRE_ORDER' && r['depositPaidAt'] != null) {
        paidDepositSum += (r['depositAmount'] ?? 0) as num;
      }
    }

    final filtered = widget.reservations.where((r) {
      if (_filter == 'STANDARD' && r['type'] != 'STANDARD') return false;
      if (_filter == 'PRE_ORDER' && r['type'] != 'PRE_ORDER') return false;
      if (_filter == 'PENDING_DEPOSIT' && r['status'] != 'PENDING_DEPOSIT') return false;
      if (_filter == 'CONFIRMED' && r['status'] != 'CONFIRMED') return false;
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
          // 4 chỉ số thống kê gọn 2x2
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
                const SizedBox(width: 6),
                _filterPill('STANDARD', '🪑 Bàn thường'),
                const SizedBox(width: 6),
                _filterPill('PRE_ORDER', '🍽️ Bàn + Món', accent: FoodBeerColors.terracotta),
                const SizedBox(width: 6),
                _filterPill('PENDING_DEPOSIT', '⏳ Chờ cọc'),
                const SizedBox(width: 6),
                _filterPill('CONFIRMED', '✅ Đã xác nhận'),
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

  /// CARD 1: ĐẶT BÀN THƯỜNG — GỌN NHẸ, VIỀN TRÁI ESPRESSO
  Widget _buildStandardCard(Map<String, dynamic> r) {
    final status = (r['status'] ?? '').toString();
    final busy = _busyId == r['id'].toString();
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: const Border(
          left: BorderSide(color: FoodBeerColors.espresso, width: 5),
          top: BorderSide(color: FoodBeerColors.border),
          right: BorderSide(color: FoodBeerColors.border),
          bottom: BorderSide(color: FoodBeerColors.border),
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
                  Text(
                    (r['code'] ?? '').toString(),
                    style: const TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 13.5,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: FoodBeerColors.cream,
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: const Text(
                      '🪑 Bàn thường • 0đ',
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                  ),
                ],
              ),
              Text(
                status,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  color: status == 'CANCELLED' ? FoodBeerColors.rose : FoodBeerColors.emerald,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${r['guestName']} • ${r['guestPhone']}',
            style: const TextStyle(
              fontSize: 14.5,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            '${_fmtDateTime((r['reservedAt'] ?? '').toString())} • ${r['guestCount']} khách • ${r['zone']}',
            style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
          ),
          if (r['note'] != null && r['note'].toString().isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              'Ghi chú: ${r['note']}',
              style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
            ),
          ],
          if (status != 'CANCELLED' && status != 'CHECKED_IN') ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: FilledButton(
                    onPressed: busy ? null : () => _updateStatus(r, 'CHECKED_IN'),
                    style: FilledButton.styleFrom(
                      backgroundColor: FoodBeerColors.emerald,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: const Text('Khách đã đến'),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: busy ? null : () => _updateStatus(r, 'CANCELLED'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: FoodBeerColors.rose,
                    side: const BorderSide(color: Color(0xFFFECDD3)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Hủy'),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// CARD 2: ĐẶT BÀN + CHỌN MÓN — NỔI BẬT TERRACOTTA, CÓ DANH SÁCH MÓN & BẢNG CỌC VIETQR
  Widget _buildPreOrderCard(Map<String, dynamic> r) {
    final status = (r['status'] ?? '').toString();
    final busy = _busyId == r['id'].toString();
    final items = (r['items'] as List? ?? []);
    final total = (r['preOrderTotal'] ?? 0) as num;
    final deposit = (r['depositAmount'] ?? 0) as num;
    final remaining = (total - deposit) < 0 ? 0 : (total - deposit);

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Colors.white, Color(0xFFFFF6EE)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        border: const Border(
          left: BorderSide(color: FoodBeerColors.terracotta, width: 5),
          top: BorderSide(color: Color(0xFFF0CCB5)),
          right: BorderSide(color: Color(0xFFF0CCB5)),
          bottom: BorderSide(color: Color(0xFFF0CCB5)),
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
                  Text(
                    (r['code'] ?? '').toString(),
                    style: const TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 13.5,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.terracotta,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: FoodBeerColors.terracotta,
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: const Text(
                      '🍽️ Bàn + Món',
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ),
              Text(
                status == 'PENDING_DEPOSIT'
                    ? '⏳ Chờ cọc'
                    : status == 'CONFIRMED'
                        ? '✅ Đã cọc QR'
                        : status,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  color: status == 'PENDING_DEPOSIT'
                      ? FoodBeerColors.amber
                      : status == 'CANCELLED'
                          ? FoodBeerColors.rose
                          : FoodBeerColors.emerald,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${r['guestName']} • ${r['guestPhone']}',
            style: const TextStyle(
              fontSize: 14.5,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          Text(
            'Hẹn: ${_fmtDateTime((r['reservedAt'] ?? '').toString())} • ${r['guestCount']} khách • ${r['zone']}',
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: FoodBeerColors.terracotta,
            ),
          ),
          const SizedBox(height: 10),
          // Bảng món đặt trước + Tài chính cọc
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.white,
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
                              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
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
                    Text('Cọc QR: ${formatVnd(deposit)}',
                        style: const TextStyle(
                            fontSize: 12.5,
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
          if (status != 'CANCELLED' && status != 'CHECKED_IN') ...[
            const SizedBox(height: 10),
            Row(
              children: [
                if (status == 'PENDING_DEPOSIT') ...[
                  Expanded(
                    child: FilledButton(
                      onPressed: busy ? null : () => _confirmDeposit(r),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.amber,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: const Text('Đã nhận cọc', style: TextStyle(fontSize: 12.5)),
                    ),
                  ),
                  const SizedBox(width: 6),
                ],
                Expanded(
                  child: FilledButton(
                    onPressed: busy ? null : () => _updateStatus(r, 'CHECKED_IN'),
                    style: FilledButton.styleFrom(
                      backgroundColor: FoodBeerColors.emerald,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: const Text('Khách đã đến', style: TextStyle(fontSize: 12.5)),
                  ),
                ),
                const SizedBox(width: 6),
                OutlinedButton(
                  onPressed: busy ? null : () => _updateStatus(r, 'CANCELLED'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: FoodBeerColors.rose,
                    side: const BorderSide(color: Color(0xFFFECDD3)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Hủy', style: TextStyle(fontSize: 12.5)),
                ),
              ],
            ),
          ],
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
