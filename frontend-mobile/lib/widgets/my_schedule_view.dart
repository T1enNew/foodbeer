import 'package:flutter/material.dart';
import '../core/api_client.dart';
import 'role_hub_widgets.dart';

/// Màn hình Lịch làm việc cá nhân hiện đại trên Mobile (iOS & Android):
/// - Thẻ tổng quan ca hôm nay + 3 chỉ số tuần (Số ca, Tổng giờ, Hoàn thành) + chấm công 1 chạm
/// - Dải lịch tuần 7 ngày cân đối trên đúng 1 hàng (T2 -> CN) + thẻ Agenda ngày đang chọn
/// - Danh sách ca làm việc theo 3 bộ lọc (Tuần đang xem / Sắp tới / Tất cả)
class MyScheduleView extends StatefulWidget {
  final List<dynamic> schedules;
  final String? busyScheduleId;
  final Future<void> Function() onRefresh;
  final Future<void> Function(String scheduleId, String nextStatus) onUpdateSelfStatus;

  const MyScheduleView({
    super.key,
    required this.schedules,
    required this.busyScheduleId,
    required this.onRefresh,
    required this.onUpdateSelfStatus,
  });

  @override
  State<MyScheduleView> createState() => _MyScheduleViewState();
}

class _MyScheduleViewState extends State<MyScheduleView> {
  int _weekOffset = 0;
  late String _selectedYmd;
  int _listTab = 0; // 0: Tuần đang xem, 1: Sắp tới, 2: Tất cả

  @override
  void initState() {
    super.initState();
    _selectedYmd = todayIsoDate();
  }

