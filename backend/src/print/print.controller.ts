import { Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrintJobType } from '@prisma/client';
import { PrintService } from './print.service';

@ApiTags('Print (Virtual Thermal Printer 80mm)')
@Controller('print')
export class PrintController {
  constructor(private readonly printService: PrintService) {}

  @Get('jobs')
  listJobs(@Query('limit') limit?: string) {
    return this.printService.listRecent(limit ? Number(limit) : 30);
  }

  @Post('test')
  testPrint() {
    return this.printService.dispatch({
      branchId: 'branch-main',
      type: PrintJobType.KITCHEN_TICKET,
      station: 'KITCHEN',
      title: 'PHIẾU IN THỬ MÁY IN ẢO 80MM',
      payload: {
        tableName: 'Bàn TEST',
        orderNumber: 'TEST-80MM',
        printedAt: new Date().toISOString(),
        items: [
          { name: 'Sườn Nướng Tảng BBQ', qty: 1, note: 'Ít cay', priorityFlag: true },
          { name: 'Khoai Tây Chiên Phô Mai', qty: 2, note: '' },
        ],
      },
    });
  }
}
