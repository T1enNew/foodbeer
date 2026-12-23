import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Dịch vụ hiển thị Thông báo hệ thống NGOÀI APP (iOS Banner & Android Notification Tray)
/// cho tài khoản nhân sự được phân công ca làm việc hoặc nhận thông báo mới.
class LocalNotificationService {
  LocalNotificationService._();
  static final LocalNotificationService instance = LocalNotificationService._();

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  final Set<String> _deliveredIds = {};
  String? _activeUserId;
  bool _seededForUser = false;

  Future<void> init() async {
    if (_initialized || kIsWeb) return;
    try {
      const androidSettings = AndroidInitializationSettings('@mipmap/ic_launcher');
      const darwinSettings = DarwinInitializationSettings(
        requestAlertPermission: true,
        requestBadgePermission: true,
        requestSoundPermission: true,
      );
      const settings = InitializationSettings(
        android: androidSettings,
        iOS: darwinSettings,
        macOS: darwinSettings,
      );
      await _plugin.initialize(settings);

      final androidImpl = _plugin
          .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      await androidImpl?.requestNotificationsPermission();

      final iosImpl = _plugin
          .resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>();
      await iosImpl?.requestPermissions(alert: true, badge: true, sound: true);

      _initialized = true;
    } catch (_) {
      // Bỏ qua nếu thiết bị/nền tảng chưa hỗ trợ local notifications
    }
  }

  /// Reset danh sách đã bắn khi đổi tài khoản đăng nhập
  void resetForUser(String? userId) {
    if (_activeUserId != userId) {
      _activeUserId = userId;
      _deliveredIds.clear();
      _seededForUser = false;
    }
  }

  /// Đồng bộ danh sách thông báo cá nhân từ server (`/notifications/me`):
  /// - Lần đầu đăng nhập: bắn thông báo nếu có thông báo chưa đọc mới tạo trong 3 phút gần nhất,
  ///   và đánh dấu các thông báo cũ để không bắn spam.
  /// - Các lần poll tiếp theo: hễ có thông báo mới là bắn ngay banner hệ thống ngoài app!
  Future<void> syncUserNotifications(String userId, List<dynamic> serverItems) async {
    resetForUser(userId);
    if (!_initialized) await init();

    final now = DateTime.now();
    for (final raw in serverItems) {
      final item = raw as Map<String, dynamic>;
      final id = (item['id'] ?? '').toString();
      if (id.isEmpty || _deliveredIds.contains(id)) continue;

      final isRead = item['isRead'] == true;
      final createdAt = DateTime.tryParse((item['createdAt'] ?? '').toString())?.toLocal();
      final isRecent =
          createdAt != null && now.difference(createdAt).inMinutes.abs() <= 5;

      _deliveredIds.add(id);

      // Chỉ bắn banner OS cho thông báo chưa đọc (mới tạo hoặc phát sinh sau lần đầu tải)
      if (!isRead && (_seededForUser || isRecent)) {
        await showSystemBanner(
          id: id.hashCode & 0x7fffffff,
          title: (item['title'] ?? 'FoodBeer').toString(),
          body: (item['body'] ?? '').toString(),
        );
      }
    }
    _seededForUser = true;
  }

  Future<void> showSystemBanner({
    required int id,
    required String title,
    required String body,
  }) async {
    if (kIsWeb) return;
    if (!_initialized) await init();
    try {
      const androidDetails = AndroidNotificationDetails(
        'foodbeer_shifts_channel',
        'Lịch làm việc & Thông báo FoodBeer',
        channelDescription: 'Thông báo phân ca, cập nhật lịch trực và vận hành FoodBeer',
        importance: Importance.max,
        priority: Priority.high,
        playSound: true,
        enableVibration: true,
      );
      const darwinDetails = DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
        presentBanner: true,
        presentList: true,
      );
      const details = NotificationDetails(
        android: androidDetails,
        iOS: darwinDetails,
        macOS: darwinDetails,
      );
      await _plugin.show(id, title, body, details);
    } catch (_) {
      // Fallback an toàn nếu nền tảng chặn
    }
  }
}
