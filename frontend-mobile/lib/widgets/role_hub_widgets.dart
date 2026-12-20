import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Ô Icon Soft-UI tối giản để vào từng module (chỉ Icon squircle + Nhãn ngắn + Badge số).
class RoleModuleCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle; // Giữ lại optional để tương thích, không hiển thị gây rối mắt
  final Color accentColor;
  final Color iconBgColor;
  final int badgeCount;
  final VoidCallback onTap;

  const RoleModuleCard({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle = '',
    required this.onTap,
    this.accentColor = FoodBeerColors.terracotta,
    this.iconBgColor = FoodBeerColors.terracottaSoft,
    this.badgeCount = 0,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  width: 58,
                  height: 58,
                  decoration: BoxDecoration(
                    color: iconBgColor,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: Colors.white, width: 2),
                    boxShadow: [
                      BoxShadow(
                        color: accentColor.withValues(alpha: 0.14),
                        blurRadius: 12,
                        offset: const Offset(0, 5),
                      ),
                    ],
                  ),
                  child: Icon(icon, color: accentColor, size: 26),
                ),
                if (badgeCount > 0)
                  Positioned(
                    right: -4,
                    top: -4,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 20),
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.terracotta,
                        borderRadius: BorderRadius.circular(99),
                        border: Border.all(color: Colors.white, width: 1.8),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        '$badgeCount',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.2,
                fontWeight: FontWeight.w700,
                color: FoodBeerColors.espresso,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Khung lưới Icon Soft-UI gọn đẹp (3 cột, nằm gọn 1 màn hình).
class RoleIconGridPanel extends StatelessWidget {
  final String title;
  final List<Widget> items;

  const RoleIconGridPanel({
    super.key,
    required this.title,
    required this.items,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 18, 14, 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: FoodBeerColors.border),
        boxShadow: [
          BoxShadow(
            color: FoodBeerColors.espresso.withValues(alpha: 0.03),
            blurRadius: 18,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 6, bottom: 12),
            child: Text(
              title,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.8,
                color: FoodBeerColors.subtle,
              ),
            ),
          ),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 3,
            mainAxisSpacing: 12,
            crossAxisSpacing: 8,
            childAspectRatio: 0.92,
            children: items,
          ),
        ],
      ),
    );
  }
}

/// Thanh tóm tắt số liệu siêu gọn 1 hàng (không chiếm diện tích như các khung lớn cũ).
class HubCompactMetricsRow extends StatelessWidget {
  final List<HubMetricItem> metrics;

  const HubCompactMetricsRow({super.key, required this.metrics});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Row(
        children: List.generate(metrics.length, (idx) {
          final m = metrics[idx];
          return Expanded(
            child: Container(
              decoration: idx > 0
                  ? const BoxDecoration(
                      border: Border(left: BorderSide(color: FoodBeerColors.borderSoft)),
                    )
                  : null,
              padding: const EdgeInsets.symmetric(horizontal: 6),
              child: Column(
                children: [
                  Text(
                    m.value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      fontFeatures: const [FontFeature.tabularFigures()],
                      color: m.color,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    m.label,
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
          );
        }),
      ),
    );
  }
}

class HubMetricItem {
  final String label;
  final String value;
  final Color color;

  const HubMetricItem({
    required this.label,
    required this.value,
    this.color = FoodBeerColors.espresso,
  });
}

/// AppBar con khi người dùng bấm từ Dashboard Hub vào sâu 1 module cụ thể (có nút ← Tổng quan).
class ModuleSubAppBar extends StatelessWidget implements PreferredSizeWidget {
  final String title;
  final String subtitle;
  final VoidCallback onBack;
  final VoidCallback? onRefresh;

  const ModuleSubAppBar({
    super.key,
    required this.title,
    required this.subtitle,
    required this.onBack,
    this.onRefresh,
  });

  @override
  Size get preferredSize => const Size.fromHeight(64);

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: FoodBeerColors.cream,
        border: Border(bottom: BorderSide(color: FoodBeerColors.border)),
      ),
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Row(
            children: [
              IconButton(
                onPressed: onBack,
                tooltip: 'Về Tổng quan',
                icon: const Icon(Icons.arrow_back_rounded, color: FoodBeerColors.espresso),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
                    ),
                  ],
                ),
              ),
              if (onRefresh != null)
                IconButton(
                  onPressed: onRefresh,
                  icon: const Icon(Icons.refresh_rounded, size: 20, color: FoodBeerColors.espresso),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
