import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { PrintModule } from './print/print.module';
import { TablesModule } from './tables/tables.module';
import { MenuModule } from './menu/menu.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { AdminModule } from './admin/admin.module';
import { UploadsModule } from './uploads/uploads.module';
import { ReservationsModule } from './reservations/reservations.module';
import { ZonesModule } from './zones/zones.module';
import { NotificationsModule } from './notifications/notifications.module';
import { CustomersModule } from './customers/customers.module';

@Module({
  imports: [
    PrismaModule,
    RealtimeModule,
    AuditModule,
    AuthModule,
    PrintModule,
    TablesModule,
    MenuModule,
    OrdersModule,
    PaymentsModule,
    AdminModule,
    UploadsModule,
    ReservationsModule,
    ZonesModule,
    NotificationsModule,
    CustomersModule,
  ],
})
export class AppModule {}
