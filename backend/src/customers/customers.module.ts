import { Global, Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerJwtGuard } from './customer-jwt.guard';

@Global()
@Module({
  controllers: [CustomersController],
  providers: [CustomersService, CustomerJwtGuard],
  exports: [CustomersService, CustomerJwtGuard],
})
export class CustomersModule {}
