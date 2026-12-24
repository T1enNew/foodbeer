import { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronRight,
  Clock,
  Crown,
  Grid3x3,
  LayoutGrid,
  QrCode,
  Search,
  Users,
  X,
} from 'lucide-react';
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
  openedAt?: string | null;
  pendingConfirmCount: number;
  readyCount?: number;
  unservedCount?: number;
  quickRequests?: Array<{ id: string; type: string }>;
  heldReservation?: {
    id: string;
    code: string;
    type: string;
    status: string;
    guestName: string;
    guestPhone: string;
    guestCount: number;
    reservedAt: string;
    holdUntil?: string | null;
    extendedMinutes?: number;
    depositAmount?: number;
    depositPaidAt?: string | null;
    assignedStaff?: {
      id: string;
      fullName: string;
    } | null;
  } | null;
  activeOrder: {
    id: string;
    orderNumber: string;
    total: number;
    paidAmount?: number;
    remainingDue?: number;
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
  /** Chỉ Quản lý/Admin mới được mở modal xem/in mã QR từng bàn */
  showQrAction?: boolean;
  activeZoneFilter?: string | null;
  onFocusZone?: (zoneName: string | null) => void;
  /** Thanh Tab Khu vực & hành động (gắn liền phía trên bộ lọc trong cùng 1 thanh điều khiển duy nhất) */
  topHeader?: React.ReactNode;
}

type StatusFilter = 'ALL' | 'OCCUPIED' | 'WAITING_PAYMENT' | 'EMPTY' | 'DISABLED';

