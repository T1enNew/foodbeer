import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventsGateway } from '../realtime/events.gateway';

const DEFAULT_ZONES = [
  {
    name: 'Sân vườn',
    tag: 'Phổ biến',
    capacityText: '4 – 8 khách',
    shortDesc: 'Không gian mở, đèn vàng thoáng mát',
    description:
      'Khu vực ngoài trời rộng rãi dưới ánh đèn vàng ấm áp, đón gió tự nhiên — rất hợp tụ họp nhóm bạn thưởng thức bia thủ công & đồ nướng.',
    imageUrl:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
    sortOrder: 1,
  },
  {
    name: 'Phòng lạnh',
    tag: 'Gia đình',
    capacityText: '4 – 10 khách',
    shortDesc: 'Điều hòa mát sâu, nhạc nhẹ ấm cúng',
    description:
      'Không gian trong nhà máy lạnh êm dịu, bàn ghế gỗ ấm cúng, ánh sáng dịu nhẹ — lý tưởng cho gia đình, hẹn hò hoặc đồng nghiệp.',
    imageUrl:
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=800&q=80',
    sortOrder: 2,
  },
  {
    name: 'Phòng VIP',
    tag: 'Riêng tư',
    capacityText: '10 – 16 khách',
    shortDesc: 'Cách âm riêng biệt, phục vụ riêng',
    description:
      'Phòng kín sang trọng cách âm tốt với bàn tiệc lớn 10–16 khách, có nhân viên chăm sóc riêng — hoàn hảo cho tiếp đối tác hoặc tiệc sinh nhật.',
    imageUrl:
      'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=800&q=80',
    sortOrder: 3,
  },
];

@Injectable()
export class ZonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsGateway,
  ) {}

  private async ensureDefaults(branchId: string) {
    const count = await this.prisma.zoneSpace.count({ where: { branchId } });
    if (count > 0) return;
    await this.prisma.zoneSpace.createMany({
      data: DEFAULT_ZONES.map((z) => ({ ...z, branchId })),
      skipDuplicates: true,
    });
  }

  async listPublic() {
    const branch = await this.prisma.branch.findFirst();
    if (!branch) return [];
    await this.ensureDefaults(branch.id);
    return this.prisma.zoneSpace.findMany({
      where: { branchId: branch.id, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listInternal() {
    const branch = await this.prisma.branch.findFirst();
    if (!branch) return [];
    await this.ensureDefaults(branch.id);
    return this.prisma.zoneSpace.findMany({
      where: { branchId: branch.id },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createZone(
    dto: {
      name: string;
      tag?: string;
      capacityText?: string;
      shortDesc?: string;
      description?: string;
      imageUrl?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
    actor: any,
  ) {
    const branch = await this.prisma.branch.findFirst();
    if (!branch) throw new BadRequestException('Chưa có dữ liệu chi nhánh.');
    const trimmedName = dto.name.trim();
    if (!trimmedName) throw new BadRequestException('Tên khu vực không được để trống.');

    const dup = await this.prisma.zoneSpace.findUnique({
      where: { branchId_name: { branchId: branch.id, name: trimmedName } },
    });
    if (dup) throw new BadRequestException(`Khu vực "${trimmedName}" đã tồn tại.`);

    const created = await this.prisma.zoneSpace.create({
      data: {
        branchId: branch.id,
        name: trimmedName,
        tag: dto.tag?.trim() || 'Không gian',
        capacityText: dto.capacityText?.trim() || '4 – 8 khách',
        shortDesc: dto.shortDesc?.trim() || undefined,
        description: dto.description?.trim() || undefined,
        imageUrl: dto.imageUrl?.trim() || undefined,
        sortOrder: dto.sortOrder ?? 10,
        isActive: dto.isActive ?? true,
      },
    });

    await this.audit.log({
      branchId: branch.id,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CREATE_ZONE_SPACE',
      entityType: 'ZoneSpace',
      entityId: created.id,
      afterJson: created,
    });

    this.events.emitAll('zones:updated', { zoneId: created.id, action: 'created' });
    this.events.emitAll('tables:updated', { zoneId: created.id });
    return created;
  }

  async updateZone(
    id: string,
    dto: {
      name?: string;
      tag?: string;
      capacityText?: string;
      shortDesc?: string;
      description?: string;
      imageUrl?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
    actor: any,
  ) {
    const existing = await this.prisma.zoneSpace.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy khu vực.');

    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (nextName !== undefined && !nextName) {
      throw new BadRequestException('Tên khu vực không được để trống.');
    }

    if (nextName && nextName !== existing.name) {
      const dup = await this.prisma.zoneSpace.findUnique({
        where: { branchId_name: { branchId: existing.branchId, name: nextName } },
      });
      if (dup) {
        throw new BadRequestException(`Khu vực "${nextName}" đã tồn tại.`);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const z = await tx.zoneSpace.update({
        where: { id },
        data: {
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(dto.tag !== undefined ? { tag: dto.tag.trim() } : {}),
          ...(dto.capacityText !== undefined ? { capacityText: dto.capacityText.trim() } : {}),
          ...(dto.shortDesc !== undefined ? { shortDesc: dto.shortDesc.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
          ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl.trim() } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      // Đồng bộ tên khu mới sang toàn bộ Bàn & Lịch đặt bàn thuộc khu vực cũ
      if (nextName && nextName !== existing.name) {
        await tx.table.updateMany({
          where: { branchId: existing.branchId, zone: existing.name },
          data: { zone: nextName },
        });
        await tx.reservation.updateMany({
          where: { branchId: existing.branchId, zone: existing.name },
          data: { zone: nextName },
        });
      }

      return z;
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_ZONE_SPACE',
      entityType: 'ZoneSpace',
      entityId: updated.id,
      beforeJson: existing,
      afterJson: updated,
    });

    this.events.emitAll('zones:updated', { zoneId: updated.id, renamed: nextName !== existing.name });
    this.events.emitAll('tables:updated', { zoneId: updated.id, renamed: nextName !== existing.name });
    return updated;
  }

  async deleteZone(id: string, actor: any) {
    const existing = await this.prisma.zoneSpace.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy khu vực.');

    await this.prisma.zoneSpace.delete({ where: { id } });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'DELETE_ZONE_SPACE',
      entityType: 'ZoneSpace',
      entityId: id,
      beforeJson: existing,
    });

    this.events.emitAll('zones:updated', { zoneId: id, action: 'deleted' });
    this.events.emitAll('tables:updated', { zoneId: id });
    return { ok: true };
  }
}
