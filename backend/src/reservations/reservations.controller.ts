import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ReservationStatus, ReservationType, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { ReservationsService } from './reservations.service';

class ReservationItemInputDto {
  @IsString()
  menuItemId: string;

  @IsInt()
  @Min(1)
  qty: number;

  @IsOptional()
  @IsString()
  note?: string;
}

class CreateReservationDto {
  @IsEnum(ReservationType)
  type: ReservationType;

  @IsString()
  guestName: string;

  @IsString()
  guestPhone: string;

  @IsInt()
  @Min(1)
  @Max(50)
  guestCount: number;

  @IsString()
  zone: string;

  @IsString()
  reservedAt: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReservationItemInputDto)
  items?: ReservationItemInputDto[];
}

class PayDepositDto {
  @IsOptional()
  @IsString()
  providerRef?: string;
}

class CancelReservationDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

class UpdateReservationStatusDto {
  @IsEnum(ReservationStatus)
  status: ReservationStatus;

  @IsOptional()
  @IsString()
  reason?: string;
}

@ApiTags('Reservations (Đặt bàn & Đặt món trước kèm cọc VietQR)')
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  // Public — Khách tạo lịch đặt bàn (STANDARD hoặc PRE_ORDER)
  @Post()
  create(@Body() dto: CreateReservationDto) {
    return this.reservationsService.createReservation(dto);
  }

  // Public — Khách tra cứu đặt bàn theo Mã (RES-...) hoặc SĐT
  @Get('lookup')
  lookup(@Query('query') query: string) {
    return this.reservationsService.lookupReservations(query);
  }

  // Public — Xác nhận / Giả lập chuyển khoản cọc VietQR
  @Post(':code/pay-deposit')
  payDeposit(@Param('code') code: string, @Body() dto: PayDepositDto) {
    return this.reservationsService.confirmDeposit(code, dto?.providerRef);
  }

  // Public — Khách tự hủy đặt bàn (có ràng buộc khóa hủy trong vòng 2 giờ với PRE_ORDER)
  @Post(':code/cancel')
  cancel(@Param('code') code: string, @Body() dto: CancelReservationDto) {
    return this.reservationsService.cancelByGuest(code, dto?.reason);
  }

  // Internal — Quản lý / Nhân viên xem danh sách đặt bàn
  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  listAll() {
    return this.reservationsService.listAll();
  }

  // Internal — Cập nhật trạng thái Check-in / Xác nhận / Hủy
  @Patch(':id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateReservationStatusDto,
    @Req() req: any,
  ) {
    return this.reservationsService.updateStatusByStaff(id, dto.status, req.user, dto.reason);
  }
}
