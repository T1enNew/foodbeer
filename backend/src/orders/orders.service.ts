import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  AdjustmentAction,
  ApprovalStatus,
  BatchStatus,
  OrderItemStatus,
  OrderSource,
  OrderStatus,
  PrintJobType,
  Role,
  Station,
  TableStatus,
} from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { AuditService } from '../audit/audit.service';
import { PrintService } from '../print/print.service';

export interface OrderItemRequest {
  menuItemId: string;
  qty: number;
  note?: string;
}

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private undoQueue: Queue;
  private undoWorker: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly audit: AuditService,
    private readonly printService: PrintService,
  ) {}

  onModuleInit() {
    const connection = {
      host: process.env.REDIS_HOST || 'localhost',
      port: Number(process.env.REDIS_PORT || 6379),
    };

    this.undoQueue = new Queue('order-undo-buffer', { connection });
    this.undoWorker = new Worker(
      'order-undo-buffer',
      async (job) => {
        const { batchId } = job.data as { batchId: string };
        await this.releasePendingBatch(batchId);
      },
      { connection },
    );
  }

  async onModuleDestroy() {
    await this.undoWorker?.close();
    await this.undoQueue?.close();
  }

  // Tính lại tổng tiền dựa 100% trên Price Snapshot (không bao giờ JOIN giá hiện tại của menu_items)
  async recalculateOrderTotals(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { batches: { include: { items: true } } },
    });
    if (!order) return null;

    let subtotal = 0;
    let discount = 0;
    for (const batch of order.batches) {
      if (batch.status === BatchStatus.CANCELLED_BY_CUSTOMER) continue;
      for (const item of batch.items) {
        if (item.status === OrderItemStatus.VOIDED) continue;
        subtotal += item.unitPriceSnapshot * item.qty;
        discount += item.discountAmount;
      }
    }

    const total = Math.max(0, subtotal - discount);
    return this.prisma.order.update({
      where: { id: orderId },
      data: { subtotal, discount, total },
    });
  }

  // Kênh B: Khách quét QR đặt món (0 PIN + Price Snapshot + Undo Buffer 15-30s)
  async placeCustomerQrOrder(qrToken: string, itemsReq: OrderItemRequest[]) {
    if (!itemsReq || itemsReq.length === 0) {
      throw new BadRequestException('Giỏ hàng trống');
    }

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
              include: { batches: true },
            },
          },
        },
      },
    });

    if (!table) throw new NotFoundException('Mã QR không hợp lệ');
    if (table.status !== TableStatus.OCCUPIED || !table.sessions[0]) {
      throw new BadRequestException('Bàn đang TRỐNG hoặc đã đóng — vui lòng chờ nhân viên mở bàn');
    }

    const session = table.sessions[0];
    let order = session.orders[0];
    if (!order) {
      order = await this.prisma.order.create({
        data: {
          sessionId: session.id,
          orderNumber: `FB-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`,
        },
        include: { batches: true },
      });
    }

    const menuItems = await this.prisma.menuItem.findMany({
      where: { id: { in: itemsReq.map((i) => i.menuItemId) } },
    });
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));

    for (const reqItem of itemsReq) {
      const m = menuMap.get(reqItem.menuItemId);
      if (!m) throw new BadRequestException('Có món không tồn tại');
      if (!m.isAvailable) {
        throw new BadRequestException(`Món "${m.name}" vừa hết, vui lòng chọn món khác`);
      }
    }

    const undoSeconds = table.branch.undoSeconds;
    const undoExpiresAt =
      undoSeconds > 0 ? new Date(Date.now() + undoSeconds * 1000) : new Date();
    const batchNo = order.batches.length + 1;

    const batch = await this.prisma.orderBatch.create({
      data: {
        orderId: order.id,
        batchNo,
        source: OrderSource.CUSTOMER_QR,
        status: undoSeconds > 0 ? BatchStatus.PENDING_UNDO : BatchStatus.SENT_TO_KITCHEN,
        undoExpiresAt: undoSeconds > 0 ? undoExpiresAt : null,
        items: {
          create: itemsReq.map((reqItem) => {
            const m = menuMap.get(reqItem.menuItemId)!;
            // Server-side Pricing: Bỏ qua hoàn toàn giá phía client (chống F12 Intercept)
            return {
              menuItemId: m.id,
              itemNameSnapshot: m.name,
              stationSnapshot: m.station,
              qty: reqItem.qty,
              unitPriceSnapshot: m.price,
              costCogsSnapshot: m.costCogs,
              note: reqItem.note,
              orderedByRole: OrderSource.CUSTOMER_QR,
              status: OrderItemStatus.PENDING_UNDO,
            };
          }),
        },
      },
      include: { items: true },
    });

    await this.recalculateOrderTotals(order.id);

    if (undoSeconds > 0) {
      await this.undoQueue.add(
        'release-batch',
        { batchId: batch.id },
        {
          delay: undoSeconds * 1000,
          jobId: `undo-${batch.id}`,
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    } else {
      await this.releasePendingBatch(batch.id);
    }

    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: order.id, qrToken });

    return {
      batch,
      undoSeconds,
      undoExpiresAt,
    };
  }

  // Khách bấm HỦY kịp trong 15-30s (Atomic check chống race condition giây 29/30)
  async cancelPendingBatch(batchId: string) {
    const batch = await this.prisma.orderBatch.findUnique({
      where: { id: batchId },
      include: { order: { include: { session: { include: { table: true } } } } },
    });
    if (!batch) throw new NotFoundException('Không tìm thấy lượt gọi món');

    const result = await this.prisma.orderBatch.updateMany({
      where: { id: batchId, status: BatchStatus.PENDING_UNDO },
      data: { status: BatchStatus.CANCELLED_BY_CUSTOMER },
    });

    if (result.count === 0) {
      throw new BadRequestException(
        'Món đã chuyển xuống bếp hoặc đã hủy trước đó, vui lòng gọi nhân viên hỗ trợ',
      );
    }

    const job = await this.undoQueue.getJob(`undo-${batchId}`);
    if (job) {
      await job.remove();
    }

    await this.prisma.orderItem.updateMany({
      where: { batchId },
      data: { status: OrderItemStatus.VOIDED },
    });

    await this.recalculateOrderTotals(batch.orderId);
    this.events.emitAll('tables:updated', { tableId: batch.order.session.tableId });
    this.events.emitAll('order:updated', {
      orderId: batch.orderId,
      qrToken: batch.order.session.table.qrToken,
    });

    return { cancelled: true, message: 'Đã hủy lượt gọi thành công (0 thiệt hại)' };
  }

  // Khách bấm [Gửi ngay] không cần chờ hết 20s
  async sendBatchNow(batchId: string) {
    const job = await this.undoQueue.getJob(`undo-${batchId}`);
    if (job) {
      await job.remove();
    }
    return this.releasePendingBatch(batchId);
  }

  // Khi hết Undo Buffer: Áp dụng Lớp 3 — Lọc ngầm theo ngưỡng giá
  async releasePendingBatch(batchId: string) {
    const batch = await this.prisma.orderBatch.findUnique({
      where: { id: batchId },
      include: {
        items: { include: { menuItem: true } },
        order: {
          include: {
            session: {
              include: {
                table: { include: { branch: true } },
              },
            },
          },
        },
      },
    });

    if (!batch || batch.status !== BatchStatus.PENDING_UNDO) {
      return { skipped: true };
    }

    const table = batch.order.session.table;
    const branch = table.branch;

    const highValueItems: typeof batch.items = [];
    const directKitchenItems: typeof batch.items = [];

    for (const item of batch.items) {
      const lineTotal = item.unitPriceSnapshot * item.qty;
      const needConfirm = item.menuItem.requireConfirm || lineTotal >= branch.highValueThreshold;
      if (needConfirm) {
        highValueItems.push(item);
      } else {
        directKitchenItems.push(item);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (highValueItems.length > 0) {
        await tx.orderItem.updateMany({
          where: { id: { in: highValueItems.map((i) => i.id) } },
          data: { status: OrderItemStatus.AWAIT_STAFF_CONFIRM },
        });
      }
      if (directKitchenItems.length > 0) {
        await tx.orderItem.updateMany({
          where: { id: { in: directKitchenItems.map((i) => i.id) } },
          data: { status: OrderItemStatus.SENT_TO_KITCHEN },
        });
      }

      await tx.orderBatch.update({
        where: { id: batchId },
        data: {
          status:
            highValueItems.length > 0 && directKitchenItems.length === 0
              ? BatchStatus.AWAIT_STAFF_CONFIRM
              : BatchStatus.SENT_TO_KITCHEN,
        },
      });
    });

    // Tự động tách phiếu ảo theo phân khu Bếp nóng / Quầy Bar cho các món đi thẳng
    if (directKitchenItems.length > 0) {
      await this.dispatchStationTickets(branch.id, batch.order, table.name, directKitchenItems);
    }

    this.events.emitAll('kds:updated', { batchId });
    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: batch.orderId, qrToken: table.qrToken });

    return {
      released: true,
      directCount: directKitchenItems.length,
      awaitStaffConfirmCount: highValueItems.length,
    };
  }

  // Kênh C: Nhân viên order hộ (bỏ qua đệm 15-30s & lọc ngầm -> bắn thẳng Bếp/Bar)
  async placeStaffOrder(
    tableId: string,
    itemsReq: OrderItemRequest[],
    actor: { sub: string; role: string; fullName: string },
  ) {
    if (!itemsReq || itemsReq.length === 0) {
      throw new BadRequestException('Danh sách món trống');
    }

    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
      include: {
        branch: true,
        sessions: {
          where: { isActive: true },
          take: 1,
          include: {
            orders: {
              where: { status: { in: [OrderStatus.OPEN, OrderStatus.WAITING_PAYMENT] } },
              include: { batches: true },
            },
          },
        },
      },
    });
    if (!table) throw new NotFoundException('Không tìm thấy bàn');
    if (table.status === TableStatus.EMPTY || !table.sessions[0]) {
      throw new BadRequestException('Vui lòng mở bàn trước khi order');
    }

    const session = table.sessions[0];
    const order = session.orders[0];
    const menuItems = await this.prisma.menuItem.findMany({
      where: { id: { in: itemsReq.map((i) => i.menuItemId) } },
    });
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));

    const batch = await this.prisma.orderBatch.create({
      data: {
        orderId: order.id,
        batchNo: order.batches.length + 1,
        source: OrderSource.STAFF,
        status: BatchStatus.SENT_TO_KITCHEN,
        confirmedById: actor.sub,
        items: {
          create: itemsReq.map((reqItem) => {
            const m = menuMap.get(reqItem.menuItemId);
            if (!m) throw new BadRequestException('Món không tồn tại');
            return {
              menuItemId: m.id,
              itemNameSnapshot: m.name,
              stationSnapshot: m.station,
              qty: reqItem.qty,
              unitPriceSnapshot: m.price,
              costCogsSnapshot: m.costCogs,
              note: reqItem.note,
              orderedByRole: OrderSource.STAFF,
              status: OrderItemStatus.SENT_TO_KITCHEN,
            };
          }),
        },
      },
      include: { items: true },
    });

    await this.recalculateOrderTotals(order.id);
    await this.dispatchStationTickets(table.branchId, order, table.name, batch.items);

    this.events.emitAll('kds:updated', { batchId: batch.id });
    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: order.id, qrToken: table.qrToken });

    return batch;
  }

  // STF-03: Nhân viên xác nhận 1 chạm món giá cao (Lọc ngầm) -> thả bếp
  async confirmHighValueItem(itemId: string, actor: { sub: string; role: string }) {
    const item = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
      include: {
        batch: {
          include: {
            order: { include: { session: { include: { table: true } } } },
          },
        },
      },
    });

    if (!item) throw new NotFoundException('Không tìm thấy món');
    if (item.status !== OrderItemStatus.AWAIT_STAFF_CONFIRM) {
      throw new BadRequestException('Món này không ở trạng thái chờ xác nhận');
    }

    const updated = await this.prisma.orderItem.update({
      where: { id: itemId },
      data: { status: OrderItemStatus.SENT_TO_KITCHEN },
    });

    await this.prisma.orderBatch.update({
      where: { id: item.batchId },
      data: { status: BatchStatus.SENT_TO_KITCHEN, confirmedById: actor.sub },
    });

    const table = item.batch.order.session.table;
    await this.dispatchStationTickets(table.branchId, item.batch.order, table.name, [updated]);

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CONFIRM_HIGH_VALUE_ITEM',
      entityType: 'OrderItem',
      entityId: itemId,
      afterJson: { itemName: item.itemNameSnapshot, qty: item.qty, tableName: table.name },
    });

    this.events.emitAll('kds:updated', { itemId });
    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: item.batch.orderId, qrToken: table.qrToken });
    return updated;
  }

  // STF-13: Danh sách phiếu KDS Bếp/Bar (món [ƯU TIÊN - ĐỔI MÓN] nhảy lên đầu)
  async listKdsItems(station?: Station) {
    return this.prisma.orderItem.findMany({
      where: {
        status: {
          in: [OrderItemStatus.SENT_TO_KITCHEN, OrderItemStatus.PREPARING, OrderItemStatus.READY],
        },
        ...(station ? { stationSnapshot: station } : {}),
      },
      include: {
        batch: {
          include: {
            order: {
              include: {
                session: { include: { table: true } },
              },
            },
          },
        },
      },
      orderBy: [{ priorityFlag: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async updateItemStatus(itemId: string, status: OrderItemStatus) {
    const item = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
      include: { batch: { include: { order: { include: { session: { include: { table: true } } } } } } },
    });
    if (!item) throw new NotFoundException('Không tìm thấy món');

    const updated = await this.prisma.orderItem.update({
      where: { id: itemId },
      data: { status },
    });

    this.events.emitAll('kds:updated', { itemId });
    this.events.emitAll('tables:updated', { tableId: item.batch.order.session.tableId });
    this.events.emitAll('order:updated', {
      orderId: item.batch.orderId,
      qrToken: item.batch.order.session.table.qrToken,
    });
    if (status === OrderItemStatus.READY) {
      this.events.emitAll('kitchen:item-ready', {
        tableId: item.batch.order.session.tableId,
        tableName: item.batch.order.session.table.name,
        zone: item.batch.order.session.table.zone,
        count: 1,
        items: [
          {
            id: item.id,
            name: item.itemNameSnapshot,
            qty: item.qty,
          },
        ],
      });
    }
    return updated;
  }

  async bulkUpdateItemStatus(itemIds: string[], status: OrderItemStatus) {
    if (!itemIds || itemIds.length === 0) return { updated: 0 };
    const items = await this.prisma.orderItem.findMany({
      where: { id: { in: itemIds } },
      include: {
        batch: {
          include: {
            order: { include: { session: { include: { table: true } } } },
          },
        },
      },
    });
    if (items.length === 0) return { updated: 0 };

    await this.prisma.orderItem.updateMany({
      where: { id: { in: items.map((i) => i.id) } },
      data: { status },
    });

    const tableIds = new Set<string>();
    const ordersEmitted = new Set<string>();
    for (const item of items) {
      tableIds.add(item.batch.order.session.tableId);
      if (!ordersEmitted.has(item.batch.orderId)) {
        ordersEmitted.add(item.batch.orderId);
        this.events.emitAll('order:updated', {
          orderId: item.batch.orderId,
          qrToken: item.batch.order.session.table.qrToken,
        });
      }
    }
    for (const tableId of tableIds) {
      this.events.emitAll('tables:updated', { tableId });
    }
    if (status === OrderItemStatus.READY) {
      const byTable = new Map<
        string,
        { tableId: string; tableName: string; zone: string; items: Array<{ id: string; name: string; qty: number }> }
      >();
      for (const item of items) {
        const tbl = item.batch.order.session.table;
        const entry = byTable.get(tbl.id) ?? {
          tableId: tbl.id,
          tableName: tbl.name,
          zone: tbl.zone,
          items: [],
        };
        entry.items.push({ id: item.id, name: item.itemNameSnapshot, qty: item.qty });
        byTable.set(tbl.id, entry);
      }
      for (const payload of byTable.values()) {
        this.events.emitAll('kitchen:item-ready', {
          ...payload,
          count: payload.items.length,
        });
      }
    }
    this.events.emitAll('kds:updated', { bulk: true, count: items.length });
    return { updated: items.length };
  }

  async listKdsHistory(date?: string, station?: Station) {
    const base = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00`) : new Date();
    const start = new Date(base);
    start.setHours(0, 0, 0, 0);
    const end = new Date(base);
    end.setHours(23, 59, 59, 999);

    return this.prisma.orderItem.findMany({
      where: {
        status: { in: [OrderItemStatus.SERVED, OrderItemStatus.VOIDED] },
        updatedAt: { gte: start, lte: end },
        ...(station ? { stationSnapshot: station } : {}),
      },
      include: {
        batch: {
          include: {
            order: {
              include: {
                session: { include: { table: true } },
              },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 250,
    });
  }

  // STF-06 & MGR-09: Xử lý sai/đổi món (VOID / DISCOUNT + Tạo món bù ưu tiên)
  async requestItemAdjustment(
    itemId: string,
    payload: {
      action: AdjustmentAction;
      reasonCode: string;
      note?: string;
      discountAmount?: number;
      replacementMenuItemId?: string;
    },
    actor: { sub: string; role: Role },
  ) {
    const item = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
      include: {
        batch: {
          include: {
            order: {
              include: {
                session: { include: { table: { include: { branch: true } } } },
              },
            },
          },
        },
      },
    });
    if (!item) throw new NotFoundException('Không tìm thấy món');

    const order = item.batch.order;
    const table = order.session.table;
    const branch = table.branch;
    const lineValue = item.unitPriceSnapshot * item.qty;

    // Quy tắc chống gian lận SRS: sau khi đã in tạm tính -> NV bị KHÓA tự hủy/giảm giá, bắt buộc QL/Admin duyệt
    const isManagerOrAdmin = actor.role === Role.ADMIN || actor.role === Role.MANAGER;
    const needApproval =
      !isManagerOrAdmin &&
      (Boolean(order.preBillPrintedAt) ||
        lineValue > branch.staffVoidLimit ||
        payload.action === AdjustmentAction.DISCOUNT);

    const adj = await this.prisma.itemAdjustment.create({
      data: {
        orderItemId: item.id,
        action: payload.action,
        reasonCode: payload.reasonCode,
        note: payload.note,
        discountAmount: payload.discountAmount ?? 0,
        status: needApproval ? ApprovalStatus.PENDING_APPROVAL : ApprovalStatus.APPROVED,
        requestedById: actor.sub,
        approvedById: needApproval ? null : actor.sub,
        approvalNote: needApproval ? null : 'Tự duyệt trong hạn mức / quyền Quản lý',
      },
    });

    if (!needApproval) {
      await this.applyAdjustment(adj.id, payload.replacementMenuItemId, actor);
    } else {
      await this.audit.log({
        branchId: branch.id,
        actorId: actor.sub,
        actorRole: actor.role,
        action: 'REQUEST_ITEM_ADJUSTMENT',
        entityType: 'ItemAdjustment',
        entityId: adj.id,
        reason: payload.reasonCode,
        afterJson: {
          itemName: item.itemNameSnapshot,
          tableName: table.name,
          action: payload.action,
          preBillLocked: Boolean(order.preBillPrintedAt),
        },
      });
      this.events.emitAll('approvals:updated', { adjustmentId: adj.id });
    }

    this.events.emitAll('tables:updated', { tableId: table.id });
    return {
      adjustment: adj,
      requiresManagerApproval: needApproval,
      message: needApproval
        ? 'Đã gửi yêu cầu tới Quản lý duyệt từ xa (vượt hạn mức hoặc đã xuất tạm tính)'
        : 'Đã xử lý ngoại lệ và ghi Audit Log bất biến',
    };
  }

  async reviewAdjustment(
    adjustmentId: string,
    approve: boolean,
    approvalNote: string | undefined,
    actor: { sub: string; role: Role },
  ) {
    const adj = await this.prisma.itemAdjustment.findUnique({
      where: { id: adjustmentId },
      include: {
        orderItem: {
          include: { batch: { include: { order: { include: { session: { include: { table: true } } } } } } },
        },
      },
    });
    if (!adj) throw new NotFoundException('Không tìm thấy yêu cầu ngoại lệ');
    if (adj.status !== ApprovalStatus.PENDING_APPROVAL) {
      throw new BadRequestException('Yêu cầu này đã được xử lý trước đó');
    }

    if (!approve) {
      const rejected = await this.prisma.itemAdjustment.update({
        where: { id: adjustmentId },
        data: {
          status: ApprovalStatus.REJECTED,
          approvedById: actor.sub,
          approvalNote: approvalNote || 'Từ chối',
        },
      });
      await this.audit.log({
        branchId: adj.orderItem.batch.order.session.table.branchId,
        actorId: actor.sub,
        actorRole: actor.role,
        action: 'REJECT_ADJUSTMENT',
        entityType: 'ItemAdjustment',
        entityId: adjustmentId,
        reason: approvalNote,
      });
      this.events.emitAll('approvals:updated', { adjustmentId });
      return rejected;
    }

    await this.prisma.itemAdjustment.update({
      where: { id: adjustmentId },
      data: {
        status: ApprovalStatus.APPROVED,
        approvedById: actor.sub,
        approvalNote: approvalNote || 'Đã duyệt từ xa',
      },
    });

    await this.applyAdjustment(adjustmentId, undefined, actor);
    this.events.emitAll('approvals:updated', { adjustmentId });
    return { approved: true };
  }

  private async applyAdjustment(
    adjustmentId: string,
    replacementMenuItemId: string | undefined,
    actor: { sub: string; role: Role },
  ) {
    const adj = await this.prisma.itemAdjustment.findUnique({
      where: { id: adjustmentId },
      include: {
        orderItem: {
          include: {
            batch: {
              include: {
                order: { include: { session: { include: { table: true } } } },
              },
            },
          },
        },
      },
    });
    if (!adj) return;

    const item = adj.orderItem;
    const order = item.batch.order;
    const table = order.session.table;

    if (adj.action === AdjustmentAction.VOID) {
      await this.prisma.orderItem.update({
        where: { id: item.id },
        data: { status: OrderItemStatus.VOIDED },
      });

      if (replacementMenuItemId) {
        const repMenu = await this.prisma.menuItem.findUnique({
          where: { id: replacementMenuItemId },
        });
        if (repMenu) {
          const replacementItem = await this.prisma.orderItem.create({
            data: {
              batchId: item.batchId,
              menuItemId: repMenu.id,
              itemNameSnapshot: repMenu.name,
              stationSnapshot: repMenu.station,
              qty: item.qty,
              unitPriceSnapshot: repMenu.price,
              costCogsSnapshot: repMenu.costCogs,
              note: `[ƯU TIÊN - ĐỔI MÓN] Đổi từ ${item.itemNameSnapshot}`,
              orderedByRole: OrderSource.STAFF,
              priorityFlag: true,
              status: OrderItemStatus.SENT_TO_KITCHEN,
            },
          });

          await this.prisma.itemAdjustment.update({
            where: { id: adj.id },
            data: { replacedByItemId: replacementItem.id },
          });

          await this.dispatchStationTickets(table.branchId, order, table.name, [replacementItem]);
        }
      }
    } else if (adj.action === AdjustmentAction.DISCOUNT) {
      await this.prisma.orderItem.update({
        where: { id: item.id },
        data: { discountAmount: adj.discountAmount },
      });
    }

    await this.recalculateOrderTotals(order.id);

    await this.audit.log({
      branchId: table.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: `APPLY_${adj.action}`,
      entityType: 'OrderItem',
      entityId: item.id,
      reason: adj.reasonCode,
      beforeJson: { status: item.status, discountAmount: item.discountAmount },
      afterJson: { action: adj.action, discountAmount: adj.discountAmount, tableName: table.name },
    });

    this.events.emitAll('kds:updated', { orderId: order.id });
    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: order.id, qrToken: table.qrToken });
  }

  // STF-07: Xuất phiếu tạm tính (máy in ảo 80mm) + Khóa cờ preBillPrintedAt chống gian lận
  async printPreBill(orderId: string, actor: { sub: string; role: Role }) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        session: { include: { table: { include: { branch: true } } } },
        batches: { include: { items: true } },
      },
    });
    if (!order) throw new NotFoundException('Không tìm thấy hóa đơn');

    await this.recalculateOrderTotals(order.id);
    const freshOrder = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        preBillPrintedAt: order.preBillPrintedAt ?? new Date(),
        status: OrderStatus.WAITING_PAYMENT,
      },
      include: { batches: { include: { items: true } }, payments: true },
    });

    const table = order.session.table;
    const branch = table.branch;

    await this.prisma.table.update({
      where: { id: table.id },
      data: { status: TableStatus.WAITING_PAYMENT },
    });

    const activeItems = freshOrder.batches
      .filter((b) => b.status !== BatchStatus.CANCELLED_BY_CUSTOMER)
      .flatMap((b) => b.items)
      .filter((i) => i.status !== OrderItemStatus.VOIDED);

    const paidAmount = freshOrder.payments
      .filter((p) => p.status === 'COMPLETED')
      .reduce((s, p) => s + p.amount, 0);
    const remainingDue = Math.max(0, freshOrder.total - paidAmount);

    const vietQrUrl = `https://img.vietqr.io/image/${branch.bankCode}-${branch.bankAccount}-compact2.png?amount=${remainingDue}&addInfo=${encodeURIComponent(freshOrder.orderNumber)}&accountName=${encodeURIComponent(branch.bankAccountName)}`;

    const printJob = await this.printService.dispatch({
      branchId: branch.id,
      orderId: freshOrder.id,
      type: PrintJobType.PRE_BILL,
      station: 'CASHIER',
      title: `PHIẾU TẠM TÍNH — ${table.name}`,
      payload: {
        branchName: branch.name,
        branchAddress: branch.address,
        tableName: table.name,
        orderNumber: freshOrder.orderNumber,
        printedAt: new Date().toISOString(),
        subtotal: freshOrder.subtotal,
        discount: freshOrder.discount,
        total: freshOrder.total,
        paidAmount,
        remainingDue,
        vietQrUrl,
        items: activeItems.map((i) => ({
          name: i.itemNameSnapshot,
          qty: i.qty,
          unitPrice: i.unitPriceSnapshot,
          discount: i.discountAmount,
          lineTotal: i.unitPriceSnapshot * i.qty - i.discountAmount,
        })),
      },
    });

    await this.audit.log({
      branchId: branch.id,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'PRINT_PRE_BILL',
      entityType: 'Order',
      entityId: order.id,
      afterJson: { total: freshOrder.total, tableName: table.name, lockedStaffVoid: true },
    });

    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: order.id, qrToken: table.qrToken });

    return { order: freshOrder, printJob, vietQrUrl };
  }

  private async dispatchStationTickets(
    branchId: string,
    order: { id: string; orderNumber: string },
    tableName: string,
    items: Array<{
      itemNameSnapshot: string;
      stationSnapshot: Station;
      qty: number;
      note: string | null;
      priorityFlag: boolean;
    }>,
  ) {
    if (items.length === 0) return;

    // Gộp tất cả món trong đợt vào 1 phiếu bếp duy nhất cho gọn
    await this.printService.dispatch({
      branchId,
      orderId: order.id,
      type: PrintJobType.KITCHEN_TICKET,
      station: 'KITCHEN',
      title: `PHIẾU BẾP — ${tableName}`,
      payload: {
        tableName,
        orderNumber: order.orderNumber,
        printedAt: new Date().toISOString(),
        items: items.map((i) => ({
          name: i.itemNameSnapshot,
          qty: i.qty,
          note: i.note || '',
          priorityFlag: i.priorityFlag,
        })),
      },
    });
  }
}
