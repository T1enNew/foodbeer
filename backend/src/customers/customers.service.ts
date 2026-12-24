import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CustomerTier, PointTxType, VoucherStatus } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

export interface RewardOption {
  id: string;
  title: string;
  subtitle: string;
  discountAmount: number;
  minOrderAmount: number;
  pointsCost: number;
  badge: string;
}

export const REWARD_CATALOG: RewardOption[] = [
  {
    id: 'VOUCHER_30K',
    title: 'Voucher giảm 30.000đ',
    subtitle: 'Áp dụng cho hóa đơn từ 150.000đ trở lên',
    discountAmount: 30000,
    minOrderAmount: 150000,
    pointsCost: 30,
    badge: 'Phổ biến',
  },
  {
    id: 'VOUCHER_60K',
    title: 'Voucher giảm 60.000đ',
    subtitle: 'Áp dụng cho hóa đơn từ 300.000đ trở lên',
    discountAmount: 60000,
    minOrderAmount: 300000,
    pointsCost: 55,
    badge: 'Tiết kiệm',
  },
  {
    id: 'VOUCHER_120K',
    title: 'Voucher giảm 120.000đ',
    subtitle: 'Áp dụng cho hóa đơn từ 500.000đ trở lên',
    discountAmount: 120000,
    minOrderAmount: 500000,
    pointsCost: 100,
    badge: 'Nhóm bạn',
  },
  {
    id: 'VOUCHER_200K',
    title: 'Ưu đãi tiệc 200.000đ',
    subtitle: 'Áp dụng cho hóa đơn từ 800.000đ trở lên',
    discountAmount: 200000,
    minOrderAmount: 800000,
    pointsCost: 160,
    badge: 'VIP Tiệc',
  },
];

export function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('84') && digits.length >= 10) {
    return '0' + digits.slice(2);
  }
  return digits;
}

export function computeTier(lifetimePoints: number): CustomerTier {
  if (lifetimePoints >= 700) return CustomerTier.VIP;
  if (lifetimePoints >= 300) return CustomerTier.GOLD;
  if (lifetimePoints >= 100) return CustomerTier.SILVER;
  return CustomerTier.MEMBER;
}

