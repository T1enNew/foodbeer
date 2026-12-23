import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../core/api_client.dart';

const List<String> _kCapacityPresets = [
  '2 – 4 chỗ',
  '4 – 6 chỗ',
  '6 – 8 chỗ',
  '8 – 12 chỗ',
  '12 – 20 chỗ',
];

/// Dải quản lý Khu vực & Hình ảnh hiển thị gọn trên Sơ đồ Bàn (Mobile).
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
        title: Text(
          'Xóa khu vực "$name"?',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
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
            height: 136,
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
                    width: 158,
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
                              height: 80,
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
                              top: 6,
                              right: 6,
                              child: Row(
                                children: [
                                  _miniIconBtn(
                                    icon: Icons.edit_outlined,
                                    color: FoodBeerColors.espresso,
                                    onTap: () => _openEditor(context, z),
                                  ),
                                  const SizedBox(width: 5),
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
        width: 28,
        height: 28,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.95),
          shape: BoxShape.circle,
        ),
        child: Icon(icon, size: 15, color: color),
      ),
    );
  }
}

/// Bottom sheet rộng rãi, hiện đại để Tạo / Sửa thông tin & Upload ảnh Khu vực từ thiết bị.
Future<bool?> showZoneEditorDialog({
  required BuildContext context,
  required ApiClient api,
  Map<String, dynamic>? initialZone,
  required void Function(String msg, {bool error}) onSnack,
}) {
  final isEdit = initialZone != null;
  final nameCtrl = TextEditingController(text: (initialZone?['name'] ?? '').toString());
  final capCtrl = TextEditingController(
    text: (initialZone?['capacityText'] ?? '4 – 8 chỗ')
        .toString()
        .replaceAll(RegExp(r'khách', caseSensitive: false), 'chỗ'),
  );
  final descCtrl = TextEditingController(
    text: (initialZone?['shortDesc'] ?? initialZone?['description'] ?? '').toString(),
  );
  String imageUrl = (initialZone?['imageUrl'] ?? '').toString().trim();
  String? localPreviewPath;
  bool uploading = false;
  bool saving = false;
  String? errorMsg;
  final picker = ImagePicker();

  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: FoodBeerColors.cream,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (sheetCtx) {
      return StatefulBuilder(
        builder: (sheetCtx, setSheetState) {
          Future<void> pickAndUpload(ImageSource source) async {
            try {
              final picked = await picker.pickImage(
                source: source,
                maxWidth: 1600,
                maxHeight: 1200,
                imageQuality: 85,
              );
              if (picked == null) return;
              setSheetState(() {
                localPreviewPath = picked.path;
                uploading = true;
                errorMsg = null;
              });
              final uploadedPath = await api.uploadImageFile(picked.path);
              setSheetState(() {
                imageUrl = uploadedPath;
                uploading = false;
              });
            } catch (e) {
              setSheetState(() {
                uploading = false;
                localPreviewPath = null;
                final msg = e.toString().replaceFirst('Exception: ', '');
                errorMsg = msg.contains('camera')
                    ? 'Thiết bị không hỗ trợ camera — vui lòng chọn từ Thư viện ảnh.'
                    : 'Không tải được ảnh: $msg';
              });
            }
          }

          void openImageSourcePicker() {
            showModalBottomSheet<void>(
              context: sheetCtx,
              backgroundColor: Colors.white,
              shape: const RoundedRectangleBorder(
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              ),
              builder: (srcCtx) => SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 18),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 38,
                        height: 4,
                        decoration: BoxDecoration(
                          color: FoodBeerColors.border,
                          borderRadius: BorderRadius.circular(99),
                        ),
                      ),
                      const SizedBox(height: 14),
                      const Text(
                        'Chọn ảnh khu vực',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      const SizedBox(height: 12),
                      ListTile(
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        tileColor: FoodBeerColors.cream,
                        leading: Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: FoodBeerColors.terracottaSoft,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(
                            Icons.photo_library_outlined,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                        title: const Text(
                          'Chọn từ Thư viện ảnh',
                          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5),
                        ),
                        subtitle: const Text(
                          'JPG, PNG, WebP từ thiết bị',
                          style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                        ),
                        onTap: () {
                          Navigator.pop(srcCtx);
                          pickAndUpload(ImageSource.gallery);
                        },
                      ),
                      const SizedBox(height: 8),
                      ListTile(
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        tileColor: FoodBeerColors.cream,
                        leading: Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: FoodBeerColors.border),
                          ),
                          child: const Icon(
                            Icons.photo_camera_outlined,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                        title: const Text(
                          'Chụp ảnh mới',
                          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5),
                        ),
                        subtitle: const Text(
                          'Mở camera chụp trực tiếp không gian',
                          style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                        ),
                        onTap: () {
                          Navigator.pop(srcCtx);
                          pickAndUpload(ImageSource.camera);
                        },
                      ),
                    ],
                  ),
                ),
              ),
            );
          }

          Future<void> submit() async {
            final name = nameCtrl.text.trim();
            if (name.isEmpty) {
              setSheetState(() => errorMsg = 'Vui lòng nhập Tên khu vực.');
              return;
            }
            setSheetState(() {
              saving = true;
              errorMsg = null;
            });
            try {
              final body = {
                'name': name,
                'capacityText':
                    capCtrl.text.trim().isEmpty ? '4 – 8 chỗ' : capCtrl.text.trim(),
                'shortDesc': descCtrl.text.trim(),
                'description': descCtrl.text.trim(),
                'imageUrl': imageUrl.trim(),
                'isActive': true,
              };
              if (isEdit) {
                await api.patch('/zones/${initialZone['id']}', body);
                onSnack('Đã cập nhật khu vực "${body['name']}"!');
              } else {
                await api.post('/zones', body);
                onSnack('Đã tạo khu vực "${body['name']}"!');
              }
              if (sheetCtx.mounted) Navigator.pop(sheetCtx, true);
            } catch (e) {
              setSheetState(() {
                saving = false;
                errorMsg = e.toString().replaceFirst('Exception: ', '');
              });
            }
          }

          final resolvedNetUrl = ApiClient.resolveImageUrl(imageUrl);
          final hasImage = localPreviewPath != null || resolvedNetUrl.isNotEmpty;

          return ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.of(sheetCtx).size.height * 0.90,
            ),
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                12,
                20,
                MediaQuery.of(sheetCtx).viewInsets.bottom + 24,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Drag handle
                    Center(
                      child: Container(
                        width: 42,
                        height: 4,
                        decoration: BoxDecoration(
                          color: FoodBeerColors.border,
                          borderRadius: BorderRadius.circular(99),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Header
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            isEdit
                                ? 'Sửa khu vực "${initialZone['name']}"'
                                : 'Tạo khu vực mới',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w900,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(sheetCtx, false),
                          style: IconButton.styleFrom(
                            backgroundColor: Colors.white,
                            side: const BorderSide(color: FoodBeerColors.border),
                          ),
                          icon: const Icon(Icons.close_rounded, size: 19),
                        ),
                      ],
                    ),

                    if (errorMsg != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFF1F2),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: const Color(0xFFFECDD3)),
                        ),
                        child: Text(
                          errorMsg!,
                          style: const TextStyle(
                            color: FoodBeerColors.rose,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],

                    const SizedBox(height: 14),

                    // Section 1: Hero Photo Upload Card (Upload trực tiếp từ thiết bị)
                    const Text(
                      'Ảnh không gian khu vực',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    const SizedBox(height: 8),
                    InkWell(
                      onTap: uploading ? null : openImageSourcePicker,
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        height: 186,
                        width: double.infinity,
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(
                            color: hasImage
                                ? FoodBeerColors.border
                                : FoodBeerColors.terracotta.withValues(alpha: 0.45),
                            width: hasImage ? 1 : 1.5,
                          ),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            if (localPreviewPath != null)
                              Image.file(
                                File(localPreviewPath!),
                                fit: BoxFit.cover,
                              )
                            else if (resolvedNetUrl.isNotEmpty)
                              Image.network(
                                resolvedNetUrl,
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => Container(
                                  color: const Color(0xFFF2EAE0),
                                  alignment: Alignment.center,
                                  child: const Icon(
                                    Icons.broken_image_outlined,
                                    size: 32,
                                    color: FoodBeerColors.subtle,
                                  ),
                                ),
                              )
                            else
                              Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Container(
                                    width: 52,
                                    height: 52,
                                    decoration: BoxDecoration(
                                      color: FoodBeerColors.terracottaSoft,
                                      borderRadius: BorderRadius.circular(16),
                                    ),
                                    child: const Icon(
                                      Icons.add_photo_alternate_outlined,
                                      size: 26,
                                      color: FoodBeerColors.terracotta,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  const Text(
                                    'Chọn ảnh từ thiết bị',
                                    style: TextStyle(
                                      fontSize: 14.5,
                                      fontWeight: FontWeight.w800,
                                      color: FoodBeerColors.espresso,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  const Text(
                                    'JPG, PNG, WebP • Tối đa 5MB',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: FoodBeerColors.muted,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      _uploadQuickPill(
                                        icon: Icons.photo_library_outlined,
                                        label: 'Thư viện',
                                        onTap: () => pickAndUpload(ImageSource.gallery),
                                      ),
                                      const SizedBox(width: 8),
                                      _uploadQuickPill(
                                        icon: Icons.photo_camera_outlined,
                                        label: 'Chụp ảnh',
                                        onTap: () => pickAndUpload(ImageSource.camera),
                                      ),
                                    ],
                                  ),
                                ],
                              ),

                            // Scrim + Action pills khi đã có ảnh
                            if (hasImage && !uploading) ...[
                              Positioned.fill(
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      begin: Alignment.topCenter,
                                      end: Alignment.bottomCenter,
                                      colors: [
                                        Colors.black.withValues(alpha: 0.08),
                                        Colors.transparent,
                                        Colors.black.withValues(alpha: 0.45),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                top: 10,
                                right: 10,
                                child: InkWell(
                                  onTap: () => setSheetState(() {
                                    imageUrl = '';
                                    localPreviewPath = null;
                                  }),
                                  borderRadius: BorderRadius.circular(99),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 6),
                                    decoration: BoxDecoration(
                                      color: Colors.black.withValues(alpha: 0.62),
                                      borderRadius: BorderRadius.circular(99),
                                    ),
                                    child: const Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.delete_outline_rounded,
                                            size: 14, color: Colors.white),
                                        SizedBox(width: 4),
                                        Text(
                                          'Xóa ảnh',
                                          style: TextStyle(
                                            color: Colors.white,
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                bottom: 10,
                                right: 10,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 12, vertical: 7),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(99),
                                    boxShadow: [
                                      BoxShadow(
                                        color: Colors.black.withValues(alpha: 0.16),
                                        blurRadius: 8,
                                      ),
                                    ],
                                  ),
                                  child: const Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Icon(Icons.photo_camera_outlined,
                                          size: 15, color: FoodBeerColors.terracotta),
                                      SizedBox(width: 6),
                                      Text(
                                        'Đổi ảnh từ máy',
                                        style: TextStyle(
                                          color: FoodBeerColors.espresso,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],

                            // Uploading overlay
                            if (uploading)
                              Container(
                                color: Colors.black.withValues(alpha: 0.52),
                                alignment: Alignment.center,
                                child: const Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    CircularProgressIndicator(color: Colors.white, strokeWidth: 2.6),
                                    SizedBox(height: 10),
                                    Text(
                                      'Đang tải ảnh lên...',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),

                    const SizedBox(height: 18),

                    // Section 2: Thông tin khu vực (xếp dọc rộng rãi, không bị bóp chữ)
                    TextField(
                      controller: nameCtrl,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: FoodBeerColors.espresso,
                      ),
                      decoration: const InputDecoration(
                        labelText: 'Tên khu vực *',
                        hintText: 'VD: Sân vườn, Phòng lạnh, Phòng VIP...',
                      ),
                    ),
                    const SizedBox(height: 14),

                    TextField(
                      controller: capCtrl,
                      onChanged: (_) => setSheetState(() {}),
                      style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600),
                      decoration: const InputDecoration(
                        labelText: 'Sức chứa tiêu chuẩn mỗi bàn (chỗ)',
                        hintText: 'VD: 4 – 8 chỗ',
                        prefixIcon: Icon(Icons.groups_outlined, size: 19),
                      ),
                    ),
                    const SizedBox(height: 8),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _kCapacityPresets.map((preset) {
                          final active = capCtrl.text.trim() == preset;
                          return Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: GestureDetector(
                              onTap: () => setSheetState(() => capCtrl.text = preset),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 11, vertical: 6),
                                decoration: BoxDecoration(
                                  color: active
                                      ? FoodBeerColors.espresso
                                      : Colors.white,
                                  borderRadius: BorderRadius.circular(99),
                                  border: Border.all(
                                    color: active
                                        ? FoodBeerColors.espresso
                                        : FoodBeerColors.border,
                                  ),
                                ),
                                child: Text(
                                  preset,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: active
                                        ? Colors.white
                                        : FoodBeerColors.muted,
                                  ),
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                    const SizedBox(height: 14),

                    TextField(
                      controller: descCtrl,
                      minLines: 2,
                      maxLines: 3,
                      style: const TextStyle(fontSize: 14.5),
                      decoration: const InputDecoration(
                        labelText: 'Mô tả không gian',
                        hintText: 'VD: Không gian mở thoáng mát, phù hợp nhóm bạn & tiệc bia...',
                        alignLabelWithHint: true,
                      ),
                    ),

                    const SizedBox(height: 22),

                    // Action buttons
                    Row(
                      children: [
                        OutlinedButton(
                          onPressed: saving
                              ? null
                              : () => Navigator.pop(sheetCtx, false),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: FoodBeerColors.espresso,
                            side: const BorderSide(color: FoodBeerColors.border),
                            backgroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 20, vertical: 15),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14)),
                          ),
                          child: const Text(
                            'Hủy',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: FilledButton(
                            onPressed: (saving || uploading) ? null : submit,
                            style: FilledButton.styleFrom(
                              backgroundColor: FoodBeerColors.terracotta,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 15),
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14)),
                            ),
                            child: Text(
                              saving
                                  ? 'Đang lưu...'
                                  : (isEdit ? 'Lưu thay đổi' : 'Tạo khu vực'),
                              style: const TextStyle(
                                  fontSize: 15, fontWeight: FontWeight.w800),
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
        },
      );
    },
  );
}

Widget _uploadQuickPill({
  required IconData icon,
  required String label,
  required VoidCallback onTap,
}) {
  return InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(99),
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: FoodBeerColors.cream,
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: FoodBeerColors.terracotta),
          const SizedBox(width: 5),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: FoodBeerColors.espresso,
            ),
          ),
        ],
      ),
    ),
  );
}

