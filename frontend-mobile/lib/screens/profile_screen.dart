import 'package:flutter/material.dart';
import '../core/api_client.dart';

class ProfileScreen extends StatefulWidget {
  final ApiClient api;
  final Map<String, dynamic> user;
  final void Function(Map<String, dynamic> updatedUser) onUserUpdated;
  final VoidCallback onLogout;

  const ProfileScreen({
    super.key,
    required this.api,
    required this.user,
    required this.onUserUpdated,
    required this.onLogout,
  });

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  static const Map<String, List<String>> _rolePerms = {
    'ADMIN': [
      'Xem Dashboard Doanh thu, Giá vốn (COGS) & Biên lợi nhuận',
      'Quản lý tài khoản nhân sự, tạo và khóa quyền truy cập RBAC',
      'Thêm, sửa, xóa món ăn và cài đặt giá vốn COGS',
      'Quản lý bàn, cấu hình ngân hàng VietQR & Nhật ký kiểm toán (Audit Log)',
    ],
    'MANAGER': [
      'Điều hành Sơ đồ bàn trực quan (Thêm, sửa, vô hiệu hóa, đổi QR, xóa bàn)',
      'Duyệt ngoại lệ Hủy / Giảm giá từ xa & xem lịch sử đơn hàng',
      'Quản lý thực đơn: Thêm/sửa món, đổi giá bán Realtime, báo hết món',
      'Quản lý nhân sự, phân ca làm việc & xuất bảng công CSV',
    ],
    'STAFF': [
      'Mở / đóng phiên bàn & kích hoạt mã QR tại bàn',
      'Order hộ thẳng bếp & xác nhận 1 chạm món giá cao (Lọc ngầm)',
      'Xuất phiếu tạm tính 80mm, thu tiền mặt / VietQR & xử lý gọi hỗ trợ',
    ],
    'KDS': [
      'Theo dõi hàng đợi chế biến Bếp nóng / Quầy Bar Realtime',
      'Cập nhật tiến độ món (Đang làm → Sẵn sàng → Đã lên bàn)',
      'Xem & in phiếu nhiệt ảo khổ 80mm',
    ],
  };

  static const Map<String, String> _roleLabels = {
    'ADMIN': 'Chủ quán (Admin)',
    'MANAGER': 'Quản lý ca',
    'STAFF': 'Nhân viên phục vụ',
    'KDS': 'Bếp & Quầy Bar (KDS)',
  };

  int _tab = 0; // 0: Hồ sơ, 1: Bảo mật, 2: Lịch ca, 3: Quyền
  bool _loading = true;
  Map<String, dynamic>? _profile;

  late final TextEditingController _nameCtrl;
  final _curPwCtrl = TextEditingController();
  final _newPwCtrl = TextEditingController();
  final _confirmPwCtrl = TextEditingController();

