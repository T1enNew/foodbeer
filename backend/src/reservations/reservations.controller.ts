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

class AssignReservationTableDto {
  @IsOptional()
  @IsString()
  tableId?: string | null;

  @IsOptional()
  @IsString()
  assignedStaffId?: string | null;
}

class CheckInReservationDto {
  @IsOptional()
  @IsString()
  tableId?: string;
}

class ExtendHoldDto {
  @IsInt()
  @Min(5)
  @Max(120)
  minutes: number;
}

class ReleaseTableDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

class MarkNoShowDto {
  @IsOptional()
  @IsString()
  depositDisposition?: 'FORFEITED' | 'PARTIAL_REFUND' | 'REFUNDED';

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

  // Internal — Xếp khách đặt bàn vào bàn cụ thể để giữ chỗ + tùy chọn gán nhân viên phụ trách
  @Patch(':id/assign-table')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  assignTable(
    @Param('id') id: string,
    @Body() dto: AssignReservationTableDto,
    @Req() req: any,
  ) {
    return this.reservationsService.assignTable(
      id,
      dto.tableId ?? null,
      dto.assignedStaffId,
      req.user,
    );
  }

  // Internal — Check-in khách nhận bàn: mở bàn, đổ món đặt trước vào Batch #1, gửi bếp & khấu trừ cọc VietQR
  @Post(':id/check-in')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  checkIn(
    @Param('id') id: string,
    @Body() dto: CheckInReservationDto,
    @Req() req: any,
  ) {
    return this.reservationsService.checkInReservation(id, dto?.tableId, req.user);
  }

  // Internal — Gia hạn giữ bàn (+15p / +30p) khi khách gọi báo đến trễ
  @Patch(':id/extend-hold')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  extendHold(
    @Param('id') id: string,
    @Body() dto: ExtendHoldDto,
    @Req() req: any,
  ) {
    return this.reservationsService.extendHold(id, dto.minutes, req.user);
  }

  // Internal — Nhả bàn vật lý nhưng bảo lưu đơn & tiền cọc (khi khách đến muộn hẳn)
  @Post(':id/release-table')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  releaseTable(
    @Param('id') id: string,
    @Body() dto: ReleaseTableDto,
    @Req() req: any,
  ) {
    return this.reservationsService.releaseTablePreserveDeposit(id, req.user, dto?.reason);
  }

  // Internal — Xác nhận khách không đến (NO_SHOW), nhả bàn & chốt phương án xử lý cọc
  @Post(':id/no-show')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  markNoShow(
    @Param('id') id: string,
    @Body() dto: MarkNoShowDto,
    @Req() req: any,
  ) {
    return this.reservationsService.markNoShow(id, req.user, dto);
  }
}
