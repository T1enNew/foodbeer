import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventsGateway } from '../realtime/events.gateway';
import { CustomersService, normalizePhone } from '../customers/customers.service';

export type SessionPlatform = 'WEB' | 'APP';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly audit: AuditService,
    private readonly events: EventsGateway,
    private readonly customersService: CustomersService,
  ) {}

  /** Đăng nhập hợp nhất 1 cửa cho cả Khách hàng thành viên (SĐT) lẫn Nhân sự nội bộ (username) */
  async unifiedLogin(identifierRaw: string, password: string, platform?: string) {
    const identifier = String(identifierRaw || '').trim();
    if (!identifier || !password) {
      throw new UnauthorizedException('Vui lòng nhập tài khoản / SĐT và mật khẩu');
    }

    // 1. Ưu tiên khớp tài khoản nội bộ theo username
    const staffUser = await this.prisma.user.findUnique({ where: { username: identifier } });
    if (staffUser) {
      const res = await this.login(identifier, password, platform);
      return { accountType: 'STAFF' as const, ...res };
    }

    // 2. Khớp tài khoản khách hàng thành viên theo số điện thoại
    const phone = normalizePhone(identifier);
    if (phone.length >= 9) {
      const customer = await this.prisma.customer.findUnique({ where: { phone } });
      if (customer) {
        const res = await this.customersService.login(phone, password, platform);
        return { accountType: 'CUSTOMER' as const, ...res };
      }
    }

    throw new UnauthorizedException('Sai số điện thoại / tài khoản hoặc mật khẩu');
  }

  async login(username: string, password: string, platform?: string) {
    const plat: SessionPlatform =
      String(platform || '').toUpperCase() === 'APP' ? 'APP' : 'WEB';

    const user = await this.prisma.user.findUnique({
      where: { username },
      include: { branch: true },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Sai tài khoản hoặc tài khoản đã bị khóa');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Mật khẩu không đúng');
    }

    const sid = randomUUID();
    const hadPreviousSession =
      plat === 'APP' ? Boolean(user.activeAppSessionId) : Boolean(user.activeWebSessionId);

    await this.prisma.user.update({
      where: { id: user.id },
      data: plat === 'APP' ? { activeAppSessionId: sid } : { activeWebSessionId: sid },
    });

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      branchId: user.branchId,
      sid,
      platform: plat,
      accountType: 'STAFF',
    });

    // Đá tức thì phiên cũ cùng nền tảng (WEB chỉ giữ 1 phiên, APP chỉ giữ 1 phiên)
    this.events.emitAll('session:revoked', {
      accountType: 'STAFF',
      userId: user.id,
      platform: plat,
      activeSid: sid,
      reason:
        plat === 'WEB'
          ? 'Tài khoản đã được đăng nhập trên trình duyệt / tab Web khác.'
          : 'Tài khoản đã được đăng nhập trên thiết bị di động khác.',
    });

    return {
      accessToken,
      sessionId: sid,
      platform: plat,
      replacedPreviousSession: hadPreviousSession,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        branchId: user.branchId,
        branchName: user.branch.name,
      },
    };
  }

  async logout(userId: string, platform?: SessionPlatform, sid?: string) {
    const plat: SessionPlatform = platform === 'APP' ? 'APP' : 'WEB';
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return { ok: true };

    const currentSid = plat === 'APP' ? user.activeAppSessionId : user.activeWebSessionId;
    if (!sid || currentSid === sid) {
      await this.prisma.user.update({
        where: { id: userId },
        data: plat === 'APP' ? { activeAppSessionId: null } : { activeWebSessionId: null },
      });
    }
    return { ok: true };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        branch: {
          select: { id: true, name: true, address: true, phone: true },
        },
        schedules: {
          orderBy: [{ workDate: 'desc' }, { startTime: 'asc' }],
          take: 10,
        },
      },
    });
    if (!user) throw new UnauthorizedException('Không tìm thấy tài khoản');

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      branch: user.branch,
      schedules: user.schedules,
    };
  }

  async updateProfile(userId: string, fullName: string) {
    const cleanName = fullName.trim();
    if (!cleanName) throw new BadRequestException('Họ tên không được để trống');

    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new UnauthorizedException('Không tìm thấy tài khoản');

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { fullName: cleanName },
      select: { id: true, username: true, fullName: true, role: true, branchId: true },
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: userId,
      actorRole: existing.role,
      action: 'UPDATE_OWN_PROFILE',
      entityType: 'User',
      entityId: userId,
      beforeJson: { fullName: existing.fullName },
      afterJson: { fullName: updated.fullName },
    });

    return updated;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (!newPassword || newPassword.length < 6) {
      throw new BadRequestException('Mật khẩu mới phải có ít nhất 6 ký tự');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Không tìm thấy tài khoản');

    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      throw new BadRequestException('Mật khẩu hiện tại không chính xác');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    await this.audit.log({
      branchId: user.branchId,
      actorId: userId,
      actorRole: user.role,
      action: 'CHANGE_OWN_PASSWORD',
      entityType: 'User',
      entityId: userId,
    });

    return { changed: true, message: 'Đổi mật khẩu thành công!' };
  }
}
