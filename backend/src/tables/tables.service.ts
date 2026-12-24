import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, PrintJobType, QuickRequestStatus, TableStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { AuditService } from '../audit/audit.service';
import { PrintService } from '../print/print.service';

@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly audit: AuditService,
    private readonly printService: PrintService,
  ) {}

  async listTables() {
    const tables = await this.prisma.table.findMany({
      orderBy: [{ zone: 'asc' }, { code: 'asc' }],
      include: {
        sessions: {
          where: { isActive: true },
          take: 1,
          include: {
            orders: {
              where: { status: { in: [OrderStatus.OPEN, OrderStatus.WAITING_PAYMENT] } },
              include: {
                batches: {
                  orderBy: { batchNo: 'asc' },
                  include: { items: { orderBy: { createdAt: 'asc' } } },
                },
                payments: true,
              },
            },
          },
        },
        quickRequests: {
          where: { status: { in: [QuickRequestStatus.PENDING, QuickRequestStatus.IN_PROGRESS] } },
          orderBy: { createdAt: 'desc' },
        },
        reservations: {
          where: {
            status: { in: ['PENDING_DEPOSIT', 'CONFIRMED'] },
          },
          orderBy: { reservedAt: 'asc' },
          take: 1,
          select: {
            id: true,
            code: true,
            type: true,
            status: true,
            guestName: true,
            guestPhone: true,
            guestCount: true,
            reservedAt: true,
            holdUntil: true,
            extendedMinutes: true,
            depositAmount: true,
            depositPaidAt: true,
            preOrderTotal: true,
            assignedStaff: {
              select: { id: true, fullName: true },
            },
          },
        },
      },
    });

    return tables.map((t) => {
      const activeSession = t.sessions[0] ?? null;
      const activeOrder = activeSession?.orders[0] ?? null;
      const allItems = activeOrder?.batches.flatMap((b) => b.items) ?? [];
      const pendingConfirmCount = allItems.filter((i) => i.status === 'AWAIT_STAFF_CONFIRM').length;
      const readyCount = allItems.filter((i) => i.status === 'READY').length;
      const unservedCount = allItems.filter((i) =>
        ['SENT_TO_KITCHEN', 'PREPARING', 'READY'].includes(i.status),
      ).length;
      const paidAmount = activeOrder
        ? activeOrder.payments
            .filter((p) => p.status === 'COMPLETED')
            .reduce((s, p) => s + p.amount, 0)
        : 0;
      const remainingDue = activeOrder ? Math.max(0, activeOrder.total - paidAmount) : 0;

      return {
        id: t.id,
        branchId: t.branchId,
        zone: t.zone,
        code: t.code,
        name: t.name,
        capacity: t.capacity,
        qrToken: t.qrToken,
        status: t.status,
        activeSessionId: activeSession?.id ?? null,
        guestCount: activeSession?.guestCount ?? 0,
        openedAt: activeSession?.openedAt ?? null,
        activeOrder: activeOrder
          ? {
              id: activeOrder.id,
              orderNumber: activeOrder.orderNumber,
              status: activeOrder.status,
              subtotal: activeOrder.subtotal,
              discount: activeOrder.discount,
              total: activeOrder.total,
              paidAmount,
              remainingDue,
              preBillPrintedAt: activeOrder.preBillPrintedAt,
              batches: activeOrder.batches,
              payments: activeOrder.payments,
            }
          : null,
        pendingConfirmCount,
        readyCount,
        unservedCount,
        quickRequests: t.quickRequests,
        heldReservation: t.reservations[0] ?? null,
      };
    });
  }

  // Public cho Khách quét QR (0 PIN - Lớp 1 khóa theo trạng thái bàn)
  async getPublicByQrToken(qrToken: string) {
    const table = await this.prisma.table.findUnique({
      where: { qrToken },
      include: {
        branch: true,
        sessions: {
          where: { isActive: true },
          take: 1,
          include: {
            orders: {
              where: { status: { in: [OrderStatus.OPEN, OrderStatus.WAITING_PAYMENT] } },
              include: {
                batches: {
                  orderBy: { batchNo: 'desc' },
                  include: {
                    items: { orderBy: { createdAt: 'asc' } },
                  },
                },
                payments: true,
              },
            },
          },
        },
      },
    });

    if (!table) {
      throw new NotFoundException('Mã QR bàn không tồn tại');
    }

    const activeSession = table.sessions[0] ?? null;
    const activeOrder = activeSession?.orders[0] ?? null;
    const paidAmount = activeOrder
      ? activeOrder.payments
          .filter((p) => p.status === 'COMPLETED')
          .reduce((s, p) => s + p.amount, 0)
      : 0;
    const remainingDue = activeOrder ? Math.max(0, activeOrder.total - paidAmount) : 0;

    return {
      table: {
        id: table.id,
        code: table.code,
        name: table.name,
        zone: table.zone,
        qrToken: table.qrToken,
        status: table.status,
        canOrder: table.status === TableStatus.OCCUPIED && Boolean(activeSession),
      },
      branch: {
        id: table.branch.id,
        name: table.branch.name,
        address: table.branch.address,
        undoSeconds: table.branch.undoSeconds,
        bankCode: table.branch.bankCode,
        bankAccount: table.branch.bankAccount,
        bankAccountName: table.branch.bankAccountName,
      },
      activeSessionId: activeSession?.id ?? null,
      activeOrder: activeOrder
        ? {
            id: activeOrder.id,
            orderNumber: activeOrder.orderNumber,
            status: activeOrder.status,
            subtotal: activeOrder.subtotal,
            discount: activeOrder.discount,
            total: activeOrder.total,
            paidAmount,
            remainingDue,
            preBillPrintedAt: activeOrder.preBillPrintedAt,
            batches: activeOrder.batches,
            vietQrUrl: `https://img.vietqr.io/image/${table.branch.bankCode}-${table.branch.bankAccount}-compact2.png?amount=${remainingDue}&addInfo=${encodeURIComponent(activeOrder.orderNumber)}&accountName=${encodeURIComponent(table.branch.bankAccountName)}`,
          }
        : null,
    };
  }

  async openTable(tableId: string, guestCount: number, actor: { sub: string; role: string }) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');
    if (table.status === TableStatus.DISABLED) {
      throw new BadRequestException('Bàn này đang bị vô hiệu hóa — hãy kích hoạt lại trước khi mở bàn');
    }
    if (table.status !== TableStatus.EMPTY) {
      throw new BadRequestException('Bàn này đang được mở phục vụ');
    }

    const orderNumber = `FB-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.table.update({
        where: { id: tableId },
        data: { status: TableStatus.OCCUPIED },
      });

      const session = await tx.tableSession.create({
        data: {
          tableId,
          openedById: actor.sub,
          guestCount: typeof guestCount === 'number' && guestCount > 0 ? guestCount : 0,
          isActive: true,
        },
      });

      const order = await tx.order.create({
        data: {
          sessionId: session.id,
          orderNumber,
          status: OrderStatus.OPEN,
        },
      });

      return { session, order };
    });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'OPEN_TABLE',
      entityType: 'Table',
      entityId: table.id,
      afterJson: { tableName: table.name, sessionId: result.session.id, orderNumber },
    });

    this.events.emitAll('tables:updated', { tableId });
    return result;
  }

  async closeTable(tableId: string, actor: { sub: string; role: string }) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
      include: {
        sessions: {
          where: { isActive: true },
          include: {
            orders: {
              where: { status: { in: [OrderStatus.OPEN, OrderStatus.WAITING_PAYMENT] } },
              include: { batches: { include: { items: true } } },
            },
          },
        },
      },
    });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');

    const activeSession = table.sessions[0];
    const activeOrder = activeSession?.orders[0];
    if (activeOrder && activeOrder.total > 0) {
      throw new BadRequestException(
        'Bàn đang có hóa đơn chưa thanh toán. Vui lòng thanh toán trước khi đóng bàn.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (activeOrder) {
        await tx.order.update({
          where: { id: activeOrder.id },
          data: { status: OrderStatus.CANCELLED },
        });
      }
      if (activeSession) {
        await tx.tableSession.update({
          where: { id: activeSession.id },
          data: { isActive: false, closedAt: new Date() },
        });
      }
      await tx.table.update({
        where: { id: tableId },
        data: { status: TableStatus.EMPTY },
      });
    });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CLOSE_TABLE',
      entityType: 'Table',
      entityId: table.id,
      reason: 'Đóng phiên bàn trống',
    });

    this.events.emitAll('tables:updated', { tableId });
    return { closed: true };
  }

  async moveTable(fromTableId: string, toTableId: string, actor: { sub: string; role: string }) {
    const [fromTable, toTable] = await Promise.all([
      this.prisma.table.findUnique({
        where: { id: fromTableId },
        include: { sessions: { where: { isActive: true }, take: 1 } },
      }),
      this.prisma.table.findUnique({ where: { id: toTableId } }),
    ]);

    if (!fromTable || !toTable) throw new NotFoundException('Không tìm thấy bàn');
    if (toTable.status !== TableStatus.EMPTY) {
      throw new BadRequestException('Bàn đích không ở trạng thái TRỐNG');
    }
    const activeSession = fromTable.sessions[0];
    if (!activeSession) {
      throw new BadRequestException('Bàn nguồn không có phiên đang mở');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.tableSession.update({
        where: { id: activeSession.id },
        data: { tableId: toTable.id },
      });
      await tx.table.update({
        where: { id: fromTable.id },
        data: { status: TableStatus.EMPTY },
      });
      await tx.table.update({
        where: { id: toTable.id },
        data: { status: fromTable.status },
      });
    });

    await this.audit.log({
      branchId: fromTable.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'MOVE_TABLE',
      entityType: 'TableSession',
      entityId: activeSession.id,
      beforeJson: { from: fromTable.name },
      afterJson: { to: toTable.name },
    });

    this.events.emitAll('tables:updated', { fromTableId, toTableId });
    return { moved: true, from: fromTable.name, to: toTable.name };
  }

  async createQuickRequest(qrToken: string, type: string, note?: string) {
    const table = await this.prisma.table.findUnique({
      where: { qrToken },
      include: { sessions: { where: { isActive: true }, take: 1 } },
    });
    if (!table || !table.sessions[0]) {
      throw new BadRequestException('Bàn chưa mở phiên phục vụ');
    }

    const req = await this.prisma.quickRequest.create({
      data: {
        branchId: table.branchId,
        tableId: table.id,
        sessionId: table.sessions[0].id,
        type,
        note,
      },
      include: { table: true },
    });

    this.events.emitAll('requests:updated', req);
    this.events.emitAll('tables:updated', { tableId: table.id });
    return req;
  }

  async listQuickRequests() {
    return this.prisma.quickRequest.findMany({
      where: { status: { in: [QuickRequestStatus.PENDING, QuickRequestStatus.IN_PROGRESS] } },
      include: { table: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  private slugifyTableCode(raw: string): string {
    const ascii = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9]+/g, '')
      .toUpperCase();
    return (ascii || `T${randomBytes(2).toString('hex').toUpperCase()}`).slice(0, 16);
  }

  async createTable(
    data: { code?: string; name: string; zone: string; capacity: number },
    actor: { sub: string; role: string; branchId: string },
  ) {
    const explicitCode = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
    let cleanCode = explicitCode || this.slugifyTableCode(data.name);

    if (explicitCode) {
      const exists = await this.prisma.table.findFirst({
        where: { branchId: actor.branchId, code: cleanCode },
      });
      if (exists) {
        throw new BadRequestException(`Mã bàn "${cleanCode}" đã tồn tại`);
      }
    } else {
      // Nếu tự sinh mã bàn và bị trùng, tự động thêm hậu tố số duy nhất
      const baseCode = cleanCode;
      let suffix = 1;
      while (
        await this.prisma.table.findFirst({
          where: { branchId: actor.branchId, code: cleanCode },
          select: { id: true },
        })
      ) {
        suffix += 1;
        cleanCode = `${baseCode.slice(0, 12)}_${suffix}`;
      }
    }

    const rand = randomBytes(3).toString('hex');
    const qrToken = `qr-${cleanCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${rand}`;

    const created = await this.prisma.table.create({
      data: {
        branchId: actor.branchId,
        code: cleanCode,
        name: data.name.trim(),
        zone: data.zone.trim(),
        capacity: Math.max(1, data.capacity || 4),
        qrToken,
        status: TableStatus.EMPTY,
      },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CREATE_TABLE',
      entityType: 'Table',
      entityId: created.id,
      afterJson: {
        code: created.code,
        name: created.name,
        zone: created.zone,
        capacity: created.capacity,
      },
    });

    this.events.emitAll('tables:updated', { tableId: created.id, action: 'created' });
    return created;
  }

  async updateTable(
    tableId: string,
    data: { code?: string; name?: string; zone?: string; capacity?: number },
    actor: { sub: string; role: string },
  ) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');

    const updateData: Record<string, unknown> = {};
    if (typeof data.code === 'string' && data.code.trim()) {
      const cleanCode = data.code.trim().toUpperCase();
      if (cleanCode !== table.code) {
        const dup = await this.prisma.table.findFirst({
          where: { branchId: table.branchId, code: cleanCode, id: { not: tableId } },
        });
        if (dup) throw new BadRequestException(`Mã bàn "${cleanCode}" đã tồn tại`);
      }
      updateData.code = cleanCode;
    }
    if (typeof data.name === 'string' && data.name.trim()) updateData.name = data.name.trim();
    if (typeof data.zone === 'string' && data.zone.trim()) updateData.zone = data.zone.trim();
    if (typeof data.capacity === 'number' && data.capacity > 0) updateData.capacity = data.capacity;

    const updated = await this.prisma.table.update({
      where: { id: tableId },
      data: updateData,
    });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_TABLE',
      entityType: 'Table',
      entityId: tableId,
      beforeJson: { code: table.code, name: table.name, zone: table.zone, capacity: table.capacity },
      afterJson: { code: updated.code, name: updated.name, zone: updated.zone, capacity: updated.capacity },
    });

    this.events.emitAll('tables:updated', { tableId });
    return updated;
  }

  async toggleDisableTable(tableId: string, actor: { sub: string; role: string }) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');

    if (table.status === TableStatus.OCCUPIED || table.status === TableStatus.WAITING_PAYMENT) {
      throw new BadRequestException(
        'Bàn đang có khách phục vụ hoặc chờ thanh toán — vui lòng chốt bàn trước khi vô hiệu hóa',
      );
    }

    const nextStatus =
      table.status === TableStatus.DISABLED ? TableStatus.EMPTY : TableStatus.DISABLED;

    const updated = await this.prisma.table.update({
      where: { id: tableId },
      data: { status: nextStatus },
    });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: nextStatus === TableStatus.DISABLED ? 'DISABLE_TABLE' : 'ENABLE_TABLE',
      entityType: 'Table',
      entityId: tableId,
      beforeJson: { status: table.status, name: table.name },
      afterJson: { status: nextStatus, name: table.name },
    });

    this.events.emitAll('tables:updated', { tableId });
    return updated;
  }

  async regenerateQrToken(tableId: string, actor: { sub: string; role: string }) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');

    const rand = randomBytes(3).toString('hex');
    const qrToken = `qr-${table.code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${rand}`;

    const updated = await this.prisma.table.update({
      where: { id: tableId },
      data: { qrToken },
    });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'REGENERATE_TABLE_QR',
      entityType: 'Table',
      entityId: tableId,
      beforeJson: { qrToken: table.qrToken },
      afterJson: { qrToken },
    });

    this.events.emitAll('tables:updated', { tableId });
    return updated;
  }

  async dispatchQrPrintTicket(
    tableId: string,
    actor: { sub: string; role: string },
    originUrl?: string,
  ) {
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
      include: { branch: true },
    });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');

    const base = (originUrl || process.env.WEB_PUBLIC_URL || 'http://localhost:5173').replace(
      /\/$/,
      '',
    );
    const qrUrl = `${base}/menu/${table.qrToken}`;

    const job = await this.printService.dispatch({
      branchId: table.branchId,
      type: PrintJobType.RECEIPT,
      station: 'CASHIER',
      title: `PHIẾU MÃ QR BÀN — ${table.name} (${table.zone})`,
      payload: {
        kind: 'TABLE_QR',
        branchName: table.branch.name,
        tableId: table.id,
        tableCode: table.code,
        tableName: table.name,
        zone: table.zone,
        capacity: table.capacity,
        qrToken: table.qrToken,
        qrUrl,
        printedAt: new Date().toISOString(),
      },
    });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'PRINT_TABLE_QR',
      entityType: 'Table',
      entityId: table.id,
      afterJson: { tableName: table.name, qrToken: table.qrToken, printJobId: job.id },
    });

    return { job, qrUrl, table: { id: table.id, name: table.name, zone: table.zone, qrToken: table.qrToken } };
  }

  async deleteTable(tableId: string, actor: { sub: string; role: string }) {
    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');

    if (table.status === TableStatus.OCCUPIED || table.status === TableStatus.WAITING_PAYMENT) {
      throw new BadRequestException('Không thể xóa bàn đang có khách phục vụ');
    }

    const sessionsCount = await this.prisma.tableSession.count({ where: { tableId } });
    if (sessionsCount > 0) {
      throw new BadRequestException(
        `Bàn "${table.name}" đã có ${sessionsCount} phiên phục vụ trong lịch sử hóa đơn nên không thể xóa. Hãy bấm "Vô hiệu hóa bàn" để giữ toàn vẹn dữ liệu kế toán.`,
      );
    }

    await this.prisma.table.delete({ where: { id: tableId } });

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'DELETE_TABLE',
      entityType: 'Table',
      entityId: tableId,
      beforeJson: { code: table.code, name: table.name, zone: table.zone },
    });

    this.events.emitAll('tables:updated', { tableId, action: 'deleted' });
    return { deleted: true };
  }

  async updateQuickRequest(id: string, status: QuickRequestStatus, handledBy: string) {
    const updated = await this.prisma.quickRequest.update({
      where: { id },
      data: { status, handledBy },
      include: { table: true },
    });
    this.events.emitAll('requests:updated', updated);
    this.events.emitAll('tables:updated', { tableId: updated.tableId });
    return updated;
  }
}
