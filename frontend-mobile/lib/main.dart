import 'dart:async';
import 'package:flutter/material.dart';
import 'core/api_client.dart';
import 'core/local_notification_service.dart';
import 'core/realtime_socket_service.dart';
import 'core/session_storage_service.dart';
import 'screens/admin_dashboard_screen.dart';
import 'screens/guest_shell.dart';
import 'screens/kds_printer_screen.dart';
import 'screens/login_screen.dart';
import 'screens/manager_workspace_screen.dart';
import 'screens/quick_unlock_screen.dart';
import 'screens/staff_workspace_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await LocalNotificationService.instance.init();
  runApp(const FoodBeerApp());
}

class FoodBeerApp extends StatelessWidget {
  const FoodBeerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FoodBeer',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.light,
        colorScheme: ColorScheme.fromSeed(
          seedColor: FoodBeerColors.terracotta,
          primary: FoodBeerColors.terracotta,
          secondary: FoodBeerColors.espresso,
          surface: FoodBeerColors.surface,
        ),
        scaffoldBackgroundColor: FoodBeerColors.cream,
        cardColor: FoodBeerColors.surface,
        cardTheme: CardThemeData(
          color: FoodBeerColors.surface,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: FoodBeerColors.border),
          ),
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: FoodBeerColors.cream,
          foregroundColor: FoodBeerColors.espresso,
          elevation: 0,
          scrolledUnderElevation: 0,
          titleTextStyle: TextStyle(
            color: FoodBeerColors.espresso,
            fontSize: 19,
            fontWeight: FontWeight.w700,
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: FoodBeerColors.border),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: FoodBeerColors.border),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: FoodBeerColors.terracotta, width: 1.5),
          ),
          labelStyle: const TextStyle(color: FoodBeerColors.muted, fontSize: 14),
          hintStyle: const TextStyle(color: FoodBeerColors.subtle, fontSize: 14),
        ),
        useMaterial3: true,
      ),
      home: const RootScreen(),
    );
  }
}

class RootScreen extends StatefulWidget {
  const RootScreen({super.key});

  @override
  State<RootScreen> createState() => _RootScreenState();
}

class _RootScreenState extends State<RootScreen> {
  final ApiClient api = ApiClient();
  Map<String, dynamic>? currentUser;
  Map<String, dynamic>? currentCustomer;
  SavedAppSession? _lockedSession;
  bool _bootChecking = true;
  bool _showLogin = false;
  bool _loginStartRegister = false;
  int _guestInitialTab = 0;
  String? _kickedNotice;
  StreamSubscription<RealtimeEvent>? _rtSub;

  @override
  void initState() {
    super.initState();
    api.onSessionRevoked = _handleStaffSessionRevoked;
    api.onCustomerSessionRevoked = _handleCustomerSessionRevoked;
    _restoreSavedSession();
    _rtSub = RealtimeSocketService.instance.stream.listen((ev) {
      if (ev.event != 'session:revoked' || ev.payload is! Map) return;
      final p = ev.payload as Map;
      if ((p['platform'] ?? '').toString() != 'APP') return;
      final accountType = (p['accountType'] ?? 'STAFF').toString();
      final activeSid = (p['activeSid'] ?? '').toString();
      if (activeSid.isEmpty) return;

      if (accountType == 'CUSTOMER') {
        if (currentCustomer == null) return;
        final cid = (currentCustomer!['id'] ?? '').toString();
        if (cid == (p['userId'] ?? '').toString() && api.customerSessionId != activeSid) {
          _handleCustomerSessionRevoked(
            (p['reason'] ??
                    'Tài khoản thành viên vừa đăng nhập trên thiết bị di động khác.')
                .toString(),
          );
        }
      } else {
        if (currentUser == null) return;
        final uid = (currentUser!['id'] ?? '').toString();
        if (uid == (p['userId'] ?? '').toString() && api.sessionId != activeSid) {
          _handleStaffSessionRevoked(
            (p['reason'] ??
                    'Tài khoản đã được đăng nhập trên thiết bị di động khác. Phiên này đã tự động đăng xuất.')
                .toString(),
          );
        }
      }
    });
  }

  @override
  void dispose() {
    _rtSub?.cancel();
    super.dispose();
  }

  Future<void> _restoreSavedSession() async {
    final saved = await SessionStorageService.instance.loadSession();
    if (!mounted) return;
    setState(() {
      _lockedSession = saved;
      _bootChecking = false;
    });
  }

  void _persistStaffSession(String token, Map<String, dynamic> user, String? sid) {
    SessionStorageService.instance.saveSession(
      SavedAppSession(
        accountType: 'STAFF',
        token: token,
        sessionId: sid,
        identifier: (user['username'] ?? '').toString(),
        displayName: (user['fullName'] ?? user['username'] ?? '').toString(),
        roleOrTier: (user['role'] ?? 'STAFF').toString(),
        profile: user,
      ),
    );
  }

  void _persistCustomerSession(String token, Map<String, dynamic> customer, String? sid) {
    SessionStorageService.instance.saveSession(
      SavedAppSession(
        accountType: 'CUSTOMER',
        token: token,
        sessionId: sid,
        identifier: (customer['phone'] ?? '').toString(),
        displayName: (customer['fullName'] ?? customer['phone'] ?? '').toString(),
        roleOrTier: (customer['tier'] ?? 'MEMBER').toString(),
        profile: customer,
      ),
    );
  }

