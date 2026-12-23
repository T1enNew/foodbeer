import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/api_client.dart';

/// Màn hình Trạm In mã QR Bàn trên Mobile (đồng bộ Web ManagerQrPrintModule):
/// - Lọc theo khu vực + tìm kiếm bàn
/// - Lưới thẻ QR rõ nét cho từng bàn
/// - Chạm vào bàn mở thẻ QR thương hiệu toàn màn hình (để chụp/in/đưa khách quét)
/// - Gửi in phiếu QR sang hàng đợi Máy in nhiệt 80mm (từng bàn hoặc cả khu) + Đổi mã QR + Sao chép link
class ManagerQrPrintView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> tables;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const ManagerQrPrintView({
    super.key,
    required this.api,
    required this.tables,
    required this.onRefresh,
    required this.onSnack,
  });

  @override
  State<ManagerQrPrintView> createState() => _ManagerQrPrintViewState();
}

class _ManagerQrPrintViewState extends State<ManagerQrPrintView> {
  String _zoneFilter = 'ALL';
  String _search = '';
  bool _sendingBulk = false;
  String? _busyTableId;

  String _qrPageUrl(String qrToken) {
    final base = ApiClient.baseUrl.replaceFirst(':4000', ':5173');
    return '$base/menu/$qrToken';
  }

  String _qrImageUrl(String qrToken, {int size = 320}) {
    final target = Uri.encodeComponent(_qrPageUrl(qrToken));
    return 'https://api.qrserver.com/v1/create-qr-code/?size=${size}x$size&margin=10&color=231914&bgcolor=FFFFFF&data=$target';
  }

