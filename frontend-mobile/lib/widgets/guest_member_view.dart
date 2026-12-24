import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/api_client.dart';
import '../core/session_storage_service.dart';

/// Màn hình Hội viên & Tích điểm dành cho Khách hàng (tùy chọn đăng nhập bằng SĐT):
/// - Đăng nhập / Đăng ký mới (+10 điểm chào mừng), áp dụng cơ chế 1 App duy nhất (tự đá phiên App cũ)
/// - Xem thẻ hạng thành viên, điểm khả dụng & tiến trình thăng hạng
/// - Đổi điểm nhận Voucher giảm tiền, sao chép mã 1 chạm, xem lịch sử điểm & lịch sử đặt bàn
class GuestMemberView extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic>? initialCustomer;
  final void Function(Map<String, dynamic>? customer) onCustomerChanged;
  final void Function({bool register}) onOpenUnifiedLogin;
  final VoidCallback onOpenBooking;

  const GuestMemberView({
    super.key,
    required this.api,
    this.initialCustomer,
    required this.onCustomerChanged,
    required this.onOpenUnifiedLogin,
    required this.onOpenBooking,
  });

  @override
  State<GuestMemberView> createState() => _GuestMemberViewState();
}

class _GuestMemberViewState extends State<GuestMemberView> {
  bool _loadingDash = false;
  String? _redeemingId;
  int _sectionIdx = 0; // 0: Ưu đãi & Voucher, 1: Lịch sử điểm, 2: Đặt bàn

  Map<String, dynamic>? _dashboard;

  @override
  void initState() {
    super.initState();
    if (widget.api.customerToken != null) {
      _loadDashboard();
    }
  }

