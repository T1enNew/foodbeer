import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { CustomerJwtGuard } from './customer-jwt.guard';
import { CustomersService } from './customers.service';

class CustomerRegisterDto {
  @IsString()
  phone: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsString()
  @MinLength(2)
  fullName: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsIn(['WEB', 'APP'])
  platform?: 'WEB' | 'APP';
}

class CustomerLoginDto {
  @IsString()
  phone: string;

  @IsString()
  password: string;

  @IsOptional()
  @IsIn(['WEB', 'APP'])
  platform?: 'WEB' | 'APP';
}

class UpdateCustomerDto {
  @IsString()
  @MinLength(2)
  fullName: string;

  @IsOptional()
  @IsString()
  email?: string;
}

class RedeemRewardDto {
  @IsString()
  rewardId: string;
}

@ApiTags('Customer Membership & Loyalty')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post('register')
  register(@Body() dto: CustomerRegisterDto) {
    return this.customersService.register(dto);
  }

  @Post('login')
  login(@Body() dto: CustomerLoginDto) {
    return this.customersService.login(dto.phone, dto.password, dto.platform);
  }

  @Post('logout')
  @ApiBearerAuth()
  @UseGuards(CustomerJwtGuard)
  logout(@Req() req: any) {
    return this.customersService.logout(req.customer.sub, req.customer.platform, req.customer.sid);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(CustomerJwtGuard)
  me(@Req() req: any) {
    return this.customersService.getMe(req.customer.sub);
  }

  @Patch('me')
  @ApiBearerAuth()
  @UseGuards(CustomerJwtGuard)
  updateMe(@Body() dto: UpdateCustomerDto, @Req() req: any) {
    return this.customersService.updateMe(req.customer.sub, dto.fullName, dto.email);
  }

  @Post('redeem')
  @ApiBearerAuth()
  @UseGuards(CustomerJwtGuard)
  redeem(@Body() dto: RedeemRewardDto, @Req() req: any) {
    return this.customersService.redeemReward(req.customer.sub, dto.rewardId);
  }

  @Get('lookup-phone')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  lookupPhone(@Query('phone') phone: string) {
    return this.customersService.lookupByPhoneForPos(phone || '');
  }
}
