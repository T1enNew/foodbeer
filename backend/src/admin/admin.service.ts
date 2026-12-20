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

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsGateway,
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

    return created;
  }

  async toggleUserActive(userId: string, actor: { sub: string; role: Role; branchId: string }) {
    if (userId === actor.sub) {
      throw new BadRequestException('Không thể tự khóa tài khoản của chính mình');
    }
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Không tìm thấy tài khoản');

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

    return updated;
  }

  // ===== XẾP LỊCH & SET THỜI GIAN LÀM VIỆC CHO NHÂN VIÊN (MGR-10, MGR-11) =====
  async listSchedules(workDate?: string) {
    return this.prisma.staffSchedule.findMany({
      where: workDate ? { workDate } : undefined,
      include: {
        user: { select: { id: true, username: true, fullName: true, role: true, isActive: true } },
      },
      orderBy: [{ workDate: 'desc' }, { startTime: 'asc' }],
      take: 100,
    });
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

    return schedule;
  }

  async updateSchedule(
    id: string,
    data: {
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
    const existing = await this.prisma.staffSchedule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy lịch làm việc');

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
        startTime: existing.startTime,
        endTime: existing.endTime,
        status: existing.status,
      },
      afterJson: {
        startTime: updated.startTime,
        endTime: updated.endTime,
        status: updated.status,
        bonus: updated.bonus,
        penalty: updated.penalty,
      },
    });

    return updated;
  }

  async deleteSchedule(id: string, actor: { sub: string; role: Role; branchId: string }) {
    const existing = await this.prisma.staffSchedule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy lịch làm việc');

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
