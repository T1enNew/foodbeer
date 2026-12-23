import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';

String vietnameseTodayHeader([DateTime? ref]) {
  final now = ref ?? DateTime.now();
  const weekdays = [
    'Thứ 2',
    'Thứ 3',
    'Thứ 4',
    'Thứ 5',
    'Thứ 6',
    'Thứ 7',
    'Chủ nhật',
  ];
  final wd = weekdays[(now.weekday - 1).clamp(0, 6)];
  final d = now.day.toString().padLeft(2, '0');
  final m = now.month.toString().padLeft(2, '0');
  return '$wd, $d/$m/${now.year}';
}

String vietnameseCompactDateTime([DateTime? ref, bool withSeconds = true]) {
  final now = ref ?? DateTime.now();
  const shortDays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  final wd = shortDays[(now.weekday - 1).clamp(0, 6)];
  final hh = now.hour.toString().padLeft(2, '0');
  final mm = now.minute.toString().padLeft(2, '0');
  final ss = now.second.toString().padLeft(2, '0');
  final dd = now.day.toString().padLeft(2, '0');
  final mo = now.month.toString().padLeft(2, '0');
  final timePart = withSeconds ? '$hh:$mm:$ss' : '$hh:$mm';
  return '$timePart • $wd, $dd/$mo';
}

/// Đồng hồ thời gian thực tự cập nhật mỗi giây cho Trang chủ Mobile
class LiveClockBadge extends StatefulWidget {
  final bool withSeconds;
  final TextStyle? textStyle;
  final Color? iconColor;
  final double iconSize;

  const LiveClockBadge({
    super.key,
    this.withSeconds = true,
    this.textStyle,
    this.iconColor,
    this.iconSize = 13,
  });

  @override
  State<LiveClockBadge> createState() => _LiveClockBadgeState();
}

class _LiveClockBadgeState extends State<LiveClockBadge> {
  late DateTime _now;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _now = DateTime.now();
    _timer = Timer.periodic(
      Duration(seconds: widget.withSeconds ? 1 : 15),
      (_) {
        if (mounted) setState(() => _now = DateTime.now());
      },
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final style = (widget.textStyle ??
            const TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: Colors.white,
            ))
        .copyWith(fontFeatures: const [FontFeature.tabularFigures()]);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(
          Icons.schedule_rounded,
          size: widget.iconSize,
          color: widget.iconColor ?? style.color,
        ),
        const SizedBox(width: 4),
        Text(
          vietnameseCompactDateTime(_now, widget.withSeconds),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: style,
        ),
      ],
    );
  }
}

