import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly audit: AuditService,
  ) {}

  async login(username: string, password: string) {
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

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      branchId: user.branchId,
    });

    return {
      accessToken,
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
