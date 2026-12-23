import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role, ScheduleStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { AdminService } from './admin.service';

class UpdateConfigDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  undoSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  highValueThreshold?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  staffVoidLimit?: number;

  @IsOptional()
  @IsString()
  bankCode?: string;

  @IsOptional()
  @IsString()
  bankAccount?: string;

  @IsOptional()
  @IsString()
  bankAccountName?: string;
}

class CreateUserDto {
  @IsString()
  username: string;

  @IsString()
  password: string;

  @IsString()
  fullName: string;

  @IsEnum(Role)
  role: Role;
}

class UpdateUserDto {
  @IsOptional()
  @IsString()
  username?: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}

class CreateScheduleDto {
  @IsString()
  userId: string;

  @IsString()
  workDate: string;

  @IsString()
  shiftName: string;

  @IsString()
  startTime: string;

  @IsString()
  endTime: string;

  @IsOptional()
  @IsString()
  note?: string;
}

class CreateBulkScheduleDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  userIds: string[];

  @IsString()
  workDate: string;

  @IsString()
  shiftName: string;

  @IsString()
  startTime: string;

  @IsString()
  endTime: string;

  @IsOptional()
  @IsString()
  note?: string;
}

class ImportScheduleRowDto {
  @IsString()
  username: string;

  @IsString()
  workDate: string;

  @IsString()
  shiftName: string;

  @IsString()
  startTime: string;

  @IsString()
  endTime: string;

  @IsOptional()
  @IsString()
  note?: string;
}

class ImportSchedulesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ImportScheduleRowDto)
  rows: ImportScheduleRowDto[];
}

class UpdateScheduleDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  workDate?: string;

  @IsOptional()
  @IsString()
  shiftName?: string;

  @IsOptional()
  @IsString()
  startTime?: string;

  @IsOptional()
  @IsString()
  endTime?: string;

  @IsOptional()
  @IsEnum(ScheduleStatus)
  status?: ScheduleStatus;

  @IsOptional()
  @IsInt()
  @Min(0)
  bonus?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  penalty?: number;

  @IsOptional()
  @IsString()
  note?: string;
}

class OpenShiftDto {
  @IsInt()
  @Min(0)
  openedCash: number;
}

class CloseShiftDto {
  @IsInt()
  @Min(0)
  countedCash: number;
}

@ApiTags('Admin, Manager Operations, HR & Audit Log')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  @Roles(Role.ADMIN, Role.MANAGER)
  getDashboard(@Req() req: any) {
    return this.adminService.getDashboard(req.user.role);
  }

  @Get('daily-report')
  @Roles(Role.ADMIN, Role.MANAGER)
  getDailyReport(
    @Req() req: any,
    @Query('range') range?: string,
    @Query('date') date?: string,
  ) {
    return this.adminService.getDailyReport(req.user.role, range, date);
  }

  @Get('orders')
  @Roles(Role.ADMIN, Role.MANAGER)
  listOrders(@Query('limit') limit?: string) {
    return this.adminService.listOrders(limit ? Number(limit) : 30);
  }

  @Get('users')
  @Roles(Role.ADMIN, Role.MANAGER)
  listUsers() {
    return this.adminService.listUsers();
  }

  @Post('users')
  @Roles(Role.ADMIN, Role.MANAGER)
  createUser(@Body() dto: CreateUserDto, @Req() req: any) {
    return this.adminService.createUser(dto, req.user);
  }

  @Patch('users/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  updateUser(@Param('id') id: string, @Body() dto: UpdateUserDto, @Req() req: any) {
    return this.adminService.updateUser(id, dto, req.user);
  }

  @Patch('users/:id/toggle')
  @Roles(Role.ADMIN, Role.MANAGER)
  toggleUser(@Param('id') id: string, @Req() req: any) {
    return this.adminService.toggleUserActive(id, req.user);
  }

  @Delete('users/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  deleteUser(@Param('id') id: string, @Req() req: any) {
    return this.adminService.deleteUser(id, req.user);
  }

  @Get('schedules')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.KDS)
  listSchedules(@Query('workDate') workDate?: string) {
    return this.adminService.listSchedules(workDate);
  }

  @Patch('schedules/:id/self-status')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.KDS)
  selfUpdateScheduleStatus(
    @Param('id') id: string,
    @Body() body: { status: ScheduleStatus },
    @Req() req: any,
  ) {
    return this.adminService.selfUpdateScheduleStatus(id, body.status, req.user);
  }

  @Post('schedules')
  @Roles(Role.ADMIN, Role.MANAGER)
  createSchedule(@Body() dto: CreateScheduleDto, @Req() req: any) {
    return this.adminService.createSchedule(dto, req.user);
  }

  @Post('schedules/bulk')
  @Roles(Role.ADMIN, Role.MANAGER)
  createBulkSchedules(@Body() dto: CreateBulkScheduleDto, @Req() req: any) {
    return this.adminService.createBulkSchedules(dto, req.user);
  }

  @Post('schedules/import')
  @Roles(Role.ADMIN, Role.MANAGER)
  importSchedules(@Body() dto: ImportSchedulesDto, @Req() req: any) {
    return this.adminService.importSchedules(dto.rows, req.user);
  }

  @Patch('schedules/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  updateSchedule(@Param('id') id: string, @Body() dto: UpdateScheduleDto, @Req() req: any) {
    return this.adminService.updateSchedule(id, dto, req.user);
  }

  @Delete('schedules/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  deleteSchedule(@Param('id') id: string, @Req() req: any) {
    return this.adminService.deleteSchedule(id, req.user);
  }

  @Patch('config')
  @Roles(Role.ADMIN, Role.MANAGER)
  updateConfig(@Body() dto: UpdateConfigDto, @Req() req: any) {
    return this.adminService.updateBranchConfig(dto, req.user);
  }

  @Get('audit-logs')
  @Roles(Role.ADMIN, Role.MANAGER)
  listAuditLogs(@Query('limit') limit?: string) {
    return this.adminService.listAuditLogs(limit ? Number(limit) : 50);
  }

  @Post('shifts/open')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  openShift(@Body() dto: OpenShiftDto, @Req() req: any) {
    return this.adminService.openOrGetShift(dto.openedCash, req.user);
  }

  @Post('shifts/:id/close')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  closeShift(@Param('id') id: string, @Body() dto: CloseShiftDto, @Req() req: any) {
    return this.adminService.closeShift(id, dto.countedCash, req.user);
  }
}
