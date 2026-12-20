import { Global, Module } from '@nestjs/common';
import { PrintController } from './print.controller';
import { PrintService } from './print.service';

@Global()
@Module({
  controllers: [PrintController],
  providers: [PrintService],
  exports: [PrintService],
})
export class PrintModule {}
