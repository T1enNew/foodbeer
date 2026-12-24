import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  BatchStatus,
  OrderItemStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrintJobType,
  ReservationStatus,
  TableStatus,
  VoucherStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { AuditService } from '../audit/audit.service';
import { PrintService } from '../print/print.service';
import { CustomersService } from '../customers/customers.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly audit: AuditService,
    private readonly printService: PrintService,
    private readonly customersService: CustomersService,
  ) {}

  // Thu tiền đa phương thức tại quầy (hoặc gọi từ Webhook VietQR)
  async recordPayment(params: {
    orderId: string;
    method: PaymentMethod;
    amount: number;
    idempotencyKey: string;
    providerRef?: string;
    customerPhone?: string;
    voucherCode?: string;
    actorId?: string | null;
    actorRole: string;
  }) {
    // Khóa Idempotency: nếu giao dịch đã xử lý -> trả về bản ghi cũ, tuyệt đối không cộng tiền 2 lần!
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) {
      return {
        payment: existing,
        duplicateIgnored: true,
        message: 'Giao dịch đã được ghi nhận trước đó (Idempotency bảo vệ chống cộng 2 lần)',
      };
    }

    const order = await this.prisma.order.findUnique({
      where: { id: params.orderId },
      include: {
        session: { include: { table: { include: { branch: true } } } },
        batches: { include: { items: true } },
        payments: true,
      },
    });
    if (!order) throw new NotFoundException('Không tìm thấy hóa đơn');
    if (order.status === OrderStatus.PAID) {
      throw new BadRequestException('Hóa đơn này đã được thanh toán đủ');
    }

    // Áp dụng Voucher thành viên (nếu có) trước khi ghi nhận thanh toán
    let voucherDiscount = 0;
    let appliedVoucherCode: string | null = null;
    let voucherOwnerPhone: string | null = null;
    let effectiveOrderTotal = order.total;
    let effectiveOrderDiscount = order.discount;

    if (params.voucherCode && params.voucherCode.trim()) {
      const code = params.voucherCode.trim().toUpperCase();
      const voucher = await this.prisma.customerVoucher.findUnique({
        where: { code },
        include: { customer: true },
      });
      if (!voucher) {
        throw new BadRequestException(`Không tìm thấy mã ưu đãi "${code}".`);
      }
      if (voucher.status !== VoucherStatus.ACTIVE) {
        throw new BadRequestException(`Mã ưu đãi "${code}" đã được sử dụng hoặc hết hạn.`);
      }
      if (voucher.expiresAt < new Date()) {
        await this.prisma.customerVoucher.update({
          where: { id: voucher.id },
          data: { status: VoucherStatus.EXPIRED },
        });
        throw new BadRequestException(`Mã ưu đãi "${code}" đã hết hạn.`);
      }
      if (order.total < voucher.minOrderAmount) {
        throw new BadRequestException(
          `Mã "${code}" yêu cầu hóa đơn tối thiểu ${voucher.minOrderAmount.toLocaleString('vi-VN')}đ.`,
        );
      }

      voucherDiscount = Math.min(voucher.discountAmount, order.total);
      effectiveOrderDiscount = order.discount + voucherDiscount;
      effectiveOrderTotal = Math.max(0, order.total - voucherDiscount);
      appliedVoucherCode = voucher.code;
      voucherOwnerPhone = voucher.customer.phone;

      await this.prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: order.id },
          data: {
            discount: effectiveOrderDiscount,
            total: effectiveOrderTotal,
          },
        });
        await tx.customerVoucher.update({
          where: { id: voucher.id },
          data: {
            status: VoucherStatus.USED,
            usedOrderId: order.id,
            usedAt: new Date(),
          },
        });
      });
    }

    const effectivePayAmount =
      voucherDiscount > 0 && params.amount > effectiveOrderTotal
        ? effectiveOrderTotal
        : params.amount;

    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        method: params.method,
        amount: effectivePayAmount,
        providerRef: params.providerRef,
        idempotencyKey: params.idempotencyKey,
        status: PaymentStatus.COMPLETED,
        paidAt: new Date(),
      },
    });

    const totalPaid =
      order.payments
        .filter((p) => p.status === PaymentStatus.COMPLETED)
        .reduce((acc, p) => acc + p.amount, 0) + effectivePayAmount;

    const table = order.session.table;
    const branch = table.branch;
    let orderCompleted = false;
    let loyaltyResult: any = null;

    if (totalPaid >= effectiveOrderTotal) {
      orderCompleted = true;
      await this.prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.PAID },
        });
        await tx.tableSession.update({
          where: { id: order.sessionId },
          data: { isActive: false, closedAt: new Date() },
        });
        await tx.table.update({
          where: { id: table.id },
          data: { status: TableStatus.EMPTY },
        });
      });

      // Tự cộng điểm thành viên (ưu tiên SĐT thu ngân nhập -> SĐT chủ voucher -> SĐT đặt bàn check-in)
      let loyaltyPhone = params.customerPhone?.trim() || voucherOwnerPhone || '';
      if (!loyaltyPhone) {
        const checkedInRes = await this.prisma.reservation.findFirst({
          where: {
            assignedTableId: table.id,
            status: ReservationStatus.CHECKED_IN,
            updatedAt: { gte: new Date(Date.now() - 12 * 60 * 60 * 1000) },
          },
          orderBy: { updatedAt: 'desc' },
        });
        if (checkedInRes?.guestPhone) {
          loyaltyPhone = checkedInRes.guestPhone;
        }
      }
      if (loyaltyPhone) {
        loyaltyResult = await this.customersService.awardPointsForPaidOrder({
          phoneRaw: loyaltyPhone,
          orderId: order.id,
          orderNumber: order.orderNumber,
          paidTotal: effectiveOrderTotal,
        });
      }

      const activeItems = order.batches
        .filter((b) => b.status !== BatchStatus.CANCELLED_BY_CUSTOMER)
        .flatMap((b) => b.items)
        .filter((i) => i.status !== OrderItemStatus.VOIDED);

      await this.printService.dispatch({
        branchId: branch.id,
        orderId: order.id,
        type: PrintJobType.RECEIPT,
        station: 'CASHIER',
        title: `HÓA ĐƠN THANH TOÁN — ${table.name}`,
        payload: {
          branchName: branch.name,
          branchAddress: branch.address,
          tableName: table.name,
          orderNumber: order.orderNumber,
          printedAt: new Date().toISOString(),
          method: params.method,
          subtotal: order.subtotal,
          discount: effectiveOrderDiscount,
          total: effectiveOrderTotal,
          paidAmount: totalPaid,
          voucherCode: appliedVoucherCode,
          voucherDiscount,
          items: activeItems.map((i) => ({
            name: i.itemNameSnapshot,
            qty: i.qty,
            unitPrice: i.unitPriceSnapshot,
            discount: i.discountAmount,
            lineTotal: i.unitPriceSnapshot * i.qty - i.discountAmount,
          })),
        },
      });
    }

    await this.audit.log({
      branchId: branch.id,
      actorId: params.actorId ?? null,
      actorRole: params.actorRole,
      action: 'PAYMENT_COMPLETED',
      entityType: 'Order',
      entityId: order.id,
      afterJson: {
        method: params.method,
        amount: effectivePayAmount,
        idempotencyKey: params.idempotencyKey,
        orderCompleted,
        voucherCode: appliedVoucherCode,
        voucherDiscount,
        loyaltyPointsEarned: loyaltyResult?.pointsEarned ?? 0,
      },
    });

    this.events.emitAll('tables:updated', { tableId: table.id });
    this.events.emitAll('order:updated', { orderId: order.id, qrToken: table.qrToken });

    return {
      payment,
      totalPaid,
      orderCompleted,
      duplicateIgnored: false,
      voucherDiscount,
      voucherCode: appliedVoucherCode,
      loyalty: loyaltyResult,
    };
  }

  // Mock Bank Webhook VietQR (để test tự động xác nhận chuyển khoản trên laptop)
  async handleVietQrWebhook(body: {
    orderNumber: string;
    amount: number;
    transactionId: string;
  }) {
    const order = await this.prisma.order.findUnique({
      where: { orderNumber: body.orderNumber },
    });
    if (!order) throw new NotFoundException(`Không tìm thấy đơn ${body.orderNumber}`);

    return this.recordPayment({
      orderId: order.id,
      method: PaymentMethod.VIETQR,
      amount: body.amount,
      providerRef: body.transactionId,
      idempotencyKey: `vietqr-${body.transactionId}`,
      actorId: null,
      actorRole: 'WEBHOOK_VIETQR',
    });
  }
}
