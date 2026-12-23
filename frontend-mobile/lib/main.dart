import 'package:flutter/material.dart';
import 'core/api_client.dart';
import 'core/local_notification_service.dart';
import 'screens/admin_dashboard_screen.dart';
import 'screens/guest_shell.dart';
import 'screens/kds_printer_screen.dart';
import 'screens/login_screen.dart';
import 'screens/manager_workspace_screen.dart';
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
  bool _showInternalLogin = false;

  void _onLoggedIn(String token, Map<String, dynamic> user) {
    setState(() {
      api.token = token;
      currentUser = Map<String, dynamic>.from(user);
      _showInternalLogin = false;
    });
  }

  void _onUserUpdated(Map<String, dynamic> updatedUser) {
    setState(() {
      currentUser = {...?currentUser, ...updatedUser};
    });
  }

  void _logout() {
    setState(() {
      api.token = null;
      currentUser = null;
      _showInternalLogin = false;
    });
  }

  @override
  Widget build(BuildContext context) {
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

    if (_showInternalLogin) {
      return LoginScreen(
        api: api,
        onLoggedIn: _onLoggedIn,
        onBackToGuest: () => setState(() => _showInternalLogin = false),
      );
    }

    return GuestShell(
      api: api,
      onOpenInternalLogin: () => setState(() => _showInternalLogin = true),
    );
  }
}
