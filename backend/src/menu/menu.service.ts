import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, Station } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { AuditService } from '../audit/audit.service';

export interface CreateMenuItemInput {
  name: string;
  category: string;
  description?: string;
  imageUrl?: string;
  unit?: string;
  price: number;
  costCogs?: number;
  station?: Station;
  isAvailable?: boolean;
  requireConfirm?: boolean;
}

export interface UpdateMenuItemInput {
  name?: string;
  category?: string;
  description?: string;
  imageUrl?: string;
  unit?: string;
  price?: number;
  costCogs?: number;
  station?: Station;
  isAvailable?: boolean;
  requireConfirm?: boolean;
}

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly audit: AuditService,
  ) {}

  // Public menu: tuyệt đối KHÔNG trả về giá vốn (costCogs)
  async listPublic() {
    return this.prisma.menuItem.findMany({
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        category: true,
        name: true,
        description: true,
        imageUrl: true,
        unit: true,
        price: true,
        station: true,
        isAvailable: true,
        requireConfirm: true,
        optionsJson: true,
      },
    });
  }

  // Internal menu: chỉ ADMIN thấy costCogs (SRS ADM-02)
  async listInternal(role: Role) {
    const items = await this.prisma.menuItem.findMany({
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    if (role !== Role.ADMIN) {
      return items.map(({ costCogs: _hidden, ...rest }) => rest);
    }
    return items;
  }

  // Thêm món mới: Cả ADMIN và MANAGER đều tạo được, nhưng chỉ ADMIN mới được gán costCogs
  async createItem(
    data: CreateMenuItemInput,
    actor: { sub: string; role: Role; branchId: string },
  ) {
    const cogsValue = actor.role === Role.ADMIN ? Math.max(0, data.costCogs ?? 0) : 0;

    const created = await this.prisma.menuItem.create({
      data: {
        branchId: actor.branchId,
        name: data.name.trim(),
        category: data.category.trim(),
        description: data.description?.trim() || null,
        imageUrl: data.imageUrl?.trim() || null,
        unit: data.unit?.trim() || 'Phần',
        price: data.price,
        costCogs: cogsValue,
        station: data.station ?? Station.KITCHEN,
        isAvailable: data.isAvailable ?? true,
        requireConfirm: data.requireConfirm ?? false,
      },
    });

    await this.audit.log({
      branchId: actor.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'CREATE_MENU_ITEM',
      entityType: 'MenuItem',
      entityId: created.id,
      afterJson: {
        name: created.name,
        category: created.category,
        price: created.price,
        station: created.station,
        ...(actor.role === Role.ADMIN ? { costCogs: created.costCogs } : {}),
      },
    });

    this.events.emitAll('menu:updated', { itemId: created.id, action: 'created' });

    if (actor.role !== Role.ADMIN) {
      const { costCogs: _hidden, ...safe } = created;
      return safe;
    }
    return created;
  }

  async updateItem(
    id: string,
    data: UpdateMenuItemInput,
    actor: { sub: string; role: Role },
  ) {
    const existing = await this.prisma.menuItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy món');

    const updatePayload: Record<string, unknown> = {};
    if (typeof data.isAvailable === 'boolean') updatePayload.isAvailable = data.isAvailable;

    if (actor.role === Role.ADMIN || actor.role === Role.MANAGER) {
      if (typeof data.name === 'string' && data.name.trim()) updatePayload.name = data.name.trim();
      if (typeof data.category === 'string' && data.category.trim()) {
        updatePayload.category = data.category.trim();
      }
      if (typeof data.description === 'string') {
        updatePayload.description = data.description.trim() || null;
      }
      if (typeof data.imageUrl === 'string') {
        updatePayload.imageUrl = data.imageUrl.trim() || null;
      }
      if (typeof data.unit === 'string' && data.unit.trim()) updatePayload.unit = data.unit.trim();
      if (data.station) updatePayload.station = data.station;
      if (typeof data.price === 'number') updatePayload.price = data.price;
      if (typeof data.requireConfirm === 'boolean') {
        updatePayload.requireConfirm = data.requireConfirm;
      }
    }

    if (actor.role === Role.ADMIN && typeof data.costCogs === 'number') {
      updatePayload.costCogs = data.costCogs;
    }

    const updated = await this.prisma.menuItem.update({
      where: { id },
      data: updatePayload,
    });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'UPDATE_MENU_ITEM',
      entityType: 'MenuItem',
      entityId: id,
      beforeJson: {
        name: existing.name,
        price: existing.price,
        isAvailable: existing.isAvailable,
        requireConfirm: existing.requireConfirm,
      },
      afterJson: {
        name: updated.name,
        price: updated.price,
        isAvailable: updated.isAvailable,
        requireConfirm: updated.requireConfirm,
      },
    });

    this.events.emitAll('menu:updated', { itemId: id });

    if (actor.role !== Role.ADMIN) {
      const { costCogs: _hidden, ...safe } = updated;
      return safe;
    }
    return updated;
  }

  // Chỉ ADMIN được xóa món; nếu món đã có trong hóa đơn cũ thì chặn xóa để bảo toàn lịch sử tài chính
  async deleteItem(id: string, actor: { sub: string; role: Role }) {
    const existing = await this.prisma.menuItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy món');

    const usedCount = await this.prisma.orderItem.count({ where: { menuItemId: id } });
    if (usedCount > 0) {
      throw new BadRequestException(
        `Món "${existing.name}" đã phát sinh ${usedCount} lượt đặt trong lịch sử hóa đơn nên không thể xóa. Hãy chuyển sang "Tạm hết" để giữ nguyên dữ liệu tài chính.`,
      );
    }

    await this.prisma.menuItem.delete({ where: { id } });

    await this.audit.log({
      branchId: existing.branchId,
      actorId: actor.sub,
      actorRole: actor.role,
      action: 'DELETE_MENU_ITEM',
      entityType: 'MenuItem',
      entityId: id,
      beforeJson: { name: existing.name, price: existing.price, costCogs: existing.costCogs },
    });

    this.events.emitAll('menu:updated', { itemId: id, action: 'deleted' });
    return { deleted: true };
  }
}