  String _toYmd(DateTime d) {
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  DateTime _mondayOfWeek(int offsetWeeks) {
    final now = DateTime.now();
    final base = DateTime(now.year, now.month, now.day);
    final diff = base.weekday - DateTime.monday;
    return base.subtract(Duration(days: diff)).add(Duration(days: offsetWeeks * 7));
  }

  String _formatViDate(String ymd) {
    final p = ymd.split('-');
    if (p.length != 3) return ymd;
    final y = int.tryParse(p[0]);
    final m = int.tryParse(p[1]);
    final d = int.tryParse(p[2]);
    if (y == null || m == null || d == null) return ymd;
    final dt = DateTime(y, m, d);
    const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
    final wd = weekdays[(dt.weekday - 1).clamp(0, 6)];
    return '$wd, ${d.toString().padLeft(2, '0')}/${m.toString().padLeft(2, '0')}/$y';
  }

  List<String> _shortDayParts(String ymd) {
    final p = ymd.split('-');
    if (p.length != 3) return ['', ymd];
    final y = int.tryParse(p[0]);
    final m = int.tryParse(p[1]);
    final d = int.tryParse(p[2]);
    if (y == null || m == null || d == null) return ['', ymd];
    final dt = DateTime(y, m, d);
    const shortDays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    final wd = shortDays[(dt.weekday - 1).clamp(0, 6)];
    return [wd, '${d.toString().padLeft(2, '0')}/${m.toString().padLeft(2, '0')}'];
  }

  double _calcShiftHours(String startTime, String endTime) {
    final sp = startTime.split(':');
    final ep = endTime.split(':');
    if (sp.length < 2 || ep.length < 2) return 0;
    final sh = int.tryParse(sp[0]) ?? 0;
    final sm = int.tryParse(sp[1]) ?? 0;
    final eh = int.tryParse(ep[0]) ?? 0;
    final em = int.tryParse(ep[1]) ?? 0;
    final startMin = sh * 60 + sm;
    var endMin = eh * 60 + em;
    if (endMin <= startMin) endMin += 24 * 60;
    return ((endMin - startMin) / 60.0);
  }

  String _formatHours(double h) {
    if (h <= 0) return '0g';
    final rounded = (h * 10).round() / 10.0;
    if (rounded == rounded.roundToDouble()) {
      return '${rounded.round()}g';
    }
    return '${rounded.toStringAsFixed(1)}g';
  }

  _StatusStyle _statusStyle(String status) {
    switch (status) {
      case 'CHECKED_IN':
        return const _StatusStyle(
          label: 'Đang trong ca',
          bg: Color(0xFFECFDF5),
          fg: FoodBeerColors.emerald,
          bar: FoodBeerColors.emerald,
        );
      case 'COMPLETED':
        return const _StatusStyle(
          label: 'Hoàn thành',
          bg: Color(0xFFF3ECE1),
          fg: Color(0xFF5C4F46),
          bar: Color(0xFF8A796E),
        );
      case 'OFF':
        return const _StatusStyle(
          label: 'Nghỉ phép',
          bg: Color(0xFFF4F4F5),
          fg: Color(0xFF71717A),
          bar: Color(0xFFA1A1AA),
        );
      default:
        return const _StatusStyle(
          label: 'Đã xếp ca',
          bg: Color(0xFFF0F9FF),
          fg: Color(0xFF0369A1),
          bar: Color(0xFF0284C7),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final todayStr = todayIsoDate();
    final allSorted = widget.schedules
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList()
      ..sort((a, b) {
        final c = (a['workDate'] ?? '').toString().compareTo((b['workDate'] ?? '').toString());
        if (c != 0) return c;
        return (a['startTime'] ?? '').toString().compareTo((b['startTime'] ?? '').toString());
      });

    final todayShifts = allSorted
        .where((s) => (s['workDate'] ?? '').toString() == todayStr && s['status'] != 'OFF')
        .toList();
    final nextShift = allSorted.cast<Map<String, dynamic>?>().firstWhere(
          (s) =>
              s != null &&
              (s['workDate'] ?? '').toString().compareTo(todayStr) > 0 &&
              s['status'] != 'OFF',
          orElse: () => null,
        );

    final monday = _mondayOfWeek(_weekOffset);
    const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    final weekDays = List.generate(7, (i) {
      final dt = monday.add(Duration(days: i));
      final ymd = _toYmd(dt);
      final dayShifts =
          allSorted.where((s) => (s['workDate'] ?? '').toString() == ymd).toList();
      return {
        'ymd': ymd,
        'dayName': dayLabels[i],
        'dayNum': dt.day,
        'monthNum': dt.month,
        'isToday': ymd == todayStr,
        'shifts': dayShifts,
      };
    });

    final weekStart = weekDays.first;
    final weekEnd = weekDays.last;
    final weekRangeLabel =
        '${weekStart['dayNum'].toString().padLeft(2, '0')}/${weekStart['monthNum'].toString().padLeft(2, '0')} – ${weekEnd['dayNum'].toString().padLeft(2, '0')}/${weekEnd['monthNum'].toString().padLeft(2, '0')}';

    // Thống kê tuần đang xem
    final weekWorkShifts = weekDays
        .expand((d) => (d['shifts'] as List<Map<String, dynamic>>))
        .where((s) => s['status'] != 'OFF')
        .toList();
    final weekTotalHours = weekWorkShifts.fold<double>(
      0,
      (sum, s) =>
          sum +
          _calcShiftHours(
            (s['startTime'] ?? '').toString(),
            (s['endTime'] ?? '').toString(),
          ),
    );
    final weekCompleted =
        weekWorkShifts.where((s) => s['status'] == 'COMPLETED').length;

    // Đảm bảo ngày đang chọn nằm trong tuần đang xem
    final inWeek = weekDays.any((d) => d['ymd'] == _selectedYmd);
    final effectiveSelectedYmd = inWeek
        ? _selectedYmd
        : (weekDays.any((d) => d['isToday'] == true)
            ? todayStr
            : weekDays.first['ymd'] as String);
    final selectedDay = weekDays.firstWhere(
      (d) => d['ymd'] == effectiveSelectedYmd,
      orElse: () => weekDays.first,
    );
    final selectedDayShifts = selectedDay['shifts'] as List<Map<String, dynamic>>;

    // Dữ liệu danh sách ca phía dưới
    final List<Map<String, dynamic>> listRows;
    if (_listTab == 0) {
      final startYmd = weekDays.first['ymd'] as String;
      final endYmd = weekDays.last['ymd'] as String;
      listRows = allSorted.where((s) {
        final d = (s['workDate'] ?? '').toString();
        return d.compareTo(startYmd) >= 0 && d.compareTo(endYmd) <= 0;
      }).toList();
    } else if (_listTab == 1) {
      listRows = allSorted
          .where((s) => (s['workDate'] ?? '').toString().compareTo(todayStr) >= 0)
          .toList();
    } else {
      listRows = allSorted.reversed.toList();
    }

    final activeToday = todayShifts.cast<Map<String, dynamic>?>().firstWhere(
          (s) => s?['status'] == 'CHECKED_IN',
          orElse: () => todayShifts.cast<Map<String, dynamic>?>().firstWhere(
                (s) => s?['status'] == 'SCHEDULED',
                orElse: () => todayShifts.isNotEmpty ? todayShifts.first : null,
              ),
        );

    return RefreshIndicator(
      color: FoodBeerColors.terracotta,
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          // 1. THẺ TỔNG QUAN CA HÔM NAY + 3 CHỈ SỐ TUẦN
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF1C1613), Color(0xFF2B201B), Color(0xFF3E2B22)],
              ),
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF1C1613).withValues(alpha: 0.2),
                  blurRadius: 14,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.13),
                        borderRadius: BorderRadius.circular(7),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.calendar_month_rounded,
                            size: 13,
                            color: Color(0xFFFDE68A),
                          ),
                          SizedBox(width: 5),
                          Text(
                            'LỊCH LÀM VIỆC CÁ NHÂN',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 0.4,
                              color: Color(0xFFFDE68A),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  _formatViDate(todayStr),
                  style: const TextStyle(
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  activeToday != null
                      ? (activeToday['status'] == 'CHECKED_IN'
                          ? 'Đang trực ${activeToday['shiftName']} (${activeToday['startTime']} – ${activeToday['endTime']}).'
                          : activeToday['status'] == 'COMPLETED'
                              ? 'Bạn đã hoàn thành ca làm việc hôm nay.'
                              : 'Hôm nay có ${todayShifts.length} ca trực — nhớ bấm Vào ca đúng giờ.')
                      : (nextShift != null
                          ? 'Hôm nay nghỉ • Ca gần nhất: ${_formatViDate(nextShift['workDate'].toString())} (${nextShift['startTime']}–${nextShift['endTime']}).'
                          : 'Hôm nay bạn không có ca trực được phân công.'),
                  style: TextStyle(
                    fontSize: 12,
                    color: Colors.white.withValues(alpha: 0.78),
                    height: 1.35,
                  ),
                ),
                const SizedBox(height: 12),

                // 3 chỉ số tuần
                Row(
                  children: [
                    _kpiChip('${weekWorkShifts.length}', 'Ca tuần này', Colors.white),
                    const SizedBox(width: 8),
                    _kpiChip(
                      _formatHours(weekTotalHours),
                      'Tổng giờ',
                      const Color(0xFFFCD34D),
                    ),
                    const SizedBox(width: 8),
                    _kpiChip(
                      '$weekCompleted/${weekWorkShifts.length}',
                      'Hoàn thành',
                      const Color(0xFF6EE7B7),
                    ),
                  ],
                ),

                // Ca hôm nay kèm nút Vào ca / Kết ca ngay trên thẻ
                if (todayShifts.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Divider(height: 1, color: Colors.white.withValues(alpha: 0.14)),
                  const SizedBox(height: 10),
                  ...todayShifts.map((sh) {
                    final id = (sh['id'] ?? '').toString();
                    final status = (sh['status'] ?? 'SCHEDULED').toString();
                    final hours = _calcShiftHours(
                      (sh['startTime'] ?? '').toString(),
                      (sh['endTime'] ?? '').toString(),
                    );
                    final busy = widget.busyScheduleId == id;
                    return Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.25),
                        borderRadius: BorderRadius.circular(11),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (sh['shiftName'] ?? 'Ca làm việc').toString(),
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${sh['startTime']} – ${sh['endTime']} (${_formatHours(hours)})',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Color(0xFFFDE68A),
                                    fontFeatures: [FontFeature.tabularFigures()],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (status == 'SCHEDULED')
                            FilledButton.icon(
                              onPressed: busy
                                  ? null
                                  : () => widget.onUpdateSelfStatus(id, 'CHECKED_IN'),
                              icon: const Icon(Icons.login_rounded, size: 15),
                              label: const Text('Vào ca'),
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.terracotta,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(horizontal: 12),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(9)),
                              ),
                            )
                          else if (status == 'CHECKED_IN')
                            FilledButton.icon(
                              onPressed: busy
                                  ? null
                                  : () => widget.onUpdateSelfStatus(id, 'COMPLETED'),
                              icon: const Icon(Icons.check_circle_outline, size: 15),
                              label: const Text('Kết ca'),
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.emerald,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(horizontal: 12),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(9)),
                              ),
                            ),
                        ],
                      ),
                    );
                  }),
                ],
              ],
            ),
          ),

          const SizedBox(height: 14),

          // 2. DẢI LỊCH TUẦN 7 NGÀY TRÊN 1 HÀNG + AGENDA NGÀY ĐANG CHỌN
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Lịch làm việc theo tuần',
                            style: TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.espresso,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            'Tuần $weekRangeLabel',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: FoodBeerColors.muted,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ),
                    ),
                    _weekNavBtn(
                      icon: Icons.chevron_left_rounded,
                      onTap: () => setState(() => _weekOffset--),
                    ),
                    const SizedBox(width: 4),
                    GestureDetector(
                      onTap: () => setState(() {
                        _weekOffset = 0;
                        _selectedYmd = todayStr;
                      }),
                      child: Container(
                        height: 30,
                        alignment: Alignment.center,
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.cream,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: FoodBeerColors.border),
                        ),
                        child: const Text(
                          'Tuần này',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 4),
                    _weekNavBtn(
                      icon: Icons.chevron_right_rounded,
                      onTap: () => setState(() => _weekOffset++),
                    ),
                  ],
                ),

                const SizedBox(height: 12),

                // 7 ngày cân đối trên đúng 1 hàng
                Row(
                  children: weekDays.map((d) {
                    final ymd = d['ymd'] as String;
                    final dayShifts = d['shifts'] as List<Map<String, dynamic>>;
                    final workShifts =
                        dayShifts.where((s) => s['status'] != 'OFF').toList();
                    final hasWork = workShifts.isNotEmpty;
                    final isToday = d['isToday'] == true;
                    final selected = effectiveSelectedYmd == ymd;

                    return Expanded(
                      child: GestureDetector(
                        onTap: () => setState(() => _selectedYmd = ymd),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          decoration: BoxDecoration(
                            color: selected
                                ? FoodBeerColors.espresso
                                : isToday
                                    ? const Color(0xFFFFF5EE)
                                    : hasWork
                                        ? const Color(0xFFECFDF5)
                                        : FoodBeerColors.cream,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: selected
                                  ? FoodBeerColors.espresso
                                  : isToday
                                      ? FoodBeerColors.terracotta
                                      : hasWork
                                          ? const Color(0xFFA7F3D0)
                                          : Colors.transparent,
                            ),
                          ),
                          child: Column(
                            children: [
                              Text(
                                d['dayName'].toString(),
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w600,
                                  color: selected
                                      ? Colors.white70
                                      : isToday
                                          ? FoodBeerColors.terracotta
                                          : FoodBeerColors.muted,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '${d['dayNum']}',
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: selected ? Colors.white : FoodBeerColors.espresso,
                                  fontFeatures: const [FontFeature.tabularFigures()],
                                ),
                              ),
                              const SizedBox(height: 5),
                              SizedBox(
                                height: 6,
                                child: hasWork
                                    ? Row(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        children: workShifts.take(3).map((sh) {
                                          final st = _statusStyle(
                                              (sh['status'] ?? '').toString());
                                          return Container(
                                            width: 5,
                                            height: 5,
                                            margin: const EdgeInsets.symmetric(
                                                horizontal: 1),
                                            decoration: BoxDecoration(
                                              shape: BoxShape.circle,
                                              color: selected
                                                  ? const Color(0xFFFCD34D)
                                                  : st.bar,
                                            ),
                                          );
                                        }).toList(),
                                      )
                                    : Center(
                                        child: Container(
                                          width: 10,
                                          height: 2,
                                          decoration: BoxDecoration(
                                            color: selected
                                                ? Colors.white24
                                                : const Color(0xFFD8CEC2),
                                            borderRadius: BorderRadius.circular(99),
                                          ),
                                        ),
                                      ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),

                const SizedBox(height: 12),

                // Agenda chi tiết ngày đang chọn
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 200),
                  child: Container(
                    key: ValueKey(effectiveSelectedYmd),
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: FoodBeerColors.cream,
                      borderRadius: BorderRadius.circular(11),
                      border: Border.all(color: FoodBeerColors.borderSoft),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                _formatViDate(effectiveSelectedYmd),
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: FoodBeerColors.espresso,
                                ),
                              ),
                            ),
                            if (effectiveSelectedYmd == todayStr)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: FoodBeerColors.terracottaSoft,
                                  borderRadius: BorderRadius.circular(5),
                                ),
                                child: const Text(
                                  'Hôm nay',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700,
                                    color: FoodBeerColors.terracotta,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        if (selectedDayShifts.isEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 11, vertical: 10),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(9),
                            ),
                            child: const Row(
                              children: [
                                Icon(
                                  Icons.coffee_rounded,
                                  size: 16,
                                  color: FoodBeerColors.subtle,
                                ),
                                SizedBox(width: 8),
                                Text(
                                  'Không có ca làm việc trong ngày này.',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: FoodBeerColors.muted,
                                  ),
                                ),
                              ],
                            ),
                          )
                        else
                          ...selectedDayShifts.map((sh) {
                            final id = (sh['id'] ?? '').toString();
                            final status = (sh['status'] ?? 'SCHEDULED').toString();
                            final st = _statusStyle(status);
                            final hours = _calcShiftHours(
                              (sh['startTime'] ?? '').toString(),
                              (sh['endTime'] ?? '').toString(),
                            );
                            final busy = widget.busyScheduleId == id;
                            final isToday = effectiveSelectedYmd == todayStr;

                            return Container(
                              margin: const EdgeInsets.only(bottom: 7),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: FoodBeerColors.border),
                              ),
                              child: IntrinsicHeight(
                                child: Row(
                                  children: [
                                    Container(
                                      width: 4,
                                      decoration: BoxDecoration(
                                        color: st.bar,
                                        borderRadius: const BorderRadius.horizontal(
                                          left: Radius.circular(10),
                                        ),
                                      ),
                                    ),
                                    Expanded(
                                      child: Padding(
                                        padding: const EdgeInsets.all(11),
                                        child: Row(
                                          children: [
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Row(
                                                    children: [
                                                      Flexible(
                                                        child: Text(
                                                          (sh['shiftName'] ?? '')
                                                              .toString(),
                                                          style: const TextStyle(
                                                            fontSize: 13.5,
                                                            fontWeight: FontWeight.w700,
                                                            color:
                                                                FoodBeerColors.espresso,
                                                          ),
                                                        ),
                                                      ),
                                                      const SizedBox(width: 6),
                                                      Container(
                                                        padding:
                                                            const EdgeInsets.symmetric(
                                                                horizontal: 6,
                                                                vertical: 2),
                                                        decoration: BoxDecoration(
                                                          color: st.bg,
                                                          borderRadius:
                                                              BorderRadius.circular(5),
                                                        ),
                                                        child: Text(
                                                          st.label,
                                                          style: TextStyle(
                                                            fontSize: 10,
                                                            fontWeight: FontWeight.w700,
                                                            color: st.fg,
                                                          ),
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                  const SizedBox(height: 3),
                                                  Text(
                                                    '${sh['startTime']} – ${sh['endTime']} • ${_formatHours(hours)}',
                                                    style: const TextStyle(
                                                      fontSize: 12,
                                                      fontWeight: FontWeight.w600,
                                                      color: FoodBeerColors.terracotta,
                                                      fontFeatures: [
                                                        FontFeature.tabularFigures()
                                                      ],
                                                    ),
                                                  ),
                                                  if ((sh['note'] ?? '')
                                                      .toString()
                                                      .isNotEmpty) ...[
                                                    const SizedBox(height: 3),
                                                    Text(
                                                      'Ghi chú: ${sh['note']}',
                                                      style: const TextStyle(
                                                        fontSize: 11.5,
                                                        color: FoodBeerColors.muted,
                                                      ),
                                                    ),
                                                  ],
                                                ],
                                              ),
                                            ),
                                            if (isToday && status == 'SCHEDULED')
                                              FilledButton(
                                                onPressed: busy
                                                    ? null
                                                    : () => widget.onUpdateSelfStatus(
                                                        id, 'CHECKED_IN'),
                                                style: FilledButton.styleFrom(
                                                  backgroundColor:
                                                      FoodBeerColors.terracotta,
                                                  padding: const EdgeInsets.symmetric(
                                                      horizontal: 11),
                                                  minimumSize: const Size(0, 32),
                                                  shape: RoundedRectangleBorder(
                                                      borderRadius:
                                                          BorderRadius.circular(8)),
                                                ),
                                                child: const Text(
                                                  'Vào ca',
                                                  style: TextStyle(
                                                      fontSize: 11.5,
                                                      fontWeight: FontWeight.w700),
                                                ),
                                              )
                                            else if (status == 'CHECKED_IN')
                                              FilledButton(
                                                onPressed: busy
                                                    ? null
                                                    : () => widget.onUpdateSelfStatus(
                                                        id, 'COMPLETED'),
                                                style: FilledButton.styleFrom(
                                                  backgroundColor: FoodBeerColors.emerald,
                                                  padding: const EdgeInsets.symmetric(
                                                      horizontal: 11),
                                                  minimumSize: const Size(0, 32),
                                                  shape: RoundedRectangleBorder(
                                                      borderRadius:
                                                          BorderRadius.circular(8)),
                                                ),
                                                child: const Text(
                                                  'Kết ca',
                                                  style: TextStyle(
                                                      fontSize: 11.5,
                                                      fontWeight: FontWeight.w700),
                                                ),
                                              ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 14),

          // 3. DANH SÁCH CA LÀM VIỆC (TUẦN ĐANG XEM / SẮP TỚI / TẤT CẢ)
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Danh sách ca làm việc (${listRows.length})',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        height: 34,
                        padding: const EdgeInsets.all(2.5),
                        decoration: BoxDecoration(
                          color: FoodBeerColors.cream,
                          borderRadius: BorderRadius.circular(9),
                          border: Border.all(color: FoodBeerColors.borderSoft),
                        ),
                        child: Row(
                          children: [
                            _segBtn(0, 'Tuần đang xem'),
                            _segBtn(1, 'Sắp tới'),
                            _segBtn(2, 'Tất cả'),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1, color: FoodBeerColors.borderSoft),
                if (listRows.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 18, vertical: 24),
                    child: Column(
                      children: [
                        Icon(
                          Icons.event_note_rounded,
                          size: 28,
                          color: FoodBeerColors.subtle,
                        ),
                        SizedBox(height: 6),
                        Text(
                          'Chưa có ca làm việc nào',
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w700,
                            color: FoodBeerColors.espresso,
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'Khi Quản lý phân công lịch ca, lịch trực của bạn sẽ xuất hiện đầy đủ tại đây.',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                        ),
                      ],
                    ),
                  )
                else
                  Column(
                    children: List.generate(listRows.length, (idx) {
                      final sh = listRows[idx];
                      final workDate = (sh['workDate'] ?? '').toString();
                      final isToday = workDate == todayStr;
                      final status = (sh['status'] ?? 'SCHEDULED').toString();
                      final st = _statusStyle(status);
                      final parts = _shortDayParts(workDate);
                      final hours = _calcShiftHours(
                        (sh['startTime'] ?? '').toString(),
                        (sh['endTime'] ?? '').toString(),
                      );

                      return Column(
                        children: [
                          if (idx > 0)
                            const Divider(height: 1, color: FoodBeerColors.borderSoft),
                          Container(
                            color: isToday ? const Color(0xFFFFF8F3) : Colors.transparent,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 11),
                            child: Row(
                              children: [
                                Container(
                                  width: 46,
                                  padding: const EdgeInsets.symmetric(vertical: 6),
                                  decoration: BoxDecoration(
                                    color: isToday
                                        ? FoodBeerColors.terracotta
                                        : FoodBeerColors.cream,
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(
                                      color: isToday
                                          ? FoodBeerColors.terracotta
                                          : FoodBeerColors.border,
                                    ),
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        parts[0],
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w600,
                                          color: isToday
                                              ? Colors.white70
                                              : FoodBeerColors.muted,
                                        ),
                                      ),
                                      Text(
                                        parts[1],
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w700,
                                          color: isToday
                                              ? Colors.white
                                              : FoodBeerColors.espresso,
                                          fontFeatures: const [
                                            FontFeature.tabularFigures()
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 11),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (sh['shiftName'] ?? '').toString(),
                                        style: const TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w700,
                                          color: FoodBeerColors.espresso,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '${sh['startTime']} – ${sh['endTime']} (${_formatHours(hours)})${(sh['note'] ?? '').toString().isNotEmpty ? ' • ${sh['note']}' : ''}',
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          color: FoodBeerColors.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: st.bg,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    st.label,
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w700,
                                      color: st.fg,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      );
                    }),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _kpiChip(String value, String label, Color valueColor) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.09),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: valueColor,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 1),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: Colors.white70),
            ),
          ],
        ),
      ),
    );
  }

  Widget _weekNavBtn({required IconData icon, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 30,
        height: 30,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: FoodBeerColors.border),
        ),
        child: Icon(icon, size: 18, color: FoodBeerColors.espresso),
      ),
    );
  }

  Widget _segBtn(int idx, String label) {
    final active = _listTab == idx;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _listTab = idx),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? FoodBeerColors.espresso : Colors.transparent,
            borderRadius: BorderRadius.circular(7),
          ),
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: active ? Colors.white : FoodBeerColors.muted,
            ),
          ),
        ),
      ),
    );
  }
}

class _StatusStyle {
  final String label;
  final Color bg;
  final Color fg;
  final Color bar;

  const _StatusStyle({
    required this.label,
    required this.bg,
    required this.fg,
    required this.bar,
  });
}
