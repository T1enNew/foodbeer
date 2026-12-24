import 'dart:io';
import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/session_storage_service.dart';

/// Màn hình Mở khóa nhanh sau khi tắt & mở lại App (giống app ngân hàng):
/// - Tự động nhận diện Face ID / Touch ID (iOS) hoặc Vân tay / Khuôn mặt (Android)
/// - Luôn có ô nhập nhanh mật khẩu tài khoản ngay bên dưới (không cần gõ lại SĐT / username)
/// - Sau khi mở khóa sinh trắc học, tự xác minh phiên với máy chủ để tôn trọng luật 1 App duy nhất
class QuickUnlockScreen extends StatefulWidget {
  final ApiClient api;
  final SavedAppSession savedSession;
  final void Function(String token, Map<String, dynamic> user, String? sid) onUnlockedStaff;
  final void Function(String token, Map<String, dynamic> customer, String? sid)
      onUnlockedCustomer;
  final VoidCallback onSwitchAccount;
  final VoidCallback onContinueAsGuest;

  const QuickUnlockScreen({
    super.key,
    required this.api,
    required this.savedSession,
    required this.onUnlockedStaff,
    required this.onUnlockedCustomer,
    required this.onSwitchAccount,
    required this.onContinueAsGuest,
  });

  @override
  State<QuickUnlockScreen> createState() => _QuickUnlockScreenState();
}

class _QuickUnlockScreenState extends State<QuickUnlockScreen> {
  final _passCtrl = TextEditingController();
  final _passFocus = FocusNode();

  BiometricCapability _bio = const BiometricCapability(
    available: false,
    hasFace: false,
    hasFingerprint: false,
    label: 'Sinh trắc học',
  );
  bool _busy = false;
  bool _obscure = true;
  String? _notice;
  String? _error;

  @override
  void initState() {
    super.initState();
    _initBiometrics();
  }

  @override
  void dispose() {
    _passCtrl.dispose();
    _passFocus.dispose();
    super.dispose();
  }

