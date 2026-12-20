import { useMemo, useState } from 'react';
import { BellRing, QrCode, Users } from 'lucide-react';
import { formatVnd } from '@/lib/api';

export interface FloorTable {
  id: string;
  code: string;
  name: string;
  zone: string;
  capacity: number;
  qrToken: string;
  status: 'EMPTY' | 'OCCUPIED' | 'WAITING_PAYMENT' | 'DISABLED';
  guestCount: number;
  pendingConfirmCount: number;
  quickRequests?: Array<{ id: string; type: string }>;
  activeOrder: {
    id: string;
    orderNumber: string;
    total: number;
    preBillPrintedAt: string | null;
    batches: Array<{
      id: string;
      batchNo: number;
      source: string;
      items: Array<{
        id: string;
        itemNameSnapshot: string;
        qty: number;
        unitPriceSnapshot: number;
        status: string;
      }>;
    }>;
  } | null;
}

interface VisualFloorPlanProps {
  tables: FloorTable[];
  selectedTableId: string | null;
  onSelect: (table: FloorTable) => void;
  onOpenQr: (table: FloorTable) => void;
}

type StatusFilter = 'ALL' | 'OCCUPIED' | 'WAITING_PAYMENT' | 'EMPTY' | 'DISABLED';

function TableGraphic({ table }: { table: FloorTable }) {
  const isOccupied = table.status === 'OCCUPIED';
  const isWait = table.status === 'WAITING_PAYMENT';
  const isDisabled = table.status === 'DISABLED';
  const isVip = table.capacity >= 10 || table.name.toUpperCase().includes('VIP');
  const shortNum = table.name.replace(/^Bàn\s*/i, '');

  const topSeats = isVip ? 4 : table.capacity >= 8 ? 3 : 2;
  const bottomSeats = topSeats;
  const sideSeats = isVip ? 2 : table.capacity >= 6 ? 1 : 0;

  const chairCls = isDisabled
    ? 'bg-zinc-300'
    : isOccupied
    ? 'bg-emerald-500'
    : isWait
    ? 'bg-[#DC531F]'
    : 'bg-[#CDBCA8]';

  const surfaceCls = isDisabled
    ? 'border-dashed border-zinc-400 bg-zinc-100 text-zinc-500'
    : isOccupied
    ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
    : isWait
    ? 'border-[#DC531F] bg-[#FFF2EB] text-[#7A2D10]'
    : 'border-[#D8CBB9] bg-[#FCF9F4] text-[#231914]';

  const alertCount = table.pendingConfirmCount + (table.quickRequests?.length || 0);

  return (
    <div className="relative flex flex-col items-center py-1">
      {/* Ghế hàng trên */}
      <div className="mb-1 flex items-center justify-center gap-1.5">
        {Array.from({ length: topSeats }).map((_, idx) => (
          <span key={`t-${idx}`} className={`h-1.5 w-4 rounded-t-full ${chairCls}`} />
        ))}
      </div>

      {/* Ghế trái + Mặt bàn đánh số + Ghế phải */}
      <div className="flex items-center gap-1">
        {sideSeats > 0 && (
          <div className="flex flex-col gap-1">
            {Array.from({ length: sideSeats }).map((_, idx) => (
              <span key={`l-${idx}`} className={`h-4 w-1.5 rounded-l-full ${chairCls}`} />
            ))}
          </div>
        )}

        <div
          className={`relative flex flex-col items-center justify-center border-2 px-2.5 py-1.5 text-center transition ${
            isVip ? 'h-[62px] w-[112px] rounded-xl' : 'h-[60px] w-[96px] rounded-xl'
          } ${surfaceCls}`}
        >
          {alertCount > 0 && (
            <span className="absolute -right-2 -top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#DC531F] px-1 text-[10px] font-extrabold text-white shadow">
              <BellRing className="mr-0.5 h-2.5 w-2.5" />
              {alertCount}
            </span>
          )}

          <span className="font-display text-lg font-extrabold leading-tight tracking-tight">
            {shortNum}
          </span>

          <div className="mt-0.5 text-[11px] font-extrabold leading-none tabular-nums">
            {isDisabled ? (
              <span className="text-zinc-500">Vô hiệu</span>
            ) : table.activeOrder ? (
              <span className={isWait ? 'text-[#DC531F]' : 'text-emerald-700'}>
                {formatVnd(table.activeOrder.total)}
              </span>
            ) : (
              <span className="font-semibold text-[#8A796E]">Trống</span>
            )}
          </div>
        </div>

        {sideSeats > 0 && (
          <div className="flex flex-col gap-1">
            {Array.from({ length: sideSeats }).map((_, idx) => (
              <span key={`r-${idx}`} className={`h-4 w-1.5 rounded-r-full ${chairCls}`} />
            ))}
          </div>
        )}
      </div>

      {/* Ghế hàng dưới */}
      <div className="mt-1 flex items-center justify-center gap-1.5">
        {Array.from({ length: bottomSeats }).map((_, idx) => (
          <span key={`b-${idx}`} className={`h-1.5 w-4 rounded-b-full ${chairCls}`} />
        ))}
      </div>
    </div>
  );
}

