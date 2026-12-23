import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/guest_booking_card.dart';
import '../widgets/guest_qr_order_view.dart';
import '../widgets/web_chrome.dart';

/// Giao diện Khách hàng (Guest) hiện đại, thân thiện & đầy đủ đồng bộ phong cách Warm Editorial:
/// - Tab 0 (Khám phá):
///   + Hero Banner ảnh món ăn/bia toàn khung với lớp phủ ấm, badge giờ mở cửa & CTA nhanh
///   + Lối tắt danh mục món (Bia thủ công, Món nướng, Lẩu hải sản, Mồi nhắm)
///   + Món đặc sắc từ Bếp trưởng (ưu tiên món Signature / Đồ ăn nổi bật + bấm xem chi tiết món)
///   + Khám phá 3 Không gian quán (Sân vườn, Phòng lạnh, Phòng VIP) trượt ngang
///   + Đặt bàn nhanh hiện đại (stepper +/- chọn số khách, chọn khu vực & giờ đều hàng)
///   + Thông tin liên hệ quán
/// - Tab 1 (Thực đơn): Tìm kiếm, lọc danh mục, sắp xếp giá, xem chi tiết món
/// - Tab 2 (Gọi món QR): Quét/chọn bàn 0 PIN, giỏ hàng + ghi chú, Undo 20s, gọi NV 1 chạm, VietQR
class GuestShell extends StatefulWidget {
  final ApiClient api;
  final VoidCallback onOpenInternalLogin;

  const GuestShell({
    super.key,
    required this.api,
    required this.onOpenInternalLogin,
  });

  @override
  State<GuestShell> createState() => _GuestShellState();
}

class _GuestShellState extends State<GuestShell> {
  static const _heroPhoto =
      'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1000&q=80';

  static const List<Map<String, String>> _spaces = [
    {
      'title': 'Sân vườn thoáng mát',
      'subtitle': '4 – 8 khách • Không gian mở, gió mát',
      'tag': 'Phổ biến nhất',
      'image':
          'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=700&q=80',
    },
    {
      'title': 'Phòng lạnh hiện đại',
      'subtitle': '4 – 10 khách • Ấm cúng, nhạc acoustic',
      'tag': 'Gia đình & Bạn bè',
      'image':
          'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=700&q=80',
    },
    {
      'title': 'Phòng VIP riêng tư',
      'subtitle': '10 – 16 khách • Tiếp khách, sinh nhật',
      'tag': 'Riêng tư 100%',
      'image':
          'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=700&q=80',
    },
  ];

  final ScrollController _homeScrollCtrl = ScrollController();

  int _tabIndex = 0; // 0: Khám phá, 1: Thực đơn, 2: Đặt bàn (riêng), 3: Gọi món QR
  List<dynamic> _menu = [];
  List<dynamic> _zones = [];
  bool _loading = true;

  // Lọc thực đơn đầy đủ
  String _search = '';
  String _selectedCat = 'Tất cả';
  String _sortBy = 'default'; // default | price_asc | price_desc

  // Tham số truyền sang màn hình Đặt bàn riêng
  String _bkZone = 'Sân vườn';
  int _bkMode = 0; // 0: STANDARD, 1: PRE_ORDER, 2: LOOKUP
  StreamSubscription<RealtimeEvent>? _rtSub;
  Timer? _rtDebounce;

  @override
  void initState() {
    super.initState();
    _loadData();
    _rtSub = RealtimeSocketService.instance.stream.listen((evt) {
      if (evt.event == 'tables:updated' ||
          evt.event == 'order:updated' ||
          evt.event == 'menu:updated' ||
          evt.event == 'zones:updated' ||
          evt.event == 'reservations:updated' ||
          evt.event == 'kds:updated' ||
          evt.event == 'connect') {
        _rtDebounce?.cancel();
        _rtDebounce = Timer(const Duration(milliseconds: 180), () {
          if (mounted) _loadData();
        });
      }
    });
  }

