import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Màn Phân ca & Quản lý Lịch trực thiết kế chuẩn Scale lớn (50 – 200+ nhân sự):
/// - Dải lịch 7 ngày + DatePicker chọn ngày bất kỳ (mặc định xem theo ngày để không rối)
/// - Tìm kiếm tên/username + Lọc bộ phận (Tất cả / Phục vụ / Bếp & Bar)
/// - 2 chế độ:
///   1) Theo Ca trực: Nhóm tự động thành Accordion từng ca (Ca Sáng / Chiều / Tối...), thu gọn/bung ra cực gọn
///   2) Chưa xếp lịch: Danh sách có checkbox chọn nhiều người → 1 chạm Phân ca hàng loạt
class HrRosterView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> staffUsers;
  final List<dynamic> schedules;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const HrRosterView({
    super.key,
    required this.api,
    required this.staffUsers,
    required this.schedules,
    required this.onRefresh,
    required this.onSnack,
  });

  @override
  State<HrRosterView> createState() => _HrRosterViewState();
}

class _HrRosterViewState extends State<HrRosterView> {
  late String _selectedDate;
  String _roleFilter = 'ALL'; // ALL | STAFF | KDS
  String _searchQuery = '';
  int _subTab = 0; // 0 = Theo Ca trực, 1 = Chưa xếp lịch
  final Set<String> _collapsedShifts = {};
  final Set<String> _selectedUnscheduledIds = {};
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _selectedDate = _formatDateIso(DateTime.now());
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _formatDateIso(DateTime d) =>
      '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  List<Map<String, dynamic>> get _subordinateStaff => widget.staffUsers
      .map((e) => e as Map<String, dynamic>)
      .where((u) =>
          u['isActive'] != false &&
          (u['role'] == 'STAFF' || u['role'] == 'KDS'))
      .toList();

  List<Map<String, dynamic>> get _subordinateSchedules => widget.schedules
      .map((e) => e as Map<String, dynamic>)
      .where((s) {
        final role = (s['user']?['role'] ?? '').toString();
        return role == 'STAFF' || role == 'KDS';
      })
      .toList();

  bool _matchesFilter(String fullName, String username, String role) {
    if (_roleFilter != 'ALL' && role != _roleFilter) return false;
    final q = _searchQuery.trim().toLowerCase();
    if (q.isEmpty) return true;
    return fullName.toLowerCase().contains(q) || username.toLowerCase().contains(q);
  }

