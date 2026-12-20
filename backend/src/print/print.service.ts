import { Injectable } from '@nestjs/common';
import { PrintJobType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

export interface CreatePrintJobInput {
  branchId: string;
  orderId?: string;
  type: PrintJobType;
  station: string;
  title: string;
  payload: Record<string, unknown>;
}

@Injectable()
export class PrintService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  // Adapter trừu tượng: ở môi trường chưa có máy in nhiệt sẽ phát sang Virtual Thermal Printer 80mm & KDS
  async dispatch(input: CreatePrintJobInput) {
    const job = await this.prisma.printJob.create({
      data: {
        branchId: input.branchId,
        orderId: input.orderId,
        type: input.type,
        station: input.station,
        title: input.title,
        payloadJson: input.payload as Prisma.InputJsonValue,
        status: process.env.PRINTER_MODE === 'LAN_ESCPOS' ? 'QUEUED_LAN' : 'PRINTED_VIRTUAL',
      },
    });

    this.events.emitAll('print:new', job);
    return job;
  }

  async listRecent(limit = 30) {
    return this.prisma.printJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