export default function VisualFloorPlan({
  tables,
  selectedTableId,
  onSelect,
  onOpenQr,
}: VisualFloorPlanProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const counts = useMemo(
    () => ({
      ALL: tables.length,
      OCCUPIED: tables.filter((t) => t.status === 'OCCUPIED').length,
      WAITING_PAYMENT: tables.filter((t) => t.status === 'WAITING_PAYMENT').length,
      EMPTY: tables.filter((t) => t.status === 'EMPTY').length,
      DISABLED: tables.filter((t) => t.status === 'DISABLED').length,
    }),
    [tables],
  );

  const filteredTables = useMemo(
    () => (statusFilter === 'ALL' ? tables : tables.filter((t) => t.status === statusFilter)),
    [tables, statusFilter],
  );

  const zones = useMemo(() => {
    const map = new Map<string, FloorTable[]>();
    for (const t of filteredTables) {
      const list = map.get(t.zone) || [];
      list.push(t);
      map.set(t.zone, list);
    }
    return Array.from(map.entries());
  }, [filteredTables]);

  const statusChips: Array<{ id: StatusFilter; label: string; dot: string; count: number }> = [
    { id: 'ALL', label: 'Tất cả', dot: 'bg-[#231914]', count: counts.ALL },
    { id: 'OCCUPIED', label: 'Đang phục vụ', dot: 'bg-emerald-500', count: counts.OCCUPIED },
    { id: 'WAITING_PAYMENT', label: 'Chờ thanh toán', dot: 'bg-[#DC531F]', count: counts.WAITING_PAYMENT },
    { id: 'EMPTY', label: 'Trống', dot: 'bg-[#C9B9A5]', count: counts.EMPTY },
    ...(counts.DISABLED > 0
      ? [{ id: 'DISABLED' as const, label: 'Vô hiệu hóa', dot: 'bg-zinc-400', count: counts.DISABLED }]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Thanh lọc nhanh trạng thái 1 dòng siêu gọn — không đóng khung thừa */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8DDD0] pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusChips.map((chip) => {
            const active = statusFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                  active
                    ? 'bg-[#231914] text-white'
                    : 'bg-white/80 text-[#5E4E45] ring-1 ring-[#E8DDD0] hover:bg-white hover:text-[#231914]'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${active ? 'bg-[#F38C63]' : chip.dot}`} />
                <span>{chip.label}</span>
                <span className="tabular-nums opacity-75">({chip.count})</span>
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-medium text-[#8A796E]">Chọn bàn để thao tác nhanh</span>
      </div>

      {/* Danh sách bàn theo từng khu vực — mở thoáng, sắc nét, không lồng khung nặng nề */}
      {zones.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-white/70 py-12 text-center text-sm font-medium text-[#746358]">
          Không có bàn nào khớp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="space-y-5">
          {zones.map(([zoneName, zoneTables]) => {
            const busyCount = zoneTables.filter(
              (x) => x.status === 'OCCUPIED' || x.status === 'WAITING_PAYMENT',
            ).length;

            return (
              <section key={zoneName} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-extrabold text-[#231914]">
                      {zoneName}
                    </h3>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#5E4E45] ring-1 ring-[#E8DDD0] tabular-nums">
                      {busyCount}/{zoneTables.length} có khách
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
                  {zoneTables.map((t) => {
                    const selected = t.id === selectedTableId;
                    const isOccupied = t.status === 'OCCUPIED';
                    const isWait = t.status === 'WAITING_PAYMENT';
                    const isDisabled = t.status === 'DISABLED';

                    const statusBadge = isDisabled
                      ? { text: 'Vô hiệu', cls: 'bg-zinc-200 text-zinc-700' }
                      : isWait
                      ? { text: 'Chờ TT', cls: 'bg-[#FCECE4] text-[#C84314]' }
                      : isOccupied
                      ? { text: 'Có khách', cls: 'bg-emerald-100 text-emerald-800' }
                      : { text: 'Trống', cls: 'bg-[#F3ECE1] text-[#6B5A4E]' };

                    return (
                      <div
                        key={t.id}
                        onClick={() => onSelect(t)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && onSelect(t)}
                        className={`group flex cursor-pointer flex-col justify-between rounded-2xl border-2 bg-white p-3 transition ${
                          selected
                            ? 'border-[#DC531F] shadow-lg shadow-[#DC531F]/15 ring-2 ring-[#DC531F]/15'
                            : isOccupied
                            ? 'border-emerald-200 hover:border-emerald-400 hover:shadow-md'
                            : isWait
                            ? 'border-[#F3B99F] hover:border-[#DC531F] hover:shadow-md'
                            : 'border-[#EAE0D3] hover:border-[#CBBAA6] hover:shadow-sm'
                        }`}
                      >
                        {/* Top row: trạng thái + nút QR */}
                        <div className="mb-1.5 flex items-center justify-between gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                          <button
                            type="button"
                            title={`Mã QR ${t.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenQr(t);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-[#E8DDD0] bg-[#FAF7F2] px-2 py-0.5 text-[10px] font-bold text-[#231914] transition hover:border-[#DC531F] hover:bg-[#FCECE4] hover:text-[#DC531F]"
                          >
                            <QrCode className="h-3 w-3" /> QR
                          </button>
                        </div>

                        {/* Center: Hình bàn có ghế & số bàn rõ ràng */}
                        <TableGraphic table={t} />

                        {/* Bottom row: Tên đầy đủ + số chỗ */}
                        <div className="mt-2 flex items-center justify-between border-t border-[#F2EAE0] pt-2 text-[11px]">
                          <span className="truncate font-bold text-[#231914]">{t.name}</span>
                          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#746358] tabular-nums">
                            <Users className="h-3 w-3" />
                            {t.status === 'EMPTY' ? `${t.capacity} chỗ` : `${t.guestCount || t.capacity} khách`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