  Future<void> _deleteSchedule(Map<String, dynamic> sc) async {
    final u = sc['user'] as Map<String, dynamic>?;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: const Text('Xóa lịch làm việc?',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
        content: Text(
          'Xóa ${sc['shiftName']} (${sc['workDate']} • ${sc['startTime']}–${sc['endTime']}) của ${u?['fullName'] ?? 'nhân viên'}? Hệ thống sẽ gửi thông báo hủy ca đến nhân viên.',
          style: const TextStyle(fontSize: 13.5, color: FoodBeerColors.muted),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Giữ lại'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: FoodBeerColors.rose),
            child: const Text('Xóa lịch'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await widget.api.delete('/admin/schedules/${sc['id']}');
      widget.onSnack('Đã xóa lịch & gửi thông báo hủy ca cho nhân viên!');
      await widget.onRefresh();
    } catch (e) {
      widget.onSnack(e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  Future<void> _openAssignOrEdit({
    Map<String, dynamic>? existing,
    List<String>? prefillUserIds,
  }) async {
    final ok = await showHrScheduleSheet(
      context: context,
      api: widget.api,
      staffPool: _subordinateStaff,
      allSchedules: _subordinateSchedules,
      existing: existing,
      prefillDate: _selectedDate,
      prefillUserIds: prefillUserIds,
    );
    if (ok == true) {
      setState(() => _selectedUnscheduledIds.clear());
      widget.onSnack(existing != null
          ? 'Đã cập nhật lịch & gửi thông báo đến nhân viên!'
          : 'Đã phân ca & gửi thông báo đến nhân viên!');
      await widget.onRefresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final todayIso = _formatDateIso(now);
    const wdLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    final next7Days = List.generate(7, (i) => now.add(Duration(days: i)));

    final daySchedulesAll = _subordinateSchedules
        .where((s) => (s['workDate'] ?? '').toString() == _selectedDate)
        .toList();

    final scheduledIdsToday = daySchedulesAll
        .map((s) => (s['userId'] ?? s['user']?['id'] ?? '').toString())
        .toSet();

    final filteredSchedules = daySchedulesAll.where((s) {
      final u = s['user'] as Map<String, dynamic>?;
      return _matchesFilter(
        (u?['fullName'] ?? '').toString(),
        (u?['username'] ?? '').toString(),
        (u?['role'] ?? 'STAFF').toString(),
      );
    }).toList();

    final allUnscheduled = _subordinateStaff
        .where((u) => !scheduledIdsToday.contains(u['id'].toString()))
        .toList();

    final filteredUnscheduled = allUnscheduled.where((u) {
      return _matchesFilter(
        (u['fullName'] ?? '').toString(),
        (u['username'] ?? '').toString(),
        (u['role'] ?? 'STAFF').toString(),
      );
    }).toList();

    // Nhóm lịch theo Tên ca + Khung giờ
    final groupedByShift = <String, List<Map<String, dynamic>>>{};
    for (final s in filteredSchedules) {
      final key =
          '${s['shiftName'] ?? 'Ca trực'} • ${s['startTime']} – ${s['endTime']}';
      groupedByShift.putIfAbsent(key, () => []).add(s);
    }

    final staffCount =
        _subordinateStaff.where((u) => u['role'] == 'STAFF').length;
    final kdsCount = _subordinateStaff.where((u) => u['role'] == 'KDS').length;

    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: widget.onRefresh,
          child: ListView(
            padding: EdgeInsets.fromLTRB(
              14,
              12,
              14,
              _subTab == 1 && _selectedUnscheduledIds.isNotEmpty ? 92 : 28,
            ),
            children: [
              // 1. Dải lịch 7 ngày + nút chọn ngày bất kỳ trên lịch
              Row(
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: next7Days.map((d) {
                          final iso = _formatDateIso(d);
                          final active = _selectedDate == iso;
                          final isToday = iso == todayIso;
                          final cnt = _subordinateSchedules
                              .where((s) => (s['workDate'] ?? '') == iso)
                              .length;
                          return Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: GestureDetector(
                              onTap: () => setState(() {
                                _selectedDate = iso;
                                _selectedUnscheduledIds.clear();
                              }),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 140),
                                width: 54,
                                padding:
                                    const EdgeInsets.symmetric(vertical: 9),
                                decoration: BoxDecoration(
                                  color: active
                                      ? FoodBeerColors.terracotta
                                      : Colors.white,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: active
                                        ? FoodBeerColors.terracotta
                                        : (isToday
                                            ? FoodBeerColors.espresso
                                            : FoodBeerColors.border),
                                  ),
                                ),
                                child: Column(
                                  children: [
                                    Text(
                                      isToday
                                          ? 'H.nay'
                                          : wdLabels[(d.weekday - 1) % 7],
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: active
                                            ? Colors.white
                                                .withValues(alpha: 0.85)
                                            : FoodBeerColors.muted,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${d.day}',
                                      style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w900,
                                        color: active
                                            ? Colors.white
                                            : FoodBeerColors.espresso,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      cnt > 0 ? '$cnt ca' : '•',
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w800,
                                        color: active
                                            ? Colors.white
                                            : (cnt > 0
                                                ? FoodBeerColors.emerald
                                                : FoodBeerColors.border),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  InkWell(
                    onTap: () async {
                      final init =
                          DateTime.tryParse(_selectedDate) ?? DateTime.now();
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: init,
                        firstDate:
                            DateTime.now().subtract(const Duration(days: 60)),
                        lastDate: DateTime.now().add(const Duration(days: 180)),
                      );
                      if (picked != null) {
                        setState(() {
                          _selectedDate = _formatDateIso(picked);
                          _selectedUnscheduledIds.clear();
                        });
                      }
                    },
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      width: 48,
                      height: 66,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: const Icon(Icons.calendar_month_rounded,
                          color: FoodBeerColors.espresso, size: 22),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // 2. Thanh tìm kiếm nhân viên + Nút Phân ca nhanh
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _searchCtrl,
                      onChanged: (v) => setState(() => _searchQuery = v),
                      style: const TextStyle(fontSize: 13.5),
                      decoration: InputDecoration(
                        hintText:
                            'Tìm trong ${_subordinateStaff.length} nhân viên...',
                        prefixIcon: const Icon(Icons.search_rounded,
                            size: 19, color: FoodBeerColors.muted),
                        suffixIcon: _searchQuery.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.close_rounded, size: 17),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => _searchQuery = '');
                                },
                              )
                            : null,
                        contentPadding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 10),
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    onPressed: () => _openAssignOrEdit(),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Phân ca'),
                    style: FilledButton.styleFrom(
                      backgroundColor: FoodBeerColors.terracotta,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 12),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14)),
                      textStyle: const TextStyle(
                          fontSize: 13, fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // 3. Lọc theo Bộ phận (Phục vụ / Bếp & Bar)
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    _deptChip(
                        'ALL', 'Tất cả (${_subordinateStaff.length})'),
                    const SizedBox(width: 7),
                    _deptChip('STAFF', 'Phục vụ / Thu ngân ($staffCount)'),
                    const SizedBox(width: 7),
                    _deptChip('KDS', 'Bếp & Bar ($kdsCount)'),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // 4. Segmented Tab: Theo Ca trực vs Chưa xếp lịch
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: const Color(0xFFF1E9DF),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: _segmentBtn(
                        label: 'Đã xếp ca (${filteredSchedules.length})',
                        active: _subTab == 0,
                        onTap: () => setState(() => _subTab = 0),
                      ),
                    ),
                    Expanded(
                      child: _segmentBtn(
                        label: 'Chưa có ca (${filteredUnscheduled.length})',
                        active: _subTab == 1,
                        highlightDot: allUnscheduled.isNotEmpty,
                        onTap: () => setState(() => _subTab = 1),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),

              // 5A. TAB ĐÃ XẾP CA — NHÓM ACCORDION THEO CA (gọn gàng với cả 100+ người)
              if (_subTab == 0) ...[
                if (groupedByShift.isEmpty)
                  _emptyState(
                    icon: Icons.event_note_rounded,
                    title: 'Chưa có lịch trực ngày $_selectedDate',
                    subtitle:
                        'Chuyển sang tab "Chưa có ca" để tick chọn nhiều nhân viên hoặc bấm "+ Phân ca".',
                  )
                else
                  ...groupedByShift.entries.map((entry) {
                    final groupKey = entry.key;
                    final items = entry.value;
                    final collapsed = _collapsedShifts.contains(groupKey);
                    return Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: Column(
                        children: [
                          InkWell(
                            onTap: () {
                              setState(() {
                                if (collapsed) {
                                  _collapsedShifts.remove(groupKey);
                                } else {
                                  _collapsedShifts.add(groupKey);
                                }
                              });
                            },
                            borderRadius: BorderRadius.circular(20),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 14, vertical: 12),
                              child: Row(
                                children: [
                                  Container(
                                    width: 10,
                                    height: 10,
                                    decoration: const BoxDecoration(
                                      color: FoodBeerColors.terracotta,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                  const SizedBox(width: 9),
                                  Expanded(
                                    child: Text(
                                      groupKey,
                                      style: const TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w900,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 9, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: FoodBeerColors.terracottaSoft,
                                      borderRadius: BorderRadius.circular(99),
                                    ),
                                    child: Text(
                                      '${items.length} người',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: FoodBeerColors.terracotta,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 4),
                                  Icon(
                                    collapsed
                                        ? Icons.keyboard_arrow_down_rounded
                                        : Icons.keyboard_arrow_up_rounded,
                                    color: FoodBeerColors.muted,
                                  ),
                                ],
                              ),
                            ),
                          ),
                          if (!collapsed) ...[
                            const Divider(
                                height: 1, color: FoodBeerColors.borderSoft),
                            ...items.asMap().entries.map((row) {
                              final sc = row.value;
                              final u = sc['user'] as Map<String, dynamic>?;
                              final empName =
                                  (u?['fullName'] ?? 'Nhân viên').toString();
                              final role = (u?['role'] ?? 'STAFF').toString();
                              final note = (sc['note'] ?? '').toString();
                              return Container(
                                decoration: row.key > 0
                                    ? const BoxDecoration(
                                        border: Border(
                                          top: BorderSide(
                                              color: FoodBeerColors.borderSoft),
                                        ),
                                      )
                                    : null,
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 10),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 34,
                                      height: 34,
                                      decoration: BoxDecoration(
                                        color: role == 'KDS'
                                            ? const Color(0xFFFFFBEB)
                                            : FoodBeerColors.cream,
                                        borderRadius: BorderRadius.circular(11),
                                      ),
                                      alignment: Alignment.center,
                                      child: Text(
                                        getCleanInitials(empName, role),
                                        style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w900,
                                          color: role == 'KDS'
                                              ? FoodBeerColors.amber
                                              : FoodBeerColors.espresso,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            empName,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 13.5,
                                              fontWeight: FontWeight.w800,
                                              color: FoodBeerColors.espresso,
                                            ),
                                          ),
                                          Text(
                                            '${role == 'KDS' ? 'Bếp / Bar' : 'Phục vụ'}${note.isNotEmpty ? ' • $note' : ''}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              color: FoodBeerColors.muted,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    IconButton(
                                      visualDensity: VisualDensity.compact,
                                      tooltip: 'Sửa lịch',
                                      onPressed: () =>
                                          _openAssignOrEdit(existing: sc),
                                      icon: const Icon(Icons.edit_rounded,
                                          size: 17,
                                          color: FoodBeerColors.espresso),
                                    ),
                                    IconButton(
                                      visualDensity: VisualDensity.compact,
                                      tooltip: 'Xóa lịch',
                                      onPressed: () => _deleteSchedule(sc),
                                      icon: const Icon(
                                          Icons.delete_outline_rounded,
                                          size: 18,
                                          color: FoodBeerColors.rose),
                                    ),
                                  ],
                                ),
                              );
                            }),
                          ],
                        ],
                      ),
                    );
                  }),
              ] else ...[
                // 5B. TAB CHƯA CÓ CA — CHỌN NHIỀU NGƯỜI ĐỂ PHÂN CA HÀNG LOẠT
                if (filteredUnscheduled.isEmpty)
                  _emptyState(
                    icon: Icons.check_circle_rounded,
                    title: 'Tất cả nhân sự đang lọc đã có ca!',
                    subtitle:
                        'Ngày $_selectedDate đã được phân công đầy đủ cho bộ phận này.',
                  )
                else ...[
                  Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Tick chọn nhiều người để phân ca cùng lúc',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: FoodBeerColors.muted),
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton(
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        onPressed: () {
                          final ids = filteredUnscheduled
                              .map((u) => u['id'].toString())
                              .toList();
                          final allPicked = ids.every(
                              (id) => _selectedUnscheduledIds.contains(id));
                          setState(() {
                            if (allPicked) {
                              _selectedUnscheduledIds.removeAll(ids);
                            } else {
                              _selectedUnscheduledIds.addAll(ids);
                            }
                          });
                        },
                        child: Text(
                          filteredUnscheduled.every((u) =>
                                  _selectedUnscheduledIds
                                      .contains(u['id'].toString()))
                              ? 'Bỏ chọn hết'
                              : 'Chọn tất cả (${filteredUnscheduled.length})',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                      ),
                    ],
                  ),
                  Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: Column(
                      children: filteredUnscheduled.asMap().entries.map((row) {
                        final u = row.value;
                        final uid = u['id'].toString();
                        final checked = _selectedUnscheduledIds.contains(uid);
                        final name =
                            (u['fullName'] ?? u['username']).toString();
                        final role = (u['role'] ?? 'STAFF').toString();
                        return InkWell(
                          onTap: () {
                            setState(() {
                              if (checked) {
                                _selectedUnscheduledIds.remove(uid);
                              } else {
                                _selectedUnscheduledIds.add(uid);
                              }
                            });
                          },
                          child: Container(
                            decoration: row.key > 0
                                ? const BoxDecoration(
                                    border: Border(
                                      top: BorderSide(
                                          color: FoodBeerColors.borderSoft),
                                    ),
                                  )
                                : null,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 10),
                            child: Row(
                              children: [
                                Checkbox(
                                  value: checked,
                                  activeColor: FoodBeerColors.terracotta,
                                  visualDensity: VisualDensity.compact,
                                  onChanged: (v) {
                                    setState(() {
                                      if (v == true) {
                                        _selectedUnscheduledIds.add(uid);
                                      } else {
                                        _selectedUnscheduledIds.remove(uid);
                                      }
                                    });
                                  },
                                ),
                                const SizedBox(width: 4),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w800,
                                          color: FoodBeerColors.espresso,
                                        ),
                                      ),
                                      Text(
                                        '${role == 'KDS' ? 'Bếp & Bar (KDS)' : 'Phục vụ / Thu ngân'} • @${u['username']}',
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          color: FoodBeerColors.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                OutlinedButton(
                                  onPressed: () =>
                                      _openAssignOrEdit(prefillUserIds: [uid]),
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: FoodBeerColors.terracotta,
                                    side: const BorderSide(
                                        color: FoodBeerColors.border),
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 6),
                                    minimumSize: Size.zero,
                                    tapTargetSize:
                                        MaterialTapTargetSize.shrinkWrap,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                  ),
                                  child: const Text('+ Xếp',
                                      style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w800)),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ],
              ],
            ],
          ),
        ),

        // Thanh nổi dưới đáy khi chọn nhiều nhân viên chưa có ca
        if (_subTab == 1 && _selectedUnscheduledIds.isNotEmpty)
          Positioned(
            left: 14,
            right: 14,
            bottom: 14,
            child: FilledButton.icon(
              onPressed: () => _openAssignOrEdit(
                prefillUserIds: _selectedUnscheduledIds.toList(),
              ),
              icon: const Icon(Icons.groups_rounded, size: 20),
              label: Text(
                'Phân ca hàng loạt cho ${_selectedUnscheduledIds.length} nhân viên',
                style:
                    const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
              ),
              style: FilledButton.styleFrom(
                backgroundColor: FoodBeerColors.espresso,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 15),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(18)),
                elevation: 6,
              ),
            ),
          ),
      ],
    );
  }

  Widget _deptChip(String id, String label) {
    final active = _roleFilter == id;
    return GestureDetector(
      onTap: () => setState(() => _roleFilter = id),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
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

  Widget _segmentBtn({
    required String label,
    required bool active,
    bool highlightDot = false,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          boxShadow: active
              ? [
                  BoxShadow(
                    color: FoodBeerColors.espresso.withValues(alpha: 0.06),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ]
              : null,
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              label,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w800,
                color: active ? FoodBeerColors.espresso : FoodBeerColors.muted,
              ),
            ),
            if (highlightDot && !active) ...[
              const SizedBox(width: 5),
              const CircleAvatar(
                radius: 3.5,
                backgroundColor: FoodBeerColors.terracotta,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _emptyState({
    required IconData icon,
    required String title,
    required String subtitle,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Column(
        children: [
          Icon(icon, size: 34, color: FoodBeerColors.subtle),
          const SizedBox(height: 8),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 14.5,
              fontWeight: FontWeight.w800,
              color: FoodBeerColors.espresso,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
          ),
        ],
      ),
    );
  }
}

/// Bottom Sheet Tạo (Hỗ trợ chọn nhiều người + Tìm kiếm) hoặc Sửa lịch làm việc
Future<bool?> showHrScheduleSheet({
  required BuildContext context,
  required ApiClient api,
  required List<Map<String, dynamic>> staffPool,
  required List<Map<String, dynamic>> allSchedules,
  Map<String, dynamic>? existing,
  String? prefillDate,
  List<String>? prefillUserIds,
}) async {
  if (staffPool.isEmpty) return false;
  final isEdit = existing != null;

  String fmtDate(DateTime d) =>
      '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  TimeOfDay parseTime(String hhmm, TimeOfDay fallback) {
    final parts = hhmm.split(':');
    if (parts.length == 2) {
      final h = int.tryParse(parts[0]);
      final m = int.tryParse(parts[1]);
      if (h != null && m != null) {
        return TimeOfDay(hour: h.clamp(0, 23), minute: m.clamp(0, 59));
      }
    }
    return fallback;
  }

  String fmtTime(TimeOfDay t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  final now = DateTime.now();
  final todayIso = fmtDate(now);
  final tomorrowIso = fmtDate(now.add(const Duration(days: 1)));

  String workDate = existing != null
      ? (existing['workDate'] ?? todayIso).toString()
      : (prefillDate ?? todayIso);
  String shiftName =
      existing != null ? (existing['shiftName'] ?? 'Ca Tối').toString() : 'Ca Tối';
  String startTime =
      existing != null ? (existing['startTime'] ?? '16:00').toString() : '16:00';
  String endTime =
      existing != null ? (existing['endTime'] ?? '23:30').toString() : '23:30';
  final noteCtrl =
      TextEditingController(text: (existing?['note'] ?? '').toString());

  final Set<String> selectedIds = {};
  if (isEdit) {
    final id = (existing['userId'] ?? existing['user']?['id'] ?? '').toString();
    if (id.isNotEmpty) selectedIds.add(id);
  } else if (prefillUserIds != null && prefillUserIds.isNotEmpty) {
    selectedIds.addAll(prefillUserIds);
  } else {
    selectedIds.add(staffPool.first['id'].toString());
  }

  const presets = [
    {'name': 'Ca Sáng', 'start': '09:00', 'end': '15:00'},
    {'name': 'Ca Chiều', 'start': '14:00', 'end': '22:00'},
    {'name': 'Ca Tối', 'start': '16:00', 'end': '23:30'},
    {'name': 'Full ca', 'start': '10:00', 'end': '22:00'},
  ];

  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: FoodBeerColors.cream,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) {
      bool saving = false;
      String? error;

      return StatefulBuilder(
        builder: (ctx, setSheetState) {
          final selectedNames = staffPool
              .where((u) => selectedIds.contains(u['id'].toString()))
              .map((u) => (u['fullName'] ?? u['username']).toString())
              .toList();

          Future<void> openEmployeePicker() async {
            final result = await _showSearchableStaffPicker(
              context: ctx,
              staffPool: staffPool,
              allSchedules: allSchedules,
              workDate: workDate,
              initialSelected: selectedIds,
              multiSelect: !isEdit,
            );
            if (result != null) {
              setSheetState(() {
                selectedIds
                  ..clear()
                  ..addAll(result);
              });
            }
          }

          return Padding(
            padding: EdgeInsets.fromLTRB(
                20, 14, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: FoodBeerColors.border,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              isEdit
                                  ? 'Sửa lịch làm việc'
                                  : 'Phân ca nhân viên',
                              style: const TextStyle(
                                fontSize: 19,
                                fontWeight: FontWeight.w900,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                            const Text(
                              'Chọn nhân viên, ngày và khung giờ làm việc',
                              style: TextStyle(
                                  fontSize: 12, color: FoodBeerColors.muted),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(ctx),
                        icon: const Icon(Icons.close_rounded),
                      ),
                    ],
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF1F2),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(error!,
                          style: const TextStyle(
                              color: FoodBeerColors.rose,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700)),
                    ),
                  ],

                  // 1. Ô chọn nhân sự gọn gàng (Mở bộ lọc tìm kiếm cho 100+ nhân sự)
                  const SizedBox(height: 14),
                  const Text(
                    '1. NHÂN VIÊN ĐƯỢC PHÂN CA',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.7,
                      color: FoodBeerColors.subtle,
                    ),
                  ),
                  const SizedBox(height: 8),
                  InkWell(
                    onTap: openEmployeePicker,
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: FoodBeerColors.terracottaSoft,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(Icons.people_alt_rounded,
                                color: FoodBeerColors.terracotta, size: 20),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  selectedNames.isEmpty
                                      ? 'Bấm để chọn nhân viên...'
                                      : (selectedNames.length == 1
                                          ? selectedNames.first
                                          : 'Đã chọn ${selectedNames.length} nhân viên'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w800,
                                    color: FoodBeerColors.espresso,
                                  ),
                                ),
                                if (selectedNames.length > 1)
                                  Text(
                                    selectedNames.take(3).join(', ') +
                                        (selectedNames.length > 3
                                            ? ' +${selectedNames.length - 3} người khác'
                                            : ''),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      color: FoodBeerColors.muted,
                                    ),
                                  )
                                else
                                  Text(
                                    isEdit
                                        ? 'Bấm để tìm & đổi nhân viên'
                                        : 'Tìm kiếm & chọn nhiều nhân viên cùng lúc',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      color: FoodBeerColors.muted,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          const Icon(Icons.chevron_right_rounded,
                              color: FoodBeerColors.muted),
                        ],
                      ),
                    ),
                  ),

                  // 2. Chọn ngày 1 chạm + DatePicker
                  const SizedBox(height: 16),
                  const Text(
                    '2. NGÀY LÀM VIỆC',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.7,
                      color: FoodBeerColors.subtle,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      _datePill('Hôm nay', workDate == todayIso,
                          () => setSheetState(() => workDate = todayIso)),
                      const SizedBox(width: 8),
                      _datePill('Ngày mai', workDate == tomorrowIso,
                          () => setSheetState(() => workDate = tomorrowIso)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: InkWell(
                          onTap: () async {
                            final init =
                                DateTime.tryParse(workDate) ?? DateTime.now();
                            final picked = await showDatePicker(
                              context: ctx,
                              initialDate: init,
                              firstDate: DateTime.now()
                                  .subtract(const Duration(days: 30)),
                              lastDate:
                                  DateTime.now().add(const Duration(days: 180)),
                            );
                            if (picked != null) {
                              setSheetState(() => workDate = fmtDate(picked));
                            }
                          },
                          borderRadius: BorderRadius.circular(14),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 10),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: (workDate != todayIso &&
                                        workDate != tomorrowIso)
                                    ? FoodBeerColors.terracotta
                                    : FoodBeerColors.border,
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                const Icon(Icons.calendar_month_rounded,
                                    size: 16, color: FoodBeerColors.terracotta),
                                const SizedBox(width: 5),
                                Text(
                                  workDate,
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w800,
                                    color: FoodBeerColors.espresso,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),

                  // 3. Chọn ca mẫu 1 chạm
                  const SizedBox(height: 16),
                  const Text(
                    '3. CHỌN CA MẪU NHANH',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.7,
                      color: FoodBeerColors.subtle,
                    ),
                  ),
                  const SizedBox(height: 8),
                  GridView.count(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisCount: 2,
                    mainAxisSpacing: 8,
                    crossAxisSpacing: 8,
                    childAspectRatio: 2.8,
                    children: presets.map((p) {
                      final active = shiftName == p['name'] &&
                          startTime == p['start'] &&
                          endTime == p['end'];
                      return GestureDetector(
                        onTap: () => setSheetState(() {
                          shiftName = p['name']!;
                          startTime = p['start']!;
                          endTime = p['end']!;
                        }),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 7),
                          decoration: BoxDecoration(
                            color: active
                                ? FoodBeerColors.terracottaSoft
                                : Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: active
                                  ? FoodBeerColors.terracotta
                                  : FoodBeerColors.border,
                              width: active ? 1.6 : 1,
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(
                                p['name']!,
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                  color: active
                                      ? FoodBeerColors.terracotta
                                      : FoodBeerColors.espresso,
                                ),
                              ),
                              Text(
                                '${p['start']} – ${p['end']}',
                                style: const TextStyle(
                                    fontSize: 11, color: FoodBeerColors.muted),
                              ),
                            ],
                          ),
                        ),
                      );
                    }).toList(),
                  ),

                  // 4. Tinh chỉnh giờ bằng TimePicker
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: _timeBox(
                          label: 'Giờ vào',
                          value: startTime,
                          color: FoodBeerColors.emerald,
                          onTap: () async {
                            final t = await showTimePicker(
                              context: ctx,
                              initialTime: parseTime(
                                  startTime, const TimeOfDay(hour: 16, minute: 0)),
                            );
                            if (t != null) {
                              setSheetState(() => startTime = fmtTime(t));
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _timeBox(
                          label: 'Giờ tan',
                          value: endTime,
                          color: FoodBeerColors.terracotta,
                          onTap: () async {
                            final t = await showTimePicker(
                              context: ctx,
                              initialTime: parseTime(
                                  endTime, const TimeOfDay(hour: 23, minute: 0)),
                            );
                            if (t != null) {
                              setSheetState(() => endTime = fmtTime(t));
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: noteCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Ghi chú ca (tùy chọn)',
                      hintText: 'VD: Phụ trách khu Sân vườn / Bàn VIP...',
                    ),
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: saving || selectedIds.isEmpty
                          ? null
                          : () async {
                              setSheetState(() {
                                saving = true;
                                error = null;
                              });
                              try {
                                if (isEdit) {
                                  await api.patch(
                                      '/admin/schedules/${existing['id']}', {
                                    'userId': selectedIds.first,
                                    'workDate': workDate,
                                    'shiftName': shiftName,
                                    'startTime': startTime,
                                    'endTime': endTime,
                                    'note': noteCtrl.text.trim(),
                                  });
                                } else if (selectedIds.length == 1) {
                                  await api.post('/admin/schedules', {
                                    'userId': selectedIds.first,
                                    'workDate': workDate,
                                    'shiftName': shiftName,
                                    'startTime': startTime,
                                    'endTime': endTime,
                                    if (noteCtrl.text.trim().isNotEmpty)
                                      'note': noteCtrl.text.trim(),
                                  });
                                } else {
                                  await api.post('/admin/schedules/bulk', {
                                    'userIds': selectedIds.toList(),
                                    'workDate': workDate,
                                    'shiftName': shiftName,
                                    'startTime': startTime,
                                    'endTime': endTime,
                                    if (noteCtrl.text.trim().isNotEmpty)
                                      'note': noteCtrl.text.trim(),
                                  });
                                }
                                if (ctx.mounted) Navigator.pop(ctx, true);
                              } catch (e) {
                                setSheetState(() {
                                  saving = false;
                                  error = e
                                      .toString()
                                      .replaceFirst('Exception: ', '');
                                });
                              }
                            },
                      icon: Icon(
                        isEdit
                            ? Icons.save_rounded
                            : Icons.check_circle_outline_rounded,
                        size: 18,
                      ),
                      label: Text(
                        saving
                            ? 'Đang lưu...'
                            : (isEdit
                                ? 'Lưu thay đổi'
                                : selectedIds.length > 1
                                    ? 'Xác nhận phân ca (${selectedIds.length} người)'
                                    : 'Xác nhận phân ca'),
                        style: const TextStyle(
                            fontWeight: FontWeight.w800, fontSize: 14.5),
                      ),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      );
    },
  );
}

Widget _datePill(String label, bool active, VoidCallback onTap) {
  return GestureDetector(
    onTap: onTap,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 11),
      decoration: BoxDecoration(
        color: active ? FoodBeerColors.espresso : Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: active ? FoodBeerColors.espresso : FoodBeerColors.border,
        ),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 12.5,
          fontWeight: FontWeight.w800,
          color: active ? Colors.white : FoodBeerColors.espresso,
        ),
      ),
    ),
  );
}

