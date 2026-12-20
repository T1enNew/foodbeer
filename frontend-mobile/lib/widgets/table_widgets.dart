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

/// Bottom sheet Thêm / Sửa bàn cho Manager & Admin.
Future<bool?> showTableFormSheet({
  required BuildContext context,
  required ApiClient api,
  required List<String> existingZones,
  Map<String, dynamic>? initialTable,
}) {
  final isEdit = initialTable != null;
  final nameCtrl = TextEditingController(text: (initialTable?['name'] ?? '').toString());
  final zoneCtrl = TextEditingController(
    text: (initialTable?['zone'] ?? (existingZones.isNotEmpty ? existingZones.first : 'Sân vườn'))
        .toString(),
  );
  final capCtrl = TextEditingController(text: (initialTable?['capacity'] ?? 4).toString());
  final zones = <String>{'Sân vườn', 'Phòng lạnh', 'Phòng VIP', ...existingZones}.toList();

  return showModalBottomSheet<bool>(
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
        builder: (ctx, setSheetState) {
          Future<void> submit() async {
            final name = nameCtrl.text.trim();
            final zone = zoneCtrl.text.trim();
            final cap = int.tryParse(capCtrl.text.trim()) ?? 4;
            if (name.isEmpty || zone.isEmpty) {
              setSheetState(() => error = 'Vui lòng nhập đầy đủ Tên bàn và Khu vực.');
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
                  'capacity': cap.clamp(1, 50),
                });
              } else {
                await api.post('/tables', {
                  'name': name,
                  'zone': zone,
                  'capacity': cap.clamp(1, 50),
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

          return Padding(
            padding: EdgeInsets.fromLTRB(
              20,
              16,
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
                  const SizedBox(height: 14),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        isEdit ? 'Chỉnh sửa ${initialTable['name']}' : 'Thêm bàn mới',
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(ctx),
                        icon: const Icon(Icons.close),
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
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: TextField(
                          controller: nameCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Tên bàn *',
                            hintText: 'VD: Bàn 06, VIP 02',
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: capCtrl,
                          keyboardType: TextInputType.number,
                          textAlign: TextAlign.right,
                          decoration: const InputDecoration(
                            labelText: 'Số chỗ *',
                            suffixText: 'chỗ',
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: zoneCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Khu vực *',
                      hintText: 'VD: Sân vườn, Phòng lạnh',
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: zones.map((z) {
                      final active = zoneCtrl.text.trim() == z;
                      return ChoiceChip(
                        label: Text(z),
                        selected: active,
                        selectedColor: FoodBeerColors.terracottaSoft,
                        labelStyle: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: active ? FoodBeerColors.terracotta : FoodBeerColors.muted,
                        ),
                        onSelected: (_) => setSheetState(() => zoneCtrl.text = z),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: saving ? null : submit,
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                      child: Text(
                        saving
                            ? 'Đang lưu...'
                            : (isEdit ? 'Lưu thay đổi bàn' : 'Tạo bàn & Sinh mã QR'),
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                      ),
                    ),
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
