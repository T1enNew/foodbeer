import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../core/api_client.dart';

class _RankSpec {
  final String key;
  final String label;
  final String shortLabel;
  final int minPoints;
  final String bonusLabel;
  final String multiplierText;
  final String tagline;
  final List<Color> gradient;
  final Color borderColor;
  final Color accentColor;
  final Color glowColor;
  final IconData icon;
  final List<String> perks;

  const _RankSpec({
    required this.key,
    required this.label,
    required this.shortLabel,
    required this.minPoints,
    required this.bonusLabel,
    required this.multiplierText,
    required this.tagline,
    required this.gradient,
    required this.borderColor,
    required this.accentColor,
    required this.glowColor,
    required this.icon,
    required this.perks,
  });
}

const List<_RankSpec> _kRanks = [
  _RankSpec(
    key: 'MEMBER',
    label: 'Thành viên',
    shortLabel: 'Thành viên',
    minPoints: 0,
    bonusLabel: '10.000đ = 1 điểm',
    multiplierText: 'x1.0',
    tagline: 'Khởi đầu hành trình thưởng thức bia thủ công & bếp nướng than hoa.',
    gradient: [Color(0xFF221712), Color(0xFF3B261C), Color(0xFF7C3419)],
    borderColor: Color(0xFF9E4C28),
    accentColor: Color(0xFFFCD34D),
    glowColor: Color(0xFFF97316),
    icon: Icons.local_fire_department_rounded,
    perks: [
      'Tích điểm tự động 10.000đ = 1 điểm mọi hóa đơn',
      'Đổi điểm nhận Voucher giảm giá trực tiếp từ 30.000đ',
      'Lưu thông tin đặt bàn nhanh & quản lý lịch sử giao dịch',
    ],
  ),
  _RankSpec(
    key: 'SILVER',
    label: 'Hạng Bạc',
    shortLabel: 'Bạc',
    minPoints: 100,
    bonusLabel: '+10% điểm thưởng',
    multiplierText: 'x1.1',
    tagline: 'Đặc quyền khách quen với tốc độ tích điểm nhanh hơn & ưu tiên chọn bàn.',
    gradient: [Color(0xFF232830), Color(0xFF464F5C), Color(0xFF758091)],
    borderColor: Color(0xFFCBD5E1),
    accentColor: Color(0xFFF1F5F9),
    glowColor: Color(0xFFE2E8F0),
    icon: Icons.verified_user_rounded,
    perks: [
      'Thưởng thêm +10% điểm tích lũy trên mỗi hóa đơn',
      'Ưu tiên sắp xếp bàn Sân vườn & Phòng lạnh giờ cao điểm',
      'Quà tặng đồ uống chào mừng vào tháng sinh nhật',
    ],
  ),
  _RankSpec(
    key: 'GOLD',
    label: 'Hạng Vàng',
    shortLabel: 'Vàng',
    minPoints: 300,
    bonusLabel: '+20% điểm thưởng',
    multiplierText: 'x1.2',
    tagline: 'Trải nghiệm nâng tầm với điểm thưởng vượt trội & ưu đãi tiệc nhóm riêng.',
    gradient: [Color(0xFF4B2C08), Color(0xFF8E5810), Color(0xFFC88E26)],
    borderColor: Color(0xFFFDE047),
    accentColor: Color(0xFFFEF08A),
    glowColor: Color(0xFFFACC15),
    icon: Icons.workspace_premium_rounded,
    perks: [
      'Thưởng thêm +20% điểm tích lũy trên mỗi hóa đơn',
      'Ưu tiên giữ bàn vị trí đẹp & hỗ trợ setup tiệc nhóm',
      'Ưu đãi đặc biệt dịp sinh nhật & sự kiện FoodBeer',
    ],
  ),
  _RankSpec(
    key: 'VIP',
    label: 'Hạng VIP',
    shortLabel: 'VIP',
    minPoints: 700,
    bonusLabel: '+30% điểm thưởng',
    multiplierText: 'x1.3',
    tagline: 'Đỉnh cao FoodBeer Club — đặc quyền tối đa, phục vụ riêng & phòng VIP ưu tiên.',
    gradient: [Color(0xFF0F0C0A), Color(0xFF261B11), Color(0xFF5C3D15)],
    borderColor: Color(0xFFD4A243),
    accentColor: Color(0xFFFDE68A),
    glowColor: Color(0xFFEAB308),
    icon: Icons.military_tech_rounded,
    perks: [
      'Thưởng tối đa +30% điểm tích lũy trên toàn bộ hóa đơn',
      'Ưu tiên giữ Phòng VIP & hỗ trợ điều phối bàn riêng',
      'Đặc quyền tham gia sự kiện thử bia thủ công giới hạn',
    ],
  ),
];

