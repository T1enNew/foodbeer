import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaymentMethod, Role } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { PaymentsService } from './payments.service';

class PayOrderDto {
  @IsString()
  orderId: string;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsInt()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  voucherCode?: string;
}

class MockVietQrWebhookDto {
  @IsString()
  orderNumber: string;

  @IsInt()
  @Min(1)
  amount: number;

  @IsString()
  transactionId: string;
}

@ApiTags('Payments & VietQR Webhook')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('pay')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  payOrder(@Body() dto: PayOrderDto, @Req() req: any) {
    return this.paymentsService.recordPayment({
      orderId: dto.orderId,
      method: dto.method,
      amount: dto.amount,
      idempotencyKey: dto.idempotencyKey || `pos-${dto.orderId}-${Date.now()}`,
      customerPhone: dto.customerPhone,
      voucherCode: dto.voucherCode,
      actorId: req.user.sub,
      actorRole: req.user.role,
    });
  }

  // Mô phỏng ngân hàng bắn Webhook VietQR về server (Idempotent)
  @Post('webhook/vietqr')
  mockVietQrWebhook(@Body() dto: MockVietQrWebhookDto) {
    return this.paymentsService.handleVietQrWebhook(dto);
  }
}
