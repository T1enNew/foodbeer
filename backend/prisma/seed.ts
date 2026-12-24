import { PrismaClient, Role, TableStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { MENU_SEED_ITEMS } from './menu-seed-data';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding FoodBeer demo data...');

  const branch = await prisma.branch.upsert({
    where: { id: 'branch-main' },
    update: {},
    create: {
      id: 'branch-main',
      tenantId: 'tenant-foodbeer',
      name: 'FoodBeer Garden — Chi nhánh Trung Tâm',
      address: '6A Số 494, P. Tăng Nhơn Phú, Hồ Chí Minh, Việt Nam',
      phone: '0989 022 785',
      undoSeconds: 20,
      highValueThreshold: 200000,
      staffVoidLimit: 50000,
      bankCode: 'MB',
      bankAccount: '0988888888',
      bankAccountName: 'FOODBEER GARDEN',
    },
  });

  const passwordHash = await bcrypt.hash('123456', 10);

  const users = [
    { username: 'admin', fullName: 'Chủ quán (Admin)', role: Role.ADMIN },
    { username: 'manager', fullName: 'Quan Ly Tiến', role: Role.MANAGER },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: {},
      create: {
        branchId: branch.id,
        username: u.username,
        passwordHash,
        fullName: u.fullName,
        role: u.role,
      },
    });
  }

  const tablesData = [
    { code: 'T01', name: 'Bàn 01', zone: 'Sân vườn', capacity: 4, qrToken: 'qr-ban-01-fb26' },
    { code: 'T02', name: 'Bàn 02', zone: 'Sân vườn', capacity: 6, qrToken: 'qr-ban-02-fb26' },
    { code: 'T03', name: 'Bàn 03', zone: 'Sân vườn', capacity: 4, qrToken: 'qr-ban-03-fb26' },
    { code: 'T04', name: 'Bàn 04', zone: 'Phòng lạnh', capacity: 6, qrToken: 'qr-ban-04-fb26' },
    { code: 'T05', name: 'Bàn 05', zone: 'Phòng lạnh', capacity: 8, qrToken: 'qr-ban-05-fb26' },
    { code: 'T06', name: 'Bàn VIP 01', zone: 'Phòng VIP', capacity: 12, qrToken: 'qr-vip-01-fb26' },
  ];

  for (const t of tablesData) {
    await prisma.table.upsert({
      where: { qrToken: t.qrToken },
      update: {},
      create: {
        branchId: branch.id,
        code: t.code,
        name: t.name,
        zone: t.zone,
        capacity: t.capacity,
        qrToken: t.qrToken,
        status: TableStatus.EMPTY,
      },
    });
  }

  for (const m of MENU_SEED_ITEMS) {
    await prisma.menuItem.upsert({
      where: { id: m.id },
      update: {},
      create: {
        ...m,
        branchId: branch.id,
      },
    });
  }

  console.log('Seed completed cleanly! Default accounts: admin / manager (password: 123456). All tables are EMPTY.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
