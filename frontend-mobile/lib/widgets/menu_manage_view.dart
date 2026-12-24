import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../core/api_client.dart';
import 'menu_image_lightbox.dart';

/// Giao diện Quản lý & Tra cứu Thực đơn thống nhất cho cả 3 vai trò:
/// - Admin (`isAdmin: true, readOnly: false`): Đầy đủ giá bán, giá vốn COGS, biên lãi & xóa món
/// - Manager (`isAdmin: false, readOnly: false`): Thêm/sửa món, bật/tắt bán, lọc ngầm (ẩn COGS & xóa món)
/// - Staff (`isAdmin: false, readOnly: true`): Tra cứu giá bán, ảnh phóng to & trạng thái phục vụ (chỉ xem)
class MenuManageView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> menuItems;
  final bool isAdmin;
  final bool readOnly;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const MenuManageView({
    super.key,
    required this.api,
    required this.menuItems,
    required this.isAdmin,
    this.readOnly = false,
    required this.onRefresh,
    required this.onSnack,
  });

  @override
  State<MenuManageView> createState() => _MenuManageViewState();
}

class _MenuManageViewState extends State<MenuManageView> {
  static const int _pageSize = 10;

  final TextEditingController _searchCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();
  String _search = '';
  String _selectedCat = 'ALL';
  String _statusFilter = 'ALL'; // ALL | AVAILABLE | SOLD_OUT
  int _currentPage = 1;
  String? _busyId;

