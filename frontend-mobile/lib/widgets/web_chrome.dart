import 'package:flutter/material.dart';
import '../core/api_client.dart';

class WebNavItem {
  final IconData icon;
  final IconData activeIcon;
  final String label;
  final int badge;

  const WebNavItem({
    required this.icon,
    required this.activeIcon,
    required this.label,
    this.badge = 0,
  });
}

/// Top Header đồng bộ phong cách Warm Editorial trên Web (`FoodBeer.` + Role Eyebrow + Soft Avatar)
class WebRoleAppBar extends StatelessWidget implements PreferredSizeWidget {
  final String roleEyebrow;
  final String subtitle;
  final String? avatarInitials;
  final VoidCallback? onRefresh;
  final VoidCallback? onAvatarTap;
  final VoidCallback? onNotificationTap;
  final int notificationCount;
  final Widget? trailingWidget;

  const WebRoleAppBar({
    super.key,
    required this.roleEyebrow,
    required this.subtitle,
    this.avatarInitials,
    this.onRefresh,
    this.onAvatarTap,
    this.onNotificationTap,
    this.notificationCount = 0,
    this.trailingWidget,
  });

  @override
  Size get preferredSize => const Size.fromHeight(68);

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
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Row(
                      children: [
                        RichText(
                          text: const TextSpan(
                            style: TextStyle(
                              fontSize: 21,
                              fontWeight: FontWeight.w900,
                              fontStyle: FontStyle.italic,
                              color: FoodBeerColors.espresso,
                              letterSpacing: -0.4,
                            ),
                            children: [
                              TextSpan(text: 'FoodBeer'),
                              TextSpan(
                                text: '.',
                                style: TextStyle(color: FoodBeerColors.terracotta),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
                            decoration: BoxDecoration(
                              color: FoodBeerColors.terracottaSoft,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              roleEyebrow,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.7,
                                color: FoodBeerColors.terracotta,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 1),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: FoodBeerColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
              if (onNotificationTap != null) ...[
                InkWell(
                  onTap: onNotificationTap,
                  borderRadius: BorderRadius.circular(99),
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                          border: Border.all(color: FoodBeerColors.border),
                        ),
                        child: Icon(
                          notificationCount > 0
                              ? Icons.notifications_active_rounded
                              : Icons.notifications_none_rounded,
                          size: 19,
                          color: notificationCount > 0
                              ? FoodBeerColors.terracotta
                              : FoodBeerColors.espresso,
                        ),
                      ),
                      if (notificationCount > 0)
                        Positioned(
                          right: -3,
                          top: -3,
                          child: Container(
                            constraints: const BoxConstraints(minWidth: 18),
                            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1.5),
                            decoration: BoxDecoration(
                              color: FoodBeerColors.rose,
                              borderRadius: BorderRadius.circular(99),
                              border: Border.all(color: Colors.white, width: 1.5),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              notificationCount > 99 ? '99+' : '$notificationCount',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 9.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
              ],
              if (onRefresh != null) ...[
                InkWell(
                  onTap: onRefresh,
                  borderRadius: BorderRadius.circular(99),
                  child: Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: const Icon(Icons.refresh_rounded,
                        size: 18, color: FoodBeerColors.espresso),
                  ),
                ),
                if (trailingWidget != null ||
                    (avatarInitials != null && onAvatarTap != null))
                  const SizedBox(width: 8),
              ],
              if (trailingWidget != null) trailingWidget!,
              if (avatarInitials != null && onAvatarTap != null)
                InkWell(
                  onTap: onAvatarTap,
                  borderRadius: BorderRadius.circular(99),
                  child: Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: FoodBeerColors.terracottaSoft,
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 2),
                      boxShadow: [
                        BoxShadow(
                          color: FoodBeerColors.espresso.withValues(alpha: 0.08),
                          blurRadius: 8,
                          offset: const Offset(0, 2),
                        ),
                      ],
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      avatarInitials!,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.terracotta,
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
}

/// Bottom Navigation Bar siêu gọn, thanh mảnh & hiện đại cho Mobile App
class WebBottomNavBar extends StatelessWidget {
  final int currentIndex;
  final List<WebNavItem> items;
  final ValueChanged<int> onTap;

  const WebBottomNavBar({
    super.key,
    required this.currentIndex,
    required this.items,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: FoodBeerColors.borderSoft)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(6, 4, 6, 3),
          child: Row(
            children: List.generate(items.length, (idx) {
              final item = items[idx];
              final active = idx == currentIndex;
              return Expanded(
                child: InkWell(
                  onTap: () => onTap(idx),
                  borderRadius: BorderRadius.circular(10),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Stack(
                          clipBehavior: Clip.none,
                          children: [
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 2),
                              child: Icon(
                                active ? item.activeIcon : item.icon,
                                size: 21,
                                color: active
                                    ? FoodBeerColors.terracotta
                                    : FoodBeerColors.muted,
                              ),
                            ),
                            if (item.badge > 0)
                              Positioned(
                                right: -8,
                                top: -3,
                                child: Container(
                                  constraints: const BoxConstraints(minWidth: 15),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 4,
                                    vertical: 1,
                                  ),
                                  decoration: BoxDecoration(
                                    color: FoodBeerColors.terracotta,
                                    borderRadius: BorderRadius.circular(99),
                                    border: Border.all(
                                      color: Colors.white,
                                      width: 1.2,
                                    ),
                                  ),
                                  alignment: Alignment.center,
                                  child: Text(
                                    item.badge > 99 ? '99+' : '${item.badge}',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 8.5,
                                      fontWeight: FontWeight.w800,
                                      height: 1.0,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 2),
                        Text(
                          item.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 10,
                            letterSpacing: -0.1,
                            fontWeight:
                                active ? FontWeight.w800 : FontWeight.w600,
                            color: active
                                ? FoodBeerColors.terracotta
                                : FoodBeerColors.muted,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }
}
