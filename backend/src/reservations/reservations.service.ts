import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ReservationStatus, ReservationType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export const PRE_ORDER_DEPOSIT_RATE = 0.3; // Cọc 30% tổng tiền món đặt trước
export const PRE_ORDER_MIN_DEPOSIT = 50000; // Cọc tối thiểu 50.000đ
export const PRE_ORDER_CANCEL_LOCK_HOURS = 2; // Khóa tự hủy trong vòng 2 giờ trước giờ hẹn

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private formatReservation(res: any, branch?: any) {
    const now = Date.now();
    const deadlineMs = new Date(res.cancelDeadline).getTime();
    const isCancelableStatus =
      res.status === ReservationStatus.PENDING_DEPOSIT ||
      res.status === ReservationStatus.CONFIRMED;
    const canSelfCancel = isCancelableStatus && now <= deadlineMs;
    const minutesUntilDeadline = Math.max(0, Math.floor((deadlineMs - now) / 60000));

    return {
      ...res,
      canSelfCancel,
      minutesUntilDeadline,
      policy: {
        depositRatePercent: Math.round(PRE_ORDER_DEPOSIT_RATE * 100),
        cancelLockHours: PRE_ORDER_CANCEL_LOCK_HOURS,
        holdGraceMinutes: 15,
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

    return this.formatReservation(created, branch);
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
      include: { items: true },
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

    const updated = await this.prisma.reservation.update({
      where: { id: res.id },
      data: {
        status: ReservationStatus.CONFIRMED,
        depositPaidAt: new Date(),
        depositRef: providerRef || `VQR-${Date.now()}`,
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

    return this.formatReservation(updated, res.branch);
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
        `Đã quá hạn tự hủy (trong vòng ${PRE_ORDER_CANCEL_LOCK_HOURS} giờ trước giờ hẹn). Bếp đã chuẩn bị nguyên liệu nên không hỗ trợ hoàn cọc tự động — vui lòng liên hệ Hotline ${res.branch.phone || '0909 888 666'}.`,
      );
    }

    const updated = await this.prisma.reservation.update({
      where: { id: res.id },
      data: {
        status: ReservationStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: reason?.trim() || 'Khách tự hủy đúng thời hạn',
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

    return {
      message: refundNote,
      reservation: this.formatReservation(updated, res.branch),
    };
  }

  async listAll() {
    const branch = await this.prisma.branch.findFirst();
    const list = await this.prisma.reservation.findMany({
      include: { items: true },
      orderBy: [{ reservedAt: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return list.map((r) => this.formatReservation(r, branch));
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
        ...(status === ReservationStatus.CANCELLED
          ? { cancelledAt: new Date(), cancelReason: reason || 'Hủy bởi quản lý/nhân viên' }
          : {}),
      },
      include: { items: true },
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

    return this.formatReservation(updated, existing.branch);
  }
}
