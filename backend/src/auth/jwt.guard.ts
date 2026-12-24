import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ROLES_KEY } from './roles.decorator';

export interface JwtUserPayload {
  sub: string;
  username: string;
  fullName: string;
  role: Role;
  branchId: string;
  sid?: string;
  platform?: 'WEB' | 'APP';
  accountType?: 'STAFF' | 'CUSTOMER';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Thiếu token xác thực');
    }

    const token = authHeader.slice(7);
    let payload: JwtUserPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtUserPayload>(token);
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }

    if (payload.accountType === 'CUSTOMER') {
      throw new ForbiddenException('Tài khoản khách hàng không có quyền truy cập nội bộ');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Tài khoản đã bị khóa');
    }

    const platform = payload.platform === 'APP' ? 'APP' : 'WEB';
    const activeSid = platform === 'APP' ? user.activeAppSessionId : user.activeWebSessionId;
    if (activeSid && payload.sid !== activeSid) {
      throw new UnauthorizedException({
        code: 'SESSION_REPLACED',
        message:
          platform === 'WEB'
            ? 'Phiên đăng nhập đã kết thúc do tài khoản đăng nhập ở trình duyệt/tab Web khác.'
            : 'Phiên đăng nhập đã kết thúc do tài khoản đăng nhập ở thiết bị di động khác.',
      });
    }

    req.user = {
      sub: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      branchId: user.branchId,
      sid: payload.sid,
      platform,
    };

    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }

    return true;
  }
}