String vietnameseGreeting() {
  final h = DateTime.now().hour;
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

String todayIsoDate() {
  final now = DateTime.now();
  return '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
}

/// Hero Briefing giàu thông tin, có chiều sâu & sắc nét cho Trang chủ từng Role trên Mobile
class RoleBriefingHero extends StatelessWidget {
  final String badgeText;
  final String title;
  final String subtitle;
  final List<Color> gradientColors;
  final Color badgeAccent;
  final List<HubMetricItem> metrics;
  final String? highlightLabel;
  final String? highlightValue;

  const RoleBriefingHero({
    super.key,
    required this.badgeText,
    required this.title,
    required this.subtitle,
    required this.gradientColors,
    required this.badgeAccent,
    required this.metrics,
    this.highlightLabel,
    this.highlightValue,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: gradientColors,
        ),
        borderRadius: BorderRadius.circular(26),
        boxShadow: [
          BoxShadow(
            color: gradientColors.first.withValues(alpha: 0.25),
            blurRadius: 20,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: badgeAccent,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          badgeText,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.4,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                ),
                child: LiveClockBadge(
                  withSeconds: true,
                  iconSize: 12.5,
                  iconColor: badgeAccent,
                  textStyle: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: Colors.white.withValues(alpha: 0.92),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            title,
            style: const TextStyle(
              fontSize: 19,
              fontWeight: FontWeight.w900,
              color: Colors.white,
              letterSpacing: -0.3,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            style: TextStyle(
              fontSize: 12.5,
              color: Colors.white.withValues(alpha: 0.84),
              height: 1.35,
            ),
          ),
          if (highlightValue != null) ...[
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  highlightValue!,
                  style: const TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w900,
                    fontFeatures: [FontFeature.tabularFigures()],
                    color: Colors.white,
                  ),
                ),
                if (highlightLabel != null) ...[
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      highlightLabel!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: badgeAccent,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
          const SizedBox(height: 14),
          Row(
            children: List.generate(metrics.length, (idx) {
              final m = metrics[idx];
              return Expanded(
                child: Container(
                  margin: EdgeInsets.only(left: idx > 0 ? 8 : 0),
                  padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        m.value,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w900,
                          fontFeatures: [FontFeature.tabularFigures()],
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        m.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w600,
                          color: Colors.white.withValues(alpha: 0.76),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }),
          ),
        ],
      ),
    );
  }
}

/// Tiêu đề mục rõ ràng cho từng phần trên Trang chủ Role
class RoleSectionHeader extends StatelessWidget {
  final String title;
  final String? badge;
  final String? actionLabel;
  final VoidCallback? onAction;

  const RoleSectionHeader({
    super.key,
    required this.title,
    this.badge,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Row(
            children: [
              Flexible(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w900,
                    color: FoodBeerColors.espresso,
                  ),
                ),
              ),
              if (badge != null) ...[
                const SizedBox(width: 7),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.terracottaSoft,
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    badge!,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.terracotta,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
        if (actionLabel != null && onAction != null)
          InkWell(
            onTap: onAction,
            borderRadius: BorderRadius.circular(8),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
              child: Text(
                '$actionLabel →',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.terracotta,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Thẻ đầu việc "Hôm nay cần làm / Sắp tới" có thanh nhấn màu, icon và hành động 1 chạm
class RoleTaskTile extends StatelessWidget {
  final IconData icon;
  final Color accentColor;
  final String title;
  final String subtitle;
  final String? trailingTag;
  final VoidCallback? onTap;

  const RoleTaskTile({
    super.key,
    required this.icon,
    required this.accentColor,
    required this.title,
    required this.subtitle,
    this.trailingTag,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: FoodBeerColors.border),
          boxShadow: [
            BoxShadow(
              color: FoodBeerColors.espresso.withValues(alpha: 0.03),
              blurRadius: 10,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Row(
          children: [
            Container(
              width: 4,
              height: 38,
              decoration: BoxDecoration(
                color: accentColor,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            const SizedBox(width: 10),
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: accentColor.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: accentColor, size: 19),
            ),
            const SizedBox(width: 11),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: FoodBeerColors.muted,
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),
            if (trailingTag != null) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: accentColor.withValues(alpha: 0.11),
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  trailingTag!,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: accentColor,
                  ),
                ),
              ),
            ] else if (onTap != null)
              const Icon(Icons.chevron_right_rounded, color: FoodBeerColors.subtle, size: 20),
          ],
        ),
      ),
    );
  }
}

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
      borderRadius: BorderRadius.circular(14),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: iconBgColor,
                    borderRadius: BorderRadius.circular(13),
                    border: Border.all(
                      color: accentColor.withValues(alpha: 0.14),
                      width: 1,
                    ),
                  ),
                  child: Icon(icon, color: accentColor, size: 21),
                ),
                if (badgeCount > 0)
                  Positioned(
                    right: -5,
                    top: -5,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 18, minHeight: 18),
                      padding: const EdgeInsets.symmetric(horizontal: 4.5, vertical: 1.5),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.terracotta,
                        borderRadius: BorderRadius.circular(99),
                        border: Border.all(color: Colors.white, width: 1.6),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        badgeCount > 99 ? '99+' : '$badgeCount',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 9.5,
                          fontWeight: FontWeight.w800,
                          height: 1.0,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 11.5,
                height: 1.15,
                letterSpacing: -0.1,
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

/// Dữ liệu 1 nhóm chức năng nằm trong thẻ Menu hợp nhất.
class RoleMenuGroup {
  final String title;
  final List<Widget> items;
  final int columns;

  const RoleMenuGroup({
    required this.title,
    required this.items,
    this.columns = 4,
  });
}

/// Nút thao tác phụ nhỏ gọn nằm thành 1 thanh ngang ở chân thẻ Menu (VD: Cấu hình, Hồ sơ).
class RoleCompactFooterAction {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color accentColor;
  final Color iconBgColor;

  const RoleCompactFooterAction({
    required this.icon,
    required this.label,
    required this.onTap,
    this.accentColor = FoodBeerColors.muted,
    this.iconBgColor = FoodBeerColors.cream,
  });
}

Widget _buildCompactIconRows(List<Widget> items, int columns) {
  final cols = columns.clamp(2, 5);
  final rows = <Widget>[];
  for (var i = 0; i < items.length; i += cols) {
    final rowWidgets = <Widget>[];
    for (var j = 0; j < cols; j++) {
      final idx = i + j;
      rowWidgets.add(
        Expanded(
          child: idx < items.length ? items[idx] : const SizedBox.shrink(),
        ),
      );
    }
    if (rows.isNotEmpty) {
      rows.add(const SizedBox(height: 8));
    }
    rows.add(
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: rowWidgets,
      ),
    );
  }
  return Column(mainAxisSize: MainAxisSize.min, children: rows);
}

