import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../core/api_client.dart';

/// Màn hình Camera quét mã QR trực tiếp tại bàn (hỗ trợ cả bật đèn flash, xoay camera & chọn ảnh QR từ thư viện)
class QrCameraScannerScreen extends StatefulWidget {
  const QrCameraScannerScreen({super.key});

  @override
  State<QrCameraScannerScreen> createState() => _QrCameraScannerScreenState();
}

class _QrCameraScannerScreenState extends State<QrCameraScannerScreen> {
  final MobileScannerController _controller = MobileScannerController(
    detectionSpeed: DetectionSpeed.noDuplicates,
    formats: const [BarcodeFormat.qrCode],
  );
  bool _handled = false;
  bool _torchOn = false;
  bool _pickingImage = false;
  String? _statusNote;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _finishWithCode(String raw) {
    if (_handled) return;
    final cleaned = raw.trim();
    if (cleaned.isEmpty) return;
    _handled = true;
    Navigator.of(context).pop(cleaned);
  }

  Future<void> _scanFromGallery() async {
    if (_pickingImage) return;
    setState(() {
      _pickingImage = true;
      _statusNote = null;
    });
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(source: ImageSource.gallery);
      if (picked == null) return;
      final capture = await _controller.analyzeImage(picked.path);
      final value = capture?.barcodes.firstOrNull?.rawValue;
      if (value != null && value.trim().isNotEmpty) {
        if (mounted) _finishWithCode(value);
      } else if (mounted) {
        setState(() => _statusNote = 'Không tìm thấy mã QR hợp lệ trong ảnh vừa chọn.');
      }
    } catch (_) {
      if (mounted) {
        setState(() => _statusNote = 'Không thể quét ảnh QR trên thiết bị này.');
      }
    } finally {
      if (mounted) setState(() => _pickingImage = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          MobileScanner(
            controller: _controller,
            onDetect: (capture) {
              for (final barcode in capture.barcodes) {
                final val = barcode.rawValue;
                if (val != null && val.trim().isNotEmpty) {
                  _finishWithCode(val);
                  return;
                }
              }
            },
            errorBuilder: (ctx, error) {
              return Container(
                color: const Color(0xFF1A1411),
                alignment: Alignment.center,
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.videocam_off_rounded,
                      size: 46,
                      color: Color(0xFFFFA577),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Camera không khả dụng trên thiết bị này',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Nếu bạn đang dùng máy ảo không có Camera, hãy chọn ảnh mã QR từ thư viện bên dưới.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.78),
                        fontSize: 13,
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),

          // Khung ngắm QR giữa màn hình
          IgnorePointer(
            child: Center(
              child: Container(
                width: 248,
                height: 248,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(
                    color: FoodBeerColors.terracotta,
                    width: 3,
                  ),
                ),
              ),
            ),
          ),

          // Thanh điều khiển trên cùng
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.black54,
                      foregroundColor: Colors.white,
                    ),
                    icon: const Icon(Icons.close_rounded),
                  ),
                  const Expanded(
                    child: Text(
                      'Quét mã QR bàn FoodBeer',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () async {
                      await _controller.toggleTorch();
                      if (mounted) setState(() => _torchOn = !_torchOn);
                    },
                    style: IconButton.styleFrom(
                      backgroundColor: _torchOn
                          ? FoodBeerColors.terracotta
                          : Colors.black54,
                      foregroundColor: Colors.white,
                    ),
                    icon: Icon(
                      _torchOn ? Icons.flash_on_rounded : Icons.flash_off_rounded,
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Hướng dẫn & nút chọn ảnh QR bên dưới
          Positioned(
            left: 20,
            right: 20,
            bottom: 34,
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_statusNote != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xCCBE123C),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        _statusNote!,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  const Text(
                    'Đưa mã QR dán trên bàn vào trong khung cam',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _pickingImage ? null : _scanFromGallery,
                      icon: const Icon(Icons.photo_library_outlined, size: 18),
                      label: Text(
                        _pickingImage
                            ? 'Đang đọc mã QR từ ảnh...'
                            : 'Chọn ảnh mã QR từ thư viện',
                        style: const TextStyle(fontWeight: FontWeight.w800),
                      ),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        backgroundColor: Colors.black54,
                        side: BorderSide(color: Colors.white.withValues(alpha: 0.35)),
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
