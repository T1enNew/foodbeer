import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Giao diện Quản lý Thực đơn cho Manager & Admin, đồng bộ với Web.
class MenuManageView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> menuItems;
  final bool isAdmin;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const MenuManageView({
    super.key,
    required this.api,
    required this.menuItems,
    required this.isAdmin,
    required this.onRefresh,
    required this.onSnack,
  });

  @override
  State<MenuManageView> createState() => _MenuManageViewState();
}

class _MenuManageViewState extends State<MenuManageView> {
  String _search = '';
  String _selectedCat = 'Tất cả';

  Future<void> _toggleAvailable(Map<String, dynamic> item) async {
    final next = !(item['isAvailable'] == true);
    try {
      await widget.api.patch('/menu/${item['id']}', {'isAvailable': next});
      widget.onSnack(next ? 'Đã mở bán lại ${item['name']}' : 'Đã báo hết món ${item['name']}');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _toggleHighValue(Map<String, dynamic> item) async {
    final next = !(item['requireConfirm'] == true);
    try {
      await widget.api.patch('/menu/${item['id']}', {'requireConfirm': next});
      widget.onSnack(next ? 'Đã bật Lọc ngầm cho ${item['name']}' : 'Đã tắt Lọc ngầm');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _deleteItem(Map<String, dynamic> item) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Xóa món khỏi thực đơn?'),
        content: Text('Bạn có chắc muốn xóa "${item['name']}"? Hành động này chỉ dành cho Admin.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: FoodBeerColors.rose),
            child: const Text('Xóa món'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await widget.api.delete('/menu/${item['id']}');
      widget.onSnack('Đã xóa món ${item['name']}');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _openForm([Map<String, dynamic>? initialItem]) async {
    final categories = widget.menuItems
        .map((m) => (m['category'] ?? '').toString())
        .where((c) => c.isNotEmpty)
        .toSet()
        .toList();

    final saved = await showMenuItemFormSheet(
      context: context,
      api: widget.api,
      showCogs: widget.isAdmin,
      existingCategories: categories,
      initialItem: initialItem,
    );
    if (saved == true) {
      widget.onSnack(initialItem != null ? 'Đã cập nhật món ăn!' : 'Đã thêm món mới vào thực đơn!');
      await widget.onRefresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final cats = <String>[
      'Tất cả',
      ...widget.menuItems.map((m) => (m['category'] ?? '').toString()).where((c) => c.isNotEmpty).toSet(),
    ];

    final filtered = widget.menuItems.where((m) {
      final name = (m['name'] ?? '').toString().toLowerCase();
      final cat = (m['category'] ?? '').toString();
      final okSearch = _search.trim().isEmpty || name.contains(_search.trim().toLowerCase());
      final okCat = _selectedCat == 'Tất cả' || cat == _selectedCat;
      return okSearch && okCat;
    }).toList();

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 28),
        children: [
          // Header + nút thêm món
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Thực đơn (${filtered.length}/${widget.menuItems.length} món)',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    Text(
                      widget.isAdmin
                          ? 'Quyền Admin: Đầy đủ giá bán, COGS & xóa món'
                          : 'Quyền Quản lý: Thêm/sửa món & báo hết (ẩn COGS)',
                      style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                    ),
                  ],
                ),
              ),
              FilledButton.icon(
                onPressed: () => _openForm(),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Thêm món'),
                style: FilledButton.styleFrom(
                  backgroundColor: FoodBeerColors.terracotta,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
              ),
            ],
          ),

          const SizedBox(height: 12),

          // Ô tìm kiếm
          TextField(
            onChanged: (v) => setState(() => _search = v),
            decoration: const InputDecoration(
              hintText: 'Tìm tên món ăn, bia, đồ uống...',
              prefixIcon: Icon(Icons.search_rounded, color: FoodBeerColors.subtle),
              contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            ),
          ),

          const SizedBox(height: 10),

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
                  side: BorderSide(color: active ? FoodBeerColors.espresso : FoodBeerColors.border),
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

          const SizedBox(height: 14),

          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Center(
                child: Text(
                  'Không tìm thấy món phù hợp.',
                  style: TextStyle(color: FoodBeerColors.muted, fontSize: 14),
                ),
              ),
            )
          else
            ...filtered.map((raw) {
              final item = raw as Map<String, dynamic>;
              final available = item['isAvailable'] == true;
              final highVal = item['requireConfirm'] == true;
              final imgUrl = ApiClient.resolveImageUrl(item['imageUrl']?.toString());
              final price = (item['price'] ?? 0) as num;
              final cogs = item['costCogs'] as num?;

              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Column(
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Ảnh món
                        ClipRRect(
                          borderRadius: BorderRadius.circular(14),
                          child: Container(
                            width: 68,
                            height: 68,
                            color: FoodBeerColors.cream,
                            child: imgUrl.isNotEmpty
                                ? Image.network(
                                    imgUrl,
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
                                (item['name'] ?? '').toString(),
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '${item['station'] == 'BAR' ? 'Quầy Bar' : 'Bếp nóng'} • ${item['category']} • /${item['unit'] ?? 'Phần'}',
                                style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                              ),
                              const SizedBox(height: 6),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    formatVnd(price),
                                    style: const TextStyle(
                                      fontSize: 15.5,
                                      fontWeight: FontWeight.w800,
                                      fontFeatures: [FontFeature.tabularFigures()],
                                      color: FoodBeerColors.terracotta,
                                    ),
                                  ),
                                  if (widget.isAdmin && cogs != null)
                                    Text(
                                      'Vốn: ${formatVnd(cogs)}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        fontFeatures: [FontFeature.tabularFigures()],
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    const Divider(height: 1, color: FoodBeerColors.borderSoft),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        // Toggle Đang bán / Hết món
                        Expanded(
                          child: InkWell(
                            onTap: () => _toggleAvailable(item),
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              decoration: BoxDecoration(
                                color: available
                                    ? const Color(0xFFECFDF5)
                                    : const Color(0xFFFFF1F2),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              alignment: Alignment.center,
                              child: Text(
                                available ? 'Đang bán' : 'Đã hết món',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: available ? FoodBeerColors.emerald : FoodBeerColors.rose,
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        // Toggle Lọc ngầm
                        Expanded(
                          child: InkWell(
                            onTap: () => _toggleHighValue(item),
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              decoration: BoxDecoration(
                                color: highVal ? FoodBeerColors.terracottaSoft : FoodBeerColors.cream,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              alignment: Alignment.center,
                              child: Text(
                                highVal ? 'Lọc ngầm: BẬT' : 'Lọc ngầm: Tắt',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: highVal ? FoodBeerColors.terracotta : FoodBeerColors.muted,
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        IconButton(
                          onPressed: () => _openForm(item),
                          tooltip: 'Sửa món',
                          icon: const Icon(Icons.edit_outlined, size: 20, color: FoodBeerColors.espresso),
                        ),
                        if (widget.isAdmin)
                          IconButton(
                            onPressed: () => _deleteItem(item),
                            tooltip: 'Xóa món (Admin)',
                            icon: const Icon(Icons.delete_outline, size: 20, color: FoodBeerColors.rose),
                          ),
                      ],
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }
}

/// Bottom sheet Thêm / Sửa món ăn (đồng bộ định dạng số căn phải + ẩn COGS với Manager).
Future<bool?> showMenuItemFormSheet({
  required BuildContext context,
  required ApiClient api,
  required bool showCogs,
  required List<String> existingCategories,
  Map<String, dynamic>? initialItem,
}) {
  final isEdit = initialItem != null;
  final nameCtrl = TextEditingController(text: (initialItem?['name'] ?? '').toString());
  final catCtrl = TextEditingController(
    text: (initialItem?['category'] ??
            (existingCategories.isNotEmpty ? existingCategories.first : 'Món Nướng & Xào'))
        .toString(),
  );
  final unitCtrl = TextEditingController(text: (initialItem?['unit'] ?? 'Phần').toString());
  final priceCtrl = TextEditingController(
    text: initialItem?['price'] != null ? formatNumber(initialItem!['price'] as num) : '',
  );
  final cogsCtrl = TextEditingController(
    text: initialItem?['costCogs'] != null ? formatNumber(initialItem!['costCogs'] as num) : '',
  );
  final descCtrl = TextEditingController(text: (initialItem?['description'] ?? '').toString());
  String station = (initialItem?['station'] ?? 'KITCHEN').toString();
  bool requireConfirm = initialItem?['requireConfirm'] == true;
  bool isAvailable = initialItem == null ? true : initialItem['isAvailable'] == true;

  final cats = <String>{
    'Bia & Đồ uống',
    'Món Nướng & Xào',
    'Lẩu & Hải Sản',
    'Mồi nhẹ & Khai vị',
    ...existingCategories,
  }.toList();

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
            final cat = catCtrl.text.trim();
            final price = parseFormattedNumber(priceCtrl.text);
            final cogs = parseFormattedNumber(cogsCtrl.text);
            if (name.isEmpty || cat.isEmpty || price <= 0) {
              setSheetState(() => error = 'Vui lòng nhập Tên món, Danh mục và Giá bán > 0.');
              return;
            }
            setSheetState(() {
              saving = true;
              error = null;
            });
            try {
              final payload = <String, dynamic>{
                'name': name,
                'category': cat,
                'unit': unitCtrl.text.trim().isEmpty ? 'Phần' : unitCtrl.text.trim(),
                'station': station,
                'price': price,
                'description': descCtrl.text.trim(),
                'requireConfirm': requireConfirm,
                'isAvailable': isAvailable,
                if (showCogs) 'costCogs': cogs,
              };
              if (isEdit) {
                await api.patch('/menu/${initialItem['id']}', payload);
              } else {
                await api.post('/menu', payload);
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
                      Text(
                        isEdit ? 'Sửa món ăn / đồ uống' : 'Thêm món mới',
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                    ],
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 6),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF1F2),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(error!, style: const TextStyle(color: FoodBeerColors.rose, fontSize: 13)),
                    ),
                  ],
                  const SizedBox(height: 10),
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Tên món ăn / đồ uống *',
                      hintText: 'VD: Sườn Nướng Tảng BBQ',
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: TextField(
                          controller: catCtrl,
                          decoration: const InputDecoration(labelText: 'Danh mục *'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: unitCtrl,
                          decoration: const InputDecoration(labelText: 'Đơn vị'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: cats.map((c) {
                      final active = catCtrl.text.trim() == c;
                      return ChoiceChip(
                        label: Text(c),
                        selected: active,
                        selectedColor: FoodBeerColors.terracottaSoft,
                        labelStyle: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: active ? FoodBeerColors.terracotta : FoodBeerColors.muted,
                        ),
                        onSelected: (_) => setSheetState(() => catCtrl.text = c),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: ChoiceChip(
                          label: const Center(child: Text('🔥 Bếp nóng')),
                          selected: station == 'KITCHEN',
                          selectedColor: FoodBeerColors.espresso,
                          labelStyle: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: station == 'KITCHEN' ? Colors.white : FoodBeerColors.espresso,
                          ),
                          onSelected: (_) => setSheetState(() => station = 'KITCHEN'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: ChoiceChip(
                          label: const Center(child: Text('🍺 Quầy Bar')),
                          selected: station == 'BAR',
                          selectedColor: FoodBeerColors.espresso,
                          labelStyle: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: station == 'BAR' ? Colors.white : FoodBeerColors.espresso,
                          ),
                          onSelected: (_) => setSheetState(() => station = 'BAR'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: priceCtrl,
                          keyboardType: TextInputType.number,
                          inputFormatters: [ThousandsInputFormatter()],
                          textAlign: TextAlign.right,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            color: FoodBeerColors.terracotta,
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                          decoration: const InputDecoration(
                            labelText: 'Giá bán *',
                            suffixText: 'VNĐ',
                          ),
                        ),
                      ),
                      if (showCogs) ...[
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: cogsCtrl,
                            keyboardType: TextInputType.number,
                            inputFormatters: [ThousandsInputFormatter()],
                            textAlign: TextAlign.right,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                            decoration: const InputDecoration(
                              labelText: 'Giá vốn (COGS)',
                              suffixText: 'VNĐ',
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: descCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'Mô tả ngắn cho khách'),
                  ),
                  const SizedBox(height: 8),
                  CheckboxListTile(
                    value: requireConfirm,
                    contentPadding: EdgeInsets.zero,
                    activeColor: FoodBeerColors.terracotta,
                    title: const Text(
                      'Bật Lọc ngầm (NV xác nhận 1 chạm)',
                      style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                    ),
                    onChanged: (v) => setSheetState(() => requireConfirm = v ?? false),
                  ),
                  CheckboxListTile(
                    value: isAvailable,
                    contentPadding: EdgeInsets.zero,
                    activeColor: FoodBeerColors.emerald,
                    title: const Text(
                      'Mở bán ngay',
                      style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                    ),
                    onChanged: (v) => setSheetState(() => isAvailable = v ?? true),
                  ),
                  const SizedBox(height: 12),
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
                        saving ? 'Đang lưu...' : (isEdit ? 'Lưu thay đổi món' : 'Thêm vào thực đơn'),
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
