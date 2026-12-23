import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Module RIÊNG BIỆT trên Mobile: Quản lý Nhân sự dưới quyền (STAFF / KDS)
/// - Tìm kiếm, lọc bộ phận, xem trạng thái nhân viên
/// - Thêm nhân viên mới dưới quyền (không trộn với Phân lịch làm việc)
class ManagerStaffView extends StatefulWidget {
  final ApiClient api;
  final List<dynamic> staffUsers;
  final Future<void> Function() onRefresh;
  final void Function(String msg, {bool error}) onSnack;

  const ManagerStaffView({
    super.key,
    required this.api,
    required this.staffUsers,
    required this.onRefresh,
    required this.onSnack,
  });

  @override
  State<ManagerStaffView> createState() => _ManagerStaffViewState();
}

class _ManagerStaffViewState extends State<ManagerStaffView> {
  final _searchCtrl = TextEditingController();
  String _search = '';
  String _roleFilter = 'ALL'; // ALL | STAFF | KDS

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> get _subordinateStaff => widget.staffUsers
      .map((e) => e as Map<String, dynamic>)
      .where((u) => u['role'] == 'STAFF' || u['role'] == 'KDS')
      .toList();

  Future<void> _openCreateStaffSheet() async {
    final nameCtrl = TextEditingController();
    final userCtrl = TextEditingController();
    final passCtrl = TextEditingController(text: '123456');
    String role = 'STAFF';

    final saved = await showModalBottomSheet<bool>(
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
          builder: (ctx, setSheetState) => Padding(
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
                  const Text(
                    'Thêm nhân sự dưới quyền',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 2),
                  const Text(
                    'Tạo tài khoản nhân viên Phục vụ (STAFF) hoặc Bếp/Bar (KDS)',
                    style: TextStyle(fontSize: 12, color: FoodBeerColors.muted),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFF1F2),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        error!,
                        style: const TextStyle(
                            color: FoodBeerColors.rose,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                  const SizedBox(height: 14),
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Họ và tên nhân viên *',
                      hintText: 'VD: Nguyễn Minh Khang',
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: userCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Tên đăng nhập *',
                            hintText: 'vd: staff5',
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: passCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Mật khẩu *',
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'BỘ PHẬN LÀM VIỆC',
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
                      Expanded(
                        child: _roleChoice(
                          label: 'Phục vụ / Thu ngân',
                          sub: 'STAFF',
                          active: role == 'STAFF',
                          onTap: () => setSheetState(() => role = 'STAFF'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _roleChoice(
                          label: 'Bếp & Quầy Bar',
                          sub: 'KDS',
                          active: role == 'KDS',
                          onTap: () => setSheetState(() => role = 'KDS'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (nameCtrl.text.trim().isEmpty ||
                                  userCtrl.text.trim().isEmpty) {
                                setSheetState(() => error =
                                    'Vui lòng nhập đầy đủ Họ tên và Tên đăng nhập.');
                                return;
                              }
                              setSheetState(() {
                                saving = true;
                                error = null;
                              });
                              try {
                                await widget.api.post('/admin/users', {
                                  'fullName': nameCtrl.text.trim(),
                                  'username': userCtrl.text.trim(),
                                  'password': passCtrl.text.isEmpty
                                      ? '123456'
                                      : passCtrl.text,
                                  'role': role,
                                });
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
                      style: FilledButton.styleFrom(
                        backgroundColor: FoodBeerColors.terracotta,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14)),
                      ),
                      child: Text(
                        saving ? 'Đang tạo...' : 'Xác nhận thêm nhân sự',
                        style: const TextStyle(
                            fontWeight: FontWeight.w800, fontSize: 14.5),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );

    if (saved == true) {
      widget.onSnack('Đã thêm nhân sự mới thành công!');
      await widget.onRefresh();
    }
  }

  Widget _roleChoice({
    required String label,
    required String sub,
    required bool active,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: active ? FoodBeerColors.terracottaSoft : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: active ? FoodBeerColors.terracotta : FoodBeerColors.border,
            width: active ? 1.6 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w800,
                color: active
                    ? FoodBeerColors.terracotta
                    : FoodBeerColors.espresso,
              ),
            ),
            Text(
              sub,
              style: const TextStyle(fontSize: 11, color: FoodBeerColors.muted),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final all = _subordinateStaff;
    final staffCount = all.where((u) => u['role'] == 'STAFF').length;
    final kdsCount = all.where((u) => u['role'] == 'KDS').length;

    final q = _search.trim().toLowerCase();
    final filtered = all.where((u) {
      if (_roleFilter != 'ALL' && u['role'] != _roleFilter) return false;
      if (q.isEmpty) return true;
      return (u['fullName'] ?? '').toString().toLowerCase().contains(q) ||
          (u['username'] ?? '').toString().toLowerCase().contains(q);
    }).toList();

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 28),
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  onChanged: (v) => setState(() => _search = v),
                  style: const TextStyle(fontSize: 13.5),
                  decoration: InputDecoration(
                    hintText: 'Tìm trong ${all.length} nhân sự...',
                    prefixIcon: const Icon(Icons.search_rounded,
                        size: 19, color: FoodBeerColors.muted),
                    suffixIcon: _search.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.close_rounded, size: 17),
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() => _search = '');
                            },
                          )
                        : null,
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 10),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton.icon(
                onPressed: _openCreateStaffSheet,
                icon: const Icon(Icons.person_add_alt_1_rounded, size: 17),
                label: const Text('Thêm NV'),
                style: FilledButton.styleFrom(
                  backgroundColor: FoodBeerColors.terracotta,
                  foregroundColor: Colors.white,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14)),
                  textStyle: const TextStyle(
                      fontSize: 12.5, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _chip('ALL', 'Tất cả (${all.length})'),
                const SizedBox(width: 7),
                _chip('STAFF', 'Phục vụ / Thu ngân ($staffCount)'),
                const SizedBox(width: 7),
                _chip('KDS', 'Bếp & Bar ($kdsCount)'),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: FoodBeerColors.border),
              ),
              child: const Text(
                'Không có nhân sự nào khớp bộ lọc.',
                textAlign: TextAlign.center,
                style: TextStyle(color: FoodBeerColors.muted, fontSize: 13),
              ),
            )
          else
            ...filtered.map((u) {
              final active = u['isActive'] != false;
              final role = (u['role'] ?? 'STAFF').toString();
              final name = (u['fullName'] ?? u['username']).toString();
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(13),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: FoodBeerColors.border),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: role == 'KDS'
                            ? const Color(0xFFFFFBEB)
                            : FoodBeerColors.terracottaSoft,
                        borderRadius: BorderRadius.circular(13),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        getCleanInitials(name, role),
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w900,
                          color: role == 'KDS'
                              ? FoodBeerColors.amber
                              : FoodBeerColors.terracotta,
                        ),
                      ),
                    ),
                    const SizedBox(width: 11),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 14,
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
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: active
                            ? const Color(0xFFECFDF5)
                            : const Color(0xFFF3EFEA),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        active ? 'Hoạt động' : 'Đã khóa',
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w800,
                          color: active
                              ? FoodBeerColors.emerald
                              : FoodBeerColors.muted,
                        ),
                      ),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _chip(String id, String label) {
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
}
