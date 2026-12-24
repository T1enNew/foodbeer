import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

class SavedAppSession {
  final String accountType; // 'STAFF' | 'CUSTOMER'
  final String token;
  final String? sessionId;
  final String identifier; // username (STAFF) hoặc phone (CUSTOMER)
  final String displayName;
  final String roleOrTier;
  final Map<String, dynamic> profile;

  const SavedAppSession({
    required this.accountType,
    required this.token,
    this.sessionId,
    required this.identifier,
    required this.displayName,
    required this.roleOrTier,
    required this.profile,
  });

  bool get isStaff => accountType == 'STAFF';
  bool get isCustomer => accountType == 'CUSTOMER';

  Map<String, dynamic> toJson() => {
        'accountType': accountType,
        'token': token,
        'sessionId': sessionId,
        'identifier': identifier,
        'displayName': displayName,
        'roleOrTier': roleOrTier,
        'profile': profile,
      };

  static SavedAppSession? fromJson(Map<String, dynamic> map) {
    final token = (map['token'] ?? '').toString();
    final identifier = (map['identifier'] ?? '').toString();
    if (token.isEmpty || identifier.isEmpty) return null;
    return SavedAppSession(
      accountType: (map['accountType'] ?? 'STAFF').toString(),
      token: token,
      sessionId: map['sessionId']?.toString(),
      identifier: identifier,
      displayName: (map['displayName'] ?? identifier).toString(),
      roleOrTier: (map['roleOrTier'] ?? '').toString(),
      profile: map['profile'] is Map
          ? Map<String, dynamic>.from(map['profile'] as Map)
          : <String, dynamic>{},
    );
  }
}

class BiometricCapability {
  final bool available;
  final bool hasFace;
  final bool hasFingerprint;
  final String label;

  const BiometricCapability({
    required this.available,
    required this.hasFace,
    required this.hasFingerprint,
    required this.label,
  });
}

/// Lưu trữ phiên đăng nhập an toàn (iOS Keychain / Android EncryptedSharedPreferences)
/// kết hợp xác thực sinh trắc học (Face ID / Touch ID trên iOS, Vân tay / Khuôn mặt trên Android).
class SessionStorageService {
  SessionStorageService._();
  static final SessionStorageService instance = SessionStorageService._();

  static const _storageKey = 'foodbeer_saved_app_session_v1';

  final FlutterSecureStorage _storage = const FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  );

  final LocalAuthentication _localAuth = LocalAuthentication();

  Future<void> saveSession(SavedAppSession session) async {
    try {
      await _storage.write(
        key: _storageKey,
        value: jsonEncode(session.toJson()),
      );
    } catch (_) {
      // Bỏ qua lỗi ghi keychain hiếm gặp trên simulator không cấu hình
    }
  }

  Future<SavedAppSession?> loadSession() async {
    try {
      final raw = await _storage.read(key: _storageKey);
      if (raw == null || raw.trim().isEmpty) return null;
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return null;
      return SavedAppSession.fromJson(decoded);
    } catch (_) {
      return null;
    }
  }

  Future<void> clearSession() async {
    try {
      await _storage.delete(key: _storageKey);
    } catch (_) {}
  }

  Future<BiometricCapability> checkBiometrics() async {
    try {
      final supported = await _localAuth.isDeviceSupported();
      final canCheck = await _localAuth.canCheckBiometrics;
      final availableList = await _localAuth.getAvailableBiometrics();

      final hasFace = availableList.contains(BiometricType.face);
      final hasFingerprint = availableList.contains(BiometricType.fingerprint) ||
          availableList.contains(BiometricType.strong) ||
          availableList.contains(BiometricType.weak);

      String label;
      if (Platform.isIOS) {
        if (hasFace) {
          label = 'Face ID';
        } else if (hasFingerprint) {
          label = 'Touch ID';
        } else {
          label = 'Face ID / Mật mã máy';
        }
      } else {
        if (hasFingerprint && hasFace) {
          label = 'Vân tay / Khuôn mặt';
        } else if (hasFingerprint) {
          label = 'Vân tay';
        } else if (hasFace) {
          label = 'Khuôn mặt';
        } else {
          label = 'Vân tay / Mã PIN máy';
        }
      }

      return BiometricCapability(
        available: supported || canCheck,
        hasFace: hasFace,
        hasFingerprint: hasFingerprint,
        label: label,
      );
    } catch (_) {
      return const BiometricCapability(
        available: false,
        hasFace: false,
        hasFingerprint: false,
        label: 'Sinh trắc học',
      );
    }
  }

  Future<bool> authenticate({required String reason}) async {
    try {
      return await _localAuth.authenticate(
        localizedReason: reason,
        options: const AuthenticationOptions(
          biometricOnly: false,
          stickyAuth: true,
          useErrorDialogs: true,
        ),
      );
    } on PlatformException {
      return false;
    } catch (_) {
      return false;
    }
  }
}
