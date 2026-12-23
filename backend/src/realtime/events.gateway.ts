import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class EventsGateway {
  @WebSocketServer()
  server: Server;

  emitAll(event: string, payload: unknown) {
    if (this.server) {
      this.server.emit(event, payload);
      if (event !== 'realtime:event') {
        this.server.emit('realtime:event', {
          event,
          payload,
          ts: Date.now(),
        });
      }
    }
  }
}
