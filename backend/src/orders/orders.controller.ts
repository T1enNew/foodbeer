import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdjustmentAction, OrderItemStatus, Role, Station } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { OrdersService } from './orders.service';

class OrderItemDto {
  @IsString()
  menuItemId: string;

  @IsInt()
  @Min(1)
  qty: number;

  @IsOptional()
  @IsString()
  note?: string;
}

class CustomerQrOrderDto {
  @IsString()
  qrToken: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}

class StaffOrderDto {
  @IsString()
  tableId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}

class UpdateItemStatusDto {
  @IsEnum(OrderItemStatus)
  status: OrderItemStatus;
}

class BulkUpdateItemStatusDto {
  @IsArray()
  @IsString({ each: true })
  itemIds: string[];

  @IsEnum(OrderItemStatus)
  status: OrderItemStatus;
}

class AdjustItemDto {
  @IsEnum(AdjustmentAction)
  action: AdjustmentAction;

  @IsString()
  reasonCode: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsString()
  replacementMenuItemId?: string;
}

class ReviewAdjustmentDto {
  @IsBoolean()
  approve: boolean;

  @IsOptional()
  @IsString()
  approvalNote?: string;
}

@ApiTags('Orders, Undo Buffer & KDS')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // Public — Khách quét QR đặt món (0 PIN)
  @Post('qr')
  placeCustomerQrOrder(@Body() dto: CustomerQrOrderDto) {
    return this.ordersService.placeCustomerQrOrder(dto.qrToken, dto.items);
  }

  // Public — Khách bấm Hủy trong 15-30s
  @Post('batches/:id/cancel')
  cancelPendingBatch(@Param('id') id: string) {
    return this.ordersService.cancelPendingBatch(id);
  }

  // Public — Khách bấm Gửi ngay
  @Post('batches/:id/send-now')
  sendBatchNow(@Param('id') id: string) {
    return this.ordersService.sendBatchNow(id);
  }

  // Nhân viên order hộ (thẳng bếp)
  @Post('staff')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  placeStaffOrder(@Body() dto: StaffOrderDto, @Req() req: any) {
    return this.ordersService.placeStaffOrder(dto.tableId, dto.items, req.user);
  }

  // STF-03: Nhân viên xác nhận 1 chạm món giá cao
  @Post('items/:id/confirm')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  confirmHighValueItem(@Param('id') id: string, @Req() req: any) {
    return this.ordersService.confirmHighValueItem(id, req.user);
  }

  // STF-13: Màn hình KDS Bếp/Bar
  @Get('kds')
  listKds(@Query('station') station?: Station) {
    return this.ordersService.listKdsItems(station);
  }

  // Lịch sử các món Bếp/Bar đã hoàn thành / hủy theo ngày
  @Get('kds/history')
  listKdsHistory(@Query('date') date?: string, @Query('station') station?: Station) {
    return this.ordersService.listKdsHistory(date, station);
  }

  // Cập nhật nhanh nhiều món cùng lúc theo phiếu bàn/đợt
  @Patch('kds/bulk-status')
  bulkUpdateItemStatus(@Body() dto: BulkUpdateItemStatusDto) {
    return this.ordersService.bulkUpdateItemStatus(dto.itemIds, dto.status);
  }

  @Patch('items/:id/status')
  updateItemStatus(@Param('id') id: string, @Body() dto: UpdateItemStatusDto) {
    return this.ordersService.updateItemStatus(id, dto.status);
  }

  // STF-06: Xử lý sai/đổi món
  @Post('items/:id/adjust')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  requestAdjustment(@Param('id') id: string, @Body() dto: AdjustItemDto, @Req() req: any) {
    return this.ordersService.requestItemAdjustment(id, dto, req.user);
  }

  // MGR-09: Quản lý/Admin duyệt ngoại lệ từ xa
  @Post('adjustments/:id/review')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  reviewAdjustment(@Param('id') id: string, @Body() dto: ReviewAdjustmentDto, @Req() req: any) {
    return this.ordersService.reviewAdjustment(id, dto.approve, dto.approvalNote, req.user);
  }

  // STF-07: Xuất phiếu tạm tính & Khóa chống gian lận
  @Post(':id/pre-bill')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  printPreBill(@Param('id') id: string, @Req() req: any) {
    return this.ordersService.printPreBill(id, req.user);
  }
}
