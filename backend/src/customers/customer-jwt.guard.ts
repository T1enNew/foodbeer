import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';

export interface CustomerJwtPayload {
  sub: string;
  phone: string;
  fullName: string;
  sid?: string;
  platform?: 'WEB' | 'APP';
  accountType?: 'CUSTOMER' | 'STAFF';
}

@Injectable()
export class CustomerJwtGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Vui lòng đăng nhập tài khoản thành viên');
    }

    const token = authHeader.slice(7);
    let payload: CustomerJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<CustomerJwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập thành viên đã hết hạn');
    }

    if (payload.accountType !== 'CUSTOMER') {
      throw new UnauthorizedException('Token không hợp lệ cho tài khoản thành viên');
    }

    const customer = await this.prisma.customer.findUnique({ where: { id: payload.sub } });
    if (!customer || !customer.isActive) {
      throw new UnauthorizedException('Tài khoản thành viên không tồn tại hoặc đã bị khóa');
    }

    const platform = payload.platform === 'APP' ? 'APP' : 'WEB';
    const activeSid =
      platform === 'APP' ? customer.activeAppSessionId : customer.activeWebSessionId;
    if (activeSid && payload.sid !== activeSid) {
      throw new UnauthorizedException({
        code: 'SESSION_REPLACED',
        message:
          platform === 'WEB'
            ? 'Phiên hội viên đã kết thúc vì tài khoản vừa đăng nhập ở trình duyệt/tab Web khác.'
            : 'Phiên hội viên đã kết thúc vì tài khoản vừa đăng nhập ở thiết bị di động khác.',
      });
    }

    req.customer = {
      sub: customer.id,
      phone: customer.phone,
      fullName: customer.fullName,
      sid: payload.sid,
      platform,
    };

    return true;
  }
}