Widget _timeBox({
  required String label,
  required String value,
  required Color color,
  required VoidCallback onTap,
}) {
  return InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(14),
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: FoodBeerColors.border),
      ),
      child: Row(
        children: [
          Icon(Icons.schedule_rounded, size: 17, color: color),
          const SizedBox(width: 8),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label,
                  style: const TextStyle(
                      fontSize: 10.5, color: FoodBeerColors.muted)),
              Text(
                value,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w900,
                  color: FoodBeerColors.espresso,
                ),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}

/// Bộ chọn nhân viên có Tìm kiếm + Lọc bộ phận + Ẩn người đã có ca (Scale tốt 100+ người)
Future<Set<String>?> _showSearchableStaffPicker({
  required BuildContext context,
  required List<Map<String, dynamic>> staffPool,
  required List<Map<String, dynamic>> allSchedules,
  required String workDate,
  required Set<String> initialSelected,
  required bool multiSelect,
}) {
  final picked = Set<String>.from(initialSelected);
  final scheduledOnDate = allSchedules
      .where((s) => (s['workDate'] ?? '').toString() == workDate)
      .map((s) => (s['userId'] ?? s['user']?['id'] ?? '').toString())
      .toSet();

  String query = '';
  String dept = 'ALL';
  bool onlyUnscheduled = false;

  return showModalBottomSheet<Set<String>>(
    context: context,
    isScrollControlled: true,
    backgroundColor: FoodBeerColors.cream,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
    ),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) {
        final filtered = staffPool.where((u) {
          final uid = u['id'].toString();
          final role = (u['role'] ?? 'STAFF').toString();
          if (dept != 'ALL' && role != dept) return false;
          if (onlyUnscheduled && scheduledOnDate.contains(uid)) return false;
          final q = query.trim().toLowerCase();
          if (q.isEmpty) return true;
          return (u['fullName'] ?? '').toString().toLowerCase().contains(q) ||
              (u['username'] ?? '').toString().toLowerCase().contains(q);
        }).toList();

        return SizedBox(
          height: MediaQuery.of(ctx).size.height * 0.78,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: FoodBeerColors.border,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        multiSelect
                            ? 'Chọn nhân viên (${picked.length} đã chọn)'
                            : 'Chọn nhân viên',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w900,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                    ),
                    if (multiSelect && filtered.isNotEmpty)
                      TextButton(
                        onPressed: () {
                          final ids =
                              filtered.map((e) => e['id'].toString()).toList();
                          final allIn = ids.every((id) => picked.contains(id));
                          setState(() {
                            if (allIn) {
                              picked.removeAll(ids);
                            } else {
                              picked.addAll(ids);
                            }
                          });
                        },
                        child: Text(
                          filtered.every((u) => picked.contains(u['id'].toString()))
                              ? 'Bỏ chọn'
                              : 'Chọn tất cả',
                          style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: FoodBeerColors.terracotta),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                TextField(
                  onChanged: (v) => setState(() => query = v),
                  decoration: const InputDecoration(
                    hintText: 'Tìm theo tên hoặc username...',
                    prefixIcon: Icon(Icons.search_rounded, size: 19),
                    isDense: true,
                    contentPadding:
                        EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  ),
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final entry in const [
                        ['ALL', 'Tất cả'],
                        ['STAFF', 'Phục vụ'],
                        ['KDS', 'Bếp/Bar'],
                      ])
                        Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(entry[1]),
                            selected: dept == entry[0],
                            onSelected: (_) => setState(() => dept = entry[0]),
                            selectedColor: FoodBeerColors.espresso,
                            labelStyle: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: dept == entry[0]
                                  ? Colors.white
                                  : FoodBeerColors.espresso,
                            ),
                          ),
                        ),
                      FilterChip(
                        label: const Text('Chưa có ca'),
                        selected: onlyUnscheduled,
                        onSelected: (v) => setState(() => onlyUnscheduled = v),
                        selectedColor: FoodBeerColors.terracottaSoft,
                        labelStyle: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: onlyUnscheduled
                              ? FoodBeerColors.terracotta
                              : FoodBeerColors.espresso,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Expanded(
                  child: ListView.separated(
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 6),
                    itemBuilder: (_, idx) {
                      final u = filtered[idx];
                      final uid = u['id'].toString();
                      final isChecked = picked.contains(uid);
                      final hasShift = scheduledOnDate.contains(uid);
                      final role = (u['role'] ?? 'STAFF').toString();
                      return InkWell(
                        onTap: () {
                          if (!multiSelect) {
                            Navigator.pop(ctx, {uid});
                            return;
                          }
                          setState(() {
                            if (isChecked) {
                              picked.remove(uid);
                            } else {
                              picked.add(uid);
                            }
                          });
                        },
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: isChecked
                                ? FoodBeerColors.terracottaSoft
                                : Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: isChecked
                                  ? FoodBeerColors.terracotta
                                  : FoodBeerColors.border,
                            ),
                          ),
                          child: Row(
                            children: [
                              if (multiSelect)
                                Icon(
                                  isChecked
                                      ? Icons.check_box_rounded
                                      : Icons.check_box_outline_blank_rounded,
                                  color: isChecked
                                      ? FoodBeerColors.terracotta
                                      : FoodBeerColors.subtle,
                                  size: 21,
                                ),
                              if (multiSelect) const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      (u['fullName'] ?? u['username'])
                                          .toString(),
                                      style: const TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: FontWeight.w800,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    Text(
                                      '${role == 'KDS' ? 'Bếp & Bar' : 'Phục vụ / Thu ngân'} • @${u['username']}',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        color: FoodBeerColors.muted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (hasShift)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFECFDF5),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: const Text(
                                    'Đã có ca',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                      color: FoodBeerColors.emerald,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
                if (multiSelect) ...[
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () => Navigator.pop(ctx, picked),
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.espresso,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14)),
                      ),
                      child: Text(
                        'Xác nhận chọn ${picked.length} nhân viên',
                        style: const TextStyle(fontWeight: FontWeight.w800),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    ),
  );
}