export function tierMeta(tier: CustomerTier, lifetimePoints: number) {
  switch (tier) {
    case CustomerTier.VIP:
      return {
        label: 'Hạng VIP',
        multiplier: 1.3,
        bonusLabel: '+30% điểm thưởng',
        nextTierLabel: null,
        nextThreshold: 700,
        pointsToNext: 0,
        progressPct: 100,
      };
    case CustomerTier.GOLD:
      return {
        label: 'Hạng Vàng',
        multiplier: 1.2,
        bonusLabel: '+20% điểm thưởng',
        nextTierLabel: 'Hạng VIP',
        nextThreshold: 700,
        pointsToNext: Math.max(0, 700 - lifetimePoints),
        progressPct: Math.min(100, Math.round(((lifetimePoints - 300) / 400) * 100)),
      };
    case CustomerTier.SILVER:
      return {
        label: 'Hạng Bạc',
        multiplier: 1.1,
        bonusLabel: '+10% điểm thưởng',
        nextTierLabel: 'Hạng Vàng',
        nextThreshold: 300,
        pointsToNext: Math.max(0, 300 - lifetimePoints),
        progressPct: Math.min(100, Math.round(((lifetimePoints - 100) / 200) * 100)),
      };
    default:
      return {
        label: 'Thành viên',
        multiplier: 1.0,
        bonusLabel: '10.000đ = 1 điểm',
        nextTierLabel: 'Hạng Bạc',
        nextThreshold: 100,
        pointsToNext: Math.max(0, 100 - lifetimePoints),
        progressPct: Math.min(100, Math.round((lifetimePoints / 100) * 100)),
      };
  }
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly events: EventsGateway,
  ) {}

  private async issueSession(
    customer: {
      id: string;
      phone: string;
      fullName: string;
      email: string | null;
      points: number;
      lifetimePoints: number;
      tier: CustomerTier;
      activeWebSessionId: string | null;
      activeAppSessionId: string | null;
    },
    platform?: string,
  ) {
    const plat: 'WEB' | 'APP' = String(platform || '').toUpperCase() === 'APP' ? 'APP' : 'WEB';
    const sid = randomUUID();

    await this.prisma.customer.update({
      where: { id: customer.id },
      data: plat === 'APP' ? { activeAppSessionId: sid } : { activeWebSessionId: sid },
    });

    const accessToken = await this.jwtService.signAsync({
      sub: customer.id,
      phone: customer.phone,
      fullName: customer.fullName,
      sid,
      platform: plat,
      accountType: 'CUSTOMER',
    });

    this.events.emitAll('session:revoked', {
      accountType: 'CUSTOMER',
      userId: customer.id,
      platform: plat,
      activeSid: sid,
      reason:
        plat === 'WEB'
          ? 'Tài khoản hội viên vừa đăng nhập ở trình duyệt / tab Web khác.'
          : 'Tài khoản hội viên vừa đăng nhập trên thiết bị di động khác.',
    });

    return {
      accessToken,
      sessionId: sid,
      platform: plat,
      customer: {
        id: customer.id,
        phone: customer.phone,
        fullName: customer.fullName,
        email: customer.email,
        points: customer.points,
        lifetimePoints: customer.lifetimePoints,
        tier: customer.tier,
        tierInfo: tierMeta(customer.tier, customer.lifetimePoints),
      },
    };
  }

  async register(params: {
    phone: string;
    password: string;
    fullName: string;
    email?: string;
    platform?: string;
  }) {
    const phone = normalizePhone(params.phone);
    const fullName = params.fullName.trim();
    if (phone.length < 9 || phone.length > 11) {
      throw new BadRequestException('Số điện thoại không hợp lệ (cần 9–11 chữ số).');
    }
    if (fullName.length < 2) {
      throw new BadRequestException('Vui lòng nhập họ tên đầy đủ.');
    }
    if (!params.password || params.password.length < 6) {
      throw new BadRequestException('Mật khẩu cần tối thiểu 6 ký tự.');
    }

    const existing = await this.prisma.customer.findUnique({ where: { phone } });
    if (existing) {
      throw new ConflictException('Số điện thoại này đã đăng ký thành viên FoodBeer.');
    }

    const passwordHash = await bcrypt.hash(params.password, 10);
    const welcomePoints = 10;

    const created = await this.prisma.$transaction(async (tx) => {
      const cust = await tx.customer.create({
        data: {
          phone,
          passwordHash,
          fullName,
          email: params.email?.trim() || null,
          points: welcomePoints,
          lifetimePoints: welcomePoints,
          tier: CustomerTier.MEMBER,
        },
      });
      await tx.pointTransaction.create({
        data: {
          customerId: cust.id,
          type: PointTxType.ADJUST,
          points: welcomePoints,
          note: 'Quà chào mừng thành viên mới FoodBeer',
        },
      });
      return cust;
    });

    return this.issueSession(created, params.platform);
  }

  async login(phoneRaw: string, password: string, platform?: string) {
    const phone = normalizePhone(phoneRaw);
    const customer = await this.prisma.customer.findUnique({ where: { phone } });
    if (!customer || !customer.isActive) {
      throw new UnauthorizedException('Số điện thoại chưa đăng ký hoặc tài khoản đã bị khóa.');
    }
    const ok = await bcrypt.compare(password, customer.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Mật khẩu không chính xác.');
    }
    return this.issueSession(customer, platform);
  }

  async logout(customerId: string, platform?: 'WEB' | 'APP', sid?: string) {
    const plat = platform === 'APP' ? 'APP' : 'WEB';
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) return { ok: true };
    const currentSid =
      plat === 'APP' ? customer.activeAppSessionId : customer.activeWebSessionId;
    if (!sid || currentSid === sid) {
      await this.prisma.customer.update({
        where: { id: customerId },
        data: plat === 'APP' ? { activeAppSessionId: null } : { activeWebSessionId: null },
      });
    }
    return { ok: true };
  }

  async getMe(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        pointTransactions: {
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
        vouchers: {
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
    });
    if (!customer) throw new UnauthorizedException('Không tìm thấy tài khoản thành viên.');

    // Tự cập nhật voucher đã hết hạn nếu còn ACTIVE
    const now = new Date();
    const expiredIds = customer.vouchers
      .filter((v) => v.status === VoucherStatus.ACTIVE && v.expiresAt < now)
      .map((v) => v.id);
    if (expiredIds.length > 0) {
      await this.prisma.customerVoucher.updateMany({
        where: { id: { in: expiredIds } },
        data: { status: VoucherStatus.EXPIRED },
      });
      for (const v of customer.vouchers) {
        if (expiredIds.includes(v.id)) v.status = VoucherStatus.EXPIRED;
      }
    }

    // Lấy lịch sử đặt bàn theo SĐT của khách
    const reservations = await this.prisma.reservation.findMany({
      where: {
        guestPhone: { in: [customer.phone, customer.phone.replace(/^0/, '+84')] },
      },
      include: {
        assignedTable: { select: { name: true, zone: true } },
        items: true,
      },
      orderBy: { reservedAt: 'desc' },
      take: 20,
    });

    return {
      customer: {
        id: customer.id,
        phone: customer.phone,
        fullName: customer.fullName,
        email: customer.email,
        points: customer.points,
        lifetimePoints: customer.lifetimePoints,
        tier: customer.tier,
        tierInfo: tierMeta(customer.tier, customer.lifetimePoints),
        createdAt: customer.createdAt,
      },
      rewardCatalog: REWARD_CATALOG,
      vouchers: customer.vouchers,
      pointTransactions: customer.pointTransactions,
      reservations,
    };
  }

  async updateMe(customerId: string, fullName: string, email?: string) {
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      throw new BadRequestException('Họ tên phải có ít nhất 2 ký tự.');
    }
    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data: {
        fullName: cleanName,
        email: email !== undefined ? email.trim() || null : undefined,
      },
    });
    return {
      id: updated.id,
      phone: updated.phone,
      fullName: updated.fullName,
      email: updated.email,
      points: updated.points,
      lifetimePoints: updated.lifetimePoints,
      tier: updated.tier,
      tierInfo: tierMeta(updated.tier, updated.lifetimePoints),
    };
  }

  async redeemReward(customerId: string, rewardId: string) {
    const reward = REWARD_CATALOG.find((r) => r.id === rewardId);
    if (!reward) {
      throw new NotFoundException('Không tìm thấy gói ưu đãi này.');
    }

    const suffix = randomBytes(2).toString('hex').toUpperCase();
    const shortTag = Math.round(reward.discountAmount / 1000);
    const code = `FB${shortTag}K-${suffix}`;
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 ngày

    const result = await this.prisma.$transaction(async (tx) => {
      const cust = await tx.customer.findUnique({ where: { id: customerId } });
      if (!cust) throw new UnauthorizedException('Không tìm thấy tài khoản.');
      if (cust.points < reward.pointsCost) {
        throw new BadRequestException(
          `Bạn cần thêm ${reward.pointsCost - cust.points} điểm để đổi ưu đãi này.`,
        );
      }

      const updatedCust = await tx.customer.update({
        where: { id: customerId },
        data: { points: { decrement: reward.pointsCost } },
      });

      const voucher = await tx.customerVoucher.create({
        data: {
          customerId,
          code,
          title: reward.title,
          discountAmount: reward.discountAmount,
          minOrderAmount: reward.minOrderAmount,
          pointsCost: reward.pointsCost,
          status: VoucherStatus.ACTIVE,
          expiresAt,
        },
      });

      await tx.pointTransaction.create({
        data: {
          customerId,
          type: PointTxType.REDEEM,
          points: -reward.pointsCost,
          note: `Đổi ${reward.title} (Mã ${code})`,
        },
      });

      return { voucher, remainingPoints: updatedCust.points };
    });

    return {
      message: `Đổi thành công ${reward.title}! Mã của bạn: ${result.voucher.code}`,
      voucher: result.voucher,
      remainingPoints: result.remainingPoints,
    };
  }

  /** Nhân viên / Thu ngân tra cứu nhanh thành viên theo SĐT tại quầy thanh toán */
  async lookupByPhoneForPos(phoneRaw: string) {
    const phone = normalizePhone(phoneRaw);
    if (phone.length < 9) {
      return { found: false, customer: null, activeVouchers: [] };
    }
    const customer = await this.prisma.customer.findUnique({
      where: { phone },
      include: {
        vouchers: {
          where: {
            status: VoucherStatus.ACTIVE,
            expiresAt: { gt: new Date() },
          },
          orderBy: { discountAmount: 'desc' },
        },
      },
    });
    if (!customer || !customer.isActive) {
      return { found: false, customer: null, activeVouchers: [] };
    }
    return {
      found: true,
      customer: {
        id: customer.id,
        phone: customer.phone,
        fullName: customer.fullName,
        points: customer.points,
        lifetimePoints: customer.lifetimePoints,
        tier: customer.tier,
        tierInfo: tierMeta(customer.tier, customer.lifetimePoints),
      },
      activeVouchers: customer.vouchers,
    };
  }

  /** Cộng điểm thưởng sau khi thanh toán hóa đơn thành công */
  async awardPointsForPaidOrder(params: {
    phoneRaw: string;
    orderId: string;
    orderNumber: string;
    paidTotal: number;
  }) {
    const phone = normalizePhone(params.phoneRaw);
    if (phone.length < 9 || params.paidTotal <= 0) return null;

    const customer = await this.prisma.customer.findUnique({ where: { phone } });
    if (!customer || !customer.isActive) return null;

    // Tránh cộng điểm trùng nếu đã ghi nhận cho orderId này
    const alreadyEarned = await this.prisma.pointTransaction.findFirst({
      where: {
        customerId: customer.id,
        orderId: params.orderId,
        type: PointTxType.EARN,
      },
    });
    if (alreadyEarned) return null;

    const meta = tierMeta(customer.tier, customer.lifetimePoints);
    const basePoints = Math.floor(params.paidTotal / 10000);
    const earned = Math.max(1, Math.round(basePoints * meta.multiplier));
    const newLifetime = customer.lifetimePoints + earned;
    const newTier = computeTier(newLifetime);

    const updated = await this.prisma.$transaction(async (tx) => {
      const cust = await tx.customer.update({
        where: { id: customer.id },
        data: {
          points: { increment: earned },
          lifetimePoints: newLifetime,
          tier: newTier,
        },
      });
      await tx.pointTransaction.create({
        data: {
          customerId: customer.id,
          type: PointTxType.EARN,
          points: earned,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          note: `Tích điểm hóa đơn ${params.orderNumber}`,
        },
      });
      return cust;
    });

    return {
      customerId: updated.id,
      customerName: updated.fullName,
      phone: updated.phone,
      pointsEarned: earned,
      newPoints: updated.points,
      tier: updated.tier,
      tierUpgraded: newTier !== customer.tier,
    };
  }
}
