import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { QuickRequestStatus, Role } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { TablesService } from './tables.service';

class OpenTableDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  guestCount?: number;
}

class MoveTableDto {
  @IsString()
  toTableId: string;
}

class QuickRequestDto {
  @IsString()
  type: string;

  @IsOptional()
  @IsString()
  note?: string;
}

class UpdateQuickRequestDto {
  @IsEnum(QuickRequestStatus)
  status: QuickRequestStatus;
}

class CreateTableDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsString()
  name: string;

  @IsString()
  zone: string;

  @IsInt()
  @Min(1)
  capacity: number;
}

class UpdateTableDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  zone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;
}

@ApiTags('Tables & Sessions')
@Controller('tables')
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  listTables() {
    return this.tablesService.listTables();
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  createTable(@Body() dto: CreateTableDto, @Req() req: any) {
    return this.tablesService.createTable(dto, req.user);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  updateTable(@Param('id') id: string, @Body() dto: UpdateTableDto, @Req() req: any) {
    return this.tablesService.updateTable(id, dto, req.user);
  }

  @Patch(':id/toggle-disable')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  toggleDisableTable(@Param('id') id: string, @Req() req: any) {
    return this.tablesService.toggleDisableTable(id, req.user);
  }

  @Post(':id/regenerate-qr')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  regenerateQr(@Param('id') id: string, @Req() req: any) {
    return this.tablesService.regenerateQrToken(id, req.user);
  }

  @Post(':id/print-qr')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  printQr(@Param('id') id: string, @Body() body: { originUrl?: string }, @Req() req: any) {
    return this.tablesService.dispatchQrPrintTicket(id, req.user, body?.originUrl);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  deleteTable(@Param('id') id: string, @Req() req: any) {
    return this.tablesService.deleteTable(id, req.user);
  }

  @Get('public/:qrToken')
  getPublicByQr(@Param('qrToken') qrToken: string) {
    return this.tablesService.getPublicByQrToken(qrToken);
  }

  @Post('public/:qrToken/quick-request')
  createQuickRequest(@Param('qrToken') qrToken: string, @Body() dto: QuickRequestDto) {
    return this.tablesService.createQuickRequest(qrToken, dto.type, dto.note);
  }

  @Get('quick-requests')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  listQuickRequests() {
    return this.tablesService.listQuickRequests();
  }

  @Patch('quick-requests/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  updateQuickRequest(@Param('id') id: string, @Body() dto: UpdateQuickRequestDto, @Req() req: any) {
    return this.tablesService.updateQuickRequest(id, dto.status, req.user.fullName);
  }

  @Post(':id/open')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  openTable(@Param('id') id: string, @Body() dto: OpenTableDto, @Req() req: any) {
    return this.tablesService.openTable(id, dto.guestCount ?? 0, req.user);
  }

  @Post(':id/close')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  closeTable(@Param('id') id: string, @Req() req: any) {
    return this.tablesService.closeTable(id, req.user);
  }

  @Post(':id/move')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  moveTable(@Param('id') id: string, @Body() dto: MoveTableDto, @Req() req: any) {
    return this.tablesService.moveTable(id, dto.toTableId, req.user);
  }
}