  @override
  void didUpdateWidget(covariant GuestMemberView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.api.customerToken != null && _dashboard == null && !_loadingDash) {
      _loadDashboard();
    } else if (widget.api.customerToken == null && _dashboard != null) {
      _dashboard = null;
    }
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? FoodBeerColors.rose : FoodBeerColors.espresso,
      ),
    );
  }

  Future<void> _loadDashboard() async {
    if (widget.api.customerToken == null) return;
    setState(() => _loadingDash = true);
    try {
      final res = await widget.api.get('/customers/me', useCustomerToken: true)
          as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _dashboard = res;
        _loadingDash = false;
      });
      if (res['customer'] is Map<String, dynamic>) {
        widget.onCustomerChanged(res['customer'] as Map<String, dynamic>);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingDash = false);
      _snack(e.toString().replaceFirst('Exception: ', ''), isError: true);
    }
  }

  Future<void> _redeem(Map<String, dynamic> reward) async {
    final id = (reward['id'] ?? '').toString();
    if (_redeemingId != null) return;
    setState(() => _redeemingId = id);
    try {
      final res = await widget.api.post(
        '/customers/redeem',
        {'rewardId': id},
        true,
      ) as Map<String, dynamic>;
      _snack((res['message'] ?? 'Đổi ưu đãi thành công!').toString());
      await _loadDashboard();
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _redeemingId = null);
    }
  }

  Future<void> _confirmLogout() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        title: const Text(
          'Đăng xuất tài khoản?',
          style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
        ),
        content: const Text(
          'Bạn có chắc muốn đăng xuất khỏi tài khoản Hội viên trên thiết bị này?',
          style: TextStyle(fontSize: 13.5, color: FoodBeerColors.muted),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Ở lại'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(
              backgroundColor: FoodBeerColors.rose,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
            ),
            child: const Text('Đăng xuất'),
          ),
        ],
      ),
    );
    if (confirm == true) _logout();
  }

  void _logout() {
    if (widget.api.customerToken != null) {
      widget.api.post('/customers/logout', null, true).catchError((_) {});
    }
    SessionStorageService.instance.clearSession();
    widget.api.customerToken = null;
    widget.api.customerSessionId = null;
    widget.onCustomerChanged(null);
    setState(() {
      _dashboard = null;
    });
  }

  List<Color> _tierColors(String tier) {
    switch (tier) {
      case 'VIP':
        return const [Color(0xFF18120E), Color(0xFF4F3415)];
      case 'GOLD':
        return const [Color(0xFF6B410E), Color(0xFFB87E21)];
      case 'SILVER':
        return const [Color(0xFF3A4048), Color(0xFF69717C)];
      default:
        return const [Color(0xFF231914), Color(0xFF7A3519)];
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.api.customerToken == null) {
      return _buildAuthView();
    }

    if (_loadingDash && _dashboard == null) {
      return const Center(
        child: CircularProgressIndicator(color: FoodBeerColors.terracotta),
      );
    }

    final customer =
        (_dashboard?['customer'] ?? widget.initialCustomer ?? {}) as Map<String, dynamic>;
    final tierInfo = (customer['tierInfo'] ?? {}) as Map<String, dynamic>;
    final points = (customer['points'] ?? 0) as num;
    final lifetimePoints = (customer['lifetimePoints'] ?? 0) as num;
    final tier = (customer['tier'] ?? 'MEMBER').toString();
    final progressPct = ((tierInfo['progressPct'] ?? 0) as num).clamp(0, 100) / 100.0;

    final rewards = (_dashboard?['rewardCatalog'] as List? ?? []);
    final vouchers = (_dashboard?['vouchers'] as List? ?? []);
    final activeVouchers = vouchers.where((v) => v['status'] == 'ACTIVE').toList();
    final txList = (_dashboard?['pointTransactions'] as List? ?? []);
    final reservations = (_dashboard?['reservations'] as List? ?? []);

    return RefreshIndicator(
      color: FoodBeerColors.terracotta,
      onRefresh: _loadDashboard,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 32),
        children: [
          // 1. Thẻ Thành viên
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: _tierColors(tier),
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(7),
                      ),
                      child: Text(
                        '${tierInfo['label'] ?? tier} • ${tierInfo['bonusLabel'] ?? '10k = 1đ'}',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    const Text(
                      'FOODBEER CLUB',
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.1,
                        color: Colors.white54,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (customer['fullName'] ?? '').toString(),
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'SĐT: ${customer['phone'] ?? ''}',
                            style: const TextStyle(
                              fontSize: 12.5,
                              color: Colors.white70,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        const Text(
                          'Điểm khả dụng',
                          style: TextStyle(fontSize: 10.5, color: Colors.white70),
                        ),
                        Text(
                          '$points điểm',
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFFFCD34D),
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Tích lũy: $lifetimePointsđ',
                      style: const TextStyle(fontSize: 11, color: Colors.white70),
                    ),
                    Text(
                      tierInfo['nextTierLabel'] != null
                          ? 'Còn ${tierInfo['pointsToNext']}đ lên ${tierInfo['nextTierLabel']}'
                          : 'Hạng cao nhất (VIP)',
                      style: const TextStyle(fontSize: 11, color: Colors.white70),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    value: progressPct,
                    minHeight: 6,
                    backgroundColor: Colors.white.withValues(alpha: 0.18),
                    valueColor: const AlwaysStoppedAnimation(Color(0xFFFCD34D)),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 12),

          // 2. Sliding 3-Tab Switcher
          Container(
            height: 38,
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: const Color(0xFFF3EFEA),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                _segTab(0, 'Ưu đãi (${activeVouchers.length})'),
                _segTab(1, 'Lịch sử điểm'),
                _segTab(2, 'Đặt bàn (${reservations.length})'),
              ],
            ),
          ),

          const SizedBox(height: 14),

          if (_sectionIdx == 0) ...[
            if (activeVouchers.isNotEmpty) ...[
              const Text(
                'Voucher sẵn sàng sử dụng',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: FoodBeerColors.espresso,
                ),
              ),
              const SizedBox(height: 8),
              ...activeVouchers.map((raw) {
                final v = raw as Map<String, dynamic>;
                final code = (v['code'] ?? '').toString();
                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: FoodBeerColors.terracotta.withValues(alpha: 0.35),
                    ),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              (v['title'] ?? '').toString(),
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'Mã: $code • Đơn từ ${formatVnd((v['minOrderAmount'] ?? 0) as num)}',
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: FoodBeerColors.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      FilledButton(
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: code));
                          _snack('Đã sao chép mã $code!');
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: FoodBeerColors.terracottaSoft,
                          foregroundColor: FoodBeerColors.terracotta,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        child: const Text(
                          'Copy mã',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                );
              }),
              const SizedBox(height: 10),
            ],
            const Text(
              'Đổi điểm nhận Voucher',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: FoodBeerColors.espresso,
              ),
            ),
            const SizedBox(height: 8),
            ...rewards.map((raw) {
              final r = raw as Map<String, dynamic>;
              final cost = (r['pointsCost'] ?? 0) as num;
              final canRedeem = points >= cost;
              final isBusy = _redeemingId == r['id'];
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(13),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (r['title'] ?? '').toString(),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            (r['subtitle'] ?? '').toString(),
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                          const SizedBox(height: 5),
                          Text(
                            'Cần $cost điểm',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.terracotta,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    FilledButton(
                      onPressed: (canRedeem && !isBusy) ? () => _redeem(r) : null,
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.espresso,
                        disabledBackgroundColor: const Color(0xFFF3EFEA),
                        disabledForegroundColor: FoodBeerColors.subtle,
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(9),
                        ),
                      ),
                      child: Text(
                        isBusy ? '...' : (canRedeem ? 'Đổi ngay' : 'Thiếu điểm'),
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
              );
            }),
          ] else if (_sectionIdx == 1) ...[
            if (txList.isEmpty)
              _emptyBox('Chưa có giao dịch điểm nào.')
            else
              Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Column(
                  children: [
                    for (int i = 0; i < txList.length; i++) ...[
                      if (i > 0) const Divider(height: 1, color: FoodBeerColors.borderSoft),
                      Builder(
                        builder: (_) {
                          final tx = txList[i] as Map<String, dynamic>;
                          final pts = (tx['points'] ?? 0) as num;
                          final pos = pts >= 0;
                          return Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (tx['note'] ?? '').toString(),
                                        style: const TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600,
                                          color: FoodBeerColors.espresso,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        (tx['createdAt'] ?? '').toString().split('T').first,
                                        style: const TextStyle(
                                          fontSize: 11,
                                          color: FoodBeerColors.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Text(
                                  pos ? '+$ptsđ' : '$ptsđ',
                                  style: TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w700,
                                    fontFeatures: const [FontFeature.tabularFigures()],
                                    color: pos
                                        ? FoodBeerColors.emerald
                                        : FoodBeerColors.terracotta,
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                    ],
                  ],
                ),
              ),
          ] else ...[
            if (reservations.isEmpty)
              Column(
                children: [
                  _emptyBox('Chưa có lịch đặt bàn nào với SĐT này.'),
                  const SizedBox(height: 10),
                  FilledButton(
                    onPressed: widget.onOpenBooking,
                    style: FilledButton.styleFrom(
                      backgroundColor: FoodBeerColors.espresso,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                    child: const Text('Đặt bàn ngay'),
                  ),
                ],
              )
            else
              ...reservations.map((raw) {
                final r = raw as Map<String, dynamic>;
                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(13),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: FoodBeerColors.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            (r['code'] ?? '').toString(),
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.terracotta,
                            ),
                          ),
                          Text(
                            (r['status'] ?? '').toString(),
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${r['zone'] ?? 'Sân vườn'} • ${r['guestCount'] ?? 4} khách',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Giờ hẹn: ${(r['reservedAt'] ?? '').toString().replaceFirst('T', ' ').substring(0, 16)}',
                        style: const TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                      ),
                    ],
                  ),
                );
              }),
          ],

          const SizedBox(height: 18),
          SizedBox(
            height: 46,
            child: OutlinedButton.icon(
              onPressed: _confirmLogout,
              icon: const Icon(Icons.logout_rounded, size: 18, color: FoodBeerColors.rose),
              label: const Text(
                'Đăng xuất tài khoản',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: FoodBeerColors.rose,
                ),
              ),
              style: OutlinedButton.styleFrom(
                backgroundColor: Colors.white,
                side: const BorderSide(color: Color(0xFFFECDD3)),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _segTab(int idx, String label) {
    final active = _sectionIdx == idx;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _sectionIdx = idx),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOutCubic,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? Colors.white : Colors.transparent,
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: active ? FontWeight.w700 : FontWeight.w600,
              color: active ? FoodBeerColors.espresso : FoodBeerColors.muted,
            ),
          ),
        ),
      ),
    );
  }

  Widget _emptyBox(String text) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: const TextStyle(fontSize: 13, color: FoodBeerColors.muted),
      ),
    );
  }

  Widget _buildAuthView() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFF231914), Color(0xFF7A3519)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(14),
          ),
          child: const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'FOODBEER MEMBER CLUB',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 1.2,
                  color: Color(0xFFFCD34D),
                ),
              ),
              SizedBox(height: 6),
              Text(
                'Tích điểm hóa đơn & Đổi Voucher ưu đãi',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                  height: 1.25,
                ),
              ),
              SizedBox(height: 6),
              Text(
                'Đăng nhập tại cổng chung FoodBeer (hỗ trợ cả Hội viên & Nhân sự) để tích điểm 10.000đ = 1 điểm và lưu lịch sử đặt bàn.',
                style: TextStyle(fontSize: 12.5, color: Colors.white70, height: 1.45),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: FoodBeerColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(
                height: 46,
                child: FilledButton(
                  onPressed: () => widget.onOpenUnifiedLogin(register: false),
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.espresso,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  child: const Text(
                    'Đăng nhập',
                    style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                height: 46,
                child: OutlinedButton(
                  onPressed: () => widget.onOpenUnifiedLogin(register: true),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: FoodBeerColors.terracotta,
                    side: const BorderSide(color: FoodBeerColors.terracotta),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  child: const Text(
                    'Đăng ký thẻ Thành viên (+10 điểm)',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              const Row(
                children: [
                  Expanded(
                    child: Column(
                      children: [
                        Text('10k = 1đ',
                            style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso)),
                        Text('Tích tự động',
                            style: TextStyle(fontSize: 11, color: FoodBeerColors.muted)),
                      ],
                    ),
                  ),
                  Expanded(
                    child: Column(
                      children: [
                        Text('Đến +30%',
                            style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.terracotta)),
                        Text('Thưởng VIP',
                            style: TextStyle(fontSize: 11, color: FoodBeerColors.muted)),
                      ],
                    ),
                  ),
                  Expanded(
                    child: Column(
                      children: [
                        Text('Voucher 200k',
                            style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso)),
                        Text('Đổi tức thì',
                            style: TextStyle(fontSize: 11, color: FoodBeerColors.muted)),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
