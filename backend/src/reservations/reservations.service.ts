import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  BatchStatus,
  OrderItemStatus,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrintJobType,
  ReservationStatus,
  ReservationType,
  Role,
  Station,
  TableStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventsGateway } from '../realtime/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { PrintService } from '../print/print.service';

export const PRE_ORDER_DEPOSIT_RATE = 0.3; // Cọc 30% tổng tiền món đặt trước
export const PRE_ORDER_MIN_DEPOSIT = 50000; // Cọc tối thiểu 50.000đ
export const PRE_ORDER_CANCEL_LOCK_HOURS = 2; // Khóa tự hủy trong vòng 2 giờ trước giờ hẹn
export const STANDARD_HOLD_GRACE_MINUTES = 15; // Đặt bàn thường / chưa cọc: giữ thêm 15 phút
export const PAID_HOLD_GRACE_MINUTES = 30; // Đặt bàn đã cọc / thanh toán trước: ân hạn 30 phút (cảnh báo sau 15 phút)

@Injectable()
export class ReservationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReservationsService.name);
  private holdSweepTimer: NodeJS.Timeout | null = null;
  private isSweeping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsGateway,
    private readonly notifications: NotificationsService,
    private readonly printService: PrintService,
  ) {}

  onModuleInit() {
    // Quét tự động mỗi 60 giây để nhả bàn quá hạn (bàn thường/chưa cọc) & cảnh báo đỏ đơn đã cọc
    setTimeout(() => {
      void this.sweepExpiredHolds();
    }, 5000);
    this.holdSweepTimer = setInterval(() => {
      void this.sweepExpiredHolds();
    }, 60 * 1000);
  }

  onModuleDestroy() {
    if (this.holdSweepTimer) {
      clearInterval(this.holdSweepTimer);
      this.holdSweepTimer = null;
    }
  }

  private getEffectiveHoldUntil(res: {
    reservedAt: Date | string;
    holdUntil?: Date | string | null;
    type: ReservationType | string;
    depositPaidAt?: Date | string | null;
  }): Date {
    if (res.holdUntil) return new Date(res.holdUntil);
    const isPaidPreOrder = res.type === ReservationType.PRE_ORDER && Boolean(res.depositPaidAt);
    const graceMin = isPaidPreOrder ? PAID_HOLD_GRACE_MINUTES : STANDARD_HOLD_GRACE_MINUTES;
    return new Date(new Date(res.reservedAt).getTime() + graceMin * 60 * 1000);
  }

  private formatReservation(res: any, branch?: any) {
    const now = Date.now();
    const reservedAtMs = new Date(res.reservedAt).getTime();
    const holdUntilDate = this.getEffectiveHoldUntil(res);
    const holdUntilMs = holdUntilDate.getTime();
    const deadlineMs = new Date(res.cancelDeadline).getTime();
    const isActiveStatus =
      res.status === ReservationStatus.PENDING_DEPOSIT ||
      res.status === ReservationStatus.CONFIRMED;
    const canSelfCancel = isActiveStatus && now <= deadlineMs;
    const minutesUntilDeadline = Math.max(0, Math.floor((deadlineMs - now) / 60000));
    const isPaidPreOrder =
      res.type === ReservationType.PRE_ORDER && Boolean(res.depositPaidAt);
    const isFullyPrepaid =
      isPaidPreOrder &&
      Number(res.preOrderTotal || 0) > 0 &&
      Number(res.depositAmount || 0) >= Number(res.preOrderTotal || 0);

    let holdState: 'UPCOMING' | 'GRACE_PERIOD' | 'OVERDUE_HOLD' | 'RELEASED' = 'RELEASED';
    if (isActiveStatus) {
      if (now < reservedAtMs) {
        holdState = 'UPCOMING';
      } else if (now > holdUntilMs) {
        holdState = 'OVERDUE_HOLD';
      } else if (
        isPaidPreOrder &&
        Number(res.extendedMinutes || 0) === 0 &&
        now >= reservedAtMs + STANDARD_HOLD_GRACE_MINUTES * 60 * 1000
      ) {
        // Đơn đã cọc trễ trên 15 phút -> bật trạng thái cảnh báo để Manager gọi khách
        holdState = 'OVERDUE_HOLD';
      } else {
        holdState = 'GRACE_PERIOD';
      }
    }

    const minutesOverdue =
      isActiveStatus && now > reservedAtMs
        ? Math.floor((now - reservedAtMs) / 60000)
        : 0;
    const minutesLeftToHold = isActiveStatus
      ? Math.max(0, Math.ceil((holdUntilMs - now) / 60000))
      : 0;

    return {
      ...res,
      holdUntil: holdUntilDate.toISOString(),
      holdState,
      isPaidPreOrder,
      isFullyPrepaid,
      minutesOverdue,
      minutesLeftToHold,
      canSelfCancel,
      minutesUntilDeadline,
      policy: {
        depositRatePercent: Math.round(PRE_ORDER_DEPOSIT_RATE * 100),
        cancelLockHours: PRE_ORDER_CANCEL_LOCK_HOURS,
        holdGraceMinutes: STANDARD_HOLD_GRACE_MINUTES,
        paidHoldGraceMinutes: PAID_HOLD_GRACE_MINUTES,
      },
      branch: branch
        ? {
            name: branch.name,
            address: branch.address,
            phone: branch.phone,
            bankCode: branch.bankCode,
            bankAccount: branch.bankAccount,
            bankAccountName: branch.bankAccountName,
          }
        : undefined,
    };
  }

  async createReservation(dto: {
    type: ReservationType;
    guestName: string;
    guestPhone: string;
    guestCount: number;
    zone: string;
    reservedAt: string;
    note?: string;
    items?: { menuItemId: string; qty: number; note?: string }[];
  }) {
    const branch = await this.prisma.branch.findFirst();
    if (!branch) throw new BadRequestException('Hệ thống chưa cấu hình chi nhánh.');

    const reservedAt = new Date(dto.reservedAt);
    if (Number.isNaN(reservedAt.getTime())) {
      throw new BadRequestException('Thời gian đặt bàn không hợp lệ.');
    }
    if (reservedAt.getTime() < Date.now() + 10 * 60 * 1000) {
      throw new BadRequestException('Vui lòng chọn giờ đến cách hiện tại ít nhất 15 phút.');
    }

    const isPreOrder = dto.type === ReservationType.PRE_ORDER;
    const rawItems = dto.items || [];

    if (isPreOrder && rawItems.length === 0) {
      throw new BadRequestException('Đặt bàn kèm chọn món cần chọn ít nhất 1 món ăn hoặc đồ uống.');
    }

    let preOrderTotal = 0;
    const itemSnapshots: {
      menuItemId: string;
      itemNameSnapshot: string;
      unitPriceSnapshot: number;
      qty: number;
      note?: string;
    }[] = [];

    if (isPreOrder) {
      const ids = rawItems.map((i) => i.menuItemId);
      const dbItems = await this.prisma.menuItem.findMany({
        where: { id: { in: ids }, isAvailable: true },
      });
      const map = new Map(dbItems.map((m) => [m.id, m]));

      for (const reqItem of rawItems) {
        const found = map.get(reqItem.menuItemId);
        if (!found) {
          throw new BadRequestException('Một số món chọn trước hiện đã hết hoặc không tồn tại.');
        }
        const qty = Math.max(1, Math.round(reqItem.qty));
        preOrderTotal += found.price * qty;
        itemSnapshots.push({
          menuItemId: found.id,
          itemNameSnapshot: found.name,
          unitPriceSnapshot: found.price,
          qty,
          note: reqItem.note?.trim() || undefined,
        });
      }
    }

    // Đặt cọc 30% cho PRE_ORDER (làm tròn nghìn, tối thiểu 50.000đ nhưng không quá tổng tiền món)
    const rawDeposit = isPreOrder
      ? Math.round((preOrderTotal * PRE_ORDER_DEPOSIT_RATE) / 1000) * 1000
      : 0;
    const depositAmount = isPreOrder
      ? Math.min(preOrderTotal, Math.max(PRE_ORDER_MIN_DEPOSIT, rawDeposit))
      : 0;

    // Hạn chót tự hủy: PRE_ORDER khóa trước 2 giờ; STANDARD được hủy đến sát giờ hẹn
    const cancelDeadline = isPreOrder
      ? new Date(reservedAt.getTime() - PRE_ORDER_CANCEL_LOCK_HOURS * 60 * 60 * 1000)
      : reservedAt;

    // Hạn giữ bàn mặc định: +15 phút (khi thanh toán cọc PRE_ORDER sẽ tự nâng lên +30 phút)
    const holdUntil = new Date(reservedAt.getTime() + STANDARD_HOLD_GRACE_MINUTES * 60 * 1000);

    const code = `RES-${Math.floor(100000 + Math.random() * 900000)}`;

    const created = await this.prisma.reservation.create({
      data: {
        code,
        branchId: branch.id,
        type: dto.type,
        status: isPreOrder ? ReservationStatus.PENDING_DEPOSIT : ReservationStatus.CONFIRMED,
        guestName: dto.guestName.trim(),
        guestPhone: dto.guestPhone.trim(),
        guestCount: Math.max(1, Math.min(50, dto.guestCount)),
        zone: dto.zone.trim() || 'Sân vườn',
        reservedAt,
        holdUntil,
        note: dto.note?.trim() || undefined,
        preOrderTotal,
        depositAmount,
        cancelDeadline,
        items: itemSnapshots.length > 0 ? { create: itemSnapshots } : undefined,
      },
      include: { items: true },
    });

    await this.audit.log({
      branchId: branch.id,
      actorRole: 'GUEST',
      action: isPreOrder ? 'CREATE_PREORDER_RESERVATION' : 'CREATE_STANDARD_RESERVATION',
      entityType: 'Reservation',
      entityId: created.id,
      afterJson: {
        code: created.code,
        type: created.type,
        guestCount: created.guestCount,
        preOrderTotal,
        depositAmount,
      },
    });

    const formatted = this.formatReservation(created, branch);
    this.events.emitAll('reservations:updated', {
      action: 'created',
      reservation: formatted,
    });
    return formatted;
  }

  async lookupReservations(query: string) {
    const q = (query || '').trim();
    if (!q) return [];
    const branch = await this.prisma.branch.findFirst();
    const list = await this.prisma.reservation.findMany({
      where: {
        OR: [
          { code: { equals: q.toUpperCase() } },
          { guestPhone: { contains: q } },
        ],
      },
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return list.map((r) => this.formatReservation(r, branch));
  }

  async confirmDeposit(code: string, providerRef?: string) {
    const res = await this.prisma.reservation.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: { items: true, branch: true },
    });
    if (!res) throw new NotFoundException('Không tìm thấy mã đặt bàn.');
    if (res.status === ReservationStatus.CANCELLED) {
      throw new BadRequestException('Đơn đặt bàn này đã bị hủy trước đó.');
    }
    if (res.status === ReservationStatus.CONFIRMED && res.depositPaidAt) {
      return this.formatReservation(res, res.branch);
    }

    const paidHoldUntil = new Date(
      new Date(res.reservedAt).getTime() +
        (PAID_HOLD_GRACE_MINUTES + Number(res.extendedMinutes || 0)) * 60 * 1000,
    );

    const updated = await this.prisma.reservation.update({
      where: { id: res.id },
      data: {
        status: ReservationStatus.CONFIRMED,
        depositPaidAt: new Date(),
        depositRef: providerRef || `VQR-${Date.now()}`,
        holdUntil: paidHoldUntil,
        overdueAlertedAt: null,
      },
      include: { items: true },
    });

    await this.audit.log({
      branchId: res.branchId,
      actorRole: 'GUEST',
      action: 'PAY_RESERVATION_DEPOSIT_VIETQR',
      entityType: 'Reservation',
      entityId: updated.id,
      afterJson: { code: updated.code, depositAmount: updated.depositAmount, depositRef: updated.depositRef },
    });

    const formatted = this.formatReservation(updated, res.branch);
    this.events.emitAll('reservations:updated', {
      action: 'deposit_confirmed',
      reservation: formatted,
    });
    return formatted;
  }

  async cancelByGuest(code: string, reason?: string) {
    const res = await this.prisma.reservation.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: { items: true, branch: true },
    });
    if (!res) throw new NotFoundException('Không tìm thấy mã đặt bàn.');
    if (res.status === ReservationStatus.CANCELLED) {
      return {
        message: 'Đơn đặt bàn này đã được hủy trước đó.',
        reservation: this.formatReservation(res, res.branch),
      };
    }
    if (res.status === ReservationStatus.CHECKED_IN) {
      throw new BadRequestException('Bạn đã nhận bàn tại quán nên không thể hủy đặt trước.');
    }

    // Kiểm tra ràng buộc thời gian hủy (đặt bàn chọn món trước: khóa trong vòng 2 giờ trước giờ hẹn)
    if (Date.now() > new Date(res.cancelDeadline).getTime()) {
      throw new BadRequestException(
        `Đã quá hạn tự hủy (trong vòng ${PRE_ORDER_CANCEL_LOCK_HOURS} giờ trước giờ hẹn). Bếp đã chuẩn bị nguyên liệu nên không hỗ trợ hoàn cọc tự động — vui lòng liên hệ Hotline ${res.branch.phone || '0989 022 785'}.`,
      );
    }

    const updated = await this.prisma.reservation.update({
      where: { id: res.id },
      data: {
        status: ReservationStatus.CANCELLED,
        assignedTableId: null,
        cancelledAt: new Date(),
        cancelReason: reason?.trim() || 'Khách tự hủy đúng thời hạn',
        depositDisposition: res.depositPaidAt ? 'REFUNDED' : null,
      },
      include: { items: true },
    });

    await this.audit.log({
      branchId: res.branchId,
      actorRole: 'GUEST',
      action: 'CANCEL_RESERVATION_BY_GUEST',
      entityType: 'Reservation',
      entityId: updated.id,
      reason: updated.cancelReason || undefined,
    });

    const refundNote = res.depositPaidAt
      ? `Đã hủy đặt bàn thành công. Tiền cọc ${res.depositAmount.toLocaleString('vi-VN')}đ sẽ được hoàn 100% về tài khoản nguồn.`
      : 'Đã hủy đặt bàn miễn phí thành công.';

    const formatted = this.formatReservation(updated, res.branch);
    this.events.emitAll('reservations:updated', {
      action: 'cancelled_by_guest',
      reservation: formatted,
    });

    return {
      message: refundNote,
      reservation: formatted,
    };
  }

  async listAll() {
    const branch = await this.prisma.branch.findFirst();
    const list = await this.prisma.reservation.findMany({
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
      orderBy: [{ reservedAt: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return list.map((r) => this.formatReservation(r, branch));
  }

  async assignTable(
    id: string,
    tableId: string | null,
    assignedStaffId: string | null | undefined,
    actor: any,
  ) {
    const existing = await this.prisma.reservation.findUnique({
      where: { id },
      include: { items: true, branch: true, assignedTable: true, assignedStaff: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt bàn.');
    if (
      existing.status === ReservationStatus.CANCELLED ||
      existing.status === ReservationStatus.NO_SHOW
    ) {
      throw new BadRequestException('Đơn đặt bàn đã hủy hoặc quá giờ không đến nên không thể xếp bàn.');
    }
    if (existing.status === ReservationStatus.CHECKED_IN) {
      throw new BadRequestException('Khách đã nhận bàn nên không thể đổi bàn giữ chỗ tại đây.');
    }

    let targetTable: { id: string; code: string; name: string; zone: string; capacity: number; status: string } | null =
      null;

    if (tableId) {
      targetTable = await this.prisma.table.findUnique({
        where: { id: tableId },
        select: { id: true, code: true, name: true, zone: true, capacity: true, status: true },
      });
      if (!targetTable) throw new NotFoundException('Không tìm thấy bàn được chọn.');
      if (targetTable.status === 'DISABLED') {
        throw new BadRequestException(`Bàn "${targetTable.name}" đang bị vô hiệu hóa.`);
      }

      // Kiểm tra trùng giữ chỗ trong khoảng ±2 giờ
      const twoHoursMs = 2 * 60 * 60 * 1000;
      const conflict = await this.prisma.reservation.findFirst({
        where: {
          id: { not: existing.id },
          assignedTableId: targetTable.id,
          status: { in: [ReservationStatus.PENDING_DEPOSIT, ReservationStatus.CONFIRMED] },
          reservedAt: {
            gte: new Date(existing.reservedAt.getTime() - twoHoursMs),
            lte: new Date(existing.reservedAt.getTime() + twoHoursMs),
          },
        },
      });
      if (conflict) {
        const timeText = new Date(conflict.reservedAt).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        throw new BadRequestException(
          `Bàn "${targetTable.name}" đang được giữ chỗ cho khách ${conflict.guestName} (${conflict.code}) lúc ${timeText}.`,
        );
      }
    }

    // Xử lý nhân viên phụ trách (tùy chọn): null hoặc '' => để mặc định (nhân viên trực rảnh sẽ đón)
    let nextStaffId: string | null | undefined = undefined;
    let targetStaff: { id: string; fullName: string; role: string } | null = null;
    if (assignedStaffId !== undefined) {
      const cleaned = typeof assignedStaffId === 'string' ? assignedStaffId.trim() : '';
      if (!cleaned) {
        nextStaffId = null;
      } else {
        const staff = await this.prisma.user.findUnique({
          where: { id: cleaned },
          select: { id: true, fullName: true, role: true, isActive: true },
        });
        if (!staff || !staff.isActive) {
          throw new BadRequestException('Nhân viên được chọn không tồn tại hoặc đang bị khóa.');
        }
        nextStaffId = staff.id;
        targetStaff = staff;
      }
    } else if (!targetTable) {
      // Nếu bỏ giữ chỗ bàn mà không truyền assignedStaffId thì gỡ luôn gán nhân viên
      nextStaffId = null;
    }

    const updated = await this.prisma.reservation.update({
      where: { id },
      data: {
        assignedTableId: targetTable ? targetTable.id : null,
        ...(targetTable ? { zone: targetTable.zone } : {}),
        ...(nextStaffId !== undefined ? { assignedStaffId: nextStaffId } : {}),
      },
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: targetTable ? 'ASSIGN_RESERVATION_TABLE' : 'UNASSIGN_RESERVATION_TABLE',
      entityType: 'Reservation',
      entityId: updated.id,
      beforeJson: {
        assignedTableId: existing.assignedTableId,
        assignedStaffId: existing.assignedStaffId,
        zone: existing.zone,
      },
      afterJson: {
        assignedTableId: updated.assignedTableId,
        assignedTableName: targetTable?.name ?? null,
        assignedStaffId: updated.assignedStaffId,
        assignedStaffName: targetStaff?.fullName ?? null,
        zone: updated.zone,
      },
    });

    // Bắn thông báo trực tiếp (In-App + OS Banner) cho nhân viên được phân phụ trách bàn đặt trước
    if (
      targetStaff &&
      (targetStaff.id !== existing.assignedStaffId ||
        updated.assignedTableId !== existing.assignedTableId)
    ) {
      const timeText = new Date(updated.reservedAt).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      });
      const tableLabel = updated.assignedTable
        ? `${updated.assignedTable.name} (${updated.assignedTable.zone})`
        : `Khu ${updated.zone}`;
      await this.notifications.notifyUser(targetStaff.id, {
        title: `Phụ trách bàn đặt trước (${updated.code})`,
        body: `Khách ${updated.guestName} (${updated.guestCount} khách) • ${tableLabel} lúc ${timeText}.`,
        type: 'RESERVATION_ASSIGNED',
      });
    }

    const formatted = this.formatReservation(updated, existing.branch);
    this.events.emitAll('reservations:updated', {
      action: targetTable ? 'table_assigned' : 'table_unassigned',
      reservation: formatted,
    });
    this.events.emitAll('tables:updated', {
      tableId: targetTable?.id ?? existing.assignedTableId,
      reservationId: updated.id,
    });
    return formatted;
  }

  async updateStatusByStaff(id: string, status: ReservationStatus, actor: any, reason?: string) {
    const existing = await this.prisma.reservation.findUnique({
      where: { id },
      include: { items: true, branch: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt bàn.');

    const updated = await this.prisma.reservation.update({
      where: { id },
      data: {
        status,
        ...(status === ReservationStatus.CANCELLED || status === ReservationStatus.NO_SHOW
          ? {
              assignedTableId: null,
              cancelledAt: new Date(),
              cancelReason:
                reason ||
                (status === ReservationStatus.NO_SHOW
                  ? 'Khách không đến (No-show)'
                  : 'Hủy bởi quản lý/nhân viên'),
            }
          : {}),
      },
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_RESERVATION_STATUS',
      entityType: 'Reservation',
      entityId: updated.id,
      beforeJson: { status: existing.status },
      afterJson: { status: updated.status },
      reason,
    });

    const formatted = this.formatReservation(updated, existing.branch);
    this.events.emitAll('reservations:updated', {
      action: 'status_updated',
      reservation: formatted,
    });
    if (existing.assignedTableId) {
      this.events.emitAll('tables:updated', { tableId: existing.assignedTableId });
    }
    return formatted;
  }

  /**
   * Nghiệp vụ Check-in khách đặt trước vào bàn thực tế:
   * 1) Mở phiên bàn (OCCUPIED) & tạo hóa đơn Order cho bàn
   * 2) Nếu có món đặt trước (PRE_ORDER): đổ toàn bộ thành Lượt 1 (Batch #1), giữ nguyên Price Snapshot + COGS Snapshot, gửi thẳng KDS Bếp/Bar & in ticket
   * 3) Nếu khách đã chuyển khoản cọc VietQR: tự động ghi nhận 1 bút toán Payment COMPLETED gắn vào Order để khấu trừ cọc ngay lập tức (khi gọi thêm món ở Lượt 2, 3... chỉ thu phần chênh lệch còn lại!)
   */
  async checkInReservation(
    id: string,
    requestedTableId: string | undefined,
    actor: { sub: string; role: string; branchId?: string },
  ) {
    const existing = await this.prisma.reservation.findUnique({
      where: { id },
      include: {
        items: true,
        branch: true,
        assignedTable: true,
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt bàn.');
    if (existing.status === ReservationStatus.CANCELLED) {
      throw new BadRequestException('Đơn đặt bàn này đã bị hủy.');
    }
    if (existing.status === ReservationStatus.CHECKED_IN) {
      throw new BadRequestException('Khách đã nhận bàn trước đó rồi.');
    }

    const tableId = requestedTableId?.trim() || existing.assignedTableId;
    if (!tableId) {
      throw new BadRequestException('Vui lòng chọn một bàn trống để nhận khách.');
    }

    const table = await this.prisma.table.findUnique({ where: { id: tableId } });
    if (!table) throw new NotFoundException('Không tìm thấy bàn được chọn.');
    if (table.status === TableStatus.DISABLED) {
      throw new BadRequestException(`Bàn "${table.name}" đang bị vô hiệu hóa.`);
    }
    if (table.status !== TableStatus.EMPTY) {
      throw new BadRequestException(
        `Bàn "${table.name}" đang có khách phục vụ — vui lòng chọn một bàn trống khác.`,
      );
    }

    // Lấy thông tin station + costCogs cho các món đặt trước (giữ nguyên giá bán snapshot lúc đặt)
    const menuIds = existing.items.map((i) => i.menuItemId);
    const dbMenus =
      menuIds.length > 0
        ? await this.prisma.menuItem.findMany({
            where: { id: { in: menuIds } },
            select: { id: true, station: true, costCogs: true },
          })
        : [];
    const menuMap = new Map(dbMenus.map((m) => [m.id, m]));

    const preOrderSubtotal = existing.items.reduce(
      (sum, it) => sum + it.unitPriceSnapshot * it.qty,
      0,
    );
    const hasPaidDeposit = Boolean(existing.depositPaidAt && existing.depositAmount > 0);
    const paidDepositAmount = hasPaidDeposit ? existing.depositAmount : 0;
    const orderNumber = `FB-${new Date().getFullYear()}-${String(
      Math.floor(1000 + Math.random() * 9000),
    )}`;

    const txResult = await this.prisma.$transaction(async (tx) => {
      // 1. Đổi trạng thái bàn sang OCCUPIED & mở phiên bàn
      await tx.table.update({
        where: { id: table.id },
        data: { status: TableStatus.OCCUPIED },
      });

      const session = await tx.tableSession.create({
        data: {
          tableId: table.id,
          openedById: actor.sub,
          guestCount: existing.guestCount || 2,
          isActive: true,
        },
      });

      const order = await tx.order.create({
        data: {
          sessionId: session.id,
          orderNumber,
          status: OrderStatus.OPEN,
          subtotal: preOrderSubtotal,
          discount: 0,
          total: preOrderSubtotal,
        },
      });

      // 2. Nếu có món đặt trước -> tạo Lượt 1 (Batch #1) gửi thẳng Bếp/Bar
      let createdItems: Array<{
        itemNameSnapshot: string;
        stationSnapshot: Station;
        qty: number;
        note: string | null;
        priorityFlag: boolean;
      }> = [];

      if (existing.items.length > 0) {
        const batch = await tx.orderBatch.create({
          data: {
            orderId: order.id,
            batchNo: 1,
            source: OrderSource.CUSTOMER_ONLINE,
            status: BatchStatus.SENT_TO_KITCHEN,
            confirmedById: actor.sub,
          },
        });

        createdItems = await Promise.all(
          existing.items.map((it) => {
            const meta = menuMap.get(it.menuItemId);
            return tx.orderItem.create({
              data: {
                batchId: batch.id,
                menuItemId: it.menuItemId,
                itemNameSnapshot: it.itemNameSnapshot,
                stationSnapshot: meta?.station ?? Station.KITCHEN,
                qty: it.qty,
                unitPriceSnapshot: it.unitPriceSnapshot,
                costCogsSnapshot: meta?.costCogs ?? 0,
                note: it.note ? `[Đặt trước] ${it.note}` : '[Món đặt trước]',
                orderedByRole: OrderSource.CUSTOMER_ONLINE,
                priorityFlag: true,
                status: OrderItemStatus.SENT_TO_KITCHEN,
              },
              select: {
                itemNameSnapshot: true,
                stationSnapshot: true,
                qty: true,
                note: true,
                priorityFlag: true,
              },
            });
          }),
        );
      }

      // 3. Nếu đã chuyển khoản cọc VietQR -> tự động ghi nhận Payment khấu trừ cọc vào Order
      if (paidDepositAmount > 0) {
        await tx.payment.create({
          data: {
            orderId: order.id,
            method: PaymentMethod.VIETQR,
            amount: paidDepositAmount,
            providerRef: existing.depositRef || `RES-DEPOSIT-${existing.code}`,
            idempotencyKey: `res-deposit-${existing.id}`,
            status: PaymentStatus.COMPLETED,
            paidAt: existing.depositPaidAt ?? new Date(),
          },
        });
      }

      // 4. Đánh dấu lịch đặt bàn đã CHECKED_IN và gắn bàn thực tế
      const updatedReservation = await tx.reservation.update({
        where: { id: existing.id },
        data: {
          status: ReservationStatus.CHECKED_IN,
          assignedTableId: table.id,
          zone: table.zone,
        },
        include: {
          items: true,
          assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
          assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
        },
      });

      return { session, order, createdItems, updatedReservation };
    });

    // In ticket Bếp / Bar cho lượt món đặt trước (nếu có)
    if (txResult.createdItems.length > 0) {
      const kitchenItems = txResult.createdItems.filter(
        (i) => i.stationSnapshot === Station.KITCHEN,
      );
      const barItems = txResult.createdItems.filter((i) => i.stationSnapshot === Station.BAR);

      if (kitchenItems.length > 0) {
        await this.printService.dispatch({
          branchId: existing.branchId,
          orderId: txResult.order.id,
          type: PrintJobType.KITCHEN_TICKET,
          station: 'KITCHEN',
          title: `PHIẾU BẾP (ĐẶT TRƯỚC) — ${table.name}`,
          payload: {
            tableName: table.name,
            orderNumber: txResult.order.orderNumber,
            printedAt: new Date().toISOString(),
            items: kitchenItems.map((i) => ({
              name: i.itemNameSnapshot,
              qty: i.qty,
              note: i.note || '',
              priorityFlag: true,
            })),
          },
        });
      }

      if (barItems.length > 0) {
        await this.printService.dispatch({
          branchId: existing.branchId,
          orderId: txResult.order.id,
          type: PrintJobType.BAR_TICKET,
          station: 'BAR',
          title: `PHIẾU BAR (ĐẶT TRƯỚC) — ${table.name}`,
          payload: {
            tableName: table.name,
            orderNumber: txResult.order.orderNumber,
            printedAt: new Date().toISOString(),
            items: barItems.map((i) => ({
              name: i.itemNameSnapshot,
              qty: i.qty,
              note: i.note || '',
              priorityFlag: true,
            })),
          },
        });
      }
    }

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CHECKIN_RESERVATION_TO_TABLE',
      entityType: 'Reservation',
      entityId: existing.id,
      afterJson: {
        reservationCode: existing.code,
        tableId: table.id,
        tableName: table.name,
        orderId: txResult.order.id,
        orderNumber: txResult.order.orderNumber,
        preOrderItemCount: txResult.createdItems.length,
        preOrderSubtotal,
        depositDeducted: paidDepositAmount,
      },
    });

    const formatted = this.formatReservation(txResult.updatedReservation, existing.branch);
    this.events.emitAll('reservations:updated', {
      action: 'checked_in',
      reservation: formatted,
    });
    this.events.emitAll('tables:updated', { tableId: table.id, action: 'checked_in' });
    this.events.emitAll('order:updated', {
      orderId: txResult.order.id,
      qrToken: table.qrToken,
    });
    if (txResult.createdItems.length > 0) {
      this.events.emitAll('kds:updated', { orderId: txResult.order.id });
    }

    return {
      reservation: formatted,
      table: { id: table.id, name: table.name, zone: table.zone },
      order: txResult.order,
      preOrderItemCount: txResult.createdItems.length,
      depositDeducted: paidDepositAmount,
      remainingDue: Math.max(0, preOrderSubtotal - paidDepositAmount),
    };
  }

  /**
   * Manager gia hạn thời gian giữ bàn (+15p / +30p / +45p / +60p) khi khách báo kẹt xe đến trễ.
   */
  async extendHold(id: string, minutes: number, actor: any) {
    const existing = await this.prisma.reservation.findUnique({
      where: { id },
      include: {
        items: true,
        branch: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt bàn.');
    if (
      existing.status !== ReservationStatus.CONFIRMED &&
      existing.status !== ReservationStatus.PENDING_DEPOSIT
    ) {
      throw new BadRequestException('Chỉ có thể gia hạn cho lịch đặt bàn đang hiệu lực.');
    }

    const addMinutes = Math.max(5, Math.min(120, Math.round(minutes || 15)));
    const currentHold = this.getEffectiveHoldUntil(existing).getTime();
    const baseMs = Math.max(Date.now(), currentHold);
    const nextHoldUntil = new Date(baseMs + addMinutes * 60 * 1000);

    const updated = await this.prisma.reservation.update({
      where: { id },
      data: {
        holdUntil: nextHoldUntil,
        extendedMinutes: (existing.extendedMinutes || 0) + addMinutes,
        overdueAlertedAt: null,
      },
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'EXTEND_RESERVATION_HOLD',
      entityType: 'Reservation',
      entityId: updated.id,
      beforeJson: { holdUntil: existing.holdUntil, extendedMinutes: existing.extendedMinutes },
      afterJson: {
        holdUntil: nextHoldUntil.toISOString(),
        addedMinutes: addMinutes,
        extendedMinutes: updated.extendedMinutes,
      },
    });

    const formatted = this.formatReservation(updated, existing.branch);
    this.events.emitAll('reservations:updated', {
      action: 'hold_extended',
      reservation: formatted,
    });
    if (updated.assignedTableId) {
      this.events.emitAll('tables:updated', {
        tableId: updated.assignedTableId,
        reservationId: updated.id,
      });
    }
    return formatted;
  }

  /**
   * Nhả bàn vật lý để đón khách vãng lai nhưng BẢO LƯU đơn & tiền cọc của khách đến muộn hẳn.
   */
  async releaseTablePreserveDeposit(id: string, actor: any, reason?: string) {
    const existing = await this.prisma.reservation.findUnique({
      where: { id },
      include: {
        items: true,
        branch: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
      },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt bàn.');
    if (
      existing.status !== ReservationStatus.CONFIRMED &&
      existing.status !== ReservationStatus.PENDING_DEPOSIT
    ) {
      throw new BadRequestException('Đơn đặt bàn không còn ở trạng thái giữ chỗ.');
    }

    const oldTableId = existing.assignedTableId;
    const oldTableName = existing.assignedTable?.name;
    const preserveTag = '[Đã nhả bàn vật lý — Bảo lưu đơn & tiền cọc]';
    const nextNote = existing.note?.includes(preserveTag)
      ? existing.note
      : [existing.note, reason?.trim() || preserveTag].filter(Boolean).join(' • ');

    const updated = await this.prisma.reservation.update({
      where: { id },
      data: {
        assignedTableId: null,
        depositDisposition: existing.depositPaidAt ? 'PRESERVED' : existing.depositDisposition,
        note: nextNote,
      },
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'RELEASE_TABLE_PRESERVE_DEPOSIT',
      entityType: 'Reservation',
      entityId: updated.id,
      beforeJson: { assignedTableId: oldTableId, assignedTableName: oldTableName },
      afterJson: { assignedTableId: null, depositDisposition: updated.depositDisposition },
      reason: reason || preserveTag,
    });

    const formatted = this.formatReservation(updated, existing.branch);
    this.events.emitAll('reservations:updated', {
      action: 'table_released_deposit_preserved',
      reservation: formatted,
    });
    if (oldTableId) {
      this.events.emitAll('tables:updated', { tableId: oldTableId, action: 'released_hold' });
    }
    return formatted;
  }

  /**
   * Đánh dấu khách không đến (NO_SHOW): tự động nhả bàn & ghi nhận phương án xử lý cọc / thanh toán trước.
   */
  async markNoShow(
    id: string,
    actor: any,
    options?: {
      depositDisposition?: 'FORFEITED' | 'PARTIAL_REFUND' | 'REFUNDED';
      reason?: string;
    },
  ) {
    const existing = await this.prisma.reservation.findUnique({
      where: { id },
      include: { items: true, branch: true, assignedTable: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt bàn.');
    if (existing.status === ReservationStatus.CHECKED_IN) {
      throw new BadRequestException('Khách đã nhận bàn nên không thể đánh dấu không đến.');
    }
    if (existing.status === ReservationStatus.NO_SHOW) {
      return this.formatReservation(existing, existing.branch);
    }

    const oldTableId = existing.assignedTableId;
    const isPaid = Boolean(existing.depositPaidAt && existing.depositAmount > 0);
    const isFullPaid =
      isPaid && existing.preOrderTotal > 0 && existing.depositAmount >= existing.preOrderTotal;

    const disposition = isPaid
      ? options?.depositDisposition || (isFullPaid ? 'PARTIAL_REFUND' : 'FORFEITED')
      : null;

    const defaultReason = isPaid
      ? disposition === 'PARTIAL_REFUND'
        ? 'Khách không đến (No-show) — Giữ 30% phí nguyên liệu, hoàn phần chênh lệch'
        : disposition === 'REFUNDED'
        ? 'Khách không đến (No-show) — Quản lý duyệt hoàn cọc ngoại lệ'
        : 'Khách không đến (No-show) — Không hoàn cọc theo chính sách giữ chỗ'
      : 'Khách không đến quá giờ giữ bàn (No-show)';

    const updated = await this.prisma.reservation.update({
      where: { id },
      data: {
        status: ReservationStatus.NO_SHOW,
        assignedTableId: null,
        cancelledAt: new Date(),
        cancelReason: options?.reason?.trim() || defaultReason,
        depositDisposition: disposition,
      },
      include: {
        items: true,
        assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
        assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'MARK_RESERVATION_NO_SHOW',
      entityType: 'Reservation',
      entityId: updated.id,
      beforeJson: { status: existing.status, assignedTableId: oldTableId },
      afterJson: {
        status: ReservationStatus.NO_SHOW,
        assignedTableId: null,
        depositAmount: existing.depositAmount,
        depositDisposition: disposition,
      },
      reason: updated.cancelReason || undefined,
    });

    const formatted = this.formatReservation(updated, existing.branch);
    this.events.emitAll('reservations:updated', {
      action: 'marked_no_show',
      reservation: formatted,
    });
    if (oldTableId) {
      this.events.emitAll('tables:updated', { tableId: oldTableId, action: 'no_show_released' });
    }
    return formatted;
  }

  /**
   * Tác vụ nền chạy mỗi 60 giây:
   * 1) Đặt bàn thường (0đ) & Đặt bàn kèm món CHƯA cọc quá hạn giữ bàn (+15p / holdUntil) -> Tự động chuyển NO_SHOW & nhả bàn ngay.
   * 2) Đặt bàn kèm món ĐÃ cọc / đã thanh toán quá +15p (hoặc quá hạn gia hạn) -> KHÔNG tự hủy, mà bắn cảnh báo đỏ realtime cho Manager/Admin xử lý.
   */
  async sweepExpiredHolds() {
    if (this.isSweeping) return;
    this.isSweeping = true;
    try {
      const now = Date.now();
      const activeList = await this.prisma.reservation.findMany({
        where: {
          status: { in: [ReservationStatus.PENDING_DEPOSIT, ReservationStatus.CONFIRMED] },
          reservedAt: { lte: new Date(now) },
        },
        include: {
          items: true,
          branch: true,
          assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
          assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
        },
      });

      if (activeList.length === 0) return;

      const managers = await this.prisma.user.findMany({
        where: {
          isActive: true,
          role: { in: [Role.MANAGER, Role.ADMIN] },
        },
        select: { id: true },
      });

      for (const res of activeList) {
        const isPaidPreOrder =
          res.type === ReservationType.PRE_ORDER && Boolean(res.depositPaidAt);
        const holdUntil = this.getEffectiveHoldUntil(res);

        // NHÁNH 1: Đặt bàn thường 0đ hoặc Đặt kèm món CHƯA cọc -> Tự động nhả bàn khi quá holdUntil
        if (!isPaidPreOrder) {
          if (now <= holdUntil.getTime()) continue;

          const oldTableId = res.assignedTableId;
          const oldTableName = res.assignedTable?.name;
          const reason =
            res.type === ReservationType.PRE_ORDER
              ? 'Tự động hủy do quá giờ giữ chỗ & chưa chuyển khoản cọc'
              : `Tự động nhả bàn do quá giờ giữ chỗ (+${STANDARD_HOLD_GRACE_MINUTES + (res.extendedMinutes || 0)} phút)`;

          const updated = await this.prisma.reservation.update({
            where: { id: res.id },
            data: {
              status: ReservationStatus.NO_SHOW,
              assignedTableId: null,
              cancelledAt: new Date(),
              cancelReason: reason,
            },
            include: {
              items: true,
              assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
              assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
            },
          });

          await this.audit.log({
            branchId: res.branchId,
            actorRole: 'SYSTEM',
            action: 'AUTO_RELEASE_NO_SHOW_RESERVATION',
            entityType: 'Reservation',
            entityId: res.id,
            beforeJson: { status: res.status, assignedTableId: oldTableId },
            afterJson: { status: ReservationStatus.NO_SHOW, assignedTableId: null },
            reason,
          });

          const tableNote = oldTableName ? ` • Đã tự nhả ${oldTableName}` : '';
          for (const mgr of managers) {
            await this.notifications.notifyUser(mgr.id, {
              title: `Tự động nhả bàn quá giờ (${res.code})`,
              body: `Khách ${res.guestName} (${res.guestCount} khách) quá giờ giữ bàn${tableNote}.`,
              type: 'RESERVATION_AUTO_RELEASED',
            });
          }

          const formatted = this.formatReservation(updated, res.branch);
          this.events.emitAll('reservations:updated', {
            action: 'auto_no_show',
            reservation: formatted,
          });
          if (oldTableId) {
            this.events.emitAll('tables:updated', {
              tableId: oldTableId,
              action: 'auto_released_hold',
            });
          }
          continue;
        }

        // NHÁNH 2: Đặt bàn + Chọn món ĐÃ CỌC / THANH TOÁN TRƯỚC -> KHÔNG tự hủy, chỉ bắn cảnh báo đỏ để Manager gọi khách!
        const alertAtMs =
          (res.extendedMinutes || 0) > 0
            ? holdUntil.getTime()
            : new Date(res.reservedAt).getTime() + STANDARD_HOLD_GRACE_MINUTES * 60 * 1000;

        if (now >= alertAtMs && !res.overdueAlertedAt) {
          const updated = await this.prisma.reservation.update({
            where: { id: res.id },
            data: { overdueAlertedAt: new Date() },
            include: {
              items: true,
              assignedTable: { select: { id: true, code: true, name: true, zone: true, capacity: true } },
              assignedStaff: { select: { id: true, fullName: true, username: true, role: true } },
            },
          });

          const lateMins = Math.max(
            STANDARD_HOLD_GRACE_MINUTES,
            Math.floor((now - new Date(res.reservedAt).getTime()) / 60000),
          );
          const recipientIds = new Set<string>(managers.map((m) => m.id));
          if (res.assignedStaffId) recipientIds.add(res.assignedStaffId);

          for (const uid of recipientIds) {
            await this.notifications.notifyUser(uid, {
              title: `Quá giờ giữ chỗ (Đã cọc) — ${res.code}`,
              body: `Khách ${res.guestName} (${res.guestPhone}) trễ ${lateMins}p • Đã cọc ${res.depositAmount.toLocaleString('vi-VN')}đ. Không tự hủy — vui lòng gọi xác nhận, gia hạn hoặc nhả bàn bảo lưu cọc.`,
              type: 'RESERVATION_OVERDUE_PAID',
            });
          }

          const formatted = this.formatReservation(updated, res.branch);
          this.events.emitAll('reservations:updated', {
            action: 'overdue_paid_alert',
            reservation: formatted,
          });
        }
      }
    } catch (err) {
      this.logger.warn(`Reservation hold sweep skipped: ${(err as Error)?.message}`);
    } finally {
      this.isSweeping = false;
    }
  }
}