/// Bottom sheet tổng hợp Quản lý Khu vực & Hình ảnh (dùng từ Sơ đồ Bàn & Admin Hub).
Future<void> showZoneSpaceManagerSheet({
  required BuildContext context,
  required ApiClient api,
  required void Function(String msg, {bool error}) onSnack,
}) async {
  await showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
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
  Map<String, int> _tableCounts = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([
        widget.api.get('/zones'),
        widget.api.get('/tables').catchError((_) => <dynamic>[]),
      ]);
      final zoneList = results[0] as List<dynamic>;
      final tableList = results[1] as List<dynamic>;
      final counts = <String, int>{};
      for (final raw in tableList) {
        final t = raw as Map<String, dynamic>;
        final z = (t['zone'] ?? '').toString();
        if (z.isNotEmpty) {
          counts[z] = (counts[z] ?? 0) + 1;
        }
      }
      if (mounted) {
        setState(() {
          _zones = zoneList;
          _tableCounts = counts;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openEditor([Map<String, dynamic>? item]) async {
    final saved = await showZoneEditorDialog(
      context: context,
      api: widget.api,
      initialZone: item,
      onSnack: widget.onSnack,
    );
    if (saved == true) {
      await _load();
    }
  }

  Future<void> _confirmDelete(Map<String, dynamic> z) async {
    final name = (z['name'] ?? '').toString();
    final count = _tableCounts[name] ?? 0;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text(
          'Xóa khu vực "$name"?',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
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
      await widget.api.delete('/zones/${z['id']}');
      widget.onSnack('Đã xóa khu vực "$name".');
      await _load();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.82,
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 42,
              height: 4,
              decoration: BoxDecoration(
                color: FoodBeerColors.border,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Khu vực & Hình ảnh (${_zones.length})',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                ),
                FilledButton.icon(
                  onPressed: () => _openEditor(),
                  icon: const Icon(Icons.add_rounded, size: 17),
                  label: const Text('Tạo khu vực'),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
                    textStyle: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_loading)
              const Padding(
                padding: EdgeInsets.all(32),
                child: CircularProgressIndicator(),
              )
            else if (_zones.isEmpty)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: const Text(
                  'Chưa có khu vực nào. Bấm "+ Tạo khu vực" để thêm không gian và tải ảnh.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
                ),
              )
            else
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: _zones.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (_, idx) {
                    final z = _zones[idx] as Map<String, dynamic>;
                    final name = (z['name'] ?? '').toString();
                    final img = ApiClient.resolveImageUrl(z['imageUrl']?.toString());
                    final count = _tableCounts[name] ?? 0;
                    final cap = (z['capacityText'] ?? '').toString();
                    final desc = (z['shortDesc'] ?? z['description'] ?? '').toString();

                    return InkWell(
                      onTap: () => _openEditor(z),
                      borderRadius: BorderRadius.circular(18),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: FoodBeerColors.border),
                        ),
                        child: Row(
                          children: [
                            // Thumbnail ảnh khu vực
                            ClipRRect(
                              borderRadius: BorderRadius.circular(13),
                              child: SizedBox(
                                width: 86,
                                height: 74,
                                child: img.isNotEmpty
                                    ? Image.network(
                                        img,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, __, ___) => Container(
                                          color: const Color(0xFFF0E8DE),
                                          alignment: Alignment.center,
                                          child: const Icon(
                                            Icons.broken_image_outlined,
                                            size: 20,
                                            color: FoodBeerColors.subtle,
                                          ),
                                        ),
                                      )
                                    : Container(
                                        color: FoodBeerColors.terracottaSoft,
                                        alignment: Alignment.center,
                                        child: const Icon(
                                          Icons.add_photo_alternate_outlined,
                                          size: 24,
                                          color: FoodBeerColors.terracotta,
                                        ),
                                      ),
                              ),
                            ),
                            const SizedBox(width: 12),

                            // Thông tin khu vực
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w800,
                                      color: FoodBeerColors.espresso,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    '$count bàn${cap.isNotEmpty ? ' • $cap' : ''}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: FoodBeerColors.terracotta,
                                    ),
                                  ),
                                  if (desc.isNotEmpty) ...[
                                    const SizedBox(height: 3),
                                    Text(
                                      desc,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(width: 6),

                            // Nút Sửa / Xóa
                            Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                InkWell(
                                  onTap: () => _openEditor(z),
                                  borderRadius: BorderRadius.circular(10),
                                  child: Container(
                                    width: 34,
                                    height: 34,
                                    decoration: BoxDecoration(
                                      color: FoodBeerColors.cream,
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(color: FoodBeerColors.border),
                                    ),
                                    child: const Icon(
                                      Icons.edit_outlined,
                                      size: 16,
                                      color: FoodBeerColors.espresso,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                InkWell(
                                  onTap: () => _confirmDelete(z),
                                  borderRadius: BorderRadius.circular(10),
                                  child: Container(
                                    width: 34,
                                    height: 34,
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFFFF1F2),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: const Icon(
                                      Icons.delete_outline_rounded,
                                      size: 16,
                                      color: FoodBeerColors.rose,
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
              ),
          ],
        ),
      ),
    );
  }
}
