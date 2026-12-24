import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Hộp thoại chi tiết / phóng to hình ảnh món ăn theo phong cách editorial tối giản:
/// - Ảnh lớn tràn viền sắc nét (chạm vào ảnh để mở chế độ zoom 2 ngón toàn màn hình)
/// - Typography tinh gọn (w600/w700, không lạm dụng w900 hay hộp pill rối mắt)
/// - Đồng nhất cho cả trang Thực đơn, Đặt bàn chọn món, Quản lý & Nhân viên
void showMenuImagePreview(
  BuildContext context,
  Map<String, dynamic> item, {
  String? actionLabel,
  IconData? actionIcon,
  VoidCallback? onAction,
}) {
  final imgUrl = ApiClient.resolveImageUrl(item['imageUrl']?.toString());
  final name = (item['name'] ?? '').toString();
  final category = (item['category'] ?? '').toString();
  final desc = (item['description'] ?? '').toString().trim();
  final unit = (item['unit'] ?? 'Phần').toString();
  final price = (item['price'] ?? 0) as num;
  final available = item['isAvailable'] != false;

  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: const Color(0xFF18120E).withValues(alpha: 0.52),
    builder: (ctx) => Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      clipBehavior: Clip.antiAlias,
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Ảnh tràn viền tỷ lệ 4:3 sạch đẹp (bấm ảnh để mở zoom toàn màn hình 2 ngón)
            Stack(
              children: [
                GestureDetector(
                  onTap: imgUrl.isNotEmpty
                      ? () => _openFullscreenZoom(ctx, imgUrl, name)
                      : null,
                  child: AspectRatio(
                    aspectRatio: 4 / 3,
                    child: Container(
                      width: double.infinity,
                      color: const Color(0xFFF4EEE6),
                      child: imgUrl.isNotEmpty
                          ? Image.network(
                              imgUrl,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => const Center(
                                child: Icon(
                                  Icons.restaurant_menu_rounded,
                                  color: FoodBeerColors.subtle,
                                  size: 44,
                                ),
                              ),
                            )
                          : const Center(
                              child: Icon(
                                Icons.restaurant_menu_rounded,
                                color: FoodBeerColors.subtle,
                                size: 44,
                              ),
                            ),
                    ),
                  ),
                ),

                // Thanh nắm kéo nhẹ phía trên ảnh
                Positioned(
                  top: 10,
                  left: 0,
                  right: 0,
                  child: Center(
                    child: Container(
                      width: 36,
                      height: 4,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.8),
                        borderRadius: BorderRadius.circular(99),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.18),
                            blurRadius: 4,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),

                // Nút đóng kính mờ tinh gọn
                Positioned(
                  top: 14,
                  right: 14,
                  child: InkWell(
                    onTap: () => Navigator.of(ctx).pop(),
                    borderRadius: BorderRadius.circular(99),
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.9),
                        shape: BoxShape.circle,
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.12),
                            blurRadius: 8,
                            offset: const Offset(0, 2),
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.close_rounded,
                        color: Color(0xFF1C1613),
                        size: 18,
                      ),
                    ),
                  ),
                ),

                // Gợi ý nhỏ chạm phóng to toàn ảnh (góc dưới phải)
                if (imgUrl.isNotEmpty)
                  Positioned(
                    right: 12,
                    bottom: 12,
                    child: GestureDetector(
                      onTap: () => _openFullscreenZoom(ctx, imgUrl, name),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.88),
                          borderRadius: BorderRadius.circular(99),
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.1),
                              blurRadius: 6,
                            ),
                          ],
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.open_in_full_rounded,
                              size: 12,
                              color: Color(0xFF1C1613),
                            ),
                            SizedBox(width: 5),
                            Text(
                              'Xem toàn ảnh',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF1C1613),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),

            // Phần thông tin editorial sạch sẽ, phân cấp rõ ràng
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Dòng kicker danh mục + chấm trạng thái nhẹ nhàng (không pill lộn xộn)
                  Row(
                    children: [
                      if (category.isNotEmpty)
                        Text(
                          category.toUpperCase(),
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            letterSpacing: 1.0,
                            color: FoodBeerColors.subtle,
                          ),
                        ),
                      if (category.isNotEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 7),
                          child: Text(
                            '•',
                            style: TextStyle(
                              fontSize: 11,
                              color: FoodBeerColors.border,
                            ),
                          ),
                        ),
                      Container(
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: available
                              ? FoodBeerColors.emerald
                              : FoodBeerColors.rose,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        available ? 'Đang phục vụ' : 'Tạm hết món',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: available
                              ? FoodBeerColors.emerald
                              : FoodBeerColors.rose,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),

                  // Tên món sắc nét, tỷ lệ vừa mắt (w700, không nặng nề)
                  Text(
                    name,
                    style: const TextStyle(
                      fontSize: 20,
                      height: 1.25,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.3,
                      color: Color(0xFF1C1613),
                    ),
                  ),
                  const SizedBox(height: 6),

                  // Giá đặt ngay dưới tên món
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    children: [
                      Text(
                        formatVnd(price),
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.2,
                          fontFeatures: [FontFeature.tabularFigures()],
                          color: Color(0xFFC84314),
                        ),
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '/ $unit',
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w400,
                          color: FoodBeerColors.subtle,
                        ),
                      ),
                    ],
                  ),

                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 14),
                    child: Divider(height: 1, color: Color(0xFFEFE9E1)),
                  ),

                  Text(
                    desc.isNotEmpty
                        ? desc
                        : 'Chế biến tươi mới theo lượt gọi từ nguyên liệu tuyển chọn tại FoodBeer Garden.',
                    style: const TextStyle(
                      fontSize: 13.8,
                      height: 1.55,
                      fontWeight: FontWeight.w400,
                      color: Color(0xFF5C4F46),
                    ),
                  ),

                  if (actionLabel != null && onAction != null) ...[
                    const SizedBox(height: 18),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: available
                            ? () {
                                Navigator.of(ctx).pop();
                                onAction();
                              }
                            : null,
                        icon: Icon(
                          actionIcon ?? Icons.arrow_forward_rounded,
                          size: 17,
                        ),
                        label: Text(
                          available ? actionLabel : 'Tạm hết món',
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF1C1613),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10),
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

void _openFullscreenZoom(BuildContext context, String imgUrl, String title) {
  showDialog<void>(
    context: context,
    barrierColor: const Color(0xFFF6F0E7).withValues(alpha: 0.96),
    builder: (ctx) => Dialog.fullscreen(
      backgroundColor: const Color(0xFFF6F0E7),
      child: SafeArea(
        child: Stack(
          children: [
            Center(
              child: InteractiveViewer(
                minScale: 1.0,
                maxScale: 4.0,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.network(
                      imgUrl,
                      fit: BoxFit.contain,
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 12,
              left: 16,
              right: 60,
              child: Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF1C1613),
                ),
              ),
            ),
            Positioned(
              top: 8,
              right: 14,
              child: InkWell(
                onTap: () => Navigator.of(ctx).pop(),
                borderRadius: BorderRadius.circular(99),
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: const Icon(
                    Icons.close_rounded,
                    size: 19,
                    color: Color(0xFF1C1613),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
