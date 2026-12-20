import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Dải quản lý Khu vực & Hình ảnh tối giản hiển thị trực tiếp trên Sơ đồ Bàn (Mobile):
/// - Hiển thị từng khu vực kèm ảnh + số bàn + nút Sửa/Xóa gọn ngay trên thẻ
/// - Bấm thẻ để lọc bàn theo khu vực, hoặc bấm "+ Khu vực" để tạo khu vực mới & gắn ảnh
class ZoneSpaceStripWidget extends StatelessWidget {
  final ApiClient api;
  final List<dynamic> zones;
  final Map<String, int> tableCounts;
  final String? selectedZoneFilter;
  final ValueChanged<String?>? onSelectZoneFilter;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const ZoneSpaceStripWidget({
    super.key,
    required this.api,
    required this.zones,
    required this.tableCounts,
    this.selectedZoneFilter,
    this.onSelectZoneFilter,
    required this.onRefresh,
    required this.onSnack,
  });

  Future<void> _openEditor(BuildContext context, [Map<String, dynamic>? item]) async {
    final saved = await showZoneEditorDialog(
      context: context,
      api: api,
      initialZone: item,
      onSnack: onSnack,
    );
    if (saved == true) {
      await onRefresh();
    }
  }

  Future<void> _confirmDelete(BuildContext context, Map<String, dynamic> z) async {
    final name = (z['name'] ?? '').toString();
    final count = tableCounts[name] ?? 0;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text('Xóa khu vực "$name"?', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        content: Text(
          count > 0
              ? 'Khu vực này hiện có $count bàn. Bạn vẫn muốn xóa khỏi danh sách không gian?'
              : 'Khu vực và hình ảnh sẽ bị xóa khỏi danh sách đặt bàn.',
          style: const TextStyle(fontSize: 13.5, color: FoodBeerColors.muted),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: FoodBeerColors.rose),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await api.delete('/zones/${z['id']}');
      if (selectedZoneFilter == name) onSelectZoneFilter?.call(null);
      onSnack('Đã xóa khu vực "$name".');
      await onRefresh();
    } catch (e) {
      onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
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
              Row(
                children: [
                  Text(
                    'Khu vực & Ảnh (${zones.length})',
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  if (selectedZoneFilter != null) ...[
                    const SizedBox(width: 6),
                    InkWell(
                      onTap: () => onSelectZoneFilter?.call(null),
                      borderRadius: BorderRadius.circular(99),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.terracottaSoft,
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          '$selectedZoneFilter ×',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              InkWell(
                onTap: () => _openEditor(context),
                borderRadius: BorderRadius.circular(99),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.cream,
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.add, size: 14, color: FoodBeerColors.terracotta),
                      SizedBox(width: 3),
                      Text(
                        'Khu vực',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 132,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: zones.length + 1,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (_, idx) {
                if (idx == zones.length) {
                  return InkWell(
                    onTap: () => _openEditor(context),
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      width: 112,
                      decoration: BoxDecoration(
                        color: FoodBeerColors.cream,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: const Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.add_photo_alternate_outlined,
                              size: 24, color: FoodBeerColors.terracotta),
                          SizedBox(height: 6),
                          Text(
                            'Tạo khu vực',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }

                final z = zones[idx] as Map<String, dynamic>;
                final name = (z['name'] ?? '').toString();
                final img = ApiClient.resolveImageUrl(z['imageUrl']?.toString());
                final count = tableCounts[name] ?? 0;
                final active = selectedZoneFilter == name;

                return InkWell(
                  onTap: () => onSelectZoneFilter?.call(active ? null : name),
                  borderRadius: BorderRadius.circular(16),
                  child: Container(
                    width: 152,
                    decoration: BoxDecoration(
                      color: active ? const Color(0xFFFFF8F3) : FoodBeerColors.cream,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: active ? FoodBeerColors.terracotta : FoodBeerColors.border,
                        width: active ? 1.8 : 1,
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Stack(
                          children: [
                            SizedBox(
                              height: 78,
                              width: double.infinity,
                              child: img.isNotEmpty
                                  ? Image.network(
                                      img,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) =>
                                          Container(color: const Color(0xFFF0E8DE)),
                                    )
                                  : Container(
                                      color: const Color(0xFFF0E8DE),
                                      alignment: Alignment.center,
                                      child: const Icon(Icons.image_outlined,
                                          size: 22, color: FoodBeerColors.subtle),
                                    ),
                            ),
                            Positioned(
                              top: 5,
                              right: 5,
                              child: Row(
                                children: [
                                  _miniIconBtn(
                                    icon: Icons.edit_outlined,
                                    color: FoodBeerColors.espresso,
                                    onTap: () => _openEditor(context, z),
                                  ),
                                  const SizedBox(width: 4),
                                  _miniIconBtn(
                                    icon: Icons.delete_outline,
                                    color: FoodBeerColors.rose,
                                    onTap: () => _confirmDelete(context, z),
                                  ),
                                ],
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
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              Text(
                                '$count bàn • ${z['capacityText'] ?? ''}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 10.5,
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
        ],
      ),
    );
  }

  Widget _miniIconBtn({
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(99),
      child: Container(
        width: 26,
        height: 26,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.94),
          shape: BoxShape.circle,
        ),
        child: Icon(icon, size: 14, color: color),
      ),
    );
  }
}

/// Form tối giản 3 trường Tạo / Sửa khu vực & gắn ảnh.
Future<bool?> showZoneEditorDialog({
  required BuildContext context,
  required ApiClient api,
  Map<String, dynamic>? initialZone,
  required void Function(String msg, {bool error}) onSnack,
}) {
  final isEdit = initialZone != null;
  final nameCtrl = TextEditingController(text: (initialZone?['name'] ?? '').toString());
  final capCtrl =
      TextEditingController(text: (initialZone?['capacityText'] ?? '4 – 8 khách').toString());
  final descCtrl = TextEditingController(
    text: (initialZone?['shortDesc'] ?? initialZone?['description'] ?? '').toString(),
  );
  final imgCtrl = TextEditingController(text: (initialZone?['imageUrl'] ?? '').toString());
  bool saving = false;

  const samplePhotos = [
    ['Sân vườn', 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80'],
    ['Phòng lạnh', 'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=800&q=80'],
    ['Phòng VIP', 'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=800&q=80'],
  ];

  return showDialog<bool>(
    context: context,
    builder: (dCtx) => StatefulBuilder(
      builder: (dCtx, setDialogState) {
        final previewUrl = ApiClient.resolveImageUrl(imgCtrl.text.trim());
        return AlertDialog(
          backgroundColor: FoodBeerColors.cream,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
          title: Text(
            isEdit ? 'Sửa "${initialZone['name']}"' : 'Tạo khu vực mới',
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Tên khu vực *',
                    hintText: 'VD: Sân vườn, Tầng thượng...',
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: capCtrl,
                        decoration: const InputDecoration(labelText: 'Sức chứa'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextField(
                        controller: descCtrl,
                        decoration: const InputDecoration(labelText: 'Mô tả ngắn'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (previewUrl.isNotEmpty)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      height: 110,
                      width: double.infinity,
                      child: Image.network(
                        previewUrl,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Container(color: FoodBeerColors.border),
                      ),
                    ),
                  ),
                const SizedBox(height: 8),
                TextField(
                  controller: imgCtrl,
                  onChanged: (_) => setDialogState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Đường dẫn ảnh khu vực',
                    hintText: 'Chọn mẫu bên dưới hoặc dùng ảnh đã upload',
                  ),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  children: samplePhotos.map((p) {
                    return ActionChip(
                      label: Text(p[0], style: const TextStyle(fontSize: 11.5)),
                      backgroundColor: Colors.white,
                      side: const BorderSide(color: FoodBeerColors.border),
                      onPressed: () => setDialogState(() => imgCtrl.text = p[1]),
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dCtx, false), child: const Text('Hủy')),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      if (nameCtrl.text.trim().isEmpty) return;
                      setDialogState(() => saving = true);
                      try {
                        final body = {
                          'name': nameCtrl.text.trim(),
                          'capacityText': capCtrl.text.trim().isEmpty
                              ? '4 – 8 khách'
                              : capCtrl.text.trim(),
                          'shortDesc': descCtrl.text.trim(),
                          'description': descCtrl.text.trim(),
                          'imageUrl': imgCtrl.text.trim(),
                          'isActive': true,
                        };
                        if (isEdit) {
                          await api.patch('/zones/${initialZone['id']}', body);
                          onSnack('Đã cập nhật khu vực "${body['name']}"!');
                        } else {
                          await api.post('/zones', body);
                          onSnack('Đã tạo khu vực "${body['name']}"!');
                        }
                        if (dCtx.mounted) Navigator.pop(dCtx, true);
                      } catch (e) {
                        setDialogState(() => saving = false);
                        onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
                      }
                    },
              style: FilledButton.styleFrom(backgroundColor: FoodBeerColors.terracotta),
              child: Text(saving ? 'Đang lưu...' : (isEdit ? 'Lưu' : 'Tạo')),
            ),
          ],
        );
      },
    ),
  );
}

/// Bottom sheet tổng hợp Quản lý Khu vực (dùng từ Admin Dashboard Hub).
Future<void> showZoneSpaceManagerSheet({
  required BuildContext context,
  required ApiClient api,
  required void Function(String msg, {bool error}) onSnack,
}) async {
  await showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: FoodBeerColors.cream,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) => _ZoneSheetWrapper(api: api, onSnack: onSnack),
  );
}

class _ZoneSheetWrapper extends StatefulWidget {
  final ApiClient api;
  final void Function(String msg, {bool error}) onSnack;
  const _ZoneSheetWrapper({required this.api, required this.onSnack});

  @override
  State<_ZoneSheetWrapper> createState() => _ZoneSheetWrapperState();
}

class _ZoneSheetWrapperState extends State<_ZoneSheetWrapper> {
  List<dynamic> _zones = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list = await widget.api.get('/zones') as List<dynamic>;
      if (mounted) {
        setState(() {
          _zones = list;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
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
          const SizedBox(height: 12),
          _loading
              ? const Padding(
                  padding: EdgeInsets.all(24),
                  child: CircularProgressIndicator(),
                )
              : ZoneSpaceStripWidget(
                  api: widget.api,
                  zones: _zones,
                  tableCounts: const {},
                  onRefresh: _load,
                  onSnack: widget.onSnack,
                ),
        ],
      ),
    );
  }
}