function formatElapsed(openedAt?: string | null): string | null {
  if (!openedAt) return null;
  const diffMin = Math.max(1, Math.floor((Date.now() - new Date(openedAt).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}p`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `${h}g${m}p` : `${h}g`;
}

/** Minh họa mặt bàn & ghế nhìn từ trên xuống — thích ứng số chỗ (2, 4, 6, 8, 12+ VIP) */
function OverheadTableVisual({
  table,
  selected,
}: {
  table: FloorTable;
  selected: boolean;
}) {
  const isOccupied = table.status === 'OCCUPIED';
  const isWait = table.status === 'WAITING_PAYMENT';
  const isDisabled = table.status === 'DISABLED';
  const isHeld = table.status === 'EMPTY' && Boolean(table.heldReservation);
  const isVip =
    table.name.toUpperCase().includes('VIP') ||
    table.zone.toUpperCase().includes('VIP');
  const shortNum = table.name.replace(/^Bàn\s*/i, '');

  const topSeats =
    table.capacity <= 2 ? 1 : table.capacity <= 4 ? 2 : table.capacity <= 8 ? 3 : 4;
  const bottomSeats = topSeats;
  const sideSeats = table.capacity >= 12 ? 2 : table.capacity >= 6 ? 1 : 0;

  const chairCls = isDisabled
    ? 'bg-zinc-300'
    : isWait
    ? 'bg-[#DC531F]'
    : isOccupied
    ? 'bg-emerald-500'
    : isHeld
    ? 'bg-sky-500'
    : selected
    ? 'bg-[#E5784B]'
    : 'bg-[#CDBAA3]';

  const tabletopCls = isDisabled
    ? 'border-dashed border-zinc-300 bg-zinc-200/70 text-zinc-500'
    : isWait
    ? 'border-[#DC531F] bg-white text-[#7A2D10] shadow-sm shadow-[#DC531F]/15'
    : isOccupied
    ? 'border-emerald-500 bg-white text-emerald-950 shadow-sm shadow-emerald-600/15'
    : isHeld
    ? 'border-sky-400 bg-white text-sky-950 shadow-sm shadow-sky-500/15'
    : selected
    ? 'border-[#DC531F]/70 bg-white text-[#DC531F] shadow-sm shadow-[#DC531F]/15'
    : 'border-[#D9C8B2] bg-[#FAF6F0] text-[#231914] group-hover:border-[#C2AB8E]';

  const tabletopWidth =
    topSeats >= 4
      ? 'w-[146px]'
      : topSeats === 3
      ? 'w-[126px]'
      : topSeats === 2
      ? 'w-[104px]'
      : 'w-[84px]';

  return (
    <div className="my-2.5 flex flex-col items-center justify-center">
      {/* Hàng ghế trên */}
      <div className="mb-1.5 flex items-center justify-center gap-2">
        {Array.from({ length: topSeats }).map((_, idx) => (
          <span
            key={`t-${idx}`}
            className={`h-2 w-5 rounded-t-full transition-colors ${chairCls}`}
          />
        ))}
      </div>

      {/* Ghế trái + Mặt bàn đánh số + Ghế phải */}
      <div className="flex items-center gap-1.5">
        {sideSeats > 0 && (
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: sideSeats }).map((_, idx) => (
              <span
                key={`l-${idx}`}
                className={`h-5 w-2 rounded-l-full transition-colors ${chairCls}`}
              />
            ))}
          </div>
        )}

        <div
          className={`relative flex flex-col items-center justify-center rounded-2xl border-2 px-3 text-center transition ${
            isVip ? 'h-[76px] pt-2.5' : 'h-[66px]'
          } ${tabletopWidth} ${tabletopCls}`}
        >
          {isVip && (
            <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-amber-500 px-2.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white shadow-sm">
              <Crown className="h-2.5 w-2.5" /> VIP
            </span>
          )}
          <span className="max-w-full truncate font-display text-[19px] font-extrabold leading-tight tracking-tight">
            {shortNum}
          </span>
          <span
            className={`mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-bold tabular-nums ${
              isWait
                ? 'text-[#C84314]'
                : isOccupied
                ? 'text-emerald-700'
                : selected
                ? 'text-[#DC531F]/80'
                : 'text-[#8A796E]'
            }`}
          >
            <Users className="h-2.5 w-2.5" />
            {(isOccupied || isWait) && table.guestCount > 0
              ? `${table.guestCount}/${table.capacity}`
              : `${table.capacity} chỗ`}
          </span>
        </div>

        {sideSeats > 0 && (
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: sideSeats }).map((_, idx) => (
              <span
                key={`r-${idx}`}
                className={`h-5 w-2 rounded-r-full transition-colors ${chairCls}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Hàng ghế dưới */}
      <div className="mt-1.5 flex items-center justify-center gap-2">
        {Array.from({ length: bottomSeats }).map((_, idx) => (
          <span
            key={`b-${idx}`}
            className={`h-2 w-5 rounded-b-full transition-colors ${chairCls}`}
          />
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
  showQrAction = true,
  activeZoneFilter,
  onFocusZone,
  topHeader,
}: VisualFloorPlanProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [compactGrid, setCompactGrid] = useState(() => tables.length >= 20);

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

  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tables.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.zone.toLowerCase().includes(q)
      );
    });
  }, [tables, statusFilter, search]);

  const zones = useMemo(() => {
    const map = new Map<string, FloorTable[]>();
    for (const t of filteredTables) {
      const list = map.get(t.zone) || [];
      list.push(t);
      map.set(t.zone, list);
    }
    return Array.from(map.entries());
  }, [filteredTables]);

  const statusSegments: Array<{
    id: StatusFilter;
    label: string;
    dot?: string;
    count: number;
  }> = [
    { id: 'ALL', label: 'Mọi trạng thái', count: counts.ALL },
    { id: 'OCCUPIED', label: 'Có khách', dot: 'bg-emerald-500', count: counts.OCCUPIED },
    {
      id: 'WAITING_PAYMENT',
      label: 'Chờ TT',
      dot: 'bg-[#DC531F]',
      count: counts.WAITING_PAYMENT,
    },
    { id: 'EMPTY', label: 'Trống', dot: 'bg-[#BFB2A2]', count: counts.EMPTY },
    ...(counts.DISABLED > 0
      ? [{ id: 'DISABLED' as const, label: 'Tắt', dot: 'bg-zinc-400', count: counts.DISABLED }]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* KHỐI ĐIỀU KHIỂN DUY NHẤT: Hàng 1 = Tab Khu vực & Nút thêm bàn | Hàng 2 = Tìm kiếm + Bộ lọc trạng thái phẳng + Kiểu lưới */}
      <div className="overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white shadow-sm shadow-[#231914]/[0.03]">
        {topHeader}

        <div className="flex flex-wrap items-center gap-2.5 bg-white px-4 py-3 sm:px-5">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A796E]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeZoneFilter
                  ? `Tìm bàn trong ${activeZoneFilter}...`
                  : 'Tìm tên bàn, mã bàn...'
              }
              className="w-full rounded-xl border border-[#EAE1D5] bg-[#FAF7F2] py-2 pl-9 pr-8 text-xs font-medium text-[#231914] outline-none transition placeholder:text-[#9A897D] focus:border-[#DC531F] focus:bg-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A796E] hover:text-[#231914]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl bg-[#F4EFE7] p-1">
            {statusSegments.map((seg) => {
              const active = statusFilter === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setStatusFilter(seg.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold outline-none transition ${
                    active
                      ? 'bg-white text-[#231914] shadow-sm'
                      : 'text-[#6D5D52] hover:text-[#231914]'
                  }`}
                >
                  {seg.dot && <span className={`h-1.5 w-1.5 rounded-full ${seg.dot}`} />}
                  <span>{seg.label}</span>
                  <span
                    className={`tabular-nums ${
                      active ? 'text-[#DC531F]' : 'text-[#9A897D]'
                    }`}
                  >
                    {seg.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center rounded-xl bg-[#F4EFE7] p-1">
            <button
              type="button"
              onClick={() => setCompactGrid(false)}
              title="Lưới chi tiết"
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold outline-none transition ${
                !compactGrid
                  ? 'bg-white text-[#231914] shadow-sm'
                  : 'text-[#746358] hover:text-[#231914]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Chi tiết</span>
            </button>
            <button
              type="button"
              onClick={() => setCompactGrid(true)}
              title="Lưới gọn (tối ưu 30–50+ bàn)"
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold outline-none transition ${
                compactGrid
                  ? 'bg-white text-[#231914] shadow-sm'
                  : 'text-[#746358] hover:text-[#231914]'
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Gọn</span>
            </button>
          </div>
        </div>
      </div>

      {/* DANH SÁCH BÀN THEO TỪNG KHU VỰC */}
      {zones.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-white py-14 text-center">
          <p className="text-sm font-bold text-[#231914]">Không có bàn nào khớp bộ lọc</p>
          <p className="mt-1 text-xs text-[#746358]">
            Thử đổi trạng thái hoặc xóa từ khóa tìm kiếm để xem đầy đủ sơ đồ bàn.
          </p>
          {(statusFilter !== 'ALL' || search.trim()) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setSearch('');
              }}
              className="mt-3 rounded-lg bg-[#231914] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-black"
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {zones.map(([zoneName, zoneTables]) => {
            const busyCount = zoneTables.filter(
              (x) => x.status === 'OCCUPIED' || x.status === 'WAITING_PAYMENT',
            ).length;
            const isOverviewMultiZone = !activeZoneFilter && !search.trim() && zones.length > 1;
            const previewCap = compactGrid ? 12 : 9;
            const displayTables =
              isOverviewMultiZone && zoneTables.length > previewCap
                ? zoneTables.slice(0, previewCap)
                : zoneTables;
            const hiddenCount = zoneTables.length - displayTables.length;

            return (
              <section key={zoneName} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="font-display text-base font-extrabold text-[#231914]">
                      {zoneName}
                    </h3>
                    <span className="text-xs font-semibold tabular-nums text-[#746358]">
                      {busyCount}/{zoneTables.length} đang phục vụ
                    </span>
                  </div>
                  {onFocusZone && (
                    <button
                      type="button"
                      onClick={() => onFocusZone(activeZoneFilter === zoneName ? null : zoneName)}
                      className="inline-flex items-center gap-0.5 text-xs font-bold text-[#DC531F] hover:underline"
                    >
                      {activeZoneFilter === zoneName
                        ? '← Tất cả khu vực'
                        : `Mở riêng khu (${zoneTables.length})`}
                      {activeZoneFilter !== zoneName && <ChevronRight className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>

                {compactGrid ? (
                  /* LƯỚI GỌN 4–6 CỘT KÈM MINH HỌA GHẾ MINI */
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 2xl:grid-cols-6">
                    {displayTables.map((t) => {
                      const selected = t.id === selectedTableId;
                      const isOccupied = t.status === 'OCCUPIED';
                      const isWait = t.status === 'WAITING_PAYMENT';
                      const isDisabled = t.status === 'DISABLED';
                      const shortNum = t.name.replace(/^Bàn\s*/i, '');
                      const alertCount =
                        t.pendingConfirmCount + (t.quickRequests?.length || 0);

                      const bgCls = isDisabled
                        ? 'bg-zinc-100 opacity-80'
                        : isWait
                        ? 'bg-[#FFF0E8]'
                        : isOccupied
                        ? 'bg-emerald-50'
                        : selected
                        ? 'bg-[#FFF8F3]'
                        : 'bg-white';

                      const borderCls = selected
                        ? 'border-2 border-[#DC531F] ring-4 ring-[#DC531F]/20 shadow-lg shadow-[#DC531F]/20 -translate-y-0.5'
                        : isDisabled
                        ? 'border border-dashed border-zinc-300'
                        : isWait
                        ? 'border border-[#EA8C61] hover:border-[#DC531F] hover:shadow-sm'
                        : isOccupied
                        ? 'border border-emerald-300 hover:border-emerald-500 hover:shadow-sm'
                        : 'border border-[#E6DDD0] hover:border-[#BFAEA0] hover:shadow-sm';

                      const miniChairCls = isDisabled
                        ? 'bg-zinc-300'
                        : isWait
                        ? 'bg-[#DC531F]'
                        : isOccupied
                        ? 'bg-emerald-500'
                        : selected
                        ? 'bg-[#DC531F]/75'
                        : 'bg-[#CDBAA3]';

                      return (
                        <div
                          key={t.id}
                          onClick={() => onSelect(t)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && onSelect(t)}
                          className={`relative cursor-pointer overflow-hidden rounded-xl transition-all duration-150 ${bgCls} ${borderCls}`}
                        >
                          {selected && (
                            <span className="absolute left-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#DC531F] text-white shadow-sm">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                          {alertCount > 0 && (
                            <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC531F] px-1 text-[9.5px] font-extrabold text-white">
                              {alertCount}
                            </span>
                          )}
                          <div className="flex flex-col items-center px-2 py-2.5 text-center">
                            <div className="mb-1 flex gap-1">
                              <span className={`h-1 w-3 rounded-t-full ${miniChairCls}`} />
                              <span className={`h-1 w-3 rounded-t-full ${miniChairCls}`} />
                            </div>
                            <div
                              className={`w-full rounded-lg border px-1.5 py-1 ${
                                isOccupied
                                  ? 'border-emerald-300 bg-white'
                                  : isWait
                                  ? 'border-[#EA8C61] bg-white'
                                  : 'border-[#E6DDD0] bg-[#FAF7F2]'
                              }`}
                            >
                              <div
                                className={`truncate font-display text-sm font-extrabold leading-tight ${
                                  selected ? 'text-[#DC531F]' : 'text-[#231914]'
                                }`}
                              >
                                {shortNum}
                              </div>
                            </div>
                            <div className="mt-1 flex gap-1">
                              <span className={`h-1 w-3 rounded-b-full ${miniChairCls}`} />
                              <span className={`h-1 w-3 rounded-b-full ${miniChairCls}`} />
                            </div>
                            <div className="mt-1.5 flex w-full items-center justify-between text-[10px] font-bold tabular-nums">
                              <span className="text-[#746358]">{t.capacity}c</span>
                              <span
                                className={
                                  isWait
                                    ? 'text-[#C84314]'
                                    : isOccupied
                                    ? 'text-emerald-700'
                                    : 'text-[#8A796E]'
                                }
                              >
                                {isDisabled
                                  ? 'Tắt'
                                  : t.activeOrder
                                  ? formatVnd(t.activeOrder.total)
                                  : 'Trống'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* LƯỚI CHI TIẾT ĐẶC SẮC: HÌNH BÀN & GHẾ ĐÁNH SỐ + FULL NỀN TRẠNG THÁI + ĐANG CHỌN RÕ RỆT */
                  <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                    {displayTables.map((t) => {
                      const selected = t.id === selectedTableId;
                      const isOccupied = t.status === 'OCCUPIED';
                      const isWait = t.status === 'WAITING_PAYMENT';
                      const isDisabled = t.status === 'DISABLED';
                      const isHeld = t.status === 'EMPTY' && Boolean(t.heldReservation);
                      const alertCount =
                        t.pendingConfirmCount + (t.quickRequests?.length || 0);
                      const elapsed = isOccupied || isWait ? formatElapsed(t.openedAt) : null;
                      const heldTime = isHeld && t.heldReservation?.reservedAt
                        ? new Date(t.heldReservation.reservedAt).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : null;
                      const dishCount =
                        t.activeOrder?.batches?.reduce((s, b) => s + b.items.length, 0) || 0;

                      const bgCls = isDisabled
                        ? 'bg-zinc-100 opacity-80'
                        : isWait
                        ? 'bg-[#FFF0E8]'
                        : isOccupied
                        ? 'bg-emerald-50'
                        : isHeld
                        ? 'bg-sky-50'
                        : selected
                        ? 'bg-[#FFF8F3]'
                        : 'bg-white';

                      const borderCls = selected
                        ? 'border-2 border-[#DC531F] ring-4 ring-[#DC531F]/20 shadow-lg shadow-[#DC531F]/20 -translate-y-0.5'
                        : isDisabled
                        ? 'border border-dashed border-zinc-300'
                        : isWait
                        ? 'border border-[#EA8C61] hover:border-[#DC531F] hover:shadow-md'
                        : isOccupied
                        ? 'border border-emerald-300 hover:border-emerald-500 hover:shadow-md'
                        : isHeld
                        ? 'border border-sky-300 hover:border-sky-500 hover:shadow-md'
                        : 'border border-[#E6DDD0] hover:border-[#C2AF98] hover:shadow-sm';

                      const dividerCls = isDisabled
                        ? 'border-zinc-200'
                        : isWait
                        ? 'border-[#F2C7B0]'
                        : isOccupied
                        ? 'border-emerald-200/80'
                        : isHeld
                        ? 'border-sky-200/80'
                        : selected
                        ? 'border-[#F3D8C8]'
                        : 'border-[#F2ECE3]';

                      const statusMeta = isDisabled
                        ? { dot: 'bg-zinc-400', label: 'Vô hiệu', cls: 'text-zinc-600' }
                        : isWait
                        ? { dot: 'bg-[#DC531F]', label: 'Chờ TT', cls: 'text-[#C84314]' }
                        : isOccupied
                        ? { dot: 'bg-emerald-600', label: 'Có khách', cls: 'text-emerald-800' }
                        : isHeld
                        ? { dot: 'bg-sky-600', label: 'Giữ chỗ', cls: 'text-sky-800' }
                        : { dot: 'bg-[#C8B9A6]', label: 'Trống', cls: 'text-[#8A796E]' };

                      return (
                        <div
                          key={t.id}
                          onClick={() => onSelect(t)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && onSelect(t)}
                          className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl transition-all duration-150 ${bgCls} ${borderCls}`}
                        >
                          <div className="flex flex-1 flex-col justify-between p-3.5">
                            {/* Hàng trên: Trạng thái + Đang chọn + QR */}
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`h-2 w-2 rounded-full ${statusMeta.dot} ${
                                    isOccupied ? 'animate-pulse' : ''
                                  }`}
                                />
                                <span className={`text-[11px] font-bold ${statusMeta.cls}`}>
                                  {statusMeta.label}
                                </span>
                                {(elapsed || heldTime) && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#5E4E45]">
                                    <Clock className="h-2.5 w-2.5" />
                                    {elapsed || heldTime}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                {selected && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#DC531F] px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                                    Đang chọn
                                  </span>
                                )}
                                {alertCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                                    <BellRing className="h-2.5 w-2.5" />
                                    {alertCount}
                                  </span>
                                )}
                                {(t.readyCount || 0) > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                                    Bưng {t.readyCount}
                                  </span>
                                )}
                                {showQrAction && (
                                  <button
                                    type="button"
                                    title={`Mã QR ${t.name}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenQr(t);
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6B5B50] transition hover:bg-white/90 hover:text-[#DC531F]"
                                  >
                                    <QrCode className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Giữa: Hình bàn & ghế nhìn từ trên xuống đặc sắc */}
                            <OverheadTableVisual table={t} selected={selected} />

                            {/* Đáy thẻ: Mã bàn / Số món + Tổng tiền tạm tính */}
                            <div
                              className={`flex items-center justify-between border-t pt-2 text-xs ${dividerCls}`}
                            >
                              <span className="font-mono text-[11px] font-semibold text-[#746358]">
                                {isOccupied || isWait
                                  ? dishCount > 0
                                    ? `${dishCount} món`
                                    : t.code
                                  : t.code}
                              </span>
                              {t.activeOrder ? (
                                <div className="flex items-center gap-1.5">
                                  {(t.activeOrder.paidAmount || 0) > 0 && (
                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-800">
                                      Đã cọc
                                    </span>
                                  )}
                                  <span
                                    className={`font-extrabold tabular-nums ${
                                      isWait ? 'text-[#C84314]' : 'text-emerald-800'
                                    }`}
                                  >
                                    {formatVnd(
                                      t.activeOrder.remainingDue ?? t.activeOrder.total,
                                    )}
                                  </span>
                                </div>
                              ) : isHeld && t.heldReservation ? (
                                <span className="max-w-[120px] truncate font-extrabold text-sky-800">
                                  {t.heldReservation.guestName}
                                </span>
                              ) : (
                                <span className="font-semibold text-[#8A796E]">
                                  {isDisabled ? 'Tạm ngưng' : 'Sẵn sàng'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {hiddenCount > 0 && onFocusZone && (
                  <button
                    type="button"
                    onClick={() => onFocusZone(zoneName)}
                    className="w-full rounded-xl border border-[#E6DDD0] bg-white py-2.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
                  >
                    Xem thêm {hiddenCount} bàn trong {zoneName} →
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
