import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ApprovalStatus,
  OrderItemStatus,
  OrderStatus,
  PaymentStatus,
  Role,
  ScheduleStatus,
  ShiftStatus,
  TableStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventsGateway } from '../realtime/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsGateway,
    private readonly notifications: NotificationsService,
  ) {}

  async getDashboard(role: Role) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [
      tables,
      paidOrders,
      allPaidOrders,
      openOrders,
      pendingApprovals,
      pendingConfirmItems,
      branch,
      staffCount,
    ] = await Promise.all([
      this.prisma.table.findMany(),
      this.prisma.order.findMany({
        where: { status: OrderStatus.PAID, updatedAt: { gte: startOfDay } },
        include: { payments: true, batches: { include: { items: true } } },
      }),
      this.prisma.order.findMany({
        where: { status: OrderStatus.PAID },
        include: { payments: true, batches: { include: { items: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      this.prisma.order.findMany({
        where: { status: { in: [OrderStatus.OPEN, OrderStatus.WAITING_PAYMENT] } },
      }),
      this.prisma.itemAdjustment.findMany({
        where: { status: ApprovalStatus.PENDING_APPROVAL },
        include: {
          requestedBy: { select: { fullName: true, username: true } },
          orderItem: {
            include: {
              batch: { include: { order: { include: { session: { include: { table: true } } } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.orderItem.count({
        where: { status: OrderItemStatus.AWAIT_STAFF_CONFIRM },
      }),
      this.prisma.branch.findFirst(),
      this.prisma.user.count({ where: { isActive: true } }),
    ]);

    const paidRevenue = paidOrders.reduce((sum, o) => sum + o.total, 0);
    const totalAllTimeRevenue = allPaidOrders.reduce((sum, o) => sum + o.total, 0);
    const provisionalRevenue = openOrders.reduce((sum, o) => sum + o.total, 0);

    const paymentBreakdown: Record<string, number> = {
      CASH: 0,
      VIETQR: 0,
      CARD: 0,
      WALLET: 0,
    };
    for (const o of paidOrders) {
      for (const p of o.payments) {
        if (p.status === PaymentStatus.COMPLETED) {
          paymentBreakdown[p.method] = (paymentBreakdown[p.method] || 0) + p.amount;
        }
      }
    }

    // Thống kê top món bán chạy (cho cả Manager & Admin; Admin thấy thêm lợi nhuận từng món)
    const itemStatsMap = new Map<
      string,
      { name: string; qty: number; revenue: number; cogs: number }
    >();
    for (const o of allPaidOrders) {
      for (const b of o.batches) {
        for (const i of b.items) {
          if (i.status === OrderItemStatus.VOIDED) continue;
          const prev = itemStatsMap.get(i.itemNameSnapshot) ?? {
            name: i.itemNameSnapshot,
            qty: 0,
            revenue: 0,
            cogs: 0,
          };
          prev.qty += i.qty;
          prev.revenue += i.unitPriceSnapshot * i.qty - i.discountAmount;
          prev.cogs += i.costCogsSnapshot * i.qty;
          itemStatsMap.set(i.itemNameSnapshot, prev);
        }
      }
    }

    const topItems = Array.from(itemStatsMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8)
      .map((x) =>
        role === Role.ADMIN
          ? { ...x, profit: x.revenue - x.cogs }
          : { name: x.name, qty: x.qty, revenue: x.revenue },
      );

    // Giá vốn COGS & Lợi nhuận gộp CHỈ trả cho ADMIN (SRS ADM-02)
    let cogsSummary: {
      totalCogs: number;
      grossProfit: number;
      marginPercent: number;
      allTimeCogs: number;
      allTimeProfit: number;
    } | null = null;

    if (role === Role.ADMIN) {
      let totalCogs = 0;
      for (const o of paidOrders) {
        for (const b of o.batches) {
          for (const i of b.items) {
            if (i.status === OrderItemStatus.VOIDED) continue;
            totalCogs += i.costCogsSnapshot * i.qty;
          }
        }
      }
      let allTimeCogs = 0;
      for (const o of allPaidOrders) {
        for (const b of o.batches) {
          for (const i of b.items) {
            if (i.status === OrderItemStatus.VOIDED) continue;
            allTimeCogs += i.costCogsSnapshot * i.qty;
          }
        }
      }
      const grossProfit = paidRevenue - totalCogs;
      cogsSummary = {
        totalCogs,
        grossProfit,
        marginPercent: paidRevenue > 0 ? Math.round((grossProfit / paidRevenue) * 100) : 0,
        allTimeCogs,
        allTimeProfit: totalAllTimeRevenue - allTimeCogs,
      };
    }

    return {
      branch,
      summary: {
        paidRevenue,
        totalAllTimeRevenue,
        provisionalRevenue,
        paidOrdersCount: paidOrders.length,
        allTimePaidOrdersCount: allPaidOrders.length,
        occupiedTables: tables.filter((t) => t.status !== TableStatus.EMPTY).length,
        totalTables: tables.length,
        pendingApprovalsCount: pendingApprovals.length,
        pendingConfirmItemsCount: pendingConfirmItems,
        activeStaffCount: staffCount,
      },
      paymentBreakdown,
      cogsSummary,
      topItems,
      pendingApprovals,
    };
  }

  /**
   * Báo cáo Doanh thu chi tiết, Thống kê món ăn khách đã gọi & Lịch sử giao dịch
   * (Mặc định theo ngày hôm nay; hỗ trợ lọc theo ngày cụ thể, 7 ngày, 30 ngày hoặc tất cả).
   * Phân quyền chuẩn: ADMIN xem thêm Giá vốn COGS & Lãi gộp; MANAGER chỉ xem Doanh thu & Món bán.
   */
  async getDailyReport(role: Role, rangeRaw?: string, dateRaw?: string) {
    const isAdmin = role === Role.ADMIN;
    const range = (['today', '7d', '30d', 'all'].includes(rangeRaw || '')
      ? rangeRaw
      : 'today') as 'today' | '7d' | '30d' | 'all';

    let startDate: Date | null = null;
    let endDate: Date | null = null;
    let dateLabel = 'Hôm nay';

    if (dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      const [y, m, d] = dateRaw.split('-').map(Number);
      startDate = new Date(y, m - 1, d, 0, 0, 0, 0);
      endDate = new Date(y, m - 1, d, 23, 59, 59, 999);
      dateLabel = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    } else if (range === 'today') {
      const now = new Date();
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      dateLabel = `Hôm nay (${String(now.getDate()).padStart(2, '0')}/${String(
        now.getMonth() + 1,
      ).padStart(2, '0')}/${now.getFullYear()})`;
    } else if (range === '7d') {
      const now = new Date();
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      dateLabel = '7 ngày gần đây';
    } else if (range === '30d') {
      const now = new Date();
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      dateLabel = '30 ngày gần đây';
    } else {
      dateLabel = 'Toàn thời gian';
    }

    const paymentDateFilter =
      startDate && endDate ? { paidAt: { gte: startDate, lte: endDate } } : {};
    const orderDateFilter =
      startDate && endDate ? { createdAt: { gte: startDate, lte: endDate } } : {};

    const [payments, ordersInRange, currentOpenOrders] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          status: PaymentStatus.COMPLETED,
          ...paymentDateFilter,
        },
        include: {
          order: {
            include: {
              session: { include: { table: true } },
              batches: {
                include: { items: true },
              },
            },
          },
        },
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
        take: 250,
      }),
      this.prisma.order.findMany({
        where: {
          ...orderDateFilter,
          status: { not: OrderStatus.CANCELLED },
        },
        include: {
          session: { include: { table: true } },
          payments: {
            where: { status: PaymentStatus.COMPLETED },
            orderBy: { paidAt: 'asc' },
          },
          batches: {
            orderBy: { batchNo: 'asc' },
            include: { items: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      this.prisma.order.findMany({
        where: {
          status: { in: [OrderStatus.OPEN, OrderStatus.WAITING_PAYMENT] },
        },
        include: { payments: true },
      }),
    ]);

    let paidRevenue = 0;
    let cashRevenue = 0;
    let vietQrRevenue = 0;
    let otherRevenue = 0;
    const paidOrderIds = new Set<string>();

    const hourlyMap = new Map<number, { revenue: number; count: number }>();

    const transactions = payments.map((p) => {
      const amt = p.amount || 0;
      paidRevenue += amt;
      if (p.method === 'CASH') cashRevenue += amt;
      else if (p.method === 'VIETQR') vietQrRevenue += amt;
      else otherRevenue += amt;

      if (p.orderId) paidOrderIds.add(p.orderId);

      const dt = p.paidAt ? new Date(p.paidAt) : new Date(p.createdAt);
      const hr = dt.getHours();
      const prevHr = hourlyMap.get(hr) ?? { revenue: 0, count: 0 };
      prevHr.revenue += amt;
      prevHr.count += 1;
      hourlyMap.set(hr, prevHr);

      const orderItems =
        p.order?.batches
          ?.flatMap((b) => b.items)
          .filter((i) => i.status !== OrderItemStatus.VOIDED)
          .map((i) => ({
            name: i.itemNameSnapshot,
            qty: i.qty,
            unitPrice: i.unitPriceSnapshot,
            amount: i.unitPriceSnapshot * i.qty - i.discountAmount,
            status: i.status,
          })) ?? [];

      const isDeposit = Boolean(p.idempotencyKey?.startsWith('res-deposit-'));

      return {
        id: p.id,
        paidAt: dt.toISOString(),
        amount: amt,
        method: p.method,
        providerRef: p.providerRef,
        isDeposit,
        orderId: p.orderId,
        orderNumber: p.order?.orderNumber || '—',
        orderStatus: p.order?.status || 'PAID',
        orderTotal: p.order?.total || amt,
        tableName: p.order?.session?.table?.name || 'Bàn',
        zone: p.order?.session?.table?.zone || '',
        guestCount: p.order?.session?.guestCount || 0,
        items: orderItems,
      };
    });

    // Doanh thu tạm tính còn chưa thu từ các bàn đang mở
    const provisionalRevenue = currentOpenOrders.reduce((sum, o) => {
      const alreadyPaid = o.payments
        .filter((p) => p.status === PaymentStatus.COMPLETED)
        .reduce((s, p) => s + p.amount, 0);
      return sum + Math.max(0, o.total - alreadyPaid);
    }, 0);

    // Thống kê tất cả các món khách đã gọi trong khoảng thời gian
    const itemMap = new Map<
      string,
      {
        name: string;
        station: string;
        unitPrice: number;
        totalQty: number;
        paidQty: number;
        servingQty: number;
        revenue: number;
        cogs: number;
      }
    >();

    let totalItemsQty = 0;
    let totalItemRevenue = 0;
    let totalPaidCogs = 0;
    let totalGuests = 0;

    for (const o of ordersInRange) {
      totalGuests += o.session?.guestCount || 0;
      const isPaidOrder = o.status === OrderStatus.PAID;
      for (const b of o.batches) {
        for (const it of b.items) {
          if (it.status === OrderItemStatus.VOIDED) continue;
          const lineRev = Math.max(0, it.unitPriceSnapshot * it.qty - it.discountAmount);
          const lineCogs = (it.costCogsSnapshot || 0) * it.qty;
          totalItemsQty += it.qty;
          totalItemRevenue += lineRev;
          if (isPaidOrder) totalPaidCogs += lineCogs;

          const key = `${it.itemNameSnapshot}__${it.stationSnapshot}`;
          const prev = itemMap.get(key) ?? {
            name: it.itemNameSnapshot,
            station: it.stationSnapshot,
            unitPrice: it.unitPriceSnapshot,
            totalQty: 0,
            paidQty: 0,
            servingQty: 0,
            revenue: 0,
            cogs: 0,
          };
          prev.totalQty += it.qty;
          if (isPaidOrder) prev.paidQty += it.qty;
          else prev.servingQty += it.qty;
          prev.revenue += lineRev;
          prev.cogs += lineCogs;
          itemMap.set(key, prev);
        }
      }
    }

    const orderedItems = Array.from(itemMap.values())
      .sort((a, b) => b.totalQty - a.totalQty || b.revenue - a.revenue)
      .map((x) => {
        const sharePct =
          totalItemRevenue > 0 ? Math.round((x.revenue / totalItemRevenue) * 100) : 0;
        if (isAdmin) {
          const profit = x.revenue - x.cogs;
          return {
            ...x,
            revenueSharePct: sharePct,
            profit,
            marginPct: x.revenue > 0 ? Math.round((profit / x.revenue) * 100) : 0,
          };
        }
        return {
          name: x.name,
          station: x.station,
          unitPrice: x.unitPrice,
          totalQty: x.totalQty,
          paidQty: x.paidQty,
          servingQty: x.servingQty,
          revenue: x.revenue,
          revenueSharePct: sharePct,
        };
      });

    const hourlyRevenue = Array.from(hourlyMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([hr, v]) => ({
        hour: `${String(hr).padStart(2, '0')}h`,
        revenue: v.revenue,
        count: v.count,
      }));

    const paidOrdersCount = paidOrderIds.size;
    const avgOrderValue =
      paidOrdersCount > 0 ? Math.round(paidRevenue / paidOrdersCount) : 0;

    const grossProfit = paidRevenue - totalPaidCogs;

    const invoices = ordersInRange.map((o) => {
      const paidAmount = o.payments.reduce((s, p) => s + (p.amount || 0), 0);
      const batches = o.batches.map((b) => ({
        id: b.id,
        batchNo: b.batchNo,
        source: b.source,
        createdAt: b.createdAt.toISOString(),
        items: b.items.map((it) => ({
          id: it.id,
          name: it.itemNameSnapshot,
          station: it.stationSnapshot,
          qty: it.qty,
          unitPrice: it.unitPriceSnapshot,
          discountAmount: it.discountAmount,
          amount: Math.max(0, it.unitPriceSnapshot * it.qty - it.discountAmount),
          status: it.status,
          note: it.note,
        })),
      }));
      const totalItemCount = o.batches
        .flatMap((b) => b.items)
        .filter((it) => it.status !== OrderItemStatus.VOIDED)
        .reduce((s, it) => s + it.qty, 0);

      return {
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        tableName: o.session?.table?.name || 'Bàn',
        zone: o.session?.table?.zone || '',
        guestCount: o.session?.guestCount || 0,
        openedAt: (o.session?.openedAt || o.createdAt).toISOString(),
        closedAt: o.session?.closedAt ? o.session.closedAt.toISOString() : null,
        createdAt: o.createdAt.toISOString(),
        subtotal: o.subtotal,
        discount: o.discount,
        total: o.total,
        paidAmount,
        remainingDue: Math.max(0, o.total - paidAmount),
        totalItemCount,
        payments: o.payments.map((p) => ({
          id: p.id,
          method: p.method,
          amount: p.amount,
          paidAt: (p.paidAt || p.createdAt).toISOString(),
          isDeposit: Boolean(p.idempotencyKey?.startsWith('res-deposit-')),
          providerRef: p.providerRef,
        })),
        batches,
      };
    });

    return {
      range,
      dateLabel,
      summary: {
        paidRevenue,
        cashRevenue,
        vietQrRevenue,
        otherRevenue,
        provisionalRevenue,
        paidOrdersCount,
        openOrdersCount: currentOpenOrders.length,
        totalGuests,
        totalItemsQty,
        avgOrderValue,
        ...(isAdmin
          ? {
              totalCogs: totalPaidCogs,
              grossProfit,
              marginPercent:
                paidRevenue > 0 ? Math.round((grossProfit / paidRevenue) * 100) : 0,
            }
          : {}),
      },
      orderedItems,
      hourlyRevenue,
      transactions,
      invoices,
    };
  }

  async listOrders(limit = 30) {
    return this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        session: { include: { table: true } },
        payments: true,
        batches: {
          include: {
            items: {
              include: { adjustments: true },
            },
          },
        },
      },
    });
  }

  // ===== QUẢN LÝ NHÂN SỰ & TÀI KHOẢN (ADM-01 / MGR-10) =====
  async listUsers() {
    return this.prisma.user.findMany({
      orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async createUser(
    data: { username: string; password: string; fullName: string; role: Role },
    actor: { sub: string; role: Role; branchId: string },
  ) {
    if (actor.role === Role.MANAGER && (data.role === Role.ADMIN || data.role === Role.MANAGER)) {
      throw new ForbiddenException('Quản lý chỉ được tạo tài khoản Nhân viên (STAFF) hoặc Bếp (KDS)');
    }

    const exists = await this.prisma.user.findUnique({ where: { username: data.username } });
    if (exists) throw new BadRequestException('Tên đăng nhập đã tồn tại');

    const passwordHash = await bcrypt.hash(data.password, 10);
    const created = await this.prisma.user.create({
      data: {
        branchId: actor.branchId,
        username: data.username.trim(),
        passwordHash,
        fullName: data.fullName.trim(),
        role: data.role,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CREATE_USER',
      entityType: 'User',
      entityId: created.id,
      afterJson: { username: created.username, role: created.role, fullName: created.fullName },
    });

    this.events.emitAll('users:updated', { userId: created.id, action: 'created' });
    return created;
  }

  async updateUser(
    userId: string,
    data: { username?: string; password?: string; fullName?: string; role?: Role },
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Không tìm thấy tài khoản');

    if (target.role === Role.ADMIN && actor.role !== Role.ADMIN) {
      throw new ForbiddenException('Không có quyền chỉnh sửa tài khoản Chủ quán (ADMIN)');
    }
    if (
      actor.role === Role.MANAGER &&
      (target.role === Role.MANAGER ||
        target.role === Role.ADMIN ||
        data.role === Role.MANAGER ||
        data.role === Role.ADMIN)
    ) {
      throw new ForbiddenException(
        'Quản lý chỉ được chỉnh sửa tài khoản Nhân viên (STAFF) hoặc Bếp/Bar (KDS)',
      );
    }
    if (userId === actor.sub && data.role && data.role !== target.role) {
      throw new BadRequestException('Không thể tự đổi vai trò của chính mình');
    }

    const nextUsername = data.username?.trim();
    if (nextUsername && nextUsername !== target.username) {
      const dup = await this.prisma.user.findUnique({ where: { username: nextUsername } });
      if (dup) throw new BadRequestException('Tên đăng nhập đã tồn tại');
    }

    const updatePayload: any = {};
    if (nextUsername) updatePayload.username = nextUsername;
    if (data.fullName?.trim()) updatePayload.fullName = data.fullName.trim();
    if (data.role) updatePayload.role = data.role;
    if (data.password && data.password.trim()) {
      if (data.password.trim().length < 4) {
        throw new BadRequestException('Mật khẩu mới cần ít nhất 4 ký tự');
      }
      updatePayload.passwordHash = await bcrypt.hash(data.password.trim(), 10);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: updatePayload,
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_USER',
      entityType: 'User',
      entityId: userId,
      beforeJson: { username: target.username, fullName: target.fullName, role: target.role },
      afterJson: { username: updated.username, fullName: updated.fullName, role: updated.role },
    });

    this.events.emitAll('users:updated', { userId, action: 'updated' });
    return updated;
  }

  async toggleUserActive(userId: string, actor: { sub: string; role: Role; branchId: string }) {
    if (userId === actor.sub) {
      throw new BadRequestException('Không thể tự khóa tài khoản của chính mình');
    }
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Không tìm thấy tài khoản');
    if (actor.role === Role.MANAGER && (target.role === Role.ADMIN || target.role === Role.MANAGER)) {
      throw new ForbiddenException('Quản lý chỉ được khóa/mở khóa tài khoản STAFF hoặc KDS');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { isActive: !target.isActive },
      select: { id: true, username: true, fullName: true, role: true, isActive: true },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: updated.isActive ? 'UNLOCK_USER' : 'LOCK_USER',
      entityType: 'User',
      entityId: userId,
      beforeJson: { isActive: target.isActive },
      afterJson: { isActive: updated.isActive },
    });

    this.events.emitAll('users:updated', { userId, isActive: updated.isActive });
    return updated;
  }

  async deleteUser(userId: string, actor: { sub: string; role: Role; branchId: string }) {
    if (userId === actor.sub) {
      throw new BadRequestException('Không thể tự xóa tài khoản của chính mình');
    }
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Không tìm thấy tài khoản');
    if (target.role === Role.ADMIN) {
      throw new ForbiddenException('Không thể xóa tài khoản Chủ quán (ADMIN)');
    }
    if (actor.role === Role.MANAGER && target.role === Role.MANAGER) {
      throw new ForbiddenException('Quản lý chỉ được xóa tài khoản STAFF hoặc KDS');
    }

    const [shiftCount, adjCount] = await Promise.all([
      this.prisma.shift.count({ where: { staffId: userId } }),
      this.prisma.itemAdjustment.count({ where: { requestedById: userId } }),
    ]);
    if (shiftCount > 0 || adjCount > 0) {
      throw new BadRequestException(
        'Tài khoản này đã phát sinh lịch sử ca làm hoặc chứng từ — hãy dùng nút Khóa tài khoản thay vì xóa.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.tableSession.updateMany({ where: { openedById: userId }, data: { openedById: null } });
      await tx.orderBatch.updateMany({ where: { confirmedById: userId }, data: { confirmedById: null } });
      await tx.itemAdjustment.updateMany({ where: { approvedById: userId }, data: { approvedById: null } });
      await tx.auditLog.updateMany({ where: { actorId: userId }, data: { actorId: null } });
      await tx.reservation.updateMany({ where: { assignedStaffId: userId }, data: { assignedStaffId: null } });
      await tx.userNotification.deleteMany({ where: { userId } });
      await tx.staffSchedule.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'DELETE_USER',
      entityType: 'User',
      entityId: userId,
      beforeJson: { username: target.username, fullName: target.fullName, role: target.role },
    });

    this.events.emitAll('users:updated', { userId, action: 'deleted' });
    return { deleted: true, id: userId };
  }

  // ===== XẾP LỊCH & SET THỜI GIAN LÀM VIỆC CHO NHÂN VIÊN (MGR-10, MGR-11) =====
  async listSchedules(workDate?: string) {
    return this.prisma.staffSchedule.findMany({
      where: workDate ? { workDate } : undefined,
      include: {
        user: { select: { id: true, username: true, fullName: true, role: true, isActive: true } },
      },
      orderBy: [{ workDate: 'desc' }, { startTime: 'asc' }],
      take: 250,
    });
  }

  async selfUpdateScheduleStatus(
    scheduleId: string,
    status: ScheduleStatus,
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const existing = await this.prisma.staffSchedule.findUnique({ where: { id: scheduleId } });
    if (!existing) throw new NotFoundException('Không tìm thấy ca làm việc');
    if (existing.userId !== actor.sub && actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException('Bạn chỉ có thể chấm công ca làm của chính mình');
    }
    if (status !== ScheduleStatus.CHECKED_IN && status !== ScheduleStatus.COMPLETED) {
      throw new BadRequestException('Chỉ được phép cập nhật trạng thái Vào ca hoặc Hoàn thành ca');
    }
    const updated = await this.prisma.staffSchedule.update({
      where: { id: scheduleId },
      data: { status },
      include: {
        user: { select: { id: true, username: true, fullName: true, role: true } },
      },
    });
    this.events.emitAll('schedules:updated', { scheduleId, status });
    return updated;
  }

  async createSchedule(
    data: {
      userId: string;
      workDate: string;
      shiftName: string;
      startTime: string;
      endTime: string;
      note?: string;
    },
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: data.userId } });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');

    // Phân cấp RBAC chặt: ADMIN > MANAGER > STAFF / KDS
    if (actor.role === Role.MANAGER && (user.role === Role.ADMIN || user.role === Role.MANAGER)) {
      throw new ForbiddenException(
        'Quản lý chỉ được phân ca cho nhân viên dưới quyền (STAFF hoặc KDS)',
      );
    }
    if (actor.role === Role.ADMIN && user.role === Role.ADMIN) {
      throw new ForbiddenException('Không cần phân ca cho tài khoản Chủ quán (ADMIN)');
    }

    const schedule = await this.prisma.staffSchedule.create({
      data: {
        branchId: actor.branchId,
        userId: data.userId,
        workDate: data.workDate,
        shiftName: data.shiftName,
        startTime: data.startTime,
        endTime: data.endTime,
        note: data.note,
      },
      include: {
        user: { select: { id: true, username: true, fullName: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CREATE_STAFF_SCHEDULE',
      entityType: 'StaffSchedule',
      entityId: schedule.id,
      afterJson: {
        staff: user.fullName,
        workDate: data.workDate,
        time: `${data.startTime}-${data.endTime}`,
      },
    });

    await this.notifications.notifyUser(data.userId, {
      title: 'Bạn có lịch làm việc mới',
      body: `${data.shiftName} • Ngày ${data.workDate} (${data.startTime} – ${data.endTime})${data.note ? ` • ${data.note}` : ''}`,
      type: 'SHIFT_ASSIGNED',
    });
    this.events.emitAll('schedules:updated', { scheduleId: schedule.id, userId: data.userId });

    return schedule;
  }

  async createBulkSchedules(
    data: {
      userIds: string[];
      workDate: string;
      shiftName: string;
      startTime: string;
      endTime: string;
      note?: string;
    },
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const uniqueIds = Array.from(new Set(data.userIds));
    const users = await this.prisma.user.findMany({
      where: { id: { in: uniqueIds }, isActive: true },
    });
    if (users.length === 0) {
      throw new NotFoundException('Không tìm thấy nhân viên hợp lệ để phân ca');
    }

    for (const u of users) {
      if (actor.role === Role.MANAGER && (u.role === Role.ADMIN || u.role === Role.MANAGER)) {
        throw new ForbiddenException(
          `Quản lý không có quyền phân ca cho ${u.fullName} (${u.role})`,
        );
      }
      if (actor.role === Role.ADMIN && u.role === Role.ADMIN) {
        throw new ForbiddenException('Không phân ca cho tài khoản Chủ quán (ADMIN)');
      }
    }

    const created: any[] = [];
    for (const u of users) {
      const schedule = await this.prisma.staffSchedule.create({
        data: {
          branchId: actor.branchId,
          userId: u.id,
          workDate: data.workDate,
          shiftName: data.shiftName,
          startTime: data.startTime,
          endTime: data.endTime,
          note: data.note,
        },
        include: {
          user: { select: { id: true, username: true, fullName: true, role: true } },
        },
      });
      created.push(schedule);

      await this.notifications.notifyUser(u.id, {
        title: 'Bạn có lịch làm việc mới',
        body: `${data.shiftName} • Ngày ${data.workDate} (${data.startTime} – ${data.endTime})${data.note ? ` • ${data.note}` : ''}`,
        type: 'SHIFT_ASSIGNED',
      });
    }

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'BULK_CREATE_STAFF_SCHEDULE',
      entityType: 'StaffSchedule',
      entityId: data.workDate,
      afterJson: {
        count: created.length,
        workDate: data.workDate,
        shiftName: data.shiftName,
        time: `${data.startTime}-${data.endTime}`,
      },
    });

    this.events.emitAll('schedules:updated', {
      workDate: data.workDate,
      count: created.length,
    });

    return { count: created.length, schedules: created };
  }

  async importSchedules(
    rows: Array<{
      username: string;
      workDate: string;
      shiftName: string;
      startTime: string;
      endTime: string;
      note?: string;
    }>,
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const allUsers = await this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, username: true, fullName: true, role: true },
    });
    const byUsername = new Map(
      allUsers.map((u) => [u.username.trim().toLowerCase(), u]),
    );

    const errors: Array<{ row: number; reason: string }> = [];
    const created: any[] = [];
    const countPerUser = new Map<string, { fullName: string; count: number; firstSummary: string }>();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rowNo = i + 2; // dòng Excel (tính cả dòng header 1)
      const uname = (r.username || '').trim().toLowerCase();
      const user = byUsername.get(uname);
      if (!user) {
        errors.push({ row: rowNo, reason: `Không tìm thấy username "${r.username}"` });
        continue;
      }
      if (actor.role === Role.MANAGER && (user.role === Role.ADMIN || user.role === Role.MANAGER)) {
        errors.push({
          row: rowNo,
          reason: `Quản lý không có quyền phân ca cho ${user.fullName} (${user.role})`,
        });
        continue;
      }
      if (actor.role === Role.ADMIN && user.role === Role.ADMIN) {
        errors.push({ row: rowNo, reason: 'Không phân ca cho tài khoản ADMIN' });
        continue;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test((r.workDate || '').trim())) {
        errors.push({ row: rowNo, reason: `Sai định dạng ngày "${r.workDate}" (cần YYYY-MM-DD)` });
        continue;
      }
      if (!/^\d{1,2}:\d{2}$/.test((r.startTime || '').trim()) || !/^\d{1,2}:\d{2}$/.test((r.endTime || '').trim())) {
        errors.push({ row: rowNo, reason: `Sai định dạng giờ "${r.startTime} - ${r.endTime}" (cần HH:mm)` });
        continue;
      }

      const startPad = r.startTime.trim().padStart(5, '0');
      const endPad = r.endTime.trim().padStart(5, '0');
      const shiftName = (r.shiftName || 'Ca trực').trim();
      const workDate = r.workDate.trim();

      const schedule = await this.prisma.staffSchedule.create({
        data: {
          branchId: actor.branchId,
          userId: user.id,
          workDate,
          shiftName,
          startTime: startPad,
          endTime: endPad,
          note: r.note?.trim() || undefined,
        },
        include: {
          user: { select: { id: true, username: true, fullName: true, role: true } },
        },
      });
      created.push(schedule);

      const prev = countPerUser.get(user.id);
      if (!prev) {
        countPerUser.set(user.id, {
          fullName: user.fullName,
          count: 1,
          firstSummary: `${shiftName} • Ngày ${workDate} (${startPad} – ${endPad})`,
        });
      } else {
        prev.count += 1;
      }
    }

    // Gửi 1 thông báo gọn gàng cho mỗi nhân viên nhận lịch (tránh spam nhiều banner khi import cả tuần)
    for (const [userId, info] of countPerUser.entries()) {
      await this.notifications.notifyUser(userId, {
        title:
          info.count > 1
            ? `Bạn có ${info.count} ca làm việc mới`
            : 'Bạn có lịch làm việc mới',
        body:
          info.count > 1
            ? `${info.firstSummary} và ${info.count - 1} ca khác. Mở app để xem chi tiết lịch tuần.`
            : info.firstSummary,
        type: 'SHIFT_ASSIGNED',
      });
    }

    if (created.length > 0) {
      await this.audit.log({
        branchId: actor.branchId,
        actorId: actor.sub,
        actorRole: actor.role,
        action: 'IMPORT_STAFF_SCHEDULES',
        entityType: 'StaffSchedule',
        entityId: 'EXCEL_IMPORT',
        afterJson: {
          importedCount: created.length,
          affectedStaff: countPerUser.size,
          errorCount: errors.length,
        },
      });
      this.events.emitAll('schedules:updated', { imported: created.length });
    }

    return {
      importedCount: created.length,
      errorCount: errors.length,
      errors,
    };
  }

  async updateSchedule(
    id: string,
    data: {
      userId?: string;
      workDate?: string;
      shiftName?: string;
      startTime?: string;
      endTime?: string;
      status?: ScheduleStatus;
      bonus?: number;
      penalty?: number;
      note?: string;
    },
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const existing = await this.prisma.staffSchedule.findUnique({
      where: { id },
      include: { user: { select: { id: true, role: true } } },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy lịch làm việc');

    if (
      actor.role === Role.MANAGER &&
      (existing.user.role === Role.ADMIN || existing.user.role === Role.MANAGER)
    ) {
      throw new ForbiddenException(
        'Quản lý chỉ được sửa lịch của nhân viên dưới quyền (STAFF hoặc KDS)',
      );
    }
    if (data.userId && data.userId !== existing.userId) {
      const nextUser = await this.prisma.user.findUnique({ where: { id: data.userId } });
      if (!nextUser) throw new NotFoundException('Không tìm thấy nhân viên');
      if (
        actor.role === Role.MANAGER &&
        (nextUser.role === Role.ADMIN || nextUser.role === Role.MANAGER)
      ) {
        throw new ForbiddenException(
          'Quản lý chỉ được gán lịch cho nhân viên dưới quyền (STAFF hoặc KDS)',
        );
      }
    }

    const updated = await this.prisma.staffSchedule.update({
      where: { id },
      data,
      include: {
        user: { select: { id: true, username: true, fullName: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_STAFF_SCHEDULE',
      entityType: 'StaffSchedule',
      entityId: id,
      beforeJson: {
        workDate: existing.workDate,
        startTime: existing.startTime,
        endTime: existing.endTime,
        status: existing.status,
      },
      afterJson: {
        workDate: updated.workDate,
        startTime: updated.startTime,
        endTime: updated.endTime,
        status: updated.status,
        bonus: updated.bonus,
        penalty: updated.penalty,
      },
    });

    await this.notifications.notifyUser(updated.userId, {
      title: 'Lịch làm việc đã được cập nhật',
      body: `${updated.shiftName} • Ngày ${updated.workDate} (${updated.startTime} – ${updated.endTime})${updated.note ? ` • ${updated.note}` : ''}`,
      type: 'SHIFT_UPDATED',
    });
    this.events.emitAll('schedules:updated', { scheduleId: updated.id, userId: updated.userId });

    return updated;
  }

  async deleteSchedule(id: string, actor: { sub: string; role: Role; branchId: string }) {
    const existing = await this.prisma.staffSchedule.findUnique({
      where: { id },
      include: { user: { select: { id: true, role: true } } },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy lịch làm việc');

    if (
      actor.role === Role.MANAGER &&
      (existing.user.role === Role.ADMIN || existing.user.role === Role.MANAGER)
    ) {
      throw new ForbiddenException(
        'Quản lý chỉ được xóa lịch của nhân viên dưới quyền (STAFF hoặc KDS)',
      );
    }

    await this.prisma.staffSchedule.delete({ where: { id } });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'DELETE_STAFF_SCHEDULE',
      entityType: 'StaffSchedule',
      entityId: id,
      beforeJson: { workDate: existing.workDate, startTime: existing.startTime, endTime: existing.endTime },
    });

    await this.notifications.notifyUser(existing.userId, {
      title: 'Lịch làm việc đã bị hủy',
      body: `${existing.shiftName} • Ngày ${existing.workDate} (${existing.startTime} – ${existing.endTime}) đã được Quản lý gỡ bỏ.`,
      type: 'SHIFT_DELETED',
    });
    this.events.emitAll('schedules:updated', { scheduleId: id, userId: existing.userId });

    return { deleted: true };
  }

  async updateBranchConfig(
    data: {
      undoSeconds?: number;
      highValueThreshold?: number;
      staffVoidLimit?: number;
      bankCode?: string;
      bankAccount?: string;
      bankAccountName?: string;
    },
    actor: { sub: string; role: Role },
  ) {
    const branch = await this.prisma.branch.findFirstOrThrow();
    const updated = await this.prisma.branch.update({
      where: { id: branch.id },
      data,
    });

    await this.audit.log({
      branchId: branch.id,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_BRANCH_CONFIG',
      entityType: 'Branch',
      entityId: branch.id,
      beforeJson: {
        undoSeconds: branch.undoSeconds,
        highValueThreshold: branch.highValueThreshold,
        staffVoidLimit: branch.staffVoidLimit,
      },
      afterJson: {
        undoSeconds: updated.undoSeconds,
        highValueThreshold: updated.highValueThreshold,
        staffVoidLimit: updated.staffVoidLimit,
      },
    });

    this.events.emitAll('config:updated', updated);
    return updated;
  }

  async listAuditLogs(limit = 50) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        actor: { select: { fullName: true, username: true, role: true } },
      },
    });
  }

  async openOrGetShift(openedCash: number, actor: { sub: string; branchId: string }) {
    const active = await this.prisma.shift.findFirst({
      where: { branchId: actor.branchId, status: ShiftStatus.OPEN },
      include: { staff: { select: { fullName: true } } },
    });
    if (active) return active;

    return this.prisma.shift.create({
      data: {
        branchId: actor.branchId,
        staffId: actor.sub,
        openedCash,
        status: ShiftStatus.OPEN,
      },
      include: { staff: { select: { fullName: true } } },
    });
  }

  async closeShift(shiftId: string, countedCash: number, actor: { sub: string; role: Role }) {
    const shift = await this.prisma.shift.findUniqueOrThrow({ where: { id: shiftId } });
    const payments = await this.prisma.payment.findMany({
      where: { status: PaymentStatus.COMPLETED, paidAt: { gte: shift.openedAt } },
    });

    const cashSales = payments.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amount, 0);
    const nonCashSales = payments
      .filter((p) => p.method !== 'CASH')
      .reduce((s, p) => s + p.amount, 0);
    const expectedCash = shift.openedCash + cashSales;
    const variance = countedCash - expectedCash;

    const closed = await this.prisma.shift.update({
      where: { id: shiftId },
      data: {
        cashSales,
        nonCashSales,
        countedCash,
        variance,
        status: ShiftStatus.CLOSED,
        closedAt: new Date(),
      },
    });

    await this.audit.log({
      branchId: shift.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CLOSE_SHIFT',
      entityType: 'Shift',
      entityId: shiftId,
      afterJson: { expectedCash, countedCash, variance, cashSales, nonCashSales },
    });

    return closed;
  }
}
