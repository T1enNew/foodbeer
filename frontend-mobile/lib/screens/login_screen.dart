import 'package:flutter/material.dart';
import '../core/api_client.dart';

class LoginScreen extends StatefulWidget {
  final ApiClient api;
  final void Function(String token, Map<String, dynamic> user) onLoggedIn;
  final VoidCallback? onBackToGuest;

  const LoginScreen({
    super.key,
    required this.api,
    required this.onLoggedIn,
    this.onBackToGuest,
  });

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _userCtrl = TextEditingController(text: 'manager');
  final _passCtrl = TextEditingController(text: '123456');
  bool _obscure = true;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _userCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _login([String? quickUser]) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.api.post('/auth/login', {
        'username': quickUser ?? _userCtrl.text.trim(),
        'password': quickUser != null ? '123456' : _passCtrl.text,
      });
      widget.onLoggedIn(res['accessToken'], res['user']);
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
                'Quay lại giao diện Khách hàng',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
            )
          : null,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFFEB6B38), FoodBeerColors.terracotta],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: [
                          BoxShadow(
                            color: FoodBeerColors.terracotta.withValues(alpha: 0.25),
                            blurRadius: 16,
                            offset: const Offset(0, 6),
                          ),
                        ],
                      ),
                      alignment: Alignment.center,
                      child: const Text(
                        'FB.',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 24,
                          fontWeight: FontWeight.w900,
                          fontStyle: FontStyle.italic,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'FoodBeer Nội Bộ',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w800,
                      color: FoodBeerColors.espresso,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Ứng dụng Phục vụ, Quản lý & Chủ quán (RBAC)',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: FoodBeerColors.muted, fontSize: 13.5),
                  ),
                  const SizedBox(height: 26),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: FoodBeerColors.border),
                      boxShadow: [
                        BoxShadow(
                          color: FoodBeerColors.espresso.withValues(alpha: 0.04),
                          blurRadius: 18,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_error != null)
                          Container(
                            margin: const EdgeInsets.only(bottom: 14),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFFF1F2),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFFFECDD3)),
                            ),
                            child: Text(
                              _error!,
                              style: const TextStyle(color: FoodBeerColors.rose, fontSize: 13),
                            ),
                          ),
                        TextField(
                          controller: _userCtrl,
                          textInputAction: TextInputAction.next,
                          decoration: const InputDecoration(
                            labelText: 'Tên đăng nhập',
                            prefixIcon: Icon(Icons.person_outline, size: 20),
                          ),
                        ),
                        const SizedBox(height: 14),
                        TextField(
                          controller: _passCtrl,
                          obscureText: _obscure,
                          onSubmitted: (_) => _login(),
                          decoration: InputDecoration(
                            labelText: 'Mật khẩu',
                            prefixIcon: const Icon(Icons.lock_outline, size: 20),
                            suffixIcon: IconButton(
                              onPressed: () => setState(() => _obscure = !_obscure),
                              icon: Icon(
                                _obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                                size: 20,
                                color: FoodBeerColors.subtle,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 18),
                        FilledButton(
                          onPressed: _loading ? null : () => _login(),
                          style: FilledButton.styleFrom(
                            backgroundColor: FoodBeerColors.terracotta,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 15),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: Text(
                            _loading ? 'Đang đăng nhập...' : 'Đăng nhập hệ thống',
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 22),
                  const Text(
                    'Đăng nhập nhanh theo từng vai trò (MK: 123456)',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: FoodBeerColors.muted, fontSize: 12.5),
                  ),
                  const SizedBox(height: 10),
                  GridView.count(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisCount: 2,
                    mainAxisSpacing: 8,
                    crossAxisSpacing: 8,
                    childAspectRatio: 2.9,
                    children: [
                      OutlinedButton(
                        onPressed: _loading ? null : () => _login('staff1'),
                        style: OutlinedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: FoodBeerColors.espresso,
                          side: const BorderSide(color: FoodBeerColors.border),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text('Phục vụ (STAFF)',
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                      ),
                      OutlinedButton(
                        onPressed: _loading ? null : () => _login('manager'),
                        style: OutlinedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: FoodBeerColors.terracotta,
                          side: const BorderSide(color: FoodBeerColors.border),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text('Quản lý (MANAGER)',
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                      ),
                      OutlinedButton(
                        onPressed: _loading ? null : () => _login('admin'),
                        style: OutlinedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: FoodBeerColors.espresso,
                          side: const BorderSide(color: FoodBeerColors.border),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text('Chủ quán (ADMIN)',
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                      ),
                      OutlinedButton(
                        onPressed: _loading ? null : () => _login('kitchen'),
                        style: OutlinedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: FoodBeerColors.amber,
                          side: const BorderSide(color: FoodBeerColors.border),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text('Bếp & In (KDS)',
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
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