  void _handleStaffSessionRevoked(String reason) {
    if (!mounted || currentUser == null) return;
    SessionStorageService.instance.clearSession();
    setState(() {
      api.token = null;
      api.sessionId = null;
      currentUser = null;
      _lockedSession = null;
      _showLogin = true;
      _loginStartRegister = false;
      _kickedNotice = reason;
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(reason),
        backgroundColor: FoodBeerColors.amber,
        duration: const Duration(seconds: 5),
      ),
    );
  }

  void _handleCustomerSessionRevoked(String reason) {
    if (!mounted || currentCustomer == null) return;
    SessionStorageService.instance.clearSession();
    setState(() {
      api.customerToken = null;
      api.customerSessionId = null;
      currentCustomer = null;
      _lockedSession = null;
      _showLogin = true;
      _loginStartRegister = false;
      _kickedNotice = reason;
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(reason),
        backgroundColor: FoodBeerColors.amber,
        duration: const Duration(seconds: 5),
      ),
    );
  }

  void _onLoggedIn(String token, Map<String, dynamic> user) {
    final copy = Map<String, dynamic>.from(user);
    _persistStaffSession(token, copy, api.sessionId);
    setState(() {
      api.token = token;
      currentUser = copy;
      _lockedSession = null;
      _showLogin = false;
      _kickedNotice = null;
    });
  }

  void _onCustomerLoggedIn(String token, Map<String, dynamic> customer) {
    final copy = Map<String, dynamic>.from(customer);
    _persistCustomerSession(token, copy, api.customerSessionId);
    setState(() {
      api.customerToken = token;
      currentCustomer = copy;
      _lockedSession = null;
      _guestInitialTab = 4; // Mở thẳng tab Hội viên sau khi đăng nhập khách hàng
      _showLogin = false;
      _kickedNotice = null;
    });
  }

  void _onUserUpdated(Map<String, dynamic> updatedUser) {
    final merged = {...?currentUser, ...updatedUser};
    if (api.token != null) {
      _persistStaffSession(api.token!, merged, api.sessionId);
    }
    setState(() {
      currentUser = merged;
    });
  }

  void _logout() {
    if (api.token != null) {
      api.post('/auth/logout').catchError((_) {});
    }
    SessionStorageService.instance.clearSession();
    setState(() {
      api.token = null;
      api.sessionId = null;
      currentUser = null;
      _lockedSession = null;
      _showLogin = false;
      _kickedNotice = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_bootChecking) {
      return const Scaffold(
        backgroundColor: FoodBeerColors.cream,
        body: Center(
          child: CircularProgressIndicator(color: FoodBeerColors.terracotta),
        ),
      );
    }

    // Màn hình mở khóa nhanh (Face ID / Vân tay / Mật khẩu) khi mở lại App đã lưu đăng nhập
    if (_lockedSession != null && currentUser == null && currentCustomer == null && !_showLogin) {
      return QuickUnlockScreen(
        api: api,
        savedSession: _lockedSession!,
        onUnlockedStaff: (token, user, sid) {
          api.sessionId = sid;
          _onLoggedIn(token, user);
        },
        onUnlockedCustomer: (token, cust, sid) {
          api.customerSessionId = sid;
          _onCustomerLoggedIn(token, cust);
        },
        onSwitchAccount: () {
          SessionStorageService.instance.clearSession();
          setState(() {
            _lockedSession = null;
            _showLogin = true;
            _loginStartRegister = false;
          });
        },
        onContinueAsGuest: () {
          setState(() {
            _lockedSession = null;
            _showLogin = false;
            _guestInitialTab = 0;
          });
        },
      );
    }

    // Phân tuyến rạch ròi 1 Role = 1 UI riêng biệt (đồng bộ Web RBAC)
    if (currentUser != null) {
      final role = (currentUser!['role'] ?? 'STAFF').toString();
      switch (role) {
        case 'ADMIN':
          return AdminDashboardScreen(
            api: api,
            user: currentUser!,
            onUserUpdated: _onUserUpdated,
            onLogout: _logout,
          );
        case 'MANAGER':
          return ManagerWorkspaceScreen(
            api: api,
            user: currentUser!,
            onUserUpdated: _onUserUpdated,
            onLogout: _logout,
          );
        case 'KDS':
          return KdsPrinterScreen(
            api: api,
            user: currentUser!,
            onUserUpdated: _onUserUpdated,
            onLogout: _logout,
          );
        default:
          return StaffWorkspaceScreen(
            api: api,
            user: currentUser!,
            onUserUpdated: _onUserUpdated,
            onLogout: _logout,
          );
      }
    }

    if (_showLogin) {
      return LoginScreen(
        api: api,
        onLoggedIn: _onLoggedIn,
        onCustomerLoggedIn: _onCustomerLoggedIn,
        kickedNotice: _kickedNotice,
        initialRegister: _loginStartRegister,
        onBackToGuest: () => setState(() {
          _showLogin = false;
          _kickedNotice = null;
        }),
      );
    }

    return GuestShell(
      api: api,
      customer: currentCustomer,
      initialTabIndex: _guestInitialTab,
      onCustomerChanged: (cust) {
        if (cust != null && api.customerToken != null) {
          _persistCustomerSession(api.customerToken!, cust, api.customerSessionId);
        }
        setState(() => currentCustomer = cust);
      },
      onOpenInternalLogin: ({bool register = false}) => setState(() {
        _showLogin = true;
        _loginStartRegister = register;
      }),
    );
  }
}
