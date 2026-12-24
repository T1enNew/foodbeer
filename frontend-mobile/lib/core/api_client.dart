import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

class ApiClient {
  static const String baseUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'https://103-14-49-76.sslip.io',
  );

  static const String webBaseUrl = String.fromEnvironment(
    'WEB_URL',
    defaultValue: 'https://foodbeer-three.vercel.app',
  );

  static String resolveImageUrl(String? url) {
    if (url == null || url.trim().isEmpty) return '';
    final trimmed = url.trim();
    if (trimmed.startsWith('http://localhost:4000/uploads/') ||
        trimmed.startsWith('http://10.0.2.2:4000/uploads/') ||
        trimmed.startsWith('http://127.0.0.1:4000/uploads/')) {
      final idx = trimmed.indexOf('/uploads/');
      return '$baseUrl${trimmed.substring(idx)}';
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    if (trimmed.startsWith('/')) return '$baseUrl$trimmed';
    return '$baseUrl/$trimmed';
  }

  String? token;
  String? sessionId;
  String? customerToken;
  String? customerSessionId;
  void Function(String reason)? onSessionRevoked;
  void Function(String reason)? onCustomerSessionRevoked;

  Map<String, String> _headers({bool useCustomerToken = false}) {
    final activeToken = useCustomerToken ? customerToken : token;
    return {
      'Content-Type': 'application/json',
      if (activeToken != null) 'Authorization': 'Bearer $activeToken',
    };
  }

  Future<dynamic> get(String path, {bool useCustomerToken = false}) async {
    final res = await http.get(
      Uri.parse('$baseUrl$path'),
      headers: _headers(useCustomerToken: useCustomerToken),
    );
    return _decode(res, useCustomerToken: useCustomerToken);
  }

  Future<dynamic> post(
    String path, [
    Map<String, dynamic>? body,
    bool useCustomerToken = false,
  ]) async {
    final res = await http.post(
      Uri.parse('$baseUrl$path'),
      headers: _headers(useCustomerToken: useCustomerToken),
      body: body != null ? jsonEncode(body) : null,
    );
    return _decode(res, useCustomerToken: useCustomerToken);
  }

  Future<dynamic> patch(
    String path, [
    Map<String, dynamic>? body,
    bool useCustomerToken = false,
  ]) async {
    final res = await http.patch(
      Uri.parse('$baseUrl$path'),
      headers: _headers(useCustomerToken: useCustomerToken),
      body: body != null ? jsonEncode(body) : null,
    );
    return _decode(res, useCustomerToken: useCustomerToken);
  }

  Future<dynamic> delete(String path, {bool useCustomerToken = false}) async {
    final res = await http.delete(
      Uri.parse('$baseUrl$path'),
      headers: _headers(useCustomerToken: useCustomerToken),
    );
    return _decode(res, useCustomerToken: useCustomerToken);
  }

  /// Upload ảnh từ thiết bị lên `/uploads/image`, trả về relative path `/uploads/...`
  /// để đồng bộ hiển thị trên Web, iOS và Android.
  Future<String> uploadImageFile(String filePath) async {
    final uri = Uri.parse('$baseUrl/uploads/image');
    final req = http.MultipartRequest('POST', uri);
    if (token != null) {
      req.headers['Authorization'] = 'Bearer $token';
    }
    final lower = filePath.toLowerCase();
    final subtype = lower.endsWith('.png')
        ? 'png'
        : lower.endsWith('.webp')
            ? 'webp'
            : lower.endsWith('.gif')
                ? 'gif'
                : 'jpeg';
    req.files.add(
      await http.MultipartFile.fromPath(
        'file',
        filePath,
        contentType: MediaType('image', subtype),
      ),
    );
    final streamed = await req.send();
    final res = await http.Response.fromStream(streamed);
    final data = _decode(res) as Map<String, dynamic>;
    final relPath = (data['path'] ?? data['url'] ?? '').toString();
    if (relPath.isEmpty) {
      throw Exception('Không nhận được đường dẫn ảnh từ máy chủ.');
    }
    return relPath;
  }

  dynamic _decode(http.Response res, {bool useCustomerToken = false}) {
    final data = res.body.isNotEmpty ? jsonDecode(res.body) : null;
    if (res.statusCode >= 400) {
      final msg = data is Map && data['message'] != null
          ? (data['message'] is List
              ? (data['message'] as List).join(', ')
              : data['message'].toString())
          : 'Lỗi kết nối (${res.statusCode})';
      if (res.statusCode == 401 && data is Map && data['code'] == 'SESSION_REPLACED') {
        if (useCustomerToken) {
          onCustomerSessionRevoked?.call(msg);
        } else {
          onSessionRevoked?.call(msg);
        }
      }
      throw Exception(msg);
    }
    return data;
  }
}

String formatNumber(num amount) {
  final isNegative = amount < 0;
  final s = amount.abs().round().toString();
  final buf = StringBuffer();
  for (int i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) buf.write('.');
    buf.write(s[i]);
  }
  return '${isNegative ? '-' : ''}${buf.toString()}';
}

String formatVnd(num amount) => '${formatNumber(amount)}đ';

int parseFormattedNumber(String raw) {
  final digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
  if (digits.isEmpty) return 0;
  return int.tryParse(digits) ?? 0;
}

String getCleanInitials(String fullName, String username) {
  final cleaned = (fullName.isNotEmpty ? fullName : username)
      .replaceAll(RegExp(r'\([^)]*\)'), '')
      .replaceAll(RegExp(r'[^a-zA-ZÀ-ỹ0-9\s]'), ' ')
      .trim();
  final words = cleaned.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  if (words.length >= 2) {
    return '${words.first[0]}${words.last[0]}'.toUpperCase();
  }
  final base = words.isNotEmpty ? words.first : (username.isNotEmpty ? username : 'U');
  return base.substring(0, base.length >= 2 ? 2 : 1).toUpperCase();
}

/// Formatter tự động ngăn cách hàng nghìn (ví dụ 32000 -> 32.000), đồng bộ với MoneyInput trên Web.
class ThousandsInputFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final digits = newValue.text.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) {
      return const TextEditingValue(text: '', selection: TextSelection.collapsed(offset: 0));
    }
    final formatted = formatNumber(int.parse(digits));
    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: formatted.length),
    );
  }
}

class FoodBeerColors {
  static const cream = Color(0xFFFAF7F2);
  static const surface = Color(0xFFFFFFFF);
  static const espresso = Color(0xFF231914);
  static const terracotta = Color(0xFFDC531F);
  static const terracottaSoft = Color(0xFFFCECE4);
  static const muted = Color(0xFF746358);
  static const subtle = Color(0xFF9A897D);
  static const border = Color(0xFFE8DDD0);
  static const borderSoft = Color(0xFFF0E8DE);
  static const emerald = Color(0xFF059669);
  static const amber = Color(0xFFD97706);
  static const rose = Color(0xFFE11D48);
}
