import 'dart:async';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'api_client.dart';

class RealtimeEvent {
  final String event;
  final dynamic payload;
  final int ts;

  const RealtimeEvent({
    required this.event,
    required this.payload,
    required this.ts,
  });
}

/// Kết nối Socket.IO realtime dùng chung cho toàn bộ App Mobile:
/// - Tự động kết nối về NestJS EventsGateway (`ApiClient.baseUrl`)
/// - Phát tức thì mọi sự kiện đặt bàn, gọi món QR, gọi phục vụ, duyệt ngoại lệ, phân ca, khu vực, thực đơn...
/// - Không cần reload app hay chờ polling chậm!
class RealtimeSocketService {
  RealtimeSocketService._();
  static final RealtimeSocketService instance = RealtimeSocketService._();

  io.Socket? _socket;
  final _controller = StreamController<RealtimeEvent>.broadcast();

  Stream<RealtimeEvent> get stream {
    ensureConnected();
    return _controller.stream;
  }

  void ensureConnected() {
    if (_socket != null) {
      if (_socket!.disconnected) {
        _socket!.connect();
      }
      return;
    }

    final socket = io.io(
      ApiClient.baseUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .enableAutoConnect()
          .enableReconnection()
          .setReconnectionAttempts(999999)
          .setReconnectionDelay(1500)
          .build(),
    );

    socket.onConnect((_) {
      _controller.add(RealtimeEvent(
        event: 'connect',
        payload: null,
        ts: DateTime.now().millisecondsSinceEpoch,
      ));
    });

    // Kênh tổng hợp mọi sự kiện từ Backend EventsGateway (không lặp sự kiện)
    socket.on('realtime:event', (data) {
      if (data is Map) {
        _controller.add(RealtimeEvent(
          event: (data['event'] ?? 'unknown').toString(),
          payload: data['payload'],
          ts: (data['ts'] is int)
              ? data['ts'] as int
              : DateTime.now().millisecondsSinceEpoch,
        ));
      }
    });

    _socket = socket;
  }

  void dispose() {
    _socket?.dispose();
    _socket = null;
  }
}