  @override
  void dispose() {
    _searchCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _goToPage(int page, int totalPages) {
    final next = page.clamp(1, totalPages);
    if (next == _currentPage) return;
    setState(() => _currentPage = next);
    if (_scrollCtrl.hasClients) {
      _scrollCtrl.animateTo(
        0,
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOutCubic,
      );
    }
  }

  Future<void> _toggleAvailable(Map<String, dynamic> item) async {
    if (widget.readOnly || _busyId != null) return;
    final id = (item['id'] ?? '').toString();
    final next = !(item['isAvailable'] == true);
    setState(() => _busyId = id);
    try {
      await widget.api.patch('/menu/$id', {'isAvailable': next});
      widget.onSnack(
        next ? 'Đã mở bán lại ${item['name']}' : 'Đã báo tạm hết ${item['name']}',
      );
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _toggleHighValue(Map<String, dynamic> item) async {
    if (widget.readOnly || _busyId != null) return;
    final id = (item['id'] ?? '').toString();
    final next = !(item['requireConfirm'] == true);
    setState(() => _busyId = id);
    try {
      await widget.api.patch('/menu/$id', {'requireConfirm': next});
      widget.onSnack(
        next ? 'Đã bật Lọc ngầm cho ${item['name']}' : 'Đã tắt Lọc ngầm',
      );
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _deleteItem(Map<String, dynamic> item) async {
    if (widget.readOnly || !widget.isAdmin) return;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        title: const Text(
          'Xóa món khỏi thực đơn?',
          style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
        ),
        content: Text(
          'Bạn có chắc muốn xóa "${item['name']}"? Thao tác này không thể hoàn tác.',
          style: const TextStyle(fontSize: 14, color: FoodBeerColors.muted),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(
              backgroundColor: FoodBeerColors.rose,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(9),
              ),
            ),
            child: const Text('Xóa món'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    final id = (item['id'] ?? '').toString();
    setState(() => _busyId = id);
    try {
      await widget.api.delete('/menu/$id');
      widget.onSnack('Đã xóa món ${item['name']}');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _openForm([Map<String, dynamic>? initialItem]) async {
    if (widget.readOnly) return;
    final categories = widget.menuItems
        .map((m) => (m['category'] ?? '').toString().trim())
        .where((c) => c.isNotEmpty)
        .toSet()
        .toList()
      ..sort();

    final saved = await showMenuItemFormSheet(
      context: context,
      api: widget.api,
      showCogs: widget.isAdmin,
      existingCategories: categories,
      initialItem: initialItem,
    );
    if (saved == true) {
      widget.onSnack(
        initialItem != null
            ? 'Đã cập nhật món ăn!'
            : 'Đã thêm món mới vào thực đơn!',
      );
      await widget.onRefresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final canEdit = !widget.readOnly;
    final showCogs = widget.isAdmin && canEdit;

    final totalCount = widget.menuItems.length;
    final availableCount =
        widget.menuItems.where((m) => m['isAvailable'] == true).length;
    final soldOutCount = totalCount - availableCount;

    // Biên lãi trung bình (Admin)
    double avgMargin = 0;
    if (showCogs && totalCount > 0) {
      double sumMargin = 0;
      int counted = 0;
      for (final raw in widget.menuItems) {
        final p = (raw['price'] ?? 0) as num;
        final c = (raw['costCogs'] ?? 0) as num;
        if (p > 0) {
          sumMargin += ((p - c) / p) * 100;
          counted++;
        }
      }
      if (counted > 0) avgMargin = sumMargin / counted;
    }

    // Đếm món theo danh mục
    final catCounts = <String, int>{};
    for (final raw in widget.menuItems) {
      final c = (raw['category'] ?? '').toString().trim();
      if (c.isNotEmpty) {
        catCounts[c] = (catCounts[c] ?? 0) + 1;
      }
    }
    final sortedCats = catCounts.keys.toList()..sort();

    final q = _search.trim().toLowerCase();
    final filtered = widget.menuItems.where((raw) {
      final avail = raw['isAvailable'] == true;
      if (_statusFilter == 'AVAILABLE' && !avail) return false;
      if (_statusFilter == 'SOLD_OUT' && avail) return false;
      final cat = (raw['category'] ?? '').toString().trim();
      if (_selectedCat != 'ALL' && cat != _selectedCat) return false;
      if (q.isNotEmpty) {
        final name = (raw['name'] ?? '').toString().toLowerCase();
        final desc = (raw['description'] ?? '').toString().toLowerCase();
        if (!name.contains(q) &&
            !cat.toLowerCase().contains(q) &&
            !desc.contains(q)) {
          return false;
        }
      }
      return true;
    }).toList();

    final totalPages = filtered.isEmpty
        ? 1
        : ((filtered.length + _pageSize - 1) ~/ _pageSize);
    final safePage = _currentPage.clamp(1, totalPages);
    final startIdx = filtered.isEmpty ? 0 : (safePage - 1) * _pageSize;
    final endIdx = (startIdx + _pageSize).clamp(0, filtered.length);
    final pagedItems = filtered.isEmpty
        ? const <dynamic>[]
        : filtered.sublist(startIdx, endIdx);

    final statusIndex = _statusFilter == 'ALL'
        ? 0
        : _statusFilter == 'AVAILABLE'
            ? 1
            : 2;

    return RefreshIndicator(
      color: FoodBeerColors.terracotta,
      onRefresh: widget.onRefresh,
      child: ListView(
        controller: _scrollCtrl,
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
        children: [
          // 1. KPI Summary Strip
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Row(
              children: [
                _KpiCell(
                  label: 'Tổng món',
                  value: '$totalCount',
                  valueColor: FoodBeerColors.espresso,
                ),
                _KpiDivider(),
                _KpiCell(
                  label: 'Đang bán',
                  value: '$availableCount',
                  valueColor: FoodBeerColors.emerald,
                ),
                _KpiDivider(),
                _KpiCell(
                  label: 'Tạm hết',
                  value: '$soldOutCount',
                  valueColor: soldOutCount > 0
                      ? FoodBeerColors.rose
                      : FoodBeerColors.muted,
                ),
                if (showCogs) ...[
                  _KpiDivider(),
                  _KpiCell(
                    label: 'Biên TB',
                    value: '${avgMargin.toStringAsFixed(0)}%',
                    valueColor: FoodBeerColors.terracotta,
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 10),

          // 2. Filter & Action Control Panel
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Search + Add Button
                Row(
                  children: [
                    Expanded(
                      child: SizedBox(
                        height: 42,
                        child: TextField(
                          controller: _searchCtrl,
                          onChanged: (v) => setState(() {
                            _search = v;
                            _currentPage = 1;
                          }),
                          style: const TextStyle(
                            fontSize: 13.5,
                            color: FoodBeerColors.espresso,
                          ),
                          decoration: InputDecoration(
                            hintText: 'Tìm tên món, bia, mô tả...',
                            hintStyle: const TextStyle(
                              fontSize: 13,
                              color: FoodBeerColors.subtle,
                            ),
                            filled: true,
                            fillColor: const Color(0xFFFAF8F5),
                            prefixIcon: const Icon(
                              Icons.search_rounded,
                              size: 19,
                              color: FoodBeerColors.subtle,
                            ),
                            suffixIcon: _search.isNotEmpty
                                ? IconButton(
                                    onPressed: () {
                                      _searchCtrl.clear();
                                      setState(() {
                                        _search = '';
                                        _currentPage = 1;
                                      });
                                    },
                                    icon: const Icon(
                                      Icons.close_rounded,
                                      size: 17,
                                      color: FoodBeerColors.muted,
                                    ),
                                  )
                                : null,
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 0,
                            ),
                            enabledBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(10),
                              borderSide: const BorderSide(
                                color: FoodBeerColors.border,
                              ),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(10),
                              borderSide: const BorderSide(
                                color: FoodBeerColors.espresso,
                                width: 1.2,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (canEdit) ...[
                      const SizedBox(width: 8),
                      SizedBox(
                        height: 42,
                        child: FilledButton.icon(
                          onPressed: () => _openForm(),
                          icon: const Icon(Icons.add_rounded, size: 18),
                          label: const Text(
                            'Thêm món',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.espresso,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 13),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(10),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),

                const SizedBox(height: 10),

                // Sliding Status Segmented Control (60fps AnimatedPositioned)
                _SlidingStatusBar(
                  selectedIndex: statusIndex,
                  labels: [
                    'Tất cả ($totalCount)',
                    'Đang bán ($availableCount)',
                    'Tạm hết ($soldOutCount)',
                  ],
                  onSelect: (idx) {
                    setState(() {
                      _statusFilter = idx == 0
                          ? 'ALL'
                          : idx == 1
                              ? 'AVAILABLE'
                              : 'SOLD_OUT';
                      _currentPage = 1;
                    });
                  },
                ),

                const SizedBox(height: 10),

                // 1-Row Horizontal Category Rail (never wraps)
                SizedBox(
                  height: 34,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    physics: const BouncingScrollPhysics(),
                    itemCount: sortedCats.length + 1,
                    separatorBuilder: (_, __) => const SizedBox(width: 6),
                    itemBuilder: (_, idx) {
                      final isAll = idx == 0;
                      final key = isAll ? 'ALL' : sortedCats[idx - 1];
                      final label = isAll ? 'Tất cả' : key;
                      final count = isAll ? totalCount : (catCounts[key] ?? 0);
                      final active = _selectedCat == key;
                      return GestureDetector(
                        onTap: () => setState(() {
                          _selectedCat = key;
                          _currentPage = 1;
                        }),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 200),
                          curve: Curves.easeOutCubic,
                          padding: const EdgeInsets.symmetric(horizontal: 11),
                          decoration: BoxDecoration(
                            color: active
                                ? FoodBeerColors.espresso
                                : const Color(0xFFFAF8F5),
                            borderRadius: BorderRadius.circular(9),
                            border: Border.all(
                              color: active
                                  ? FoodBeerColors.espresso
                                  : FoodBeerColors.border,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                label,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                  color: active
                                      ? Colors.white
                                      : FoodBeerColors.espresso,
                                ),
                              ),
                              const SizedBox(width: 5),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 5,
                                  vertical: 1,
                                ),
                                decoration: BoxDecoration(
                                  color: active
                                      ? Colors.white.withValues(alpha: 0.18)
                                      : Colors.white,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  '$count',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures(),
                                    ],
                                    color: active
                                        ? Colors.white
                                        : FoodBeerColors.muted,
                                  ),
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
          ),

          const SizedBox(height: 12),

          // Section caption
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 2),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  filtered.isEmpty
                      ? '0 / $totalCount món'
                      : 'Hiển thị ${startIdx + 1}–$endIdx / ${filtered.length} món',
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    fontFeatures: [FontFeature.tabularFigures()],
                    color: FoodBeerColors.muted,
                  ),
                ),
                if (widget.readOnly)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF3EFEA),
                      borderRadius: BorderRadius.circular(7),
                    ),
                    child: const Text(
                      'Chế độ chỉ xem',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: FoodBeerColors.muted,
                      ),
                    ),
                  ),
              ],
            ),
          ),

          const SizedBox(height: 8),

          // 3. Dish List
          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 36),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: Column(
                children: [
                  Icon(
                    Icons.restaurant_menu_rounded,
                    size: 34,
                    color: FoodBeerColors.subtle.withValues(alpha: 0.7),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Không tìm thấy món phù hợp',
                    style: TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w600,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Thử đổi từ khóa tìm kiếm hoặc chọn lại bộ lọc.',
                    style: TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
                  ),
                  if (_search.isNotEmpty ||
                      _selectedCat != 'ALL' ||
                      _statusFilter != 'ALL') ...[
                    const SizedBox(height: 12),
                    TextButton(
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() {
                          _search = '';
                          _selectedCat = 'ALL';
                          _statusFilter = 'ALL';
                          _currentPage = 1;
                        });
                      },
                      child: const Text('Xóa bộ lọc'),
                    ),
                  ],
                ],
              ),
            )
          else ...[
            ...pagedItems.map((raw) {
              final item = raw as Map<String, dynamic>;
              final id = (item['id'] ?? '').toString();
              final available = item['isAvailable'] == true;
              final highVal = item['requireConfirm'] == true;
              final imgUrl =
                  ApiClient.resolveImageUrl(item['imageUrl']?.toString());
              final price = (item['price'] ?? 0) as num;
              final cogs = (item['costCogs'] ?? 0) as num;
              final desc = (item['description'] ?? '').toString().trim();
              final marginPct = price > 0 ? ((price - cogs) / price) * 100 : 0.0;
              final isBusy = _busyId == id;

              final Color marginColor = marginPct >= 50
                  ? FoodBeerColors.emerald
                  : marginPct >= 35
                      ? FoodBeerColors.amber
                      : FoodBeerColors.rose;
              final Color marginBg = marginPct >= 50
                  ? const Color(0xFFECFDF5)
                  : marginPct >= 35
                      ? const Color(0xFFFFFBEB)
                      : const Color(0xFFFFF1F2);

              return AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: available ? Colors.white : const Color(0xFFFCFBF9),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: available
                        ? FoodBeerColors.border
                        : FoodBeerColors.borderSoft,
                  ),
                ),
                child: Column(
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Ảnh món (bấm xem lightbox phóng to)
                        GestureDetector(
                          onTap: () => showMenuImagePreview(context, item),
                          child: Opacity(
                            opacity: available ? 1.0 : 0.62,
                            child: Stack(
                              children: [
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: Container(
                                    width: 64,
                                    height: 64,
                                    color: FoodBeerColors.cream,
                                    child: imgUrl.isNotEmpty
                                        ? Image.network(
                                            imgUrl,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, __, ___) =>
                                                const Icon(
                                              Icons.restaurant_menu_rounded,
                                              color: FoodBeerColors.subtle,
                                              size: 24,
                                            ),
                                          )
                                        : const Icon(
                                            Icons.restaurant_menu_rounded,
                                            color: FoodBeerColors.subtle,
                                            size: 24,
                                          ),
                                  ),
                                ),
                                Positioned(
                                  right: 4,
                                  bottom: 4,
                                  child: Container(
                                    padding: const EdgeInsets.all(3),
                                    decoration: BoxDecoration(
                                      color:
                                          Colors.black.withValues(alpha: 0.52),
                                      borderRadius: BorderRadius.circular(5),
                                    ),
                                    child: const Icon(
                                      Icons.zoom_in_rounded,
                                      size: 12,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(
                                    child: Text(
                                      (item['name'] ?? '').toString(),
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 14.5,
                                        fontWeight: FontWeight.w700,
                                        height: 1.25,
                                        color: available
                                            ? FoodBeerColors.espresso
                                            : FoodBeerColors.muted,
                                      ),
                                    ),
                                  ),
                                  if (widget.readOnly) ...[
                                    const SizedBox(width: 8),
                                    _StatusDotPill(available: available),
                                  ],
                                ],
                              ),
                              const SizedBox(height: 3),
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      '${item['category'] ?? 'Khác'}  •  /${item['unit'] ?? 'Phần'}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                  ),
                                  if (widget.readOnly && highVal) ...[
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 6,
                                        vertical: 1.5,
                                      ),
                                      decoration: BoxDecoration(
                                        color: FoodBeerColors.terracottaSoft,
                                        borderRadius: BorderRadius.circular(5),
                                      ),
                                      child: const Text(
                                        'Lọc ngầm',
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w600,
                                          color: FoodBeerColors.terracotta,
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              if (desc.isNotEmpty) ...[
                                const SizedBox(height: 3),
                                Text(
                                  desc,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    color: FoodBeerColors.subtle,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 6),
                              Wrap(
                                spacing: 8,
                                runSpacing: 4,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Text(
                                    formatVnd(price),
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      fontFeatures: [
                                        FontFeature.tabularFigures(),
                                      ],
                                      color: FoodBeerColors.terracotta,
                                    ),
                                  ),
                                  if (showCogs) ...[
                                    Text(
                                      'Vốn ${formatVnd(cogs)}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        fontFeatures: [
                                          FontFeature.tabularFigures(),
                                        ],
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 6,
                                        vertical: 2,
                                      ),
                                      decoration: BoxDecoration(
                                        color: marginBg,
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: Text(
                                        'Biên ${marginPct.toStringAsFixed(0)}%',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          fontFeatures: const [
                                            FontFeature.tabularFigures(),
                                          ],
                                          color: marginColor,
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    if (canEdit) ...[
                      const SizedBox(height: 10),
                      const Divider(height: 1, color: FoodBeerColors.borderSoft),
                      const SizedBox(height: 9),
                      Row(
                        children: [
                          // Smooth iOS-style Availability Toggle
                          Expanded(
                            child: GestureDetector(
                              onTap:
                                  isBusy ? null : () => _toggleAvailable(item),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 220),
                                curve: Curves.easeOutCubic,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 7,
                                ),
                                decoration: BoxDecoration(
                                  color: available
                                      ? const Color(0xFFECFDF5)
                                      : const Color(0xFFFFF1F2),
                                  borderRadius: BorderRadius.circular(9),
                                  border: Border.all(
                                    color: available
                                        ? const Color(0xFFA7F3D0)
                                        : const Color(0xFFFECDD3),
                                  ),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    _MiniSwitch(
                                      value: available,
                                      activeColor: FoodBeerColors.emerald,
                                    ),
                                    const SizedBox(width: 7),
                                    Flexible(
                                      child: Text(
                                        available ? 'Đang bán' : 'Tạm hết',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w600,
                                          color: available
                                              ? FoodBeerColors.emerald
                                              : FoodBeerColors.rose,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 7),
                          // Toggle Lọc ngầm
                          Expanded(
                            child: GestureDetector(
                              onTap:
                                  isBusy ? null : () => _toggleHighValue(item),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 220),
                                curve: Curves.easeOutCubic,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 8,
                                ),
                                decoration: BoxDecoration(
                                  color: highVal
                                      ? FoodBeerColors.terracottaSoft
                                      : const Color(0xFFFAF8F5),
                                  borderRadius: BorderRadius.circular(9),
                                  border: Border.all(
                                    color: highVal
                                        ? FoodBeerColors.terracotta
                                            .withValues(alpha: 0.4)
                                        : FoodBeerColors.border,
                                  ),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(
                                      highVal
                                          ? Icons.verified_user_rounded
                                          : Icons.shield_outlined,
                                      size: 14,
                                      color: highVal
                                          ? FoodBeerColors.terracotta
                                          : FoodBeerColors.muted,
                                    ),
                                    const SizedBox(width: 5),
                                    Flexible(
                                      child: Text(
                                        highVal ? 'Lọc: Bật' : 'Lọc: Tắt',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w600,
                                          color: highVal
                                              ? FoodBeerColors.terracotta
                                              : FoodBeerColors.muted,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 7),
                          // Nút Sửa
                          _ActionIconButton(
                            icon: Icons.edit_outlined,
                            color: FoodBeerColors.espresso,
                            tooltip: 'Sửa món',
                            onTap: isBusy ? null : () => _openForm(item),
                          ),
                          if (widget.isAdmin) ...[
                            const SizedBox(width: 6),
                            _ActionIconButton(
                              icon: Icons.delete_outline_rounded,
                              color: FoodBeerColors.rose,
                              bgColor: const Color(0xFFFFF1F2),
                              borderColor: const Color(0xFFFECDD3),
                              tooltip: 'Xóa món (Admin)',
                              onTap: isBusy ? null : () => _deleteItem(item),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ],
                ),
              );
            }),
            if (totalPages > 1)
              Container(
                margin: const EdgeInsets.only(top: 4),
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Trang $safePage / $totalPages',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        fontFeatures: [FontFeature.tabularFigures()],
                        color: FoodBeerColors.muted,
                      ),
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _PageNavBtn(
                          icon: Icons.chevron_left_rounded,
                          enabled: safePage > 1,
                          onTap: () => _goToPage(safePage - 1, totalPages),
                        ),
                        const SizedBox(width: 6),
                        for (int p = 1; p <= totalPages; p++)
                          if (totalPages <= 5 ||
                              p == 1 ||
                              p == totalPages ||
                              (p - safePage).abs() <= 1) ...[
                            GestureDetector(
                              onTap: () => _goToPage(p, totalPages),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 180),
                                margin:
                                    const EdgeInsets.symmetric(horizontal: 2),
                                width: 32,
                                height: 32,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: p == safePage
                                      ? FoodBeerColors.espresso
                                      : const Color(0xFFFAF8F5),
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: p == safePage
                                        ? FoodBeerColors.espresso
                                        : FoodBeerColors.border,
                                  ),
                                ),
                                child: Text(
                                  '$p',
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w700,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures(),
                                    ],
                                    color: p == safePage
                                        ? Colors.white
                                        : FoodBeerColors.espresso,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        const SizedBox(width: 6),
                        _PageNavBtn(
                          icon: Icons.chevron_right_rounded,
                          enabled: safePage < totalPages,
                          onTap: () => _goToPage(safePage + 1, totalPages),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _PageNavBtn extends StatelessWidget {
  final IconData icon;
  final bool enabled;
  final VoidCallback onTap;

  const _PageNavBtn({
    required this.icon,
    required this.enabled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: enabled ? onTap : null,
      child: Opacity(
        opacity: enabled ? 1.0 : 0.35,
        child: Container(
          width: 32,
          height: 32,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: const Color(0xFFFAF8F5),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: FoodBeerColors.border),
          ),
          child: Icon(icon, size: 18, color: FoodBeerColors.espresso),
        ),
      ),
    );
  }
}

class _KpiCell extends StatelessWidget {
  final String label;
  final String value;
  final Color valueColor;

  const _KpiCell({
    required this.label,
    required this.value,
    required this.valueColor,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 16.5,
              fontWeight: FontWeight.w700,
              fontFeatures: const [FontFeature.tabularFigures()],
              color: valueColor,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: FoodBeerColors.muted,
            ),
          ),
        ],
      ),
    );
  }
}

class _KpiDivider extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 28,
      color: FoodBeerColors.borderSoft,
    );
  }
}

class _StatusDotPill extends StatelessWidget {
  final bool available;
  const _StatusDotPill({required this.available});

  @override
  Widget build(BuildContext context) {
    final fg = available ? FoodBeerColors.emerald : FoodBeerColors.rose;
    final bg = available ? const Color(0xFFECFDF5) : const Color(0xFFFFF1F2);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: fg, shape: BoxShape.circle),
          ),
          const SizedBox(width: 5),
          Text(
            available ? 'Đang bán' : 'Tạm hết',
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: fg,
            ),
          ),
        ],
      ),
    );
  }
}

class _MiniSwitch extends StatelessWidget {
  final bool value;
  final Color activeColor;
  const _MiniSwitch({required this.value, required this.activeColor});

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      curve: Curves.easeOutCubic,
      width: 28,
      height: 16,
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: value ? activeColor : const Color(0xFFD6CFC7),
        borderRadius: BorderRadius.circular(99),
      ),
      child: AnimatedAlign(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOutCubic,
        alignment: value ? Alignment.centerRight : Alignment.centerLeft,
        child: Container(
          width: 12,
          height: 12,
          decoration: const BoxDecoration(
            color: Colors.white,
            shape: BoxShape.circle,
          ),
        ),
      ),
    );
  }
}

class _ActionIconButton extends StatelessWidget {
  final IconData icon;
  final Color color;
  final Color? bgColor;
  final Color? borderColor;
  final String tooltip;
  final VoidCallback? onTap;

  const _ActionIconButton({
    required this.icon,
    required this.color,
    this.bgColor,
    this.borderColor,
    required this.tooltip,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(9),
        child: Container(
          width: 36,
          height: 35,
          decoration: BoxDecoration(
            color: bgColor ?? const Color(0xFFFAF8F5),
            borderRadius: BorderRadius.circular(9),
            border: Border.all(color: borderColor ?? FoodBeerColors.border),
          ),
          alignment: Alignment.center,
          child: Icon(icon, size: 17, color: color),
        ),
      ),
    );
  }
}

class _SlidingStatusBar extends StatelessWidget {
  final int selectedIndex;
  final List<String> labels;
  final ValueChanged<int> onSelect;

  const _SlidingStatusBar({
    required this.selectedIndex,
    required this.labels,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 36,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: const Color(0xFFF3EFEA),
        borderRadius: BorderRadius.circular(10),
      ),
      child: LayoutBuilder(
        builder: (_, constraints) {
          final segWidth = constraints.maxWidth / labels.length;
          return Stack(
            children: [
              AnimatedPositioned(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                left: selectedIndex * segWidth,
                top: 0,
                bottom: 0,
                width: segWidth,
                child: Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.06),
                        blurRadius: 4,
                        offset: const Offset(0, 1),
                      ),
                    ],
                  ),
                ),
              ),
              Row(
                children: [
                  for (int i = 0; i < labels.length; i++)
                    Expanded(
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => onSelect(i),
                        child: Center(
                          child: Text(
                            labels[i],
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: selectedIndex == i
                                  ? FontWeight.w700
                                  : FontWeight.w600,
                              color: selectedIndex == i
                                  ? FoodBeerColors.espresso
                                  : FoodBeerColors.muted,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          );
        },
      ),
    );
  }
}

/// Bottom sheet Thêm / Sửa món ăn hiện đại:
/// - Upload ảnh trực tiếp từ Thư viện ảnh hoặc Camera (`/uploads/image`)
/// - Chọn nhanh Danh mục & Đơn vị tính 1 chạm
/// - Tính trực tiếp Lợi nhuận & Biên lãi (%) cho Admin
Future<bool?> showMenuItemFormSheet({
  required BuildContext context,
  required ApiClient api,
  required bool showCogs,
  required List<String> existingCategories,
  Map<String, dynamic>? initialItem,
}) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
    ),
    builder: (_) => _MenuItemFormSheet(
      api: api,
      showCogs: showCogs,
      existingCategories: existingCategories,
      initialItem: initialItem,
    ),
  );
}

