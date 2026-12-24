import 'package:flutter/material.dart';
import '../core/api_client.dart';

/// Cổng Đăng nhập & Đăng ký Hội viên hợp nhất 1 cửa cho cả Khách hàng thành viên và Nhân sự quán:
/// - Đăng nhập: tự nhận diện SĐT Hội viên hoặc username Nhân sự (`/auth/unified-login`)
/// - Đăng ký (+10đ): tạo thẻ Thành viên khách hàng bằng SĐT (`/customers/register`)
class LoginScreen extends StatefulWidget {
  final ApiClient api;
  final void Function(String token, Map<String, dynamic> user) onLoggedIn;
  final void Function(String token, Map<String, dynamic> customer) onCustomerLoggedIn;
  final VoidCallback? onBackToGuest;
  final String? kickedNotice;
  final bool initialRegister;

  const LoginScreen({
    super.key,
    required this.api,
    required this.onLoggedIn,
    required this.onCustomerLoggedIn,
    this.onBackToGuest,
    this.kickedNotice,
    this.initialRegister = false,
  });

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _idCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _nameCtrl = TextEditingController();

  late bool _isRegister;
  bool _obscure = true;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _isRegister = widget.initialRegister;
  }

  @override
  void dispose() {
    _idCtrl.dispose();
    _passCtrl.dispose();
    _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitUnifiedLogin([String? quickUser]) async {
    final identifier = quickUser ?? _idCtrl.text.trim();
    final password = quickUser != null ? '123456' : _passCtrl.text;
    if (identifier.isEmpty || password.isEmpty) {
      setState(() => _error = 'Vui lòng nhập SĐT / tài khoản và mật khẩu.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.api.post('/auth/unified-login', {
        'identifier': identifier,
        'password': password,
        'platform': 'APP',
      }) as Map<String, dynamic>;

      if ((res['accountType'] ?? '').toString() == 'CUSTOMER') {
        widget.api.customerSessionId = res['sessionId']?.toString();
        widget.onCustomerLoggedIn(
          res['accessToken'].toString(),
          Map<String, dynamic>.from(res['customer'] as Map),
        );
      } else {
        widget.api.sessionId = res['sessionId']?.toString();
        widget.onLoggedIn(
          res['accessToken'].toString(),
          Map<String, dynamic>.from(res['user'] as Map),
        );
      }
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submitRegister() async {
    final fullName = _nameCtrl.text.trim();
    final phone = _idCtrl.text.trim();
    final password = _passCtrl.text;

    if (fullName.length < 2 || phone.length < 9 || password.length < 6) {
      setState(() {
        _error = 'Vui lòng nhập Họ tên, SĐT hợp lệ và mật khẩu ≥ 6 ký tự.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.api.post('/customers/register', {
        'fullName': fullName,
        'phone': phone,
        'password': password,
        'platform': 'APP',
      }) as Map<String, dynamic>;

      widget.api.customerSessionId = res['sessionId']?.toString();
      widget.onCustomerLoggedIn(
        res['accessToken'].toString(),
        Map<String, dynamic>.from(res['customer'] as Map),
      );
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: widget.onBackToGuest != null
          ? AppBar(
              leading: IconButton(
                onPressed: widget.onBackToGuest,
                icon: const Icon(Icons.arrow_back_rounded),
              ),
              title: const Text(
                'Quay lại FoodBeer',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
            )
          : null,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 60,
                      height: 60,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFFEB6B38), FoodBeerColors.terracotta],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      alignment: Alignment.center,
                      child: const Text(
                        'FB.',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 22,
                          fontWeight: FontWeight.w900,
                          fontStyle: FontStyle.italic,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    _isRegister ? 'Đăng ký Thành viên' : 'Đăng nhập FoodBeer',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 23,
                      fontWeight: FontWeight.w700,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _isRegister
                        ? 'Tạo thẻ thành viên nhận ngay +10 điểm & đổi voucher giảm giá'
                        : 'Dùng chung cho Hội viên (SĐT) & Nhân sự quán (tài khoản)',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: FoodBeerColors.muted, fontSize: 12.5),
                  ),
                  const SizedBox(height: 20),
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Tab chuyển Đăng nhập / Đăng ký
                        Container(
                          height: 38,
                          padding: const EdgeInsets.all(3),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF3EFEA),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: () => setState(() {
                                    _isRegister = false;
                                    _error = null;
                                  }),
                                  child: Container(
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: !_isRegister ? Colors.white : Colors.transparent,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Đăng nhập',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: !_isRegister
                                            ? FontWeight.w700
                                            : FontWeight.w600,
                                        color: !_isRegister
                                            ? FoodBeerColors.espresso
                                            : FoodBeerColors.muted,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              Expanded(
                                child: GestureDetector(
                                  onTap: () => setState(() {
                                    _isRegister = true;
                                    _error = null;
                                  }),
                                  child: Container(
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: _isRegister ? Colors.white : Colors.transparent,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Đăng ký (+10đ)',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight:
                                            _isRegister ? FontWeight.w700 : FontWeight.w600,
                                        color: _isRegister
                                            ? FoodBeerColors.espresso
                                            : FoodBeerColors.muted,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 14),
                        if (widget.kickedNotice != null && widget.kickedNotice!.isNotEmpty)
                          Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFFFBEB),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: const Color(0xFFFDE68A)),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Icon(
                                  Icons.warning_amber_rounded,
                                  size: 18,
                                  color: FoodBeerColors.amber,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    widget.kickedNotice!,
                                    style: const TextStyle(
                                      color: Color(0xFF92400E),
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        if (_error != null)
                          Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFFF1F2),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Text(
                              _error!,
                              style: const TextStyle(
                                color: FoodBeerColors.rose,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        if (_isRegister) ...[
                          TextField(
                            controller: _nameCtrl,
                            textCapitalization: TextCapitalization.words,
                            decoration: const InputDecoration(
                              labelText: 'Họ và tên *',
                              hintText: 'VD: Nguyễn Minh Quân',
                              prefixIcon: Icon(Icons.badge_outlined, size: 20),
                            ),
                          ),
                          const SizedBox(height: 12),
                        ],
                        TextField(
                          controller: _idCtrl,
                          keyboardType:
                              _isRegister ? TextInputType.phone : TextInputType.text,
                          decoration: InputDecoration(
                            labelText: _isRegister
                                ? 'Số điện thoại *'
                                : 'Số điện thoại hoặc Tài khoản',
                            hintText: _isRegister
                                ? '0909 xxx xxx'
                                : 'VD: 0909888666 hoặc manager',
                            prefixIcon: const Icon(Icons.person_outline_rounded, size: 20),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _passCtrl,
                          obscureText: _obscure,
                          decoration: InputDecoration(
                            labelText: 'Mật khẩu *',
                            hintText: _isRegister ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu',
                            prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
                            suffixIcon: IconButton(
                              onPressed: () => setState(() => _obscure = !_obscure),
                              icon: Icon(
                                _obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                                size: 20,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),
                        SizedBox(
                          height: 48,
                          child: FilledButton(
                            onPressed: _loading
                                ? null
                                : (_isRegister ? _submitRegister : () => _submitUnifiedLogin()),
                            style: FilledButton.styleFrom(
                              backgroundColor:
                                  _isRegister ? FoodBeerColors.terracotta : FoodBeerColors.espresso,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                            ),
                            child: Text(
                              _loading
                                  ? 'Đang xử lý...'
                                  : (_isRegister
                                      ? 'Tạo thẻ Thành viên (+10đ)'
                                      : 'Đăng nhập'),
                              style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ),
                        if (!_isRegister) ...[
                          const SizedBox(height: 14),
                          const Divider(color: FoodBeerColors.borderSoft),
                          const SizedBox(height: 8),
                          const Text(
                            'Đăng nhập nhanh Demo nội bộ (MK: 123456)',
                            textAlign: TextAlign.center,
                            style: TextStyle(fontSize: 11.5, color: FoodBeerColors.muted),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            alignment: WrapAlignment.center,
                            children: [
                              _demoChip('Chủ quán', 'admin'),
                              _demoChip('Quản lý', 'manager'),
                              _demoChip('Phục vụ', 'staff1'),
                              _demoChip('Bếp KDS', 'kds1'),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _demoChip(String label, String username) {
    return ActionChip(
      label: Text(
        label,
        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600),
      ),
      backgroundColor: const Color(0xFFFAF8F5),
      side: const BorderSide(color: FoodBeerColors.border),
      onPressed: _loading ? null : () => _submitUnifiedLogin(username),
    );
  }
}