/// Thẻ Thành viên sống động hỗ trợ:
/// - Chuyển đổi & chạy trình diễn xem trước 4 hạng (Thành viên -> Bạc -> Vàng -> VIP)
/// - Hiệu ứng ánh kim quét, hạt sáng nổi & radar nhấp nháy tương thích từng hạng
/// - Bản đồ hành trình 4 mốc hiển thị chính xác vị trí "Bạn ở đây"
class MemberRankCard extends StatefulWidget {
  final Map<String, dynamic> customer;

  const MemberRankCard({super.key, required this.customer});

  @override
  State<MemberRankCard> createState() => _MemberRankCardState();
}

class _MemberRankCardState extends State<MemberRankCard>
    with TickerProviderStateMixin {
  late final AnimationController _sheenCtrl;
  late final AnimationController _pulseCtrl;
  late final AnimationController _autoBarCtrl;

  late String _selectedTier;
  bool _autoPlaying = false;
  Timer? _autoTimer;

  String get _actualTier {
    final raw = (widget.customer['tier'] ?? 'MEMBER').toString();
    if (raw == 'SILVER' || raw == 'GOLD' || raw == 'VIP') return raw;
    return 'MEMBER';
  }

  num get _lifetimePoints => (widget.customer['lifetimePoints'] ?? 0) as num;
  num get _points => (widget.customer['points'] ?? 0) as num;

  @override
  void initState() {
    super.initState();
    _selectedTier = _actualTier;

    _sheenCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 4200),
    )..repeat();

    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2000),
    )..repeat();

    _autoBarCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2800),
    );
  }

  @override
  void didUpdateWidget(covariant MemberRankCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    final prevActual = (oldWidget.customer['tier'] ?? 'MEMBER').toString();
    if (prevActual != _actualTier && !_autoPlaying) {
      _selectedTier = _actualTier;
    }
  }

  @override
  void dispose() {
    _autoTimer?.cancel();
    _sheenCtrl.dispose();
    _pulseCtrl.dispose();
    _autoBarCtrl.dispose();
    super.dispose();
  }

  double _computeRoadmapProgress(num pts) {
    final p = pts.toDouble().clamp(0.0, 700.0);
    if (p >= 700) return 1.0;
    if (p >= 300) return (2.0 / 3.0) + ((p - 300) / 400.0) * (1.0 / 3.0);
    if (p >= 100) return (1.0 / 3.0) + ((p - 100) / 200.0) * (1.0 / 3.0);
    return (p / 100.0) * (1.0 / 3.0);
  }

  void _selectTier(String key) {
    _stopAutoPreview();
    setState(() => _selectedTier = key);
  }

  void _toggleAutoPreview() {
    if (_autoPlaying) {
      _stopAutoPreview();
      return;
    }
    final curIdx = _kRanks.indexWhere((r) => r.key == _selectedTier);
    final nextIdx = (curIdx + 1) % _kRanks.length;
    setState(() {
      _autoPlaying = true;
      _selectedTier = _kRanks[nextIdx].key;
    });
    _autoBarCtrl.forward(from: 0);
    _autoTimer?.cancel();
    _autoTimer = Timer.periodic(const Duration(milliseconds: 2800), (_) {
      if (!mounted) return;
      final idx = _kRanks.indexWhere((r) => r.key == _selectedTier);
      setState(() {
        _selectedTier = _kRanks[(idx + 1) % _kRanks.length].key;
      });
      _autoBarCtrl.forward(from: 0);
    });
  }

  void _stopAutoPreview() {
    _autoTimer?.cancel();
    _autoTimer = null;
    _autoBarCtrl.stop();
    _autoBarCtrl.reset();
    if (_autoPlaying) {
      setState(() => _autoPlaying = false);
    }
  }

  void _resetToMyTier() {
    _stopAutoPreview();
    setState(() => _selectedTier = _actualTier);
  }

  @override
  Widget build(BuildContext context) {
    final displayed = _kRanks.firstWhere(
      (r) => r.key == _selectedTier,
      orElse: () => _kRanks.first,
    );
    final actual = _kRanks.firstWhere(
      (r) => r.key == _actualTier,
      orElse: () => _kRanks.first,
    );
    final actualIdx = _kRanks.indexOf(actual);
    final displayedIdx = _kRanks.indexOf(displayed);
    final isPreviewing = displayed.key != actual.key;
    final tierInfo = (widget.customer['tierInfo'] ?? {}) as Map<String, dynamic>;

    final roadmapPos = _computeRoadmapProgress(_lifetimePoints);
    final pointsNeeded = math.max(0, displayed.minPoints - _lifetimePoints.toInt());
    final isUnlocked = _lifetimePoints >= displayed.minPoints;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 1. Hàng nút chọn hạng xem trước & chạy trình diễn
        Row(
          children: [
            Expanded(
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: _kRanks.map((rank) {
                    final selected = rank.key == _selectedTier;
                    final isMine = rank.key == _actualTier;
                    return Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: GestureDetector(
                        onTap: () => _selectTier(rank.key),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          curve: Curves.easeOutCubic,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: selected ? FoodBeerColors.espresso : Colors.white,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: selected
                                  ? FoodBeerColors.espresso
                                  : FoodBeerColors.border,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                rank.icon,
                                size: 13.5,
                                color: selected
                                    ? const Color(0xFFFCD34D)
                                    : FoodBeerColors.muted,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                rank.shortLabel,
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: selected
                                      ? Colors.white
                                      : FoodBeerColors.espresso,
                                ),
                              ),
                              if (isMine) ...[
                                const SizedBox(width: 5),
                                Container(
                                  width: 6,
                                  height: 6,
                                  decoration: const BoxDecoration(
                                    color: FoodBeerColors.emerald,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ),
            const SizedBox(width: 6),
            GestureDetector(
              onTap: _toggleAutoPreview,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: _autoPlaying ? FoodBeerColors.terracotta : Colors.white,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: _autoPlaying
                        ? FoodBeerColors.terracotta
                        : FoodBeerColors.border,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _autoPlaying
                          ? Icons.pause_rounded
                          : Icons.play_arrow_rounded,
                      size: 15,
                      color:
                          _autoPlaying ? Colors.white : FoodBeerColors.espresso,
                    ),
                    const SizedBox(width: 3),
                    Text(
                      _autoPlaying ? 'Dừng' : 'Xem thử',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: _autoPlaying
                            ? Colors.white
                            : FoodBeerColors.espresso,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),

        const SizedBox(height: 10),

        // 2. THẺ THÀNH VIÊN ĐỘNG (ánh kim quét + hào quang + hạt sáng + bản đồ vị trí)
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 500),
            curve: Curves.easeOutCubic,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: displayed.gradient,
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: displayed.borderColor.withValues(alpha: 0.65),
                width: 1.2,
              ),
              boxShadow: [
                BoxShadow(
                  color: displayed.gradient.first.withValues(alpha: 0.28),
                  blurRadius: 18,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Stack(
              children: [
                // Hào quang động tương thích từng hạng
                Positioned.fill(
                  child: AnimatedBuilder(
                    animation: _sheenCtrl,
                    builder: (context, _) {
                      final t = _sheenCtrl.value;
                      final wave = math.sin(t * 2 * math.pi);
                      return CustomPaint(
                        painter: _RankAmbientPainter(
                          progress: t,
                          wave: wave,
                          glowColor: displayed.glowColor,
                          accentColor: displayed.accentColor,
                          sparkleCount: displayedIdx == 0
                              ? 3
                              : displayedIdx == 1
                                  ? 4
                                  : 6,
                        ),
                      );
                    },
                  ),
                ),

                // Thanh tiến độ auto-preview siêu mảnh ở cạnh trên
                if (_autoPlaying)
                  Positioned(
                    top: 0,
                    left: 0,
                    right: 0,
                    child: AnimatedBuilder(
                      animation: _autoBarCtrl,
                      builder: (_, __) => FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: _autoBarCtrl.value,
                        child: Container(
                          height: 3,
                          color: displayed.accentColor,
                        ),
                      ),
                    ),
                  ),

                // Nội dung chính trên mặt thẻ
                Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Hàng badge hạng + trạng thái xem trước / hiện tại
                      Row(
                        children: [
                          AnimatedSwitcher(
                            duration: const Duration(milliseconds: 280),
                            child: Container(
                              key: ValueKey('badge_${displayed.key}'),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 9,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(7),
                                border: Border.all(
                                  color: displayed.accentColor
                                      .withValues(alpha: 0.35),
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    displayed.icon,
                                    size: 13.5,
                                    color: displayed.accentColor,
                                  ),
                                  const SizedBox(width: 5),
                                  Text(
                                    '${displayed.label} • ${displayed.bonusLabel}',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                      color: Colors.white,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const Spacer(),
                          if (isPreviewing)
                            GestureDetector(
                              onTap: _resetToMyTier,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.35),
                                  borderRadius: BorderRadius.circular(7),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.24),
                                  ),
                                ),
                                child: const Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.replay_rounded,
                                      size: 12,
                                      color: Colors.white,
                                    ),
                                    SizedBox(width: 4),
                                    Text(
                                      'Hạng của tôi',
                                      style: TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w600,
                                        color: Colors.white,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            )
                          else
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: FoodBeerColors.emerald
                                    .withValues(alpha: 0.24),
                                borderRadius: BorderRadius.circular(7),
                                border: Border.all(
                                  color: FoodBeerColors.emerald
                                      .withValues(alpha: 0.5),
                                ),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.my_location_rounded,
                                    size: 11.5,
                                    color: Color(0xFF6EE7B7),
                                  ),
                                  SizedBox(width: 4),
                                  Text(
                                    'Hạng hiện tại',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w600,
                                      color: Color(0xFFD1FAE5),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),

                      const SizedBox(height: 14),

                      // Tên thành viên + điểm khả dụng
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (widget.customer['fullName'] ?? '')
                                      .toString(),
                                  style: const TextStyle(
                                    fontSize: 19,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  'SĐT: ${widget.customer['phone'] ?? ''}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Colors.white70,
                                    fontFeatures: [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 11,
                              vertical: 7,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.26),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.14),
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                const Text(
                                  'Điểm khả dụng',
                                  style: TextStyle(
                                    fontSize: 10,
                                    color: Colors.white70,
                                  ),
                                ),
                                Text(
                                  '$_points điểm',
                                  style: TextStyle(
                                    fontSize: 19,
                                    fontWeight: FontWeight.w800,
                                    color: displayed.accentColor,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),

                      const SizedBox(height: 14),
                      Divider(
                        height: 1,
                        color: Colors.white.withValues(alpha: 0.14),
                      ),
                      const SizedBox(height: 12),

                      // Dòng vị trí hiện tại
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Bạn ở: ${actual.label} ($_lifetimePointsđ)',
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: Colors.white,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                          Flexible(
                            child: Text(
                              tierInfo['nextTierLabel'] != null
                                  ? 'Còn ${tierInfo['pointsToNext']}đ lên ${tierInfo['nextTierLabel']}'
                                  : 'Đạt hạng cao nhất!',
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 11,
                                color: Colors.white70,
                              ),
                            ),
                          ),
                        ],
                      ),

                      const SizedBox(height: 14),

                      // Thanh hành trình sống động có radar marker đúng vị trí điểm
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final trackW = constraints.maxWidth - 20;
                          final dotX = 10 + (trackW * roadmapPos);
                          return SizedBox(
                            height: 26,
                            child: Stack(
                              clipBehavior: Clip.none,
                              alignment: Alignment.centerLeft,
                              children: [
                                // Nền track
                                Positioned(
                                  left: 10,
                                  right: 10,
                                  child: Container(
                                    height: 6,
                                    decoration: BoxDecoration(
                                      color:
                                          Colors.white.withValues(alpha: 0.16),
                                      borderRadius: BorderRadius.circular(99),
                                    ),
                                  ),
                                ),
                                // Phần đã đi qua (animate mượt)
                                Positioned(
                                  left: 10,
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 550),
                                    curve: Curves.easeOutCubic,
                                    width: math.max(8, trackW * roadmapPos),
                                    height: 6,
                                    decoration: BoxDecoration(
                                      gradient: LinearGradient(
                                        colors: [
                                          displayed.glowColor,
                                          displayed.accentColor,
                                        ],
                                      ),
                                      borderRadius: BorderRadius.circular(99),
                                    ),
                                  ),
                                ),
                                // Chấm radar sống động đánh dấu "Bạn ở đây"
                                Positioned(
                                  left: dotX - 13,
                                  child: AnimatedBuilder(
                                    animation: _pulseCtrl,
                                    builder: (_, __) {
                                      final scale =
                                          0.9 + (_pulseCtrl.value * 1.1);
                                      final opacity =
                                          (1.0 - _pulseCtrl.value).clamp(0.0, 1.0);
                                      return SizedBox(
                                        width: 26,
                                        height: 26,
                                        child: Stack(
                                          alignment: Alignment.center,
                                          children: [
                                            Transform.scale(
                                              scale: scale,
                                              child: Container(
                                                width: 14,
                                                height: 14,
                                                decoration: BoxDecoration(
                                                  shape: BoxShape.circle,
                                                  color: actual.accentColor
                                                      .withValues(
                                                          alpha: opacity * 0.6),
                                                ),
                                              ),
                                            ),
                                            Container(
                                              width: 12,
                                              height: 12,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                color: Colors.white,
                                                border: Border.all(
                                                  color:
                                                      FoodBeerColors.espresso,
                                                  width: 2,
                                                ),
                                                boxShadow: [
                                                  BoxShadow(
                                                    color: actual.accentColor
                                                        .withValues(alpha: 0.9),
                                                    blurRadius: 8,
                                                  ),
                                                ],
                                              ),
                                            ),
                                          ],
                                        ),
                                      );
                                    },
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),

                      const SizedBox(height: 8),

                      // 4 mốc hạng bấm trực tiếp để xem trước
                      Row(
                        children: List.generate(_kRanks.length, (i) {
                          final r = _kRanks[i];
                          final isSelected = r.key == _selectedTier;
                          final isMine = i == actualIdx;
                          final reached = _lifetimePoints >= r.minPoints;
                          return Expanded(
                            child: GestureDetector(
                              onTap: () => _selectTier(r.key),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 220),
                                margin: EdgeInsets.only(
                                  left: i == 0 ? 0 : 4,
                                  right: i == _kRanks.length - 1 ? 0 : 4,
                                ),
                                padding: const EdgeInsets.symmetric(
                                  vertical: 7,
                                  horizontal: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: isSelected
                                      ? Colors.white.withValues(alpha: 0.18)
                                      : Colors.black.withValues(alpha: 0.18),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: isSelected
                                        ? Colors.white.withValues(alpha: 0.45)
                                        : Colors.white.withValues(alpha: 0.1),
                                  ),
                                ),
                                child: Column(
                                  children: [
                                    Stack(
                                      clipBehavior: Clip.none,
                                      children: [
                                        Icon(
                                          r.icon,
                                          size: 16,
                                          color: (isSelected || isMine)
                                              ? displayed.accentColor
                                              : (reached
                                                  ? Colors.white
                                                  : Colors.white54),
                                        ),
                                        if (reached)
                                          Positioned(
                                            right: -6,
                                            top: -4,
                                            child: Container(
                                              width: 11,
                                              height: 11,
                                              decoration: const BoxDecoration(
                                                color: FoodBeerColors.emerald,
                                                shape: BoxShape.circle,
                                              ),
                                              child: const Icon(
                                                Icons.check,
                                                size: 8,
                                                color: Colors.white,
                                              ),
                                            ),
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      r.shortLabel,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w700,
                                        color: Colors.white,
                                      ),
                                    ),
                                    Text(
                                      '${r.minPoints}đ',
                                      style: const TextStyle(
                                        fontSize: 9.5,
                                        color: Colors.white70,
                                        fontFeatures: [
                                          FontFeature.tabularFigures(),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),

        const SizedBox(height: 10),

        // 3. Thẻ quyền lợi tương ứng hạng đang xem (chuyển mượt với AnimatedSwitcher)
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 260),
          switchInCurve: Curves.easeOutCubic,
          child: Container(
            key: ValueKey('perks_${displayed.key}'),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      displayed.icon,
                      size: 16,
                      color: FoodBeerColors.terracotta,
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        'Đặc quyền ${displayed.label} (${displayed.bonusLabel})',
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: isUnlocked
                            ? const Color(0xFFECFDF5)
                            : const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        isUnlocked
                            ? (displayed.key == actual.key
                                ? 'Đang sở hữu'
                                : 'Đã mở khóa')
                            : '+$pointsNeededđ để lên',
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                          color: isUnlocked
                              ? FoodBeerColors.emerald
                              : const Color(0xFFB45309),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ...displayed.perks.map(
                  (p) => Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Padding(
                          padding: EdgeInsets.only(top: 2),
                          child: Icon(
                            Icons.check_circle_rounded,
                            size: 13,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            p,
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: FoodBeerColors.muted,
                              height: 1.35,
                            ),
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
      ],
    );
  }
}

class _RankAmbientPainter extends CustomPainter {
  final double progress;
  final double wave;
  final Color glowColor;
  final Color accentColor;
  final int sparkleCount;

  const _RankAmbientPainter({
    required this.progress,
    required this.wave,
    required this.glowColor,
    required this.accentColor,
    required this.sparkleCount,
  });

  @override
  void paint(Canvas canvas, Size size) {
    // 1. Vầng sáng môi trường trôi chậm góc trên phải
    final orbCenter = Offset(
      size.width * 0.85 + wave * 12,
      size.height * 0.15 - wave * 8,
    );
    final orbPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          glowColor.withValues(alpha: 0.34),
          glowColor.withValues(alpha: 0.0),
        ],
      ).createShader(Rect.fromCircle(center: orbCenter, radius: 130));
    canvas.drawCircle(orbCenter, 130, orbPaint);

    // 2. Dải ánh kim quét chéo mặt thẻ
    final sheenX = -size.width * 0.5 + progress * (size.width * 2.2);
    final sheenRect = Rect.fromLTWH(sheenX, -40, size.width * 0.42, size.height + 80);
    canvas.save();
    canvas.translate(sheenRect.center.dx, sheenRect.center.dy);
    canvas.rotate(0.32);
    canvas.translate(-sheenRect.center.dx, -sheenRect.center.dy);
    final sheenPaint = Paint()
      ..shader = LinearGradient(
        colors: [
          Colors.white.withValues(alpha: 0.0),
          accentColor.withValues(alpha: 0.22),
          Colors.white.withValues(alpha: 0.0),
        ],
      ).createShader(sheenRect);
    canvas.drawRect(sheenRect, sheenPaint);
    canvas.restore();

    // 3. Hạt sáng nhỏ bay nhẹ
    const seeds = [
      Offset(0.14, 0.22),
      Offset(0.76, 0.28),
      Offset(0.32, 0.54),
      Offset(0.58, 0.18),
      Offset(0.88, 0.52),
      Offset(0.68, 0.64),
    ];
    for (int i = 0; i < math.min(sparkleCount, seeds.length); i++) {
      final phase = (progress + i * 0.19) % 1.0;
      final opacity = math.sin(phase * math.pi).clamp(0.0, 1.0);
      final pos = Offset(
        size.width * seeds[i].dx + math.sin(phase * math.pi) * 6,
        size.height * seeds[i].dy - phase * 14,
      );
      final dotPaint = Paint()
        ..color = accentColor.withValues(alpha: opacity * 0.72);
      canvas.drawCircle(pos, i.isEven ? 2.1 : 1.5, dotPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _RankAmbientPainter oldDelegate) {
    return oldDelegate.progress != progress ||
        oldDelegate.glowColor != glowColor ||
        oldDelegate.sparkleCount != sparkleCount;
  }
}