  Future<void> _initBiometrics() async {
    final cap = await SessionStorageService.instance.checkBiometrics();
    if (!mounted) return;
    setState(() => _bio = cap);
    if (cap.available) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _unlockWithBiometric(autoTriggered: true);
      });
    }
  }

  String _roleBadgeLabel(SavedAppSession s) {
    if (s.isCustomer) {
      switch (s.roleOrTier) {
        case 'VIP':
          return 'Hội viên VIP';
        case 'GOLD':
          return 'Hội viên Vàng';
        case 'SILVER':
          return 'Hội viên Bạc';
        default:
          return 'Thành viên FoodBeer';
      }
    }
    switch (s.roleOrTier) {
      case 'ADMIN':
        return 'Chủ quán (Admin)';
      case 'MANAGER':
        return 'Quản lý ca';
      case 'KDS':
        return 'Nhân viên Khu bếp';
      default:
        return 'Nhân viên Phục vụ';
    }
  }

  Future<void> _unlockWithBiometric({bool autoTriggered = false}) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });

    final ok = await SessionStorageService.instance.authenticate(
      reason: 'Xác thực để mở khóa nhanh tài khoản ${widget.savedSession.displayName}',
    );
    if (!mounted) return;

    if (!ok) {
      setState(() {
        _busy = false;
        if (!autoTriggered) {
          _notice =
              'Chưa xác thực được ${_bio.label}. Bạn có thể thử lại hoặc nhập mật khẩu bên dưới.';
        }
      });
      return;
    }

    // Xác minh token đã lưu còn hiệu lực trên server hay đã bị thiết bị khác đăng nhập thay thế
    await _verifySavedToken();
  }

  Future<void> _verifySavedToken() async {
    final s = widget.savedSession;
    try {
      if (s.isStaff) {
        widget.api.token = s.token;
        widget.api.sessionId = s.sessionId;
        final profile = await widget.api.get('/auth/me') as Map<String, dynamic>;
        final mergedUser = {...s.profile, ...profile};
        if (!mounted) return;
        widget.onUnlockedStaff(s.token, mergedUser, s.sessionId);
      } else {
        widget.api.customerToken = s.token;
        widget.api.customerSessionId = s.sessionId;
        final res = await widget.api.get('/customers/me', useCustomerToken: true)
            as Map<String, dynamic>;
        final cust = res['customer'] is Map
            ? Map<String, dynamic>.from(res['customer'] as Map)
            : s.profile;
        if (!mounted) return;
        widget.onUnlockedCustomer(s.token, cust, s.sessionId);
      }
    } catch (e) {
      widget.api.token = null;
      widget.api.sessionId = null;
      widget.api.customerToken = null;
      widget.api.customerSessionId = null;
      if (!mounted) return;
      final msg = e.toString().replaceFirst('Exception: ', '');
      setState(() {
        _busy = false;
        _notice = msg.contains('thiết bị') || msg.contains('hết hạn')
            ? '$msg Nhập mật khẩu bên dưới để đăng nhập lại trên máy này.'
            : 'Phiên cũ cần xác nhận lại mật khẩu. Vui lòng nhập mật khẩu bên dưới.';
      });
      _passFocus.requestFocus();
    }
  }

  Future<void> _unlockWithPassword() async {
    final pass = _passCtrl.text;
    if (pass.isEmpty) {
      setState(() => _error = 'Vui lòng nhập mật khẩu để mở khóa.');
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });

    try {
      final res = await widget.api.post('/auth/unified-login', {
        'identifier': widget.savedSession.identifier,
        'password': pass,
        'platform': 'APP',
      }) as Map<String, dynamic>;

      if (!mounted) return;
      final sid = res['sessionId']?.toString();
      if ((res['accountType'] ?? '').toString() == 'CUSTOMER') {
        widget.onUnlockedCustomer(
          res['accessToken'].toString(),
          Map<String, dynamic>.from(res['customer'] as Map),
          sid,
        );
      } else {
        widget.onUnlockedStaff(
          res['accessToken'].toString(),
          Map<String, dynamic>.from(res['user'] as Map),
          sid,
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.savedSession;
    final initials = getCleanInitials(s.displayName, s.identifier);
    final bioIcon = (Platform.isIOS && (_bio.hasFace || !_bio.hasFingerprint))
        ? Icons.face_rounded
        : Icons.fingerprint_rounded;

    return Scaffold(
      backgroundColor: FoodBeerColors.cream,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 68,
                      height: 68,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF231914), FoodBeerColors.terracotta],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(18),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        initials,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'Chào mừng trở lại,',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, color: FoodBeerColors.muted),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    s.displayName,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: FoodBeerColors.terracottaSoft,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        '${_roleBadgeLabel(s)} • ${s.identifier}',
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: FoodBeerColors.terracotta,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 22),

                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: FoodBeerColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_notice != null) ...[
                          Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFFFBEB),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: const Color(0xFFFDE68A)),
                            ),
                            child: Text(
                              _notice!,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF92400E),
                              ),
                            ),
                          ),
                        ],
                        if (_error != null) ...[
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
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                color: FoodBeerColors.rose,
                              ),
                            ),
                          ),
                        ],

                        if (_bio.available) ...[
                          SizedBox(
                            height: 48,
                            child: FilledButton.icon(
                              onPressed: _busy ? null : () => _unlockWithBiometric(),
                              icon: Icon(bioIcon, size: 21),
                              label: Text(
                                _busy ? 'Đang xác thực...' : 'Mở khóa bằng ${_bio.label}',
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              style: FilledButton.styleFrom(
                                backgroundColor: FoodBeerColors.terracotta,
                                foregroundColor: Colors.white,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(10),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          const Row(
                            children: [
                              Expanded(child: Divider(color: FoodBeerColors.borderSoft)),
                              Padding(
                                padding: EdgeInsets.symmetric(horizontal: 10),
                                child: Text(
                                  'hoặc nhập mật khẩu',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    color: FoodBeerColors.subtle,
                                  ),
                                ),
                              ),
                              Expanded(child: Divider(color: FoodBeerColors.borderSoft)),
                            ],
                          ),
                          const SizedBox(height: 14),
                        ],

                        TextField(
                          controller: _passCtrl,
                          focusNode: _passFocus,
                          obscureText: _obscure,
                          onSubmitted: (_) => _unlockWithPassword(),
                          decoration: InputDecoration(
                            labelText: 'Mật khẩu tài khoản',
                            hintText: 'Nhập mật khẩu để mở khóa',
                            prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
                            suffixIcon: IconButton(
                              onPressed: () => setState(() => _obscure = !_obscure),
                              icon: Icon(
                                _obscure
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                                size: 20,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          height: 46,
                          child: FilledButton(
                            onPressed: _busy ? null : _unlockWithPassword,
                            style: FilledButton.styleFrom(
                              backgroundColor: FoodBeerColors.espresso,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                            ),
                            child: Text(
                              _busy ? 'Đang mở khóa...' : 'Mở khóa bằng mật khẩu',
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      TextButton(
                        onPressed: _busy ? null : widget.onSwitchAccount,
                        child: const Text(
                          'Đổi tài khoản khác',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: FoodBeerColors.terracotta,
                          ),
                        ),
                      ),
                      const Text('•', style: TextStyle(color: FoodBeerColors.subtle)),
                      TextButton(
                        onPressed: _busy ? null : widget.onContinueAsGuest,
                        child: const Text(
                          'Xem chế độ Khách',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: FoodBeerColors.muted,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
