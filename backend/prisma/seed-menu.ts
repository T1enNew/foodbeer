import { PrismaClient } from '@prisma/client';
import { MENU_SEED_ITEMS } from './menu-seed-data';

const prisma = new PrismaClient();

async function main() {
  const force = process.argv.includes('--force');
  const branch =
    (await prisma.branch.findUnique({ where: { id: 'branch-main' } })) ||
    (await prisma.branch.findFirst());

  if (!branch) {
    console.log('No branch found yet — skipping menu expansion.');
    return;
  }

  const existingCount = await prisma.menuItem.count({
    where: { branchId: branch.id },
  });

  if (!force && existingCount >= 15) {
    console.log(`Menu already expanded (${existingCount} items) — skipping auto-seed.`);
    return;
  }

  let added = 0;
  for (const m of MENU_SEED_ITEMS) {
    const exists = await prisma.menuItem.findUnique({ where: { id: m.id } });
    if (!exists) {
      await prisma.menuItem.create({
        data: {
          ...m,
          branchId: branch.id,
        },
      });
      added++;
    }
  }

  console.log(`Menu expansion complete: added ${added} new items (total now ${existingCount + added}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
