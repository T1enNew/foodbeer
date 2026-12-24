import 'dart:async';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/realtime_socket_service.dart';
import '../widgets/guest_booking_card.dart';
import '../widgets/guest_member_view.dart';
import '../widgets/guest_qr_order_view.dart';
import '../widgets/menu_image_lightbox.dart';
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
  final Map<String, dynamic>? customer;
  final int initialTabIndex;
  final void Function(Map<String, dynamic>? customer)? onCustomerChanged;
  final void Function({bool register}) onOpenInternalLogin;

  const GuestShell({
    super.key,
    required this.api,
    this.customer,
    this.initialTabIndex = 0,
    this.onCustomerChanged,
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
  final ScrollController _menuScrollCtrl = ScrollController();
  final ScrollController _menuTabScrollCtrl = ScrollController();
  final TextEditingController _menuSearchCtrl = TextEditingController();
  final Map<String, GlobalKey> _menuSectionKeys = {};
  final Map<String, GlobalKey> _menuPillKeys = {};
  List<String> _menuSectionOrder = [];
  final GlobalKey _menuViewportKey = GlobalKey();
  final GlobalKey _menuTabBarKey = GlobalKey();
  bool _isMenuJumping = false;
  Timer? _menuJumpTimer;

  int _tabIndex = 0; // 0: Khám phá, 1: Thực đơn, 2: Đặt bàn, 3: Gọi món QR, 4: Hội viên
  List<dynamic> _menu = [];
  List<dynamic> _zones = [];
  Map<String, dynamic>? _member;
  bool _loading = true;

  // Lọc thực đơn đầy đủ
  String _search = '';
  String _selectedCat = '';

  // Tham số truyền sang màn hình Đặt bàn riêng
  String _bkZone = 'Sân vườn';
  int _bkMode = 0; // 0: STANDARD, 1: PRE_ORDER, 2: LOOKUP
  StreamSubscription<RealtimeEvent>? _rtSub;
  Timer? _rtDebounce;

  @override
  void initState() {
    super.initState();
    _tabIndex = widget.initialTabIndex;
    _member = widget.customer;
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
  void didUpdateWidget(covariant GuestShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.customer != widget.customer) {
      _member = widget.customer;
    }
    if (oldWidget.initialTabIndex != widget.initialTabIndex) {
      _tabIndex = widget.initialTabIndex;
    }
  }

  @override
  void dispose() {
    _menuJumpTimer?.cancel();
    _rtDebounce?.cancel();
    _rtSub?.cancel();
    _homeScrollCtrl.dispose();
    _menuScrollCtrl.dispose();
    _menuTabScrollCtrl.dispose();
    _menuSearchCtrl.dispose();
    super.dispose();
  }

  /// Trượt thanh danh mục ngang bằng chính controller riêng (không xung đột khi tay đang cuộn dọc)
  void _scrollMenuPillIntoView(String category) {
    if (!_menuTabScrollCtrl.hasClients) return;
    final pillCtx = _menuPillKeys[category]?.currentContext;
    final barCtx = _menuTabBarKey.currentContext;
    if (pillCtx == null || barCtx == null) return;
    final pillBox = pillCtx.findRenderObject() as RenderBox?;
    final barBox = barCtx.findRenderObject() as RenderBox?;
    if (pillBox == null || barBox == null || !pillBox.hasSize || !barBox.hasSize) {
      return;
    }

    final barLeft = barBox.localToGlobal(Offset.zero).dx;
    final pillLeft = pillBox.localToGlobal(Offset.zero).dx;
    final pillWidth = pillBox.size.width;
    final barWidth = barBox.size.width;

    // Đưa tab đang active vào vùng trung tâm lệch trái nhẹ để nhìn rõ cả mục kế tiếp
    final currentOffset = _menuTabScrollCtrl.offset;
    final delta = (pillLeft - barLeft) - (barWidth * 0.28) + (pillWidth * 0.5);
    final maxScroll = _menuTabScrollCtrl.position.maxScrollExtent;
    final target = (currentOffset + delta).clamp(0.0, maxScroll);

    if ((target - currentOffset).abs() > 2) {
      _menuTabScrollCtrl.animateTo(
        target,
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOutCubic,
      );
    }
  }

  void _syncActiveMenuCategory() {
    if (_isMenuJumping || _tabIndex != 1 || !_menuScrollCtrl.hasClients) return;
    if (_menuSectionOrder.isEmpty) return;

    final pos = _menuScrollCtrl.position;
    String activeCat = _menuSectionOrder.first;

    if (pos.maxScrollExtent > 32 && pos.pixels >= pos.maxScrollExtent - 24) {
      activeCat = _menuSectionOrder.last;
    } else if (pos.pixels > 8) {
      final vpBox = _menuViewportKey.currentContext?.findRenderObject() as RenderBox?;
      if (vpBox != null && vpBox.hasSize) {
        final vpTop = vpBox.localToGlobal(Offset.zero).dy;
        for (final cat in _menuSectionOrder) {
          final ctx = _menuSectionKeys[cat]?.currentContext;
          if (ctx == null) continue;
          final box = ctx.findRenderObject() as RenderBox?;
          if (box == null || !box.hasSize) continue;
          final dy = box.localToGlobal(Offset.zero).dy - vpTop;
          // Ngay khi tiêu đề mục tổng tiến sát vùng đầu khung nhìn là nhảy tab liền
          if (dy <= 110) {
            activeCat = cat;
          }
        }
      }
    }

    if (activeCat != _selectedCat) {
      setState(() => _selectedCat = activeCat);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _scrollMenuPillIntoView(activeCat);
      });
    }
  }

  void _jumpToMenuCategory(String category) {
    if (_menuSectionOrder.isEmpty) return;
    final target = (category.isEmpty || category == 'Tất cả')
        ? _menuSectionOrder.first
        : category;

    setState(() => _selectedCat = target);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _scrollMenuPillIntoView(target);
    });

    _isMenuJumping = true;
    _menuJumpTimer?.cancel();
    _menuJumpTimer = Timer(const Duration(milliseconds: 480), () {
      _isMenuJumping = false;
    });

    if (target == _menuSectionOrder.first) {
      if (_menuScrollCtrl.hasClients) {
        _menuScrollCtrl.animateTo(
          0,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOutCubic,
        );
      }
      return;
    }

    final key = _menuSectionKeys[target];
    final ctx = key?.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 340),
        curve: Curves.easeOutCubic,
        alignment: 0.0,
      );
    }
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
    if (category != 'Tất cả') {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _jumpToMenuCategory(category);
      });
    }
  }

  /// Bottom sheet xem chi tiết món ăn (dùng chung design editorial tinh gọn với toàn hệ thống)
  void _showDishDetailSheet(Map<String, dynamic> dish) {
    showMenuImagePreview(
      context,
      dish,
      actionLabel: 'Gọi món tại bàn',
      actionIcon: Icons.qr_code_scanner_rounded,
      onAction: () => setState(() => _tabIndex = 3),
    );
  }

  /// Ưu tiên lấy món đặc sắc (requireConfirm hoặc món ăn/tháp bia) lên trang chủ thay vì toàn nước ngọt
  List<Map<String, dynamic>> get _signatureDishes {
    final all = _menu.cast<Map<String, dynamic>>();
    final picks = all.where((m) => m['requireConfirm'] == true).toList();
    final rest = all.where((m) => m['requireConfirm'] != true).toList();
    return [...picks, ...rest].take(4).toList();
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
                      : _tabIndex == 3
                          ? GuestQrOrderView(
                              api: widget.api,
                              menuItems: _menu,
                              onRefreshParent: _loadData,
                            )
                          : GuestMemberView(
                              api: widget.api,
                              initialCustomer: _member,
                              onCustomerChanged: (cust) {
                                setState(() => _member = cust);
                                widget.onCustomerChanged?.call(cust);
                              },
                              onOpenUnifiedLogin: ({bool register = false}) =>
                                  widget.onOpenInternalLogin(register: register),
                              onOpenBooking: () => _openBookingScreen(),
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
            label: 'Quét QR',
          ),
          WebNavItem(
            icon: Icons.card_membership_outlined,
            activeIcon: Icons.card_membership_rounded,
            label: 'Hội viên',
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
                  onTap: () {
                    if (_member != null) {
                      setState(() => _tabIndex = 4);
                    } else {
                      widget.onOpenInternalLogin();
                    }
                  },
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                    decoration: BoxDecoration(
                      color: _member != null ? FoodBeerColors.terracottaSoft : Colors.white,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: _member != null
                            ? FoodBeerColors.terracotta.withValues(alpha: 0.4)
                            : FoodBeerColors.border,
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          _member != null
                              ? Icons.card_membership_rounded
                              : Icons.login_rounded,
                          size: 15,
                          color: _member != null
                              ? FoodBeerColors.terracotta
                              : FoodBeerColors.espresso,
                        ),
                        const SizedBox(width: 5),
                        Text(
                          _member != null
                              ? '${(_member!['fullName'] ?? '').toString().trim().split(' ').last} • ${_member!['points'] ?? 0}đ'
                              : 'Đăng nhập',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: _member != null
                                ? FoodBeerColors.terracotta
                                : FoodBeerColors.espresso,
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
                              '6A Số 494, P. Tăng Nhơn Phú',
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
                        'Gọi món nhanh tại bàn • Không gian sân vườn & phòng VIP',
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
                  '📍 6A Số 494, P. Tăng Nhơn Phú, Hồ Chí Minh, Việt Nam\n🕙 Mở cửa mỗi ngày: 10:00 – 23:30\n📞 Hotline đặt tiệc: 0989 022 785\n✉️ Email: tiensoaica69@gmail.com',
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
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 32),
        children: [
          GuestBookingCard(
            api: widget.api,
            menuItems: _menu,
            zones: _zones,
            initialZone: _bkZone,
            initialMode: _bkMode,
            initialGuestName: _member?['fullName']?.toString(),
            initialGuestPhone: _member?['phone']?.toString(),
          ),
        ],
      ),
    );
  }

  Widget _buildFullMenuTab() {
    final q = _search.trim().toLowerCase();
    final searched = _menu.where((m) {
      if (q.isEmpty) return true;
      final name = (m['name'] ?? '').toString().toLowerCase();
      final desc = (m['description'] ?? '').toString().toLowerCase();
      final cat = (m['category'] ?? '').toString().toLowerCase();
      return name.contains(q) || desc.contains(q) || cat.contains(q);
    }).toList();

    // Gom nhóm món ăn theo từng Danh mục (giữ thứ tự xuất hiện rõ ràng)
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final raw in searched) {
      final m = raw as Map<String, dynamic>;
      final cat = (m['category'] ?? 'Món khác').toString().trim();
      final key = cat.isEmpty ? 'Món khác' : cat;
      grouped.putIfAbsent(key, () => []).add(m);
    }
    final sectionNames = grouped.keys.toList();
    _menuSectionOrder = sectionNames;
    for (final c in sectionNames) {
      _menuSectionKeys.putIfAbsent(c, () => GlobalKey());
      _menuPillKeys.putIfAbsent(c, () => GlobalKey());
    }

    final activeCat = sectionNames.contains(_selectedCat)
        ? _selectedCat
        : (sectionNames.isNotEmpty ? sectionNames.first : '');

    return Column(
      children: [
        // Header ghim cố định: Ô tìm kiếm gọn + Thanh danh mục pill rõ ràng, rộng rãi, trượt mượt theo scroll
        Container(
          decoration: const BoxDecoration(
            color: FoodBeerColors.cream,
            border: Border(
              bottom: BorderSide(color: FoodBeerColors.border, width: 1),
            ),
          ),
          padding: const EdgeInsets.only(top: 10, bottom: 10),
          child: Column(
            children: [
              // Ô tìm kiếm bo góc vừa phải tinh gọn
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Container(
                  height: 40,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: TextField(
                    controller: _menuSearchCtrl,
                    onChanged: (v) => setState(() => _search = v),
                    style: const TextStyle(fontSize: 13.5, color: FoodBeerColors.espresso),
                    decoration: InputDecoration(
                      hintText: 'Tìm món ăn, bia thủ công, hải sản...',
                      hintStyle: const TextStyle(fontSize: 13, color: FoodBeerColors.subtle),
                      prefixIcon: const Icon(
                        Icons.search_rounded,
                        size: 19,
                        color: FoodBeerColors.muted,
                      ),
                      suffixIcon: _search.isNotEmpty
                          ? IconButton(
                              padding: EdgeInsets.zero,
                              icon: const Icon(Icons.close_rounded, size: 16),
                              onPressed: () {
                                _menuSearchCtrl.clear();
                                setState(() => _search = '');
                              },
                            )
                          : null,
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      filled: false,
                      contentPadding: const EdgeInsets.symmetric(vertical: 10),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),

              // Thanh danh mục dạng thẻ pill bo tròn rộng rãi — trượt sát mép màn hình & tự nhảy theo scroll
              if (sectionNames.isNotEmpty)
                SizedBox(
                  key: _menuTabBarKey,
                  width: double.infinity,
                  child: SingleChildScrollView(
                    controller: _menuTabScrollCtrl,
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    child: Row(
                      children: sectionNames.map((c) {
                        final isActive = activeCat == c;
                        final count = grouped[c]?.length ?? 0;
                        return GestureDetector(
                          key: _menuPillKeys[c],
                          onTap: () => _jumpToMenuCategory(c),
                          behavior: HitTestBehavior.opaque,
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 200),
                            curve: Curves.easeOutCubic,
                            margin: const EdgeInsets.only(right: 8),
                            padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
                            decoration: BoxDecoration(
                              color: isActive ? FoodBeerColors.terracotta : Colors.white,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: isActive
                                    ? FoodBeerColors.terracotta
                                    : FoodBeerColors.border,
                                width: 1.2,
                              ),
                              boxShadow: isActive
                                  ? [
                                      BoxShadow(
                                        color: FoodBeerColors.terracotta
                                            .withValues(alpha: 0.24),
                                        blurRadius: 8,
                                        offset: const Offset(0, 3),
                                      ),
                                    ]
                                  : null,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  c,
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight:
                                        isActive ? FontWeight.w800 : FontWeight.w700,
                                    color: isActive
                                        ? Colors.white
                                        : FoodBeerColors.espresso,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 6, vertical: 1.5),
                                  decoration: BoxDecoration(
                                    color: isActive
                                        ? Colors.white.withValues(alpha: 0.22)
                                        : FoodBeerColors.cream,
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Text(
                                    '$count',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w800,
                                      color: isActive
                                          ? Colors.white
                                          : FoodBeerColors.muted,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ),
            ],
          ),
        ),

        // Lưới ảnh món ăn 2 cột gọn gàng — NotificationListener bắt sự kiện cuộn trực tiếp theo từng frame
        Expanded(
          child: Container(
            key: _menuViewportKey,
            child: NotificationListener<ScrollNotification>(
              onNotification: (notification) {
                if (notification is ScrollUpdateNotification ||
                    notification is ScrollEndNotification) {
                  _syncActiveMenuCategory();
                }
                return false;
              },
              child: RefreshIndicator(
                onRefresh: _loadData,
                child: SingleChildScrollView(
                  controller: _menuScrollCtrl,
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
                  child: sectionNames.isEmpty
                      ? Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(24),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: FoodBeerColors.border),
                          ),
                          child: const Text(
                            'Không tìm thấy món phù hợp.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: FoodBeerColors.muted),
                          ),
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            for (int sIdx = 0; sIdx < sectionNames.length; sIdx++) ...[
                              if (sIdx > 0) const SizedBox(height: 16),
                              // Tiêu đề mục tổng gọn gàng, rõ ràng
                              Container(
                                key: _menuSectionKeys[sectionNames[sIdx]],
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 3.5,
                                      height: 15,
                                      decoration: BoxDecoration(
                                        color: FoodBeerColors.terracotta,
                                        borderRadius: BorderRadius.circular(99),
                                      ),
                                    ),
                                    const SizedBox(width: 7),
                                    Text(
                                      sectionNames[sIdx],
                                      style: const TextStyle(
                                        fontSize: 15.5,
                                        fontWeight: FontWeight.w900,
                                        letterSpacing: -0.2,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    const SizedBox(width: 7),
                                    Text(
                                      '${grouped[sectionNames[sIdx]]!.length} món',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w600,
                                        color: FoodBeerColors.subtle,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              // Lưới 2 cột ảnh gọn gàng, hiển thị được nhiều món hơn trên 1 màn hình
                              ..._buildDishGridRows(grouped[sectionNames[sIdx]]!),
                            ],
                          ],
                        ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  List<Widget> _buildDishGridRows(List<Map<String, dynamic>> items) {
    final rows = <Widget>[];
    for (int i = 0; i < items.length; i += 2) {
      final left = items[i];
      final right = i + 1 < items.length ? items[i + 1] : null;
      rows.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: _buildMenuPhotoCard(left)),
              const SizedBox(width: 10),
              Expanded(
                child: right != null
                    ? _buildMenuPhotoCard(right)
                    : const SizedBox.shrink(),
              ),
            ],
          ),
        ),
      );
    }
    return rows;
  }

  Widget _buildMenuPhotoCard(Map<String, dynamic> m) {
    final available = m['isAvailable'] != false;
    final isHot = m['requireConfirm'] == true;
    final img = ApiClient.resolveImageUrl(m['imageUrl']?.toString());

    return InkWell(
      onTap: () => _showDishDetailSheet(m),
      borderRadius: BorderRadius.circular(10),
      child: Opacity(
        opacity: available ? 1.0 : 0.62,
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: FoodBeerColors.border),
            boxShadow: [
              BoxShadow(
                color: FoodBeerColors.espresso.withValues(alpha: 0.03),
                blurRadius: 6,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Ảnh tỷ lệ 3:2 gọn đẹp, thấy nhiều món hơn trên màn hình
              AspectRatio(
                aspectRatio: 1.5,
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
                                Icons.restaurant_menu_rounded,
                                size: 26,
                                color: FoodBeerColors.subtle,
                              ),
                            )
                          : const Icon(
                              Icons.restaurant_menu_rounded,
                              size: 26,
                              color: FoodBeerColors.subtle,
                            ),
                    ),
                    if (isHot)
                      Positioned(
                        top: 6,
                        left: 6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: FoodBeerColors.terracotta,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: const Text(
                            '★ HOT',
                            style: TextStyle(
                              fontSize: 8.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.3,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                    if (!available)
                      Container(
                        color: Colors.black.withValues(alpha: 0.45),
                        alignment: Alignment.center,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.65),
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: const Text(
                            'TẠM HẾT',
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.5,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              // Tên món & Giá gọn gàng, đều tăm tắp
              Padding(
                padding: const EdgeInsets.fromLTRB(9, 8, 9, 9),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      height: 32,
                      child: Text(
                        (m['name'] ?? '').toString(),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12.5,
                          height: 1.24,
                          fontWeight: FontWeight.w800,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.baseline,
                      textBaseline: TextBaseline.alphabetic,
                      children: [
                        Text(
                          formatVnd((m['price'] ?? 0) as num),
                          style: const TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w900,
                            fontFeatures: [FontFeature.tabularFigures()],
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                        const SizedBox(width: 2),
                        Expanded(
                          child: Text(
                            '/${m['unit'] ?? 'Phần'}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 10.5,
                              color: FoodBeerColors.subtle,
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
      ),
    );
  }
}