/// Thẻ Menu hợp nhất siêu gọn (gộp các nhóm chức năng 4 cột + thanh thao tác nhanh bên dưới, không thừa khoảng trống).
class RoleGroupedMenuCard extends StatelessWidget {
  final List<RoleMenuGroup> groups;
  final List<RoleCompactFooterAction> footerActions;

  const RoleGroupedMenuCard({
    super.key,
    required this.groups,
    this.footerActions = const [],
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < groups.length; i++) ...[
            if (i > 0)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 10),
                child: Divider(
                  height: 1,
                  thickness: 1,
                  color: FoodBeerColors.borderSoft,
                ),
              ),
            Padding(
              padding: const EdgeInsets.only(left: 4, bottom: 8),
              child: Text(
                groups[i].title,
                style: const TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.7,
                  color: FoodBeerColors.subtle,
                ),
              ),
            ),
            _buildCompactIconRows(groups[i].items, groups[i].columns),
          ],
          if (footerActions.isNotEmpty) ...[
            const Padding(
              padding: EdgeInsets.only(top: 10, bottom: 8),
              child: Divider(
                height: 1,
                thickness: 1,
                color: FoodBeerColors.borderSoft,
              ),
            ),
            Row(
              children: [
                for (var i = 0; i < footerActions.length; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(
                    child: InkWell(
                      onTap: footerActions[i].onTap,
                      borderRadius: BorderRadius.circular(11),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.cream,
                          borderRadius: BorderRadius.circular(11),
                          border: Border.all(color: FoodBeerColors.borderSoft),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 26,
                              height: 26,
                              decoration: BoxDecoration(
                                color: footerActions[i].iconBgColor,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Icon(
                                footerActions[i].icon,
                                size: 15,
                                color: footerActions[i].accentColor,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                footerActions[i].label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                            ),
                            const Icon(
                              Icons.chevron_right_rounded,
                              size: 16,
                              color: FoodBeerColors.subtle,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Khung lưới Icon gọn 4 cột (hiện đại, sát nội dung, không lãng phí diện tích).
class RoleIconGridPanel extends StatelessWidget {
  final String title;
  final List<Widget> items;
  final int? columns;

  const RoleIconGridPanel({
    super.key,
    required this.title,
    required this.items,
    this.columns,
  });

  @override
  Widget build(BuildContext context) {
    final cols = columns ?? (items.length <= 4 ? items.length.clamp(2, 4) : 4);
    return RoleGroupedMenuCard(
      groups: [
        RoleMenuGroup(
          title: title,
          items: items,
          columns: cols,
        ),
      ],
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
    this.subtitle = '',
    required this.onBack,
    this.onRefresh,
  });

  @override
  Size get preferredSize => const Size.fromHeight(56);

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
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(
            children: [
              IconButton(
                onPressed: onBack,
                tooltip: 'Về Tổng quan',
                icon: const Icon(Icons.arrow_back_rounded, color: FoodBeerColors.espresso),
              ),
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 17.5,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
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