  bool _showCurPw = false;
  bool _showNewPw = false;
  bool _savingName = false;
  bool _savingPw = false;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController(text: (widget.user['fullName'] ?? '').toString());
    _loadProfile();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _curPwCtrl.dispose();
    _newPwCtrl.dispose();
    _confirmPwCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadProfile() async {
    try {
      final data = await widget.api.get('/auth/me') as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _profile = data;
          _nameCtrl.text = (data['fullName'] ?? '').toString();
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loading = false);
        _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
      }
    }
  }

  void _snack(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        behavior: SnackBarBehavior.floating,
        backgroundColor: error ? FoodBeerColors.rose : FoodBeerColors.emerald,
      ),
    );
  }

  Future<void> _saveName() async {
    final trimmed = _nameCtrl.text.trim();
    if (trimmed.isEmpty) return;
    setState(() => _savingName = true);
    try {
      final updated = await widget.api.patch('/auth/profile', {'fullName': trimmed});
      final newFullName = (updated['fullName'] ?? trimmed).toString();
      widget.onUserUpdated({'fullName': newFullName});
      if (mounted) {
        setState(() {
          if (_profile != null) _profile!['fullName'] = newFullName;
        });
      }
      _snack('Đã lưu tên hiển thị mới.');
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _savingName = false);
    }
  }

  Future<void> _changePassword() async {
    final cur = _curPwCtrl.text;
    final next = _newPwCtrl.text;
    final conf = _confirmPwCtrl.text;

    if (cur.isEmpty) {
      _snack('Vui lòng nhập mật khẩu hiện tại.', error: true);
      return;
    }
    if (next.length < 6) {
      _snack('Mật khẩu mới cần tối thiểu 6 ký tự.', error: true);
      return;
    }
    if (next != conf) {
      _snack('Mật khẩu xác nhận chưa khớp.', error: true);
      return;
    }

    setState(() => _savingPw = true);
    try {
      await widget.api.post('/auth/change-password', {
        'currentPassword': cur,
        'newPassword': next,
      });
      _curPwCtrl.clear();
      _newPwCtrl.clear();
      _confirmPwCtrl.clear();
      _snack('Đã đổi mật khẩu thành công.');
    } catch (e) {
      _snack(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _savingPw = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final role = (widget.user['role'] ?? 'STAFF').toString();
    final username = (widget.user['username'] ?? '').toString();
    final displayName = (_profile?['fullName'] ?? widget.user['fullName'] ?? username).toString();
    final initials = getCleanInitials(displayName, username);
    final schedules = (_profile?['schedules'] as List? ?? []);
    final roleLabel = _roleLabels[role] ?? role;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Hồ sơ cá nhân'),
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: FoodBeerColors.borderSoft),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
        children: [
          // Nhận diện tài khoản tối giản
          Row(
            children: [
              Container(
                width: 58,
                height: 58,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFFEB6B38), FoodBeerColors.terracotta],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(18),
                  boxShadow: [
                    BoxShadow(
                      color: FoodBeerColors.terracotta.withValues(alpha: 0.22),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                alignment: Alignment.center,
                child: Text(
                  initials,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      displayName,
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          '@$username',
                          style: const TextStyle(
                            fontSize: 13,
                            color: FoodBeerColors.muted,
                            fontFamily: 'monospace',
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                          decoration: BoxDecoration(
                            color: FoodBeerColors.terracottaSoft,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            roleLabel,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.terracotta,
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

          const SizedBox(height: 20),

          // Thanh tab trượt ngang tối giản đồng bộ với Web Profile
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _tabPill(0, Icons.person_outline_rounded, 'Hồ sơ'),
                const SizedBox(width: 8),
                _tabPill(1, Icons.key_rounded, 'Bảo mật'),
                const SizedBox(width: 8),
                _tabPill(
                  2,
                  Icons.calendar_month_outlined,
                  schedules.isNotEmpty ? 'Lịch ca (${schedules.length})' : 'Lịch ca',
                ),
                const SizedBox(width: 8),
                _tabPill(3, Icons.verified_user_outlined, 'Phân quyền'),
              ],
            ),
          ),

          const SizedBox(height: 18),

          // Khung nội dung đơn sạch sẽ
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: FoodBeerColors.border),
            ),
            child: _tab == 0
                ? _buildGeneralTab(username, roleLabel, displayName)
                : _tab == 1
                    ? _buildSecurityTab()
                    : _tab == 2
                        ? _buildScheduleTab(schedules)
                        : _buildPermissionsTab(role, roleLabel),
          ),

          const SizedBox(height: 18),

          // Nút đăng xuất nhẹ nhàng
          OutlinedButton.icon(
            onPressed: () {
              Navigator.of(context).pop();
              widget.onLogout();
            },
            icon: const Icon(Icons.logout_rounded, size: 18),
            label: const Text('Đăng xuất khỏi tài khoản'),
            style: OutlinedButton.styleFrom(
              foregroundColor: FoodBeerColors.rose,
              backgroundColor: Colors.white,
              side: const BorderSide(color: FoodBeerColors.border),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }

  Widget _tabPill(int index, IconData icon, String label) {
    final active = _tab == index;
    return InkWell(
      onTap: () => setState(() => _tab = index),
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.transparent,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: active ? FoodBeerColors.border : Colors.transparent,
          ),
          boxShadow: active
              ? [
                  BoxShadow(
                    color: FoodBeerColors.espresso.withValues(alpha: 0.05),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ]
              : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 17,
              color: active ? FoodBeerColors.terracotta : FoodBeerColors.subtle,
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 13.5,
                fontWeight: active ? FontWeight.w700 : FontWeight.w600,
                color: active ? FoodBeerColors.espresso : FoodBeerColors.muted,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildGeneralTab(String username, String roleLabel, String displayName) {
    final branch = _profile?['branch'] as Map<String, dynamic>?;
    final hasChanged =
        _nameCtrl.text.trim().isNotEmpty && _nameCtrl.text.trim() != displayName;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Hồ sơ cá nhân',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              SizedBox(height: 4),
              Text(
                'Cập nhật tên hiển thị và xem thông tin chi nhánh của tài khoản.',
                style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
              ),
            ],
          ),
        ),
        const Divider(height: 1, color: FoodBeerColors.borderSoft),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Họ và tên hiển thị',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: FoodBeerColors.espresso,
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _nameCtrl,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(hintText: 'Nhập họ tên của bạn'),
              ),
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton(
                  onPressed: (_savingName || !hasChanged) ? null : _saveName,
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.espresso,
                    foregroundColor: Colors.white,
                    disabledBackgroundColor: FoodBeerColors.border,
                    disabledForegroundColor: FoodBeerColors.subtle,
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: Text(
                    _savingName ? 'Đang lưu...' : 'Lưu thay đổi',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
          ),
        ),
        const Divider(height: 1, color: FoodBeerColors.borderSoft),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'THÔNG TIN TÀI KHOẢN',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.8,
                  color: FoodBeerColors.subtle,
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _metaBox('Tên đăng nhập', '@$username', isMono: true),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _metaBox('Vai trò', roleLabel, accent: true),
                  ),
                ],
              ),
              if (branch != null) ...[
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: FoodBeerColors.cream,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.storefront_rounded,
                              size: 16, color: FoodBeerColors.terracotta),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              (branch['name'] ?? '').toString(),
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: FoodBeerColors.espresso,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (branch['address'] != null) ...[
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            const Icon(Icons.location_on_outlined,
                                size: 14, color: FoodBeerColors.subtle),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                branch['address'].toString(),
                                style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
                              ),
                            ),
                          ],
                        ),
                      ],
                      if (branch['phone'] != null) ...[
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            const Icon(Icons.phone_outlined,
                                size: 14, color: FoodBeerColors.subtle),
                            const SizedBox(width: 6),
                            Text(
                              branch['phone'].toString(),
                              style: const TextStyle(fontSize: 12.5, color: FoodBeerColors.muted),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _metaBox(String label, String value, {bool isMono = false, bool accent = false}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: FoodBeerColors.cream,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11.5, color: FoodBeerColors.muted)),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w700,
              fontFamily: isMono ? 'monospace' : null,
              color: accent ? FoodBeerColors.terracotta : FoodBeerColors.espresso,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSecurityTab() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Mật khẩu & Bảo mật',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              SizedBox(height: 4),
              Text(
                'Sử dụng mật khẩu tối thiểu 6 ký tự để bảo vệ tài khoản nội bộ.',
                style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
              ),
            ],
          ),
        ),
        const Divider(height: 1, color: FoodBeerColors.borderSoft),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _curPwCtrl,
                obscureText: !_showCurPw,
                decoration: InputDecoration(
                  labelText: 'Mật khẩu hiện tại',
                  suffixIcon: IconButton(
                    onPressed: () => setState(() => _showCurPw = !_showCurPw),
                    icon: Icon(
                      _showCurPw ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                      size: 20,
                      color: FoodBeerColors.subtle,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _newPwCtrl,
                obscureText: !_showNewPw,
                decoration: InputDecoration(
                  labelText: 'Mật khẩu mới (tối thiểu 6 ký tự)',
                  suffixIcon: IconButton(
                    onPressed: () => setState(() => _showNewPw = !_showNewPw),
                    icon: Icon(
                      _showNewPw ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                      size: 20,
                      color: FoodBeerColors.subtle,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _confirmPwCtrl,
                obscureText: !_showNewPw,
                decoration: const InputDecoration(labelText: 'Xác nhận mật khẩu mới'),
              ),
              const SizedBox(height: 18),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton(
                  onPressed: _savingPw ? null : _changePassword,
                  style: FilledButton.styleFrom(
                    backgroundColor: FoodBeerColors.terracotta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: Text(
                    _savingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildScheduleTab(List<dynamic> schedules) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Lịch làm việc',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: FoodBeerColors.espresso,
                ),
              ),
              SizedBox(height: 4),
              Text(
                'Các ca trực được quản lý phân công cho bạn.',
                style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
              ),
            ],
          ),
        ),
        const Divider(height: 1, color: FoodBeerColors.borderSoft),
        Padding(
          padding: const EdgeInsets.all(20),
          child: _loading
              ? const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator()))
              : schedules.isEmpty
                  ? Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.cream,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: FoodBeerColors.border),
                      ),
                      child: const Column(
                        children: [
                          Icon(Icons.event_busy_outlined, size: 30, color: FoodBeerColors.subtle),
                          SizedBox(height: 8),
                          Text(
                            'Chưa có lịch ca được phân công',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: FoodBeerColors.muted,
                            ),
                          ),
                        ],
                      ),
                    )
                  : Column(
                      children: schedules.map((s) {
                        return Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: FoodBeerColors.cream,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: FoodBeerColors.borderSoft),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${s['shiftName']} • ${s['workDate']}',
                                      style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w700,
                                        color: FoodBeerColors.espresso,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      '${s['startTime']} – ${s['endTime']}${s['note'] != null && s['note'].toString().isNotEmpty ? ' • ${s['note']}' : ''}',
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w600,
                                        color: FoodBeerColors.terracotta,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: Text(
                                  (s['status'] ?? 'SCHEDULED').toString(),
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: FoodBeerColors.muted,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      }).toList(),
                    ),
        ),
      ],
    );
  }

  Widget _buildPermissionsTab(String role, String roleLabel) {
    final perms = _rolePerms[role] ?? [];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 14),
          child: Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Phạm vi phân quyền',
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: FoodBeerColors.espresso,
                      ),
                    ),
                    SizedBox(height: 4),
                    Text(
                      'Các tính năng tài khoản này được phép thao tác.',
                      style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: FoodBeerColors.terracottaSoft,
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  roleLabel,
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                    color: FoodBeerColors.terracotta,
                  ),
                ),
              ),
            ],
          ),
        ),
        const Divider(height: 1, color: FoodBeerColors.borderSoft),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: perms.map((p) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      margin: const EdgeInsets.only(top: 2),
                      width: 20,
                      height: 20,
                      decoration: BoxDecoration(
                        color: const Color(0xFFECFDF5),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: const Icon(Icons.check, size: 13, color: FoodBeerColors.emerald),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        p,
                        style: const TextStyle(
                          fontSize: 13.5,
                          height: 1.4,
                          color: FoodBeerColors.espresso,
                        ),
                      ),
                    ),
                  ],
                ),
              );
            }).toList(),
          ),
        ),
      ],
    );
  }
}
