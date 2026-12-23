import 'package:flutter/material.dart';
import '../core/api_client.dart';

class AppNotificationItem {
  final String id;
  final String title;
  final String message;
  final String category; // 'urgent' | 'booking' | 'schedule' | 'system'
  final String timeLabel;
  final IconData icon;
  final Color accentColor;
  final bool initiallyRead;
  final String? actionLabel;
  final VoidCallback? onTap;

  const AppNotificationItem({
    required this.id,
    required this.title,
    required this.message,
    required this.category,
    required this.timeLabel,
    required this.icon,
    required this.accentColor,
    this.initiallyRead = false,
    this.actionLabel,
    this.onTap,
  });
}

/// Màn hình Trung tâm Thông báo dùng chung cho cả 4 Role nội bộ trên Mobile
class NotificationsScreen extends StatefulWidget {
  final String roleLabel;
  final List<AppNotificationItem> items;
  final void Function(String id)? onMarkRead;
  final VoidCallback? onMarkAllRead;

  const NotificationsScreen({
    super.key,
    required this.roleLabel,
    required this.items,
    this.onMarkRead,
    this.onMarkAllRead,
  });

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  String _filter = 'all'; // all | urgent | booking | other
  final Set<String> _readIds = {};

  @override
  void initState() {
    super.initState();
    for (final item in widget.items) {
      if (item.initiallyRead) _readIds.add(item.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = widget.items.where((item) {
      if (_filter == 'all') return true;
      if (_filter == 'urgent') return item.category == 'urgent';
      if (_filter == 'booking') return item.category == 'booking';
      return item.category == 'schedule' || item.category == 'system';
    }).toList();

    final unreadCount = widget.items.where((i) => !_readIds.contains(i.id)).length;

    return Scaffold(
      backgroundColor: FoodBeerColors.cream,
      appBar: AppBar(
        backgroundColor: FoodBeerColors.cream,
        elevation: 0,
        scrolledUnderElevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 19, color: FoodBeerColors.espresso),
          onPressed: () => Navigator.pop(context),
        ),
        titleSpacing: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Text(
                  'Thông báo',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.terracottaSoft,
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    widget.roleLabel,
                    style: const TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.terracotta,
                    ),
                  ),
                ),
              ],
            ),
            Text(
              unreadCount > 0 ? '$unreadCount thông báo cần chú ý' : 'Bạn đã xem hết thông báo',
              style: const TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
            ),
          ],
        ),
        actions: [
          if (widget.items.isNotEmpty && unreadCount > 0)
            TextButton.icon(
              onPressed: () {
                setState(() {
                  _readIds.addAll(widget.items.map((e) => e.id));
                });
                widget.onMarkAllRead?.call();
              },
              icon: const Icon(Icons.done_all_rounded, size: 16, color: FoodBeerColors.terracotta),
              label: const Text(
                'Đọc hết',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.terracotta,
                ),
              ),
            ),
          const SizedBox(width: 6),
        ],
      ),
      body: Column(
        children: [
          // Thanh lọc danh mục thông báo
          Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            decoration: const BoxDecoration(
              border: Border(bottom: BorderSide(color: FoodBeerColors.borderSoft)),
            ),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _filterChip('all', 'Tất cả (${widget.items.length})'),
                  const SizedBox(width: 8),
                  _filterChip(
                    'urgent',
                    'Cần xử lý (${widget.items.where((i) => i.category == 'urgent').length})',
                  ),
                  const SizedBox(width: 8),
                  _filterChip(
                    'booking',
                    'Đặt bàn (${widget.items.where((i) => i.category == 'booking').length})',
                  ),
                  const SizedBox(width: 8),
                  _filterChip(
                    'other',
                    'Lịch & Hệ thống (${widget.items.where((i) => i.category == 'schedule' || i.category == 'system').length})',
                  ),
                ],
              ),
            ),
          ),

          Expanded(
            child: filtered.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(32),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 64,
                            height: 64,
                            decoration: BoxDecoration(
                              color: Colors.white,
                              shape: BoxShape.circle,
                              border: Border.all(color: FoodBeerColors.border),
                            ),
                            child: const Icon(
                              Icons.notifications_off_outlined,
                              size: 30,
                              color: FoodBeerColors.subtle,
                            ),
                          ),
                          const SizedBox(height: 14),
                          const Text(
                            'Không có thông báo nào',
                            style: TextStyle(
                              fontSize: 15.5,
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Mọi đầu việc của bạn hiện đang ổn định. Thông báo mới sẽ xuất hiện tự động tại đây.',
                            textAlign: TextAlign.center,
                            style: TextStyle(fontSize: 12.5, color: FoodBeerColors.muted, height: 1.4),
                          ),
                        ],
                      ),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, idx) {
                      final item = filtered[idx];
                      final isRead = _readIds.contains(item.id);
                      return InkWell(
                        onTap: () {
                          setState(() => _readIds.add(item.id));
                          widget.onMarkRead?.call(item.id);
                          if (item.onTap != null) {
                            Navigator.pop(context);
                            item.onTap!();
                          }
                        },
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: isRead ? Colors.white.withValues(alpha: 0.72) : Colors.white,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: isRead
                                  ? FoodBeerColors.borderSoft
                                  : item.accentColor.withValues(alpha: 0.32),
                            ),
                            boxShadow: isRead
                                ? null
                                : [
                                    BoxShadow(
                                      color: item.accentColor.withValues(alpha: 0.06),
                                      blurRadius: 12,
                                      offset: const Offset(0, 4),
                                    ),
                                  ],
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                width: 42,
                                height: 42,
                                decoration: BoxDecoration(
                                  color: item.accentColor.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Icon(item.icon, color: item.accentColor, size: 21),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            item.title,
                                            style: TextStyle(
                                              fontSize: 13.5,
                                              fontWeight:
                                                  isRead ? FontWeight.w700 : FontWeight.w800,
                                              color: FoodBeerColors.espresso,
                                            ),
                                          ),
                                        ),
                                        if (!isRead)
                                          Container(
                                            width: 8,
                                            height: 8,
                                            decoration: BoxDecoration(
                                              color: item.accentColor,
                                              shape: BoxShape.circle,
                                            ),
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      item.message,
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        color: FoodBeerColors.muted,
                                        height: 1.35,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(
                                          item.timeLabel,
                                          style: const TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                            color: FoodBeerColors.subtle,
                                          ),
                                        ),
                                        if (item.actionLabel != null)
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 10,
                                              vertical: 4,
                                            ),
                                            decoration: BoxDecoration(
                                              color: item.accentColor.withValues(alpha: 0.1),
                                              borderRadius: BorderRadius.circular(99),
                                            ),
                                            child: Text(
                                              '${item.actionLabel} →',
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w800,
                                                color: item.accentColor,
                                              ),
                                            ),
                                          ),
                                      ],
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

  Widget _filterChip(String id, String label) {
    final active = _filter == id;
    return GestureDetector(
      onTap: () => setState(() => _filter = id),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.espresso : Colors.white,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(
            color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : FoodBeerColors.espresso,
          ),
        ),
      ),
    );
  }
}
