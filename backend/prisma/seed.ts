import { PrismaClient, Role, Station, TableStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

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
      address: '128 Nguyễn Huệ, Quận 1, TP.HCM',
      phone: '0909 888 666',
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
    { username: 'manager', fullName: 'Quản lý ca (Manager)', role: Role.MANAGER },
    { username: 'staff1', fullName: 'Nguyễn Minh Anh (Phục vụ)', role: Role.STAFF },
    { username: 'staff2', fullName: 'Trần Hoàng Nam (Phục vụ)', role: Role.STAFF },
    { username: 'cashier1', fullName: 'Lê Thu Hà (Thu ngân)', role: Role.STAFF },
    { username: 'kitchen', fullName: 'Bếp & Quầy Bar (KDS)', role: Role.KDS },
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

  const menuData = [
    // Quầy Bar / Bia & Đồ uống (Dưới ngưỡng -> thẳng quầy Bar)
    {
      id: 'menu-bia-tiger',
      category: 'Bia & Đồ uống',
      name: 'Bia Tiger Crystal (Lon)',
      description: 'Ướp lạnh 2°C, phục vụ kèm ly đá',
      imageUrl: 'https://images.unsplash.com/photo-1535958636474-b021ee887b13?w=400&q=80',
      unit: 'Lon',
      price: 25000,
      costCogs: 14500,
      station: Station.BAR,
      requireConfirm: false,
    },
    {
      id: 'menu-bia-heineken',
      category: 'Bia & Đồ uống',
      name: 'Bia Heineken Silver (Chai)',
      description: 'Chai 330ml ướp lạnh sâu',
      imageUrl: 'https://images.unsplash.com/photo-1618885472179-5e474019f2a9?w=400&q=80',
      unit: 'Chai',
      price: 32000,
      costCogs: 19000,
      station: Station.BAR,
      requireConfirm: false,
    },
    {
      id: 'menu-thap-bia',
      category: 'Bia & Đồ uống',
      name: 'Tháp Bia Tươi Craft 3 Lít',
      description: 'Bia tươi mát lạnh cho nhóm 4–6 người (Món giá cao — lọc ngầm)',
      imageUrl: 'https://images.unsplash.com/photo-1575037614876-c38a4d44f5b8?w=400&q=80',
      unit: 'Tháp',
      price: 285000,
      costCogs: 130000,
      station: Station.BAR,
      requireConfirm: true,
    },
    {
      id: 'menu-coca',
      category: 'Bia & Đồ uống',
      name: 'Coca-Cola Lon 330ml',
      description: 'Phục vụ kèm đá & chanh tươi',
      imageUrl: 'https://images.unsplash.com/photo-1554866585-cd94860890b7?w=400&q=80',
      unit: 'Lon',
      price: 20000,
      costCogs: 8500,
      station: Station.BAR,
      requireConfirm: false,
    },
    // Mồi nhẹ / Khai vị (Bếp nóng, dưới ngưỡng)
    {
      id: 'menu-khoai-tay',
      category: 'Mồi nhẹ & Khai vị',
      name: 'Khoai Tây Chiên Lắc Phô Mai',
      description: 'Giòn rụm, lắc bột phô mai béo thơm',
      imageUrl: 'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=400&q=80',
      unit: 'Đĩa',
      price: 55000,
      costCogs: 18000,
      station: Station.KITCHEN,
      requireConfirm: false,
    },
    {
      id: 'menu-dau-hu',
      category: 'Mồi nhẹ & Khai vị',
      name: 'Đậu Hũ Chiên Sả Ớt',
      description: 'Giòn ngoài mềm trong, chấm mắm tôm hoặc nước tương',
      imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&q=80',
      unit: 'Đĩa',
      price: 49000,
      costCogs: 15000,
      station: Station.KITCHEN,
      requireConfirm: false,
    },
    // Món chính / Nướng (Bếp nóng)
    {
      id: 'menu-bo-luc-lac',
      category: 'Món Nướng & Xào',
      name: 'Bò Úc Lúc Lắc Khoai Tây',
      description: 'Thăn bò Úc xào lửa lớn kèm sốt tiêu đen',
      imageUrl: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=400&q=80',
      unit: 'Đĩa',
      price: 165000,
      costCogs: 78000,
      station: Station.KITCHEN,
      requireConfirm: false,
    },
    {
      id: 'menu-suon-nuong',
      category: 'Món Nướng & Xào',
      name: 'Sườn Nướng Tảng BBQ (Size L)',
      description: 'Nướng than hoa sốt mật ong tiêu xanh (≥ 200k — lọc ngầm)',
      imageUrl: 'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?w=400&q=80',
      unit: 'Tảng',
      price: 245000,
      costCogs: 115000,
      station: Station.KITCHEN,
      requireConfirm: true,
    },
    // Lẩu & Hải sản (Giá cao — Lọc ngầm NV xác nhận 1 chạm)
    {
      id: 'menu-lau-hai-san',
      category: 'Lẩu & Hải Sản',
      name: 'Lẩu Hải Sản Thái Chua Cay Đặc Biệt',
      description: 'Tôm sú, mực ống, nghêu, cá bớp + rau bún (Lọc ngầm NV xác nhận)',
      imageUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=400&q=80',
      unit: 'Nồi',
      price: 390000,
      costCogs: 185000,
      station: Station.KITCHEN,
      requireConfirm: true,
    },
    {
      id: 'menu-ca-chim-nuong',
      category: 'Lẩu & Hải Sản',
      name: 'Cá Chim Trắng Nướng Muối Ớt Nguyên Con',
      description: 'Cá tươi ~1kg nướng muối ớt kèm bánh tráng rau sống',
      imageUrl: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=400&q=80',
      unit: 'Con',
      price: 320000,
      costCogs: 160000,
      station: Station.KITCHEN,
      requireConfirm: true,
    },
  ];

  for (const m of menuData) {
    await prisma.menuItem.upsert({
      where: { id: m.id },
      update: {},
      create: {
        ...m,
        branchId: branch.id,
      },
    });
  }

  // Mở sẵn Bàn 01 để bạn có thể quét/mở link QR đặt món test ngay lập tức
  const ban01 = await prisma.table.findUnique({ where: { qrToken: 'qr-ban-01-fb26' } });
  const staff1 = await prisma.user.findUnique({ where: { username: 'staff1' } });
  if (ban01 && ban01.status === TableStatus.EMPTY) {
    await prisma.table.update({
      where: { id: ban01.id },
      data: { status: TableStatus.OCCUPIED },
    });
    const session = await prisma.tableSession.create({
      data: {
        tableId: ban01.id,
        openedById: staff1?.id,
        guestCount: 4,
        isActive: true,
      },
    });
    await prisma.order.create({
      data: {
        sessionId: session.id,
        orderNumber: 'FB-2026-0001',
      },
    });
  }

  // Seed lịch làm việc mẫu cho nhân viên để Manager test ngay
  const scheduleCount = await prisma.staffSchedule.count();
  if (scheduleCount === 0) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const allStaff = await prisma.user.findMany({
      where: { role: { in: [Role.STAFF, Role.KDS] } },
    });
    const byUser = new Map(allStaff.map((u) => [u.username, u.id]));
    const sampleSchedules = [
      {
        userId: byUser.get('staff1'),
        workDate: todayStr,
        shiftName: 'Ca Chiều',
        startTime: '14:00',
        endTime: '22:00',
        note: 'Phụ trách khu Sân vườn',
      },
      {
        userId: byUser.get('staff2'),
        workDate: todayStr,
        shiftName: 'Ca Tối',
        startTime: '17:00',
        endTime: '23:30',
        note: 'Phụ trách Phòng lạnh & VIP',
      },
      {
        userId: byUser.get('cashier1'),
        workDate: todayStr,
        shiftName: 'Ca Chiều',
        startTime: '15:00',
        endTime: '23:00',
        note: 'Quầy thu ngân chính',
      },
      {
        userId: byUser.get('kitchen'),
        workDate: todayStr,
        shiftName: 'Ca Tối',
        startTime: '16:00',
        endTime: '23:30',
        note: 'Bếp nóng & Quầy Bar',
      },
      {
        userId: byUser.get('staff1'),
        workDate: tomorrow,
        shiftName: 'Ca Sáng',
        startTime: '09:30',
        endTime: '17:30',
        note: 'Mở quán & chuẩn bị bàn',
      },
    ].filter((s) => Boolean(s.userId));

    for (const s of sampleSchedules) {
      await prisma.staffSchedule.create({
        data: {
          branchId: branch.id,
          userId: s.userId!,
          workDate: s.workDate,
          shiftName: s.shiftName,
          startTime: s.startTime,
          endTime: s.endTime,
          note: s.note,
        },
      });
    }
  }

  console.log('Seed completed successfully! Default login: admin / manager / staff1 / kitchen (password: 123456)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