  Future<void> _sendPrintJob(List<Map<String, dynamic>> targetTables) async {
    if (targetTables.isEmpty) return;
    setState(() => _sendingBulk = true);
    try {
      final origin = ApiClient.baseUrl.replaceFirst(':4000', ':5173');
      for (final t in targetTables) {
        await widget.api.post('/tables/${t['id']}/print-qr', {
          'originUrl': origin,
        });
      }
      widget.onSnack(
        targetTables.length == 1
            ? 'Đã gửi phiếu mã QR ${targetTables.first['name']} sang Máy in nhiệt 80mm!'
            : 'Đã gửi ${targetTables.length} phiếu mã QR sang Máy in nhiệt 80mm!',
      );
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _sendingBulk = false);
    }
  }

  Future<void> _regenerateQr(Map<String, dynamic> t) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Đổi mã QR — ${t['name']}?'),
        content: const Text(
          'Mã QR cũ dán trên bàn sẽ ngừng hoạt động. Bạn cần in lại mã QR mới cho bàn này.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(
              backgroundColor: FoodBeerColors.terracotta,
              foregroundColor: Colors.white,
            ),
            child: const Text('Đổi mã QR'),
          ),
        ],
      ),
    );
    if (ok != true) return;

    setState(() => _busyTableId = t['id'].toString());
    try {
      await widget.api.post('/tables/${t['id']}/regenerate-qr', {});
      widget.onSnack('Đã cấp mã QR mới cho ${t['name']}!');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyTableId = null);
    }
  }

  Future<void> _copyLink(Map<String, dynamic> t) async {
    final url = _qrPageUrl((t['qrToken'] ?? '').toString());
    await Clipboard.setData(ClipboardData(text: url));
    widget.onSnack('Đã sao chép link QR của ${t['name']}!');
  }

  void _openQrPreviewSheet(Map<String, dynamic> t) {
    final token = (t['qrToken'] ?? '').toString();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: FoodBeerColors.cream,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: FoodBeerColors.border,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
              const SizedBox(height: 16),

              // Thẻ QR thương hiệu sẵn sàng chụp/in
              Container(
                width: double.infinity,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                clipBehavior: Clip.antiAlias,
                child: Column(
                  children: [
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      color: FoodBeerColors.espresso,
                      child: Column(
                        children: [
                          RichText(
                            text: const TextSpan(
                              style: TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w900,
                                fontStyle: FontStyle.italic,
                                color: Colors.white,
                              ),
                              children: [
                                TextSpan(text: 'FoodBeer'),
                                TextSpan(
                                  text: '.',
                                  style: TextStyle(
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${(t['zone'] ?? '').toString().toUpperCase()} • ${t['capacity']} CHỖ',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.8,
                              color: Color(0xFFFFA577),
                            ),
                          ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        children: [
                          Text(
                            (t['name'] ?? '').toString(),
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w900,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 12),
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFFF8F3),
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(color: const Color(0xFFF2CEB8)),
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: Image.network(
                                _qrImageUrl(token, size: 420),
                                width: 210,
                                height: 210,
                                fit: BoxFit.contain,
                                errorBuilder: (_, __, ___) => const SizedBox(
                                  width: 210,
                                  height: 210,
                                  child: Center(
                                    child: Icon(
                                      Icons.qr_code_2_rounded,
                                      size: 72,
                                      color: FoodBeerColors.subtle,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 12),
                          const Text(
                            'QUÉT MÃ QR ĐỂ XEM THỰC ĐƠN & GỌI MÓN',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.terracotta,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            '${t['code']} • $token',
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 11,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                height: 46,
                child: FilledButton.icon(
                  onPressed: _sendingBulk
                      ? null
                      : () async {
                          Navigator.pop(ctx);
                          await _sendPrintJob([t]);
                        },
                  icon: const Icon(Icons.print_rounded, size: 18),
                  label: const Text(
                    'Gửi in phiếu QR (Máy in 80mm)',
                    style: TextStyle(fontWeight: FontWeight.w800),
                  ),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(ctx);
                        _copyLink(t);
                      },
                      icon: const Icon(Icons.copy_rounded, size: 16),
                      label: const Text(
                        'Sao chép link',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: FoodBeerColors.espresso,
                        backgroundColor: Colors.white,
                        side: const BorderSide(color: FoodBeerColors.border),
                        padding: const EdgeInsets.symmetric(vertical: 11),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(ctx);
                        _regenerateQr(t);
                      },
                      icon: const Icon(Icons.refresh_rounded, size: 16),
                      label: const Text(
                        'Đổi mã QR',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFFB45309),
                        backgroundColor: const Color(0xFFFFFBEB),
                        side: const BorderSide(color: Color(0xFFFDE68A)),
                        padding: const EdgeInsets.symmetric(vertical: 11),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final activeTables = widget.tables
        .map((e) => e as Map<String, dynamic>)
        .where((t) => t['status'] != 'DISABLED')
        .toList();

    final zones = activeTables
        .map((t) => (t['zone'] ?? '').toString())
        .where((z) => z.isNotEmpty)
        .toSet()
        .toList();

    final filtered = activeTables.where((t) {
      if (_zoneFilter != 'ALL' && (t['zone'] ?? '').toString() != _zoneFilter) {
        return false;
      }
      if (_search.trim().isNotEmpty) {
        final q = _search.trim().toLowerCase();
        final hit = (t['name'] ?? '').toString().toLowerCase().contains(q) ||
            (t['code'] ?? '').toString().toLowerCase().contains(q);
        if (!hit) return false;
      }
      return true;
    }).toList();

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          // Thanh in hàng loạt khu hiện tại
          Container(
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
                    color: FoodBeerColors.terracottaSoft,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.qr_code_2_rounded,
                    color: FoodBeerColors.terracotta,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'In mã QR hàng loạt',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      Text(
                        'Chạm từng bàn để xem thẻ QR hoặc gửi in ${filtered.length} bàn',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: (_sendingBulk || filtered.isEmpty)
                      ? null
                      : () => _sendPrintJob(filtered),
                  icon: const Icon(Icons.print_rounded, size: 15),
                  label: Text(
                    _sendingBulk ? '...' : 'In (${filtered.length})',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 10),

          TextField(
            onChanged: (v) => setState(() => _search = v),
            decoration: const InputDecoration(
              hintText: 'Tìm tên bàn, mã bàn...',
              prefixIcon: Icon(Icons.search_rounded, size: 20),
              contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            ),
          ),

          const SizedBox(height: 10),

          SizedBox(
            height: 34,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _zoneChip('ALL', 'Tất cả (${activeTables.length})'),
                ...zones.map((z) {
                  final cnt = activeTables
                      .where((t) => (t['zone'] ?? '').toString() == z)
                      .length;
                  return Padding(
                    padding: const EdgeInsets.only(left: 6),
                    child: _zoneChip(z, '$z ($cnt)'),
                  );
                }),
              ],
            ),
          ),

          const SizedBox(height: 12),

          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(26),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Không có bàn nào khớp bộ lọc.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted),
              ),
            )
          else
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filtered.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 0.78,
              ),
              itemBuilder: (_, idx) {
                final t = filtered[idx];
                final token = (t['qrToken'] ?? '').toString();
                final busy = _busyTableId == t['id'].toString();
                return InkWell(
                  onTap: busy ? null : () => _openQrPreviewSheet(t),
                  borderRadius: BorderRadius.circular(18),
                  child: Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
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
                                      fontSize: 10.5,
                                      color: FoodBeerColors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const Icon(
                              Icons.open_in_full_rounded,
                              size: 14,
                              color: FoodBeerColors.subtle,
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Expanded(
                          child: Container(
                            padding: const EdgeInsets.all(6),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFFF8F3),
                              borderRadius: BorderRadius.circular(12),
                              border:
                                  Border.all(color: const Color(0xFFF0E2D4)),
                            ),
                            child: Image.network(
                              _qrImageUrl(token, size: 220),
                              fit: BoxFit.contain,
                              errorBuilder: (_, __, ___) => const Center(
                                child: Icon(
                                  Icons.qr_code_2_rounded,
                                  size: 42,
                                  color: FoodBeerColors.subtle,
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          token,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontFamily: 'monospace',
                            fontSize: 9.5,
                            color: FoodBeerColors.subtle,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _zoneChip(String key, String label) {
    final active = _zoneFilter == key;
    return InkWell(
      onTap: () => setState(() => _zoneFilter = key),
      borderRadius: BorderRadius.circular(99),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.espresso : Colors.white,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(
            color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
          ),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.muted,
          ),
        ),
      ),
    );
  }
}