class _MenuItemFormSheet extends StatefulWidget {
  final ApiClient api;
  final bool showCogs;
  final List<String> existingCategories;
  final Map<String, dynamic>? initialItem;

  const _MenuItemFormSheet({
    required this.api,
    required this.showCogs,
    required this.existingCategories,
    this.initialItem,
  });

  @override
  State<_MenuItemFormSheet> createState() => _MenuItemFormSheetState();
}

class _MenuItemFormSheetState extends State<_MenuItemFormSheet> {
  static const List<String> _quickUnits = [
    'Đĩa',
    'Phần',
    'Ly',
    'Lon',
    'Chai',
    'Nồi',
    'Mẹt',
    'Tháp',
  ];

  late final TextEditingController _nameCtrl;
  late final TextEditingController _catCtrl;
  late final TextEditingController _unitCtrl;
  late final TextEditingController _priceCtrl;
  late final TextEditingController _cogsCtrl;
  late final TextEditingController _descCtrl;
  late final TextEditingController _urlCtrl;

  String _imageUrl = '';
  bool _showUrlField = false;
  String? _openDropdown; // null | 'category' | 'unit'
  bool _customCatMode = false;
  bool _customUnitMode = false;
  bool _uploading = false;
  bool _saving = false;
  bool _requireConfirm = false;
  bool _isAvailable = true;
  String? _error;

