import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Thẻ bàn trực quan hình mặt bàn + ghế ngồi, đồng bộ với VisualFloorPlan trên Web.
class VisualTableCard extends StatelessWidget {
  final Map<String, dynamic> table;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;

  const VisualTableCard({
    super.key,
    required this.table,
    required this.onTap,
    this.onLongPress,
  });

  String _shortCode(String name) {
    final cleaned = name.replaceFirst(RegExp(r'^bàn\s*', caseSensitive: false), '').trim();
    return cleaned.isEmpty ? name : cleaned;
  }

  @override
  Widget build(BuildContext context) {
    final status = (table['status'] ?? 'EMPTY').toString();
    final name = (table['name'] ?? '').toString();
    final capacity = (table['capacity'] ?? 4) as int;
    final order = table['activeOrder'] as Map<String, dynamic>?;
    final pendingConfirm = (table['pendingConfirmCount'] ?? 0) as int;
    final isDisabled = status == 'DISABLED';

    final Color borderColor;
    final Color surfaceColor;
    final Color chairColor;
    final Color statusColor;
    final String statusLabel;

    if (isDisabled) {
      borderColor = const Color(0xFFD6CFC7);
      surfaceColor = const Color(0xFFF3EFEA);
      chairColor = const Color(0xFFD6CFC7);
      statusColor = const Color(0xFF8A796E);
      statusLabel = 'Vô hiệu hóa';
    } else if (status == 'OCCUPIED') {
      borderColor = FoodBeerColors.emerald;
      surfaceColor = const Color(0xFFECFDF5);
      chairColor = const Color(0xFF6EE7B7);
      statusColor = FoodBeerColors.emerald;
      statusLabel = 'Đang phục vụ';
    } else if (status == 'WAITING_PAYMENT') {
      borderColor = FoodBeerColors.terracotta;
      surfaceColor = const Color(0xFFFFF7ED);
      chairColor = const Color(0xFFFDBA74);
      statusColor = FoodBeerColors.terracotta;
      statusLabel = 'Chờ thanh toán';
    } else {
      borderColor = FoodBeerColors.border;
      surfaceColor = Colors.white;
      chairColor = const Color(0xFFD9CBB8);
      statusColor = FoodBeerColors.muted;
      statusLabel = 'Trống';
    }

    final topChairs = (capacity >= 8) ? 3 : (capacity >= 4 ? 2 : 1);
    final hasSideChairs = capacity >= 6;

    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      borderRadius: BorderRadius.circular(20),
      child: Opacity(
        opacity: isDisabled ? 0.65 : 1.0,
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(
              color: pendingConfirm > 0 ? FoodBeerColors.terracotta : borderColor,
              width: pendingConfirm > 0 ? 2 : 1.2,
            ),
            boxShadow: [
              BoxShadow(
                color: FoodBeerColors.espresso.withValues(alpha: 0.03),
                blurRadius: 10,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              // Dãy ghế trên
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  topChairs,
                  (_) => Container(
                    margin: const EdgeInsets.symmetric(horizontal: 5),
                    width: 18,
                    height: 5,
                    decoration: BoxDecoration(
                      color: chairColor,
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 3),

              // Mặt bàn + ghế 2 bên
              Expanded(
                child: Row(
                  children: [
                    if (hasSideChairs)
                      Container(
                        width: 5,
                        height: 22,
                        margin: const EdgeInsets.only(right: 4),
                        decoration: BoxDecoration(
                          color: chairColor,
                          borderRadius: const BorderRadius.horizontal(left: Radius.circular(4)),
                        ),
                      ),
                    Expanded(
                      child: Container(
                        decoration: BoxDecoration(
                          color: surfaceColor,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: borderColor.withValues(alpha: 0.7)),
                        ),
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Text(
                              'BÀN',
                              style: TextStyle(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w700,
                                letterSpacing: 1.1,
                                color: FoodBeerColors.subtle,
                              ),
                            ),
                            Text(
                              _shortCode(name),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w900,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              statusLabel,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: statusColor,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    if (hasSideChairs)
                      Container(
                        width: 5,
                        height: 22,
                        margin: const EdgeInsets.only(left: 4),
                        decoration: BoxDecoration(
                          color: chairColor,
                          borderRadius: const BorderRadius.horizontal(right: Radius.circular(4)),
                        ),
                      ),
                  ],
                ),
              ),

              const SizedBox(height: 3),
              // Dãy ghế dưới
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  topChairs,
                  (_) => Container(
                    margin: const EdgeInsets.symmetric(horizontal: 5),
                    width: 18,
                    height: 5,
                    decoration: BoxDecoration(
                      color: chairColor,
                      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(4)),
                    ),
                  ),
                ),
              ),

              const SizedBox(height: 8),

              // Chân thẻ: số chỗ + tiền tạm tính / badge duyệt món
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.people_outline, size: 13, color: FoodBeerColors.subtle),
                      const SizedBox(width: 3),
                      Text(
                        '$capacity chỗ',
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                  if (pendingConfirm > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.terracottaSoft,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        '$pendingConfirm duyệt',
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.terracotta,
                        ),
                      ),
                    )
                  else
                    Text(
                      order != null
                          ? formatVnd(order['total'] as num)
                          : (isDisabled ? 'Đã tắt' : '0đ'),
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        fontFeatures: const [FontFeature.tabularFigures()],
                        color: order != null ? FoodBeerColors.terracotta : FoodBeerColors.subtle,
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
}

/// Thẻ bàn SIÊU GỌN chuẩn quy mô lớn (lưới 3–4 cột, hiển thị 12–24 bàn trong 1 màn hình điện thoại)
class CompactTableTile extends StatelessWidget {
  final Map<String, dynamic> table;
  final VoidCallback onTap;
  final bool dense;

  const CompactTableTile({
    super.key,
    required this.table,
    required this.onTap,
    this.dense = false,
  });

  String _shortCode(String name) {
    final cleaned = name.replaceFirst(RegExp(r'^bàn\s*', caseSensitive: false), '').trim();
    return cleaned.isEmpty ? name : cleaned;
  }

  String _shortVnd(num amount) {
    if (amount >= 1000000) {
      final m = amount / 1000000;
      return '${m.toStringAsFixed(m >= 10 ? 0 : 1)}tr';
    }
    if (amount >= 1000) return '${(amount / 1000).round()}k';
    return '${amount.round()}đ';
  }

  @override
  Widget build(BuildContext context) {
    final status = (table['status'] ?? 'EMPTY').toString();
    final name = (table['name'] ?? '').toString();
    final capacity = (table['capacity'] ?? 4) as int;
    final order = table['activeOrder'] as Map<String, dynamic>?;
    final total = (order?['total'] ?? 0) as num;
    final pendingConfirm = (table['pendingConfirmCount'] ?? 0) as int;
    final readyCount = (table['readyCount'] ?? 0) as int;
    final quickReqCount = (table['quickRequests'] as List? ?? []).length;
    final alertCount = pendingConfirm + quickReqCount;

    final isDisabled = status == 'DISABLED';
    final isOccupied = status == 'OCCUPIED';
    final isWaiting = status == 'WAITING_PAYMENT';
    final heldRes = table['heldReservation'] as Map<String, dynamic>?;
    final isHeld = status == 'EMPTY' && heldRes != null;

    final Color borderColor = alertCount > 0
        ? FoodBeerColors.terracotta
        : isDisabled
            ? const Color(0xFFD6CFC7)
            : isOccupied
                ? FoodBeerColors.emerald
                : isWaiting
                    ? FoodBeerColors.terracotta
                    : isHeld
                        ? const Color(0xFF0284C7)
                        : FoodBeerColors.border;

    final Color bgColor = isDisabled
        ? const Color(0xFFF3EFEA)
        : isOccupied
            ? const Color(0xFFE7F8EF)
            : isWaiting
                ? const Color(0xFFFFEFE6)
                : isHeld
                    ? const Color(0xFFF0F9FF)
                    : Colors.white;

    final Color statusDotColor = isDisabled
        ? const Color(0xFFA8A29E)
        : isOccupied
            ? FoodBeerColors.emerald
            : isWaiting
                ? FoodBeerColors.terracotta
                : isHeld
                    ? const Color(0xFF0284C7)
                    : const Color(0xFFCBC0B1);

    final Color chairColor = isDisabled
        ? const Color(0xFFD6CFC7)
        : isOccupied
            ? FoodBeerColors.emerald
            : isWaiting
                ? FoodBeerColors.terracotta
                : isHeld
                    ? const Color(0xFF0284C7)
                    : const Color(0xFFCBB8A1);

    final Color tabletopBg = isDisabled
        ? const Color(0xFFE7E2DC)
        : (isOccupied || isWaiting || isHeld)
            ? Colors.white
            : const Color(0xFFFAF6F0);

    final Color tabletopBorder = isDisabled
        ? const Color(0xFFD6CFC7)
        : isOccupied
            ? FoodBeerColors.emerald
            : isWaiting
                ? FoodBeerColors.terracotta
                : isHeld
                    ? const Color(0xFF38BDF8)
                    : const Color(0xFFD9C8B2);

    final int seatBars = capacity >= 8 ? 3 : 2;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Opacity(
        opacity: isDisabled ? 0.65 : 1.0,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Container(
              padding: EdgeInsets.symmetric(
                horizontal: dense ? 6 : 8,
                vertical: dense ? 6 : 8,
              ),
              decoration: BoxDecoration(
                color: bgColor,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: borderColor,
                  width: (isOccupied || isWaiting || alertCount > 0) ? 1.5 : 1,
                ),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        width: 6.5,
                        height: 6.5,
                        decoration: BoxDecoration(
                          color: statusDotColor,
                          shape: BoxShape.circle,
                        ),
                      ),
                      Text(
                        dense ? '${capacity}c' : '$capacity chỗ',
                        style: TextStyle(
                          fontSize: dense ? 9.5 : 10,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: List.generate(
                          dense ? 2 : seatBars,
                          (_) => Container(
                            margin: const EdgeInsets.symmetric(horizontal: 2),
                            width: dense ? 8 : 11,
                            height: 2.8,
                            decoration: BoxDecoration(
                              color: chairColor,
                              borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(4),
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 2.5),
                      Container(
                        width: double.infinity,
                        padding: EdgeInsets.symmetric(
                          horizontal: 4,
                          vertical: dense ? 3 : 4,
                        ),
                        decoration: BoxDecoration(
                          color: tabletopBg,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: tabletopBorder, width: 1.2),
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          _shortCode(name),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: dense ? 12.5 : 14,
                            fontWeight: FontWeight.w900,
                            color: FoodBeerColors.espresso,
                            height: 1.05,
                          ),
                        ),
                      ),
                      const SizedBox(height: 2.5),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: List.generate(
                          dense ? 2 : seatBars,
                          (_) => Container(
                            margin: const EdgeInsets.symmetric(horizontal: 2),
                            width: dense ? 8 : 11,
                            height: 2.8,
                            decoration: BoxDecoration(
                              color: chairColor,
                              borderRadius: const BorderRadius.vertical(
                                bottom: Radius.circular(4),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  Text(
                    isDisabled
                        ? 'Đã tắt'
                        : (isOccupied || isWaiting)
                            ? (total > 0 ? _shortVnd(total) : 'Đang mở')
                            : isHeld
                                ? 'Giữ chỗ'
                                : 'Trống',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: dense ? 10 : 11,
                      fontWeight: FontWeight.w800,
                      fontFeatures: const [FontFeature.tabularFigures()],
                      color: isWaiting
                          ? FoodBeerColors.terracotta
                          : isOccupied
                              ? FoodBeerColors.emerald
                              : isHeld
                                  ? const Color(0xFF0284C7)
                                  : FoodBeerColors.subtle,
                    ),
                  ),
                ],
              ),
            ),

            // Badge cảnh báo góc trên phải (ưu tiên đỏ khách gọi / cam bưng món)
            if (alertCount > 0 || readyCount > 0)
              Positioned(
                right: -4,
                top: -4,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 5.5, vertical: 1.5),
                  decoration: BoxDecoration(
                    color: alertCount > 0
                        ? FoodBeerColors.rose
                        : const Color(0xFFD97706),
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: Colors.white, width: 1.5),
                  ),
                  child: Text(
                    alertCount > 0 ? '$alertCount' : 'Bưng $readyCount',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 9,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

String _buildTableCodeFromName(String name) {
  const from =
      'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ'
      'ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ';
  const to =
      'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'
      'AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD';
  final buf = StringBuffer();
  for (final rune in name.runes) {
    final ch = String.fromCharCode(rune);
    final idx = from.indexOf(ch);
    final mapped = idx >= 0 ? to[idx] : ch;
    if (RegExp(r'[a-zA-Z0-9]').hasMatch(mapped)) {
      buf.write(mapped.toUpperCase());
    }
  }
  final cleaned = buf.toString();
  if (cleaned.isEmpty) {
    return 'T${DateTime.now().millisecondsSinceEpoch % 100000}';
  }
  return cleaned.length > 16 ? cleaned.substring(0, 16) : cleaned;
}

/// Bottom sheet Thêm / Sửa bàn cho Manager & Admin.
Future<bool?> showTableFormSheet({
  required BuildContext context,
  required ApiClient api,
  required List<String> existingZones,
  Map<String, dynamic>? initialTable,
  String? initialZone,
  bool lockZone = false,
  int? defaultCapacity,
}) {
  final isEdit = initialTable != null;
  final lockedZoneName =
      (lockZone && !isEdit && initialZone != null && initialZone.trim().isNotEmpty)
          ? initialZone.trim()
          : null;
  final nameCtrl = TextEditingController(text: (initialTable?['name'] ?? '').toString());
  final zoneCtrl = TextEditingController(
    text: (initialTable?['zone'] ??
            lockedZoneName ??
            initialZone ??
            (existingZones.isNotEmpty ? existingZones.first : 'Sân vườn'))
        .toString(),
  );
  final capCtrl = TextEditingController(
    text: (initialTable?['capacity'] ?? defaultCapacity ?? 4).toString(),
  );
  const capacityPresets = [2, 4, 6, 8, 10, 12, 16, 20];
  final zones = existingZones.isNotEmpty
      ? <String>{...existingZones, if (zoneCtrl.text.trim().isNotEmpty) zoneCtrl.text.trim()}.toList()
      : <String>['Sân vườn', 'Phòng lạnh', 'Phòng VIP'];

  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: FoodBeerColors.cream,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) {
      bool saving = false;
      String? error;
      int capValue = (int.tryParse(capCtrl.text.trim()) ?? defaultCapacity ?? 4).clamp(1, 50);

      return StatefulBuilder(
        builder: (ctx, setSheetState) {
          Future<void> submit() async {
            final name = nameCtrl.text.trim();
            final zone = lockedZoneName ?? zoneCtrl.text.trim();
            if (name.isEmpty || zone.isEmpty) {
              setSheetState(() => error = 'Vui lòng nhập Tên bàn và chọn Khu vực.');
              return;
            }
            setSheetState(() {
              saving = true;
              error = null;
            });
            try {
              if (isEdit) {
                await api.patch('/tables/${initialTable['id']}', {
                  'name': name,
                  'zone': zone,
                  'capacity': capValue.clamp(1, 50),
                });
              } else {
                await api.post('/tables', {
                  'code': _buildTableCodeFromName(name),
                  'name': name,
                  'zone': zone,
                  'capacity': capValue.clamp(1, 50),
                });
              }
              if (ctx.mounted) Navigator.pop(ctx, true);
            } catch (e) {
              setSheetState(() {
                saving = false;
                error = e.toString().replaceFirst('Exception: ', '');
              });
            }
          }

          final activeZone = lockedZoneName ?? zoneCtrl.text.trim();
          final isVipPreview = nameCtrl.text.toUpperCase().contains('VIP') ||
              activeZone.toUpperCase().contains('VIP');
          final previewTitle = nameCtrl.text.trim().isEmpty
              ? (isVipPreview ? 'VIP 08' : 'Bàn 07')
              : nameCtrl.text
                  .trim()
                  .replaceFirst(RegExp(r'^bàn\s*', caseSensitive: false), '');
          final previewSeats = capValue <= 2 ? 1 : capValue <= 4 ? 2 : capValue <= 8 ? 3 : 4;
          final previewChairColor =
              isVipPreview ? FoodBeerColors.amber : FoodBeerColors.terracotta;

          return Padding(
            padding: EdgeInsets.fromLTRB(
              20,
              14,
              20,
              MediaQuery.of(ctx).viewInsets.bottom + 24,
            ),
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
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          isEdit
                              ? 'Chỉnh sửa ${initialTable['name']}'
                              : lockedZoneName != null
                                  ? 'Thêm bàn • $lockedZoneName'
                                  : 'Thêm bàn mới',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(ctx),
                        style: IconButton.styleFrom(
                          backgroundColor: Colors.white,
                          side: const BorderSide(color: FoodBeerColors.border),
                        ),
                        icon: const Icon(Icons.close_rounded, size: 18),
                      ),
                    ],
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF1F2),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFFECDD3)),
                      ),
                      child: Text(
                        error!,
                        style: const TextStyle(color: FoodBeerColors.rose, fontSize: 13),
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),

                  // Xem trước trực tiếp hình bàn & ghế
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                              decoration: BoxDecoration(
                                color: FoodBeerColors.cream,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                activeZone,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                            ),
                            if (isVipPreview)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: FoodBeerColors.amber,
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: const Text(
                                  'VIP',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w900,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: List.generate(
                            previewSeats,
                            (_) => Container(
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              width: 18,
                              height: 5,
                              decoration: BoxDecoration(
                                color: previewChairColor.withValues(alpha: 0.8),
                                borderRadius: const BorderRadius.vertical(top: Radius.circular(6)),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Container(
                          width: previewSeats >= 4 ? 148 : previewSeats == 3 ? 124 : 104,
                          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 10),
                          decoration: BoxDecoration(
                            color: FoodBeerColors.cream,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: previewChairColor.withValues(alpha: 0.7),
                              width: 1.8,
                            ),
                          ),
                          child: Column(
                            children: [
                              Text(
                                previewTitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w900,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '$capValue chỗ',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.muted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: List.generate(
                            previewSeats,
                            (_) => Container(
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              width: 18,
                              height: 5,
                              decoration: BoxDecoration(
                                color: previewChairColor.withValues(alpha: 0.8),
                                borderRadius:
                                    const BorderRadius.vertical(bottom: Radius.circular(6)),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 14),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 6,
                        child: TextField(
                          controller: nameCtrl,
                          onChanged: (_) => setSheetState(() {}),
                          decoration: InputDecoration(
                            labelText: 'Tên bàn *',
                            hintText: isVipPreview ? 'VD: VIP 08' : 'VD: Bàn 07',
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        flex: 5,
                        child: Container(
                          height: 54,
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: FoodBeerColors.border),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              IconButton(
                                onPressed: () => setSheetState(() {
                                  capValue = (capValue - 1).clamp(1, 50);
                                  capCtrl.text = '$capValue';
                                }),
                                icon: const Icon(Icons.remove_rounded, size: 18),
                                visualDensity: VisualDensity.compact,
                              ),
                              Text(
                                '$capValue chỗ',
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w800,
                                  fontFeatures: [FontFeature.tabularFigures()],
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              IconButton(
                                onPressed: () => setSheetState(() {
                                  capValue = (capValue + 1).clamp(1, 50);
                                  capCtrl.text = '$capValue';
                                }),
                                icon: const Icon(Icons.add_rounded, size: 18),
                                visualDensity: VisualDensity.compact,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  // Lưới 4 cột chọn nhanh số chỗ cân đối
                  GridView.count(
                    crossAxisCount: 4,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: 7,
                    crossAxisSpacing: 7,
                    childAspectRatio: 2.35,
                    children: capacityPresets.map((n) {
                      final active = capValue == n;
                      return GestureDetector(
                        onTap: () => setSheetState(() {
                          capValue = n;
                          capCtrl.text = '$n';
                        }),
                        child: Container(
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: active ? FoodBeerColors.espresso : Colors.white,
                            borderRadius: BorderRadius.circular(11),
                            border: Border.all(
                              color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
                            ),
                          ),
                          child: Text(
                            '$n chỗ',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              fontFeatures: const [FontFeature.tabularFigures()],
                              color: active ? Colors.white : FoodBeerColors.espresso,
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),
                  if (lockedZoneName != null)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.terracottaSoft,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: FoodBeerColors.terracotta.withValues(alpha: 0.25),
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.meeting_room_outlined,
                            size: 18,
                            color: FoodBeerColors.terracotta,
                          ),
                          const SizedBox(width: 8),
                          const Text(
                            'Khu vực:',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              lockedZoneName,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.terracotta,
                              ),
                            ),
                          ),
                          const Icon(
                            Icons.lock_outline_rounded,
                            size: 16,
                            color: FoodBeerColors.terracotta,
                          ),
                        ],
                      ),
                    )
                  else ...[
                    const Text(
                      'Khu vực *',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.muted,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: zones.map((z) {
                        final active = zoneCtrl.text.trim() == z;
                        return GestureDetector(
                          onTap: () => setSheetState(() {
                            zoneCtrl.text = z;
                            if (!isEdit && z.toUpperCase().contains('VIP') && capValue == 4) {
                              capValue = 12;
                              capCtrl.text = '12';
                            }
                          }),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                            decoration: BoxDecoration(
                              color: active ? FoodBeerColors.terracottaSoft : Colors.white,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: active ? FoodBeerColors.terracotta : FoodBeerColors.border,
                                width: active ? 1.5 : 1,
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (active) ...[
                                  const Icon(Icons.check_rounded,
                                      size: 15, color: FoodBeerColors.terracotta),
                                  const SizedBox(width: 5),
                                ],
                                Text(
                                  z,
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w700,
                                    color: active
                                        ? FoodBeerColors.terracotta
                                        : FoodBeerColors.espresso,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ],
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      OutlinedButton(
                        onPressed: saving ? null : () => Navigator.pop(ctx, false),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: FoodBeerColors.espresso,
                          side: const BorderSide(color: FoodBeerColors.border),
                          backgroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        child: const Text('Hủy', style: TextStyle(fontWeight: FontWeight.w700)),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton(
                          onPressed: saving ? null : submit,
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.terracotta,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 15),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: Text(
                            saving ? 'Đang lưu...' : (isEdit ? 'Lưu thay đổi' : 'Tạo bàn mới'),
                            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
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
      );
    },
  );
}