  @override
  void dispose() {
    _rtDebounce?.cancel();
    _rtSub?.cancel();
    _homeScrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    try {
      final menu = await widget.api.get('/menu/public') as List<dynamic>;
      List<dynamic> zones = _zones;
      try {
        zones = await widget.api.get('/zones/public') as List<dynamic>;
      } catch (_) {}
      if (mounted) {
        setState(() {
          _menu = menu;
          _zones = zones;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openBookingScreen({int mode = 0, String? zone}) {
    setState(() {
      _bkMode = mode;
      if (zone != null) _bkZone = zone;
      _tabIndex = 2;
    });
  }

  void _openMenuWithCategory(String category) {
    setState(() {
      _selectedCat = category;
      _tabIndex = 1;
    });
  }

  /// Bottom sheet xem chi tiết món ăn ngon mắt khi khách bấm vào món bất kỳ
  void _showDishDetailSheet(Map<String, dynamic> dish) {
    final img = ApiClient.resolveImageUrl(dish['imageUrl']?.toString());
    final available = dish['isAvailable'] != false;
    final isChefPick = dish['requireConfirm'] == true;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.only(bottom: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Stack(
              children: [
                ClipRRect(
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
                  child: Container(
                    height: 220,
                    width: double.infinity,
                    color: FoodBeerColors.cream,
                    child: img.isNotEmpty
                        ? Image.network(
                            img,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => const Icon(
                              Icons.restaurant_menu_rounded,
                              size: 48,
                              color: FoodBeerColors.subtle,
                            ),
                          )
                        : const Icon(
                            Icons.restaurant_menu_rounded,
                            size: 48,
                            color: FoodBeerColors.subtle,
                          ),
                  ),
                ),
                Positioned(
                  top: 12,
                  right: 12,
                  child: InkWell(
                    onTap: () => Navigator.pop(ctx),
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.48),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.close, color: Colors.white, size: 18),
                    ),
                  ),
                ),
                if (isChefPick)
                  Positioned(
                    bottom: 12,
                    left: 14,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.terracotta,
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.auto_awesome, color: Colors.white, size: 13),
                          SizedBox(width: 4),
                          Text(
                            'Món đặc sắc • Chef\'s Pick',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.cream,
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          dish['station'] == 'BAR' ? '🍺 Quầy Bar' : '🔥 Bếp nóng',
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        (dish['category'] ?? '').toString(),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: FoodBeerColors.muted,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    (dish['name'] ?? '').toString(),
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    (dish['description'] ?? 'Chế biến tươi mới mỗi ngày từ nguyên liệu tuyển chọn.')
                        .toString(),
                    style: const TextStyle(
                      fontSize: 14,
                      height: 1.45,
                      color: FoodBeerColors.muted,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Giá niêm yết',
                            style: TextStyle(fontSize: 12, color: FoodBeerColors.subtle),
                          ),
                          Text(
                            '${formatVnd(dish['price'] as num)} / ${dish['unit'] ?? 'Phần'}',
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w900,
                              fontFeatures: [FontFeature.tabularFigures()],
                              color: FoodBeerColors.terracotta,
                            ),
                          ),
                        ],
                      ),
                      FilledButton.icon(
                        onPressed: !available
                            ? null
                            : () {
                                Navigator.pop(ctx);
                                setState(() => _tabIndex = 3);
                              },
                        icon: const Icon(Icons.qr_code_scanner_rounded, size: 17),
                        label: Text(available ? 'Gọi món tại bàn' : 'Tạm hết món'),
                        style: FilledButton.styleFrom(
                          backgroundColor: FoodBeerColors.terracotta,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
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
  }

  /// Ưu tiên lấy món đặc sắc (requireConfirm hoặc món ăn/tháp bia) lên trang chủ thay vì toàn nước ngọt
  List<Map<String, dynamic>> get _signatureDishes {
    final all = _menu.cast<Map<String, dynamic>>();
    final picks = all.where((m) => m['requireConfirm'] == true).toList();
    final food = all.where((m) => m['station'] == 'KITCHEN' && m['requireConfirm'] != true).toList();
    final rest = all.where((m) => m['station'] == 'BAR' && m['requireConfirm'] != true).toList();
    return [...picks, ...food, ...rest].take(4).toList();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: _buildGuestHeader(),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _tabIndex == 0
              ? _buildHomeTab()
              : _tabIndex == 1
                  ? _buildFullMenuTab()
                  : _tabIndex == 2
                      ? _buildBookingTab()
                      : GuestQrOrderView(
                          api: widget.api,
                          menuItems: _menu,
                          onRefreshParent: _loadData,
                        ),
      bottomNavigationBar: WebBottomNavBar(
        currentIndex: _tabIndex,
        onTap: (idx) => setState(() => _tabIndex = idx),
        items: const [
          WebNavItem(
            icon: Icons.home_outlined,
            activeIcon: Icons.home_rounded,
            label: 'Khám phá',
          ),
          WebNavItem(
            icon: Icons.restaurant_menu_outlined,
            activeIcon: Icons.restaurant_menu_rounded,
            label: 'Thực đơn',
          ),
          WebNavItem(
            icon: Icons.calendar_today_outlined,
            activeIcon: Icons.calendar_month_rounded,
            label: 'Đặt bàn',
          ),
          WebNavItem(
            icon: Icons.qr_code_scanner_outlined,
            activeIcon: Icons.qr_code_scanner_rounded,
            label: 'Gọi món QR',
          ),
        ],
      ),
    );
  }

  PreferredSizeWidget _buildGuestHeader() {
    return PreferredSize(
      preferredSize: const Size.fromHeight(62),
      child: Container(
        decoration: const BoxDecoration(
          color: FoodBeerColors.cream,
          border: Border(bottom: BorderSide(color: FoodBeerColors.borderSoft)),
        ),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                Expanded(
                  child: Row(
                    children: [
                      RichText(
                        text: const TextSpan(
                          style: TextStyle(
                            fontSize: 23,
                            fontWeight: FontWeight.w900,
                            fontStyle: FontStyle.italic,
                            color: FoodBeerColors.espresso,
                            letterSpacing: -0.5,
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
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFFECFDF5),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            CircleAvatar(radius: 3, backgroundColor: FoodBeerColors.emerald),
                            SizedBox(width: 5),
                            Text(
                              'Đang mở cửa',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.emerald,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                InkWell(
                  onTap: widget.onOpenInternalLogin,
                  borderRadius: BorderRadius.circular(99),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.person_outline_rounded,
                            size: 16, color: FoodBeerColors.muted),
                        SizedBox(width: 4),
                        Text(
                          'Nội bộ',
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
          ),
        ),
      ),
    );
  }

  Widget _buildHomeTab() {
    final signatures = _signatureDishes;
    final categories = _menu
        .map((m) => (m['category'] ?? '').toString())
        .where((c) => c.isNotEmpty)
        .toSet()
        .toList();

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        controller: _homeScrollCtrl,
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 36),
        children: [
          // 1. HERO BANNER ẢNH THẬT ẤM CÚNG & HIỆN ĐẠI
          ClipRRect(
            borderRadius: BorderRadius.circular(28),
            child: Stack(
              children: [
                SizedBox(
                  height: 245,
                  width: double.infinity,
                  child: Image.network(
                    _heroPhoto,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(color: FoodBeerColors.espresso),
                  ),
                ),
                Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.black.withValues(alpha: 0.15),
                          const Color(0xFF1E140F).withValues(alpha: 0.88),
                        ],
                      ),
                    ),
                  ),
                ),
                Positioned(
                  top: 14,
                  left: 14,
                  right: 14,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.45),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.location_on_rounded, color: Color(0xFFFFB28F), size: 13),
                            SizedBox(width: 4),
                            Text(
                              '128 Nguyễn Huệ, Q.1',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.92),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.star_rounded, color: FoodBeerColors.amber, size: 14),
                            SizedBox(width: 3),
                            Text(
                              '4.9',
                              style: TextStyle(
                                color: FoodBeerColors.espresso,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                Positioned(
                  left: 18,
                  right: 18,
                  bottom: 18,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Bia thủ công ướp lạnh\n& Đồ nướng than hoa',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 23,
                          height: 1.2,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Gọi món tại bàn 0 PIN • Không gian sân vườn & phòng VIP',
                        style: TextStyle(
                          color: Color(0xFFE7DDD3),
                          fontSize: 12.5,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: () => setState(() => _tabIndex = 3),
                              icon: const Icon(Icons.qr_code_scanner_rounded, size: 17),
                              label: const Text('Gọi món QR'),
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.terracotta,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                shape:
                                    RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
                                textStyle:
                                    const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: () => _openBookingScreen(mode: 0),
                              icon: const Icon(Icons.calendar_today_rounded, size: 15),
                              label: const Text('Đặt bàn'),
                              style: FilledButton.styleFrom(
                                backgroundColor: Colors.white.withValues(alpha: 0.94),
                                foregroundColor: FoodBeerColors.espresso,
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                shape:
                                    RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
                                textStyle:
                                    const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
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

          const SizedBox(height: 18),

          // 2. LỐI TẮT DANH MỤC THÂN THIỆN
          SizedBox(
            height: 44,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: categories.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (_, idx) {
                final cat = categories[idx];
                final icon = cat.toLowerCase().contains('bia')
                    ? Icons.sports_bar_rounded
                    : cat.toLowerCase().contains('lẩu')
                        ? Icons.soup_kitchen_rounded
                        : cat.toLowerCase().contains('nướng')
                            ? Icons.local_fire_department_rounded
                            : Icons.tapas_rounded;
                return InkWell(
                  onTap: () => _openMenuWithCategory(cat),
                  borderRadius: BorderRadius.circular(99),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: Row(
                      children: [
                        Icon(icon, size: 16, color: FoodBeerColors.terracotta),
                        const SizedBox(width: 6),
                        Text(
                          cat,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),

          const SizedBox(height: 24),

          // 3. MÓN ĐẶC SẮC TỪ BẾP TRƯỞNG (Ưu tiên món Signature / Đồ ăn ngon)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'CHEF\'S SIGNATURE',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1,
                      color: FoodBeerColors.terracotta,
                    ),
                  ),
                  SizedBox(height: 2),
                  Text(
                    'Món đặc sắc nên thử',
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                ],
              ),
              InkWell(
                onTap: () => _openMenuWithCategory('Tất cả'),
                borderRadius: BorderRadius.circular(99),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                  child: Text(
                    'Xem đủ (${_menu.length}) →',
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

          const SizedBox(height: 12),

          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 0.78,
            ),
            itemCount: signatures.length,
            itemBuilder: (_, idx) {
              final m = signatures[idx];
              final img = ApiClient.resolveImageUrl(m['imageUrl']?.toString());
              final isPick = m['requireConfirm'] == true;
              return InkWell(
                onTap: () => _showDishDetailSheet(m),
                borderRadius: BorderRadius.circular(22),
                child: Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: FoodBeerColors.border),
                    boxShadow: [
                      BoxShadow(
                        color: FoodBeerColors.espresso.withValues(alpha: 0.03),
                        blurRadius: 12,
                        offset: const Offset(0, 4),
                      ),
                    ],
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Container(
                              color: FoodBeerColors.cream,
                              child: img.isNotEmpty
                                  ? Image.network(
                                      img,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) => const Icon(
                                        Icons.restaurant_menu,
                                        color: FoodBeerColors.subtle,
                                      ),
                                    )
                                  : const Icon(Icons.restaurant_menu, color: FoodBeerColors.subtle),
                            ),
                            if (isPick)
                              Positioned(
                                top: 8,
                                left: 8,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: FoodBeerColors.espresso.withValues(alpha: 0.85),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: const Text(
                                    'Best Seller',
                                    style: TextStyle(
                                      color: Colors.white,
                                      fontSize: 10,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(11, 10, 11, 11),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              (m['name'] ?? '').toString(),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 13.5,
                                height: 1.25,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  formatVnd(m['price'] as num),
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w900,
                                    fontFeatures: [FontFeature.tabularFigures()],
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ),
                                Container(
                                  width: 26,
                                  height: 26,
                                  decoration: const BoxDecoration(
                                    color: FoodBeerColors.terracottaSoft,
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(
                                    Icons.arrow_forward_rounded,
                                    size: 14,
                                    color: FoodBeerColors.terracotta,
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

          const SizedBox(height: 26),

          // 4. KHÔNG GIAN QUÁN TRƯỢT NGANG
          const Text(
            'KHÔNG GIAN TẠI FOODBEER',
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w800,
              letterSpacing: 1,
              color: FoodBeerColors.terracotta,
            ),
          ),
          const SizedBox(height: 2),
          const Text(
            'Chọn góc ngồi bạn thích',
            style: TextStyle(
              fontSize: 19,
              fontWeight: FontWeight.w900,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 12),

          SizedBox(
            height: 196,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _zones.isNotEmpty ? _zones.length : _spaces.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (_, idx) {
                final hasLive = _zones.isNotEmpty;
                final z = hasLive ? (_zones[idx] as Map<String, dynamic>) : null;
                final sp = hasLive ? null : _spaces[idx];
                final title = hasLive ? (z!['name'] ?? '').toString() : sp!['title']!;
                final zoneKey = hasLive
                    ? (z!['name'] ?? 'Sân vườn').toString()
                    : (idx == 0 ? 'Sân vườn' : idx == 1 ? 'Phòng lạnh' : 'Phòng VIP');
                final subtitle = hasLive
                    ? '${z!['capacityText'] ?? ''}${z['shortDesc'] != null ? ' • ${z['shortDesc']}' : ''}'
                    : sp!['subtitle']!;
                final tag = hasLive ? (z!['tag'] ?? 'Không gian').toString() : sp!['tag']!;
                final img = hasLive
                    ? ApiClient.resolveImageUrl(z!['imageUrl']?.toString())
                    : sp!['image']!;

                return InkWell(
                  onTap: () => _openBookingScreen(mode: 0, zone: zoneKey),
                  borderRadius: BorderRadius.circular(22),
                  child: Container(
                    width: 240,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              if (img.isNotEmpty)
                                Image.network(
                                  img,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) =>
                                      Container(color: FoodBeerColors.cream),
                                )
                              else
                                Container(color: FoodBeerColors.cream),
                              Positioned(
                                top: 8,
                                left: 8,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.92),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Text(
                                    tag,
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                      color: FoodBeerColors.espresso,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                title,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                subtitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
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

          const SizedBox(height: 26),

          // 5. THẺ MỜI ĐẶT BÀN GỌN ĐẸP (Bấm vào mở màn hình Đặt bàn riêng)
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'ĐẶT BÀN TRỰC TUYẾN',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1,
                    color: FoodBeerColors.terracotta,
                  ),
                ),
                const SizedBox(height: 3),
                const Text(
                  'Giữ chỗ đẹp hoặc chọn món trước',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Xem ảnh không gian Sân vườn, Phòng lạnh, Phòng VIP — miễn phí đặt bàn thường hoặc cọc 30% VietQR khi chọn món trước.',
                  style: TextStyle(fontSize: 12.5, height: 1.45, color: FoodBeerColors.muted),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton(
                        onPressed: () => _openBookingScreen(mode: 0),
                        style: FilledButton.styleFrom(
                          backgroundColor: FoodBeerColors.espresso,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text(
                          'Bàn thường (0đ)',
                          style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        onPressed: () => _openBookingScreen(mode: 1),
                        style: FilledButton.styleFrom(
                          backgroundColor: FoodBeerColors.terracotta,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text(
                          'Bàn + Chọn món',
                          style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Center(
                  child: TextButton(
                    onPressed: () => _openBookingScreen(mode: 2),
                    child: const Text(
                      'Đã đặt bàn? Tra cứu hoặc hủy lịch →',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: FoodBeerColors.muted,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 20),

          // 6. THÔNG TIN QUÁN & HOTLINE GỌN ĐẸP
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFFF4EDE3),
              borderRadius: BorderRadius.circular(20),
            ),
            child: const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'FoodBeer Garden — Chi nhánh Trung Tâm',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: FoodBeerColors.espresso,
                  ),
                ),
                SizedBox(height: 6),
                Text(
                  '📍 128 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh\n🕙 Mở cửa mỗi ngày: 10:00 – 23:30\n📞 Hotline đặt tiệc: 0909 888 666',
                  style: TextStyle(
                    fontSize: 12.5,
                    height: 1.55,
                    color: FoodBeerColors.muted,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Màn hình ĐẶT BÀN RIÊNG BIỆT (Tab 2) — thoáng rộng, không nhồi vào trang Home
  Widget _buildBookingTab() {
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 36),
        children: [
          GuestBookingCard(
            api: widget.api,
            menuItems: _menu,
            zones: _zones,
            initialZone: _bkZone,
            initialMode: _bkMode,
          ),
        ],
      ),
    );
  }

  Widget _buildFullMenuTab() {
    final cats = <String>[
      'Tất cả',
      ..._menu.map((m) => (m['category'] ?? '').toString()).where((c) => c.isNotEmpty).toSet(),
    ];

    final filtered = _menu.where((m) {
      final name = (m['name'] ?? '').toString().toLowerCase();
      final cat = (m['category'] ?? '').toString();
      final okSearch = _search.trim().isEmpty || name.contains(_search.trim().toLowerCase());
      final okCat = _selectedCat == 'Tất cả' || cat == _selectedCat;
      return okSearch && okCat;
    }).toList();

    if (_sortBy == 'price_asc') {
      filtered.sort((a, b) => ((a['price'] ?? 0) as num).compareTo((b['price'] ?? 0) as num));
    } else if (_sortBy == 'price_desc') {
      filtered.sort((a, b) => ((b['price'] ?? 0) as num).compareTo((a['price'] ?? 0) as num));
    }

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  onChanged: (v) => setState(() => _search = v),
                  decoration: const InputDecoration(
                    hintText: 'Tìm món ăn, bia thủ công, lẩu...',
                    prefixIcon: Icon(Icons.search_rounded, size: 20),
                    contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              PopupMenuButton<String>(
                initialValue: _sortBy,
                onSelected: (v) => setState(() => _sortBy = v),
                icon: Container(
                  padding: const EdgeInsets.all(11),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: const Icon(Icons.swap_vert_rounded, size: 20),
                ),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'default', child: Text('Sắp xếp mặc định')),
                  PopupMenuItem(value: 'price_asc', child: Text('Giá thấp → cao')),
                  PopupMenuItem(value: 'price_desc', child: Text('Giá cao → thấp')),
                ],
              ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 38,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: cats.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (_, idx) {
                final c = cats[idx];
                final active = _selectedCat == c;
                return InkWell(
                  onTap: () => setState(() => _selectedCat = c),
                  borderRadius: BorderRadius.circular(99),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    decoration: BoxDecoration(
                      color: active ? FoodBeerColors.espresso : Colors.white,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(
                        color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
                      ),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      c,
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: active ? Colors.white : FoodBeerColors.muted,
                      ),
                    ),
                  ),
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
              child: const Text(
                'Không tìm thấy món phù hợp.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted),
              ),
            )
          else
            ...filtered.map((raw) {
              final m = raw as Map<String, dynamic>;
              final available = m['isAvailable'] != false;
              final img = ApiClient.resolveImageUrl(m['imageUrl']?.toString());
              return InkWell(
                onTap: () => _showDishDetailSheet(m),
                borderRadius: BorderRadius.circular(20),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          width: 78,
                          height: 78,
                          color: FoodBeerColors.cream,
                          child: img.isNotEmpty
                              ? Image.network(
                                  img,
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
                            Row(
                              children: [
                                Text(
                                  m['station'] == 'BAR' ? 'QUẦY BAR' : 'BẾP NÓNG',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 0.6,
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ),
                                if (!available) ...[
                                  const SizedBox(width: 8),
                                  const Text(
                                    '• Tạm hết',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w700,
                                      color: FoodBeerColors.rose,
                                    ),
                                  ),
                                ],
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              (m['name'] ?? '').toString(),
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            if ((m['description'] ?? '').toString().isNotEmpty)
                              Text(
                                m['description'].toString(),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                              ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  '${formatVnd(m['price'] as num)} / ${m['unit'] ?? 'Phần'}',
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w900,
                                    fontFeatures: [FontFeature.tabularFigures()],
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: FoodBeerColors.cream,
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: const Text(
                                    'Chi tiết →',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: FoodBeerColors.espresso,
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
            }),
        ],
      ),
    );
  }
}