  bool get _isEdit => widget.initialItem != null;

  @override
  void initState() {
    super.initState();
    final init = widget.initialItem;
    _nameCtrl = TextEditingController(text: (init?['name'] ?? '').toString());
    _catCtrl = TextEditingController(
      text: (init?['category'] ??
              (widget.existingCategories.isNotEmpty
                  ? widget.existingCategories.first
                  : 'Món Nướng & Xào'))
          .toString(),
    );
    _unitCtrl = TextEditingController(text: (init?['unit'] ?? 'Đĩa').toString());
    _priceCtrl = TextEditingController(
      text: init?['price'] != null ? formatNumber(init!['price'] as num) : '',
    );
    _cogsCtrl = TextEditingController(
      text: init?['costCogs'] != null
          ? formatNumber(init!['costCogs'] as num)
          : '',
    );
    _descCtrl =
        TextEditingController(text: (init?['description'] ?? '').toString());
    _imageUrl = (init?['imageUrl'] ?? '').toString();
    _urlCtrl = TextEditingController(text: _imageUrl);
    _requireConfirm = init?['requireConfirm'] == true;
    _isAvailable = init == null ? true : init['isAvailable'] == true;
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _catCtrl.dispose();
    _unitCtrl.dispose();
    _priceCtrl.dispose();
    _cogsCtrl.dispose();
    _descCtrl.dispose();
    _urlCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickImage(ImageSource source) async {
    if (_uploading) return;
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: source,
        imageQuality: 82,
        maxWidth: 1200,
      );
      if (picked == null) return;
      setState(() {
        _uploading = true;
        _error = null;
      });
      final relPath = await widget.api.uploadImageFile(picked.path);
      if (!mounted) return;
      setState(() {
        _imageUrl = relPath;
        _urlCtrl.text = relPath;
        _uploading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _uploading = false;
        _error = 'Lỗi tải ảnh: ${e.toString().replaceFirst('Exception: ', '')}';
      });
    }
  }

  Future<void> _submit() async {
    final name = _nameCtrl.text.trim();
    final cat = _catCtrl.text.trim();
    final price = parseFormattedNumber(_priceCtrl.text);
    final cogs = parseFormattedNumber(_cogsCtrl.text);

    if (name.isEmpty || cat.isEmpty || price <= 0) {
      setState(() {
        _error = 'Vui lòng nhập Tên món, Danh mục và Giá bán hợp lệ (> 0).';
      });
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });

    try {
      final payload = <String, dynamic>{
        'name': name,
        'category': cat,
        'unit': _unitCtrl.text.trim().isEmpty ? 'Phần' : _unitCtrl.text.trim(),
        'station': 'KITCHEN',
        'price': price,
        'description': _descCtrl.text.trim(),
        'imageUrl': _imageUrl.trim(),
        'requireConfirm': _requireConfirm,
        'isAvailable': _isAvailable,
        if (widget.showCogs) 'costCogs': cogs,
      };
      if (_isEdit) {
        await widget.api.patch('/menu/${widget.initialItem!['id']}', payload);
      } else {
        await widget.api.post('/menu', payload);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Widget _buildDropdownTrigger({
    required String value,
    required String placeholder,
    required bool isOpen,
    required VoidCallback onTap,
  }) {
    final hasVal = value.trim().isNotEmpty;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        height: 44,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: const Color(0xFFFAF8F5),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: isOpen ? FoodBeerColors.espresso : FoodBeerColors.border,
            width: isOpen ? 1.2 : 1,
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                hasVal ? value.trim() : placeholder,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: hasVal
                      ? FoodBeerColors.espresso
                      : FoodBeerColors.subtle,
                ),
              ),
            ),
            const SizedBox(width: 4),
            AnimatedRotation(
              turns: isOpen ? 0.5 : 0,
              duration: const Duration(milliseconds: 200),
              curve: Curves.easeOutCubic,
              child: const Icon(
                Icons.keyboard_arrow_down_rounded,
                size: 19,
                color: FoodBeerColors.muted,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDropdownPanel({
    required List<String> options,
    required String selected,
    required ValueChanged<String> onSelect,
    required String addLabel,
    required VoidCallback onAddCustom,
  }) {
    return Container(
      margin: const EdgeInsets.only(top: 6),
      constraints: const BoxConstraints(maxHeight: 220),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: FoodBeerColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.06),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (int i = 0; i < options.length; i++) ...[
                if (i > 0)
                  const Divider(height: 1, color: FoodBeerColors.borderSoft),
                Builder(
                  builder: (_) {
                    final opt = options[i];
                    final active = selected.trim() == opt;
                    return InkWell(
                      onTap: () => onSelect(opt),
                      child: Container(
                        width: double.infinity,
                        color: active
                            ? FoodBeerColors.terracottaSoft
                                .withValues(alpha: 0.55)
                            : Colors.white,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                opt,
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: active
                                      ? FontWeight.w700
                                      : FontWeight.w500,
                                  color: active
                                      ? FoodBeerColors.terracotta
                                      : FoodBeerColors.espresso,
                                ),
                              ),
                            ),
                            if (active)
                              const Icon(
                                Icons.check_rounded,
                                size: 17,
                                color: FoodBeerColors.terracotta,
                              ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ],
              const Divider(height: 1, color: FoodBeerColors.borderSoft),
              InkWell(
                onTap: onAddCustom,
                child: Container(
                  width: double.infinity,
                  color: const Color(0xFFFAF8F5),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.add_rounded,
                        size: 17,
                        color: FoodBeerColors.terracotta,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        addLabel,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: FoodBeerColors.terracotta,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  InputDecoration _fieldDeco(String hint, {String? suffix}) {
    return InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(fontSize: 13.5, color: FoodBeerColors.subtle),
      suffixText: suffix,
      suffixStyle: const TextStyle(
        fontSize: 12.5,
        fontWeight: FontWeight.w600,
        color: FoodBeerColors.muted,
      ),
      filled: true,
      fillColor: const Color(0xFFFAF8F5),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: FoodBeerColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: FoodBeerColors.espresso, width: 1.2),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cats = <String>{
      'Bia & Đồ uống',
      'Món Nướng & Xào',
      'Lẩu & Hải Sản',
      'Mồi nhẹ & Khai vị',
      'Món Đặc Biệt',
      ...widget.existingCategories,
    }.toList();

    final units = <String>{
      ..._quickUnits,
      if (_unitCtrl.text.trim().isNotEmpty) _unitCtrl.text.trim(),
    }.toList();

    final resolvedImg = ApiClient.resolveImageUrl(_imageUrl);
    final priceNum = parseFormattedNumber(_priceCtrl.text);
    final cogsNum = parseFormattedNumber(_cogsCtrl.text);
    final profit = priceNum - cogsNum;
    final marginPct = priceNum > 0 ? (profit / priceNum) * 100 : 0.0;
    final marginGood = marginPct >= 50;
    final marginWarn = marginPct >= 35 && marginPct < 50;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.9,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Drag Handle & Header
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 10, 10, 8),
              child: Column(
                children: [
                  Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: FoodBeerColors.border,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _isEdit ? 'Chỉnh sửa món ăn' : 'Thêm món mới',
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            Text(
                              widget.showCogs
                                  ? 'Thiết lập món, hình ảnh, giá bán & giá vốn COGS'
                                  : 'Thiết lập món, hình ảnh & giá bán hiển thị trên thực đơn',
                              style: const TextStyle(
                                fontSize: 12,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(context),
                        icon: const Icon(
                          Icons.close_rounded,
                          color: FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const Divider(height: 1, color: FoodBeerColors.borderSoft),

            // Scrollable Form Body
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_error != null) ...[
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(10),
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFF1F2),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: const Color(0xFFFECDD3)),
                        ),
                        child: Text(
                          _error!,
                          style: const TextStyle(
                            color: FoodBeerColors.rose,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],

                    // 1. Ảnh món ăn
                    const _FormLabel('Hình ảnh món ăn'),
                    const SizedBox(height: 6),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFAF8F5),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: Row(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: Container(
                              width: 72,
                              height: 72,
                              color: Colors.white,
                              child: _uploading
                                  ? const Center(
                                      child: SizedBox(
                                        width: 22,
                                        height: 22,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2.2,
                                          color: FoodBeerColors.terracotta,
                                        ),
                                      ),
                                    )
                                  : resolvedImg.isNotEmpty
                                      ? Image.network(
                                          resolvedImg,
                                          fit: BoxFit.cover,
                                          errorBuilder: (_, __, ___) =>
                                              const Icon(
                                            Icons.broken_image_outlined,
                                            color: FoodBeerColors.subtle,
                                          ),
                                        )
                                      : const Icon(
                                          Icons.add_photo_alternate_outlined,
                                          size: 26,
                                          color: FoodBeerColors.subtle,
                                        ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: [
                                    _SmallPhotoBtn(
                                      icon: Icons.photo_library_outlined,
                                      label: 'Thư viện',
                                      onTap: _uploading
                                          ? null
                                          : () => _pickImage(ImageSource.gallery),
                                    ),
                                    _SmallPhotoBtn(
                                      icon: Icons.camera_alt_outlined,
                                      label: 'Chụp ảnh',
                                      onTap: _uploading
                                          ? null
                                          : () => _pickImage(ImageSource.camera),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Row(
                                  children: [
                                    GestureDetector(
                                      onTap: () => setState(
                                        () => _showUrlField = !_showUrlField,
                                      ),
                                      child: Text(
                                        _showUrlField
                                            ? 'Ẩn dán link ảnh'
                                            : 'Hoặc dán URL ảnh',
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w600,
                                          color: FoodBeerColors.terracotta,
                                        ),
                                      ),
                                    ),
                                    if (_imageUrl.isNotEmpty) ...[
                                      const SizedBox(width: 12),
                                      GestureDetector(
                                        onTap: () => setState(() {
                                          _imageUrl = '';
                                          _urlCtrl.clear();
                                        }),
                                        child: const Text(
                                          'Xóa ảnh',
                                          style: TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w600,
                                            color: FoodBeerColors.rose,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (_showUrlField) ...[
                      const SizedBox(height: 8),
                      TextField(
                        controller: _urlCtrl,
                        onChanged: (v) => setState(() => _imageUrl = v.trim()),
                        style: const TextStyle(fontSize: 13),
                        decoration: _fieldDeco('https://... hoặc /uploads/...'),
                      ),
                    ],

                    const SizedBox(height: 14),

                    // 2. Tên món
                    const _FormLabel('Tên món ăn / đồ uống *'),
                    const SizedBox(height: 6),
                    TextField(
                      controller: _nameCtrl,
                      textCapitalization: TextCapitalization.sentences,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                      decoration: _fieldDeco('VD: Sườn Nướng Tảng BBQ'),
                    ),

                    const SizedBox(height: 14),

                    // 3. Danh mục & Đơn vị tính (2 dropdown gọn trên 1 hàng)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          flex: 3,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const _FormLabel('Danh mục *'),
                              const SizedBox(height: 6),
                              if (_customCatMode)
                                TextField(
                                  controller: _catCtrl,
                                  autofocus: true,
                                  textCapitalization:
                                      TextCapitalization.sentences,
                                  onChanged: (_) => setState(() {}),
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                  decoration: _fieldDeco('Nhập danh mục...').copyWith(
                                    suffixIcon: IconButton(
                                      tooltip: 'Chọn từ danh sách',
                                      onPressed: () {
                                        setState(() {
                                          _customCatMode = false;
                                          if (_catCtrl.text.trim().isEmpty &&
                                              cats.isNotEmpty) {
                                            _catCtrl.text = cats.first;
                                          }
                                        });
                                      },
                                      icon: const Icon(
                                        Icons.keyboard_arrow_down_rounded,
                                        size: 19,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                  ),
                                )
                              else
                                _buildDropdownTrigger(
                                  value: _catCtrl.text,
                                  placeholder: 'Chọn danh mục',
                                  isOpen: _openDropdown == 'category',
                                  onTap: () {
                                    FocusScope.of(context).unfocus();
                                    setState(() {
                                      _openDropdown =
                                          _openDropdown == 'category'
                                              ? null
                                              : 'category';
                                    });
                                  },
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          flex: 2,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const _FormLabel('Đơn vị'),
                              const SizedBox(height: 6),
                              if (_customUnitMode)
                                TextField(
                                  controller: _unitCtrl,
                                  autofocus: true,
                                  textCapitalization:
                                      TextCapitalization.sentences,
                                  onChanged: (_) => setState(() {}),
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                  decoration: _fieldDeco('Nhập đơn vị...').copyWith(
                                    suffixIcon: IconButton(
                                      tooltip: 'Chọn từ danh sách',
                                      onPressed: () {
                                        setState(() {
                                          _customUnitMode = false;
                                          if (_unitCtrl.text.trim().isEmpty) {
                                            _unitCtrl.text = 'Đĩa';
                                          }
                                        });
                                      },
                                      icon: const Icon(
                                        Icons.keyboard_arrow_down_rounded,
                                        size: 19,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                  ),
                                )
                              else
                                _buildDropdownTrigger(
                                  value: _unitCtrl.text,
                                  placeholder: 'Đĩa',
                                  isOpen: _openDropdown == 'unit',
                                  onTap: () {
                                    FocusScope.of(context).unfocus();
                                    setState(() {
                                      _openDropdown = _openDropdown == 'unit'
                                          ? null
                                          : 'unit';
                                    });
                                  },
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),

                    // Dropdown sổ xuống mượt cho Danh mục hoặc Đơn vị
                    AnimatedSize(
                      duration: const Duration(milliseconds: 200),
                      curve: Curves.easeOutCubic,
                      alignment: Alignment.topCenter,
                      child: _openDropdown == 'category'
                          ? _buildDropdownPanel(
                              options: cats,
                              selected: _catCtrl.text,
                              onSelect: (val) {
                                setState(() {
                                  _catCtrl.text = val;
                                  _openDropdown = null;
                                });
                              },
                              addLabel: 'Thêm danh mục mới...',
                              onAddCustom: () {
                                setState(() {
                                  _openDropdown = null;
                                  _customCatMode = true;
                                  _catCtrl.clear();
                                });
                              },
                            )
                          : _openDropdown == 'unit'
                              ? _buildDropdownPanel(
                                  options: units,
                                  selected: _unitCtrl.text,
                                  onSelect: (val) {
                                    setState(() {
                                      _unitCtrl.text = val;
                                      _openDropdown = null;
                                    });
                                  },
                                  addLabel: 'Tự nhập đơn vị khác...',
                                  onAddCustom: () {
                                    setState(() {
                                      _openDropdown = null;
                                      _customUnitMode = true;
                                      _unitCtrl.clear();
                                    });
                                  },
                                )
                              : const SizedBox.shrink(),
                    ),

                    const SizedBox(height: 14),

                    // 5. Giá bán (+ Giá vốn COGS cho Admin)
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const _FormLabel('Giá bán *'),
                              const SizedBox(height: 6),
                              TextField(
                                controller: _priceCtrl,
                                onChanged: (_) => setState(() {}),
                                keyboardType: TextInputType.number,
                                inputFormatters: [ThousandsInputFormatter()],
                                textAlign: TextAlign.right,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.terracotta,
                                  fontFeatures: [FontFeature.tabularFigures()],
                                ),
                                decoration: _fieldDeco('0', suffix: 'đ'),
                              ),
                            ],
                          ),
                        ),
                        if (widget.showCogs) ...[
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const _FormLabel('Giá vốn (COGS)'),
                                const SizedBox(height: 6),
                                TextField(
                                  controller: _cogsCtrl,
                                  onChanged: (_) => setState(() {}),
                                  keyboardType: TextInputType.number,
                                  inputFormatters: [ThousandsInputFormatter()],
                                  textAlign: TextAlign.right,
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w700,
                                    color: FoodBeerColors.espresso,
                                    fontFeatures: [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                  decoration: _fieldDeco('0', suffix: 'đ'),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),

                    // Admin live profit / margin bar
                    if (widget.showCogs && priceNum > 0) ...[
                      const SizedBox(height: 8),
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 220),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 9,
                        ),
                        decoration: BoxDecoration(
                          color: marginGood
                              ? const Color(0xFFECFDF5)
                              : marginWarn
                                  ? const Color(0xFFFFFBEB)
                                  : const Color(0xFFFFF1F2),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: marginGood
                                ? const Color(0xFFA7F3D0)
                                : marginWarn
                                    ? const Color(0xFFFDE68A)
                                    : const Color(0xFFFECDD3),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'Lãi gộp: ${formatVnd(profit)}',
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                                color: marginGood
                                    ? FoodBeerColors.emerald
                                    : marginWarn
                                        ? FoodBeerColors.amber
                                        : FoodBeerColors.rose,
                              ),
                            ),
                            Text(
                              'Biên lãi ${marginPct.toStringAsFixed(1)}%',
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                                color: marginGood
                                    ? FoodBeerColors.emerald
                                    : marginWarn
                                        ? FoodBeerColors.amber
                                        : FoodBeerColors.rose,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],

                    const SizedBox(height: 14),

                    // 6. Mô tả ngắn
                    const _FormLabel('Mô tả ngắn cho khách'),
                    const SizedBox(height: 6),
                    TextField(
                      controller: _descCtrl,
                      maxLines: 2,
                      textCapitalization: TextCapitalization.sentences,
                      style: const TextStyle(fontSize: 13.5),
                      decoration: _fieldDeco(
                        'VD: Ướp sốt mật ong nướng than hoa thơm lừng...',
                      ),
                    ),

                    const SizedBox(height: 14),

                    // 7. Công tắc trạng thái (iOS/Android Switch)
                    Container(
                      decoration: BoxDecoration(
                        color: const Color(0xFFFAF8F5),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: Column(
                        children: [
                          SwitchListTile.adaptive(
                            value: _isAvailable,
                            activeTrackColor: FoodBeerColors.emerald,
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 2,
                            ),
                            title: const Text(
                              'Mở bán ngay',
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            subtitle: const Text(
                              'Hiển thị sẵn sàng gọi món trên thực đơn & QR bàn',
                              style: TextStyle(
                                fontSize: 11.5,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                            onChanged: (v) => setState(() => _isAvailable = v),
                          ),
                          const Divider(
                            height: 1,
                            color: FoodBeerColors.borderSoft,
                          ),
                          SwitchListTile.adaptive(
                            value: _requireConfirm,
                            activeTrackColor: FoodBeerColors.terracotta,
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 2,
                            ),
                            title: const Text(
                              'Bật Lọc ngầm (Xác nhận 1 chạm)',
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            subtitle: const Text(
                              'Món giá cao cần nhân viên duyệt trước khi xuống bếp',
                              style: TextStyle(
                                fontSize: 11.5,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                            onChanged: (v) =>
                                setState(() => _requireConfirm = v),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // Sticky Submit Footer
            Container(
              padding: const EdgeInsets.fromLTRB(18, 10, 18, 14),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(
                  top: BorderSide(color: FoodBeerColors.borderSoft),
                ),
              ),
              child: SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton(
                  onPressed: (_saving || _uploading) ? null : _submit,
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.espresso,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  child: Text(
                    _saving
                        ? 'Đang lưu...'
                        : (_isEdit ? 'Lưu thay đổi' : 'Thêm vào thực đơn'),
                    style: const TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w700,
                    ),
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

class _FormLabel extends StatelessWidget {
  final String text;
  const _FormLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: const TextStyle(
        fontSize: 12.5,
        fontWeight: FontWeight.w600,
        color: FoodBeerColors.espresso,
      ),
    );
  }
}

class _SmallPhotoBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  const _SmallPhotoBtn({
    required this.icon,
    required this.label,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: FoodBeerColors.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: FoodBeerColors.espresso),
            const SizedBox(width: 5),
            Text(
              label,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: FoodBeerColors.espresso,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
