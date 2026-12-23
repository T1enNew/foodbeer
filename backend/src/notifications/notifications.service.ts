import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async notifyUser(
    userId: string,
    payload: { title: string; body: string; type?: string },
  ) {
    const item = await this.prisma.userNotification.create({
      data: {
        userId,
        title: payload.title,
        body: payload.body,
        type: payload.type || 'SHIFT_ASSIGNED',
      },
    });
    this.events.emitAll('notification:new', {
      userId,
      notification: item,
    });
    return item;
  }

  async listForUser(userId: string, limit = 30) {
    const items = await this.prisma.userNotification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    const unreadCount = items.filter((i) => !i.isRead).length;
    return { unreadCount, items };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.userNotification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return { ok: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.userNotification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { ok: true };
  }
}
