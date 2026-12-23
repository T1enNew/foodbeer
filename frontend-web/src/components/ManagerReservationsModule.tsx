import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  MapPin,
  Phone,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  UserX,
  Users,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatVnd } from '@/lib/api';

interface TableOption {
  id: string;
  code: string;
  name: string;
  zone: string;
  capacity: number;
  status: string;
  heldReservation?: {
    id: string;
    code: string;
    guestName: string;
    reservedAt: string;
  } | null;
}

interface Props {
  token: string;
  /** Quản lý/Admin có đầy đủ quyền xếp bàn, gia hạn, nhả bàn, cọc, hủy; Nhân viên chỉ xem & check-in đón khách */
  isManager?: boolean;
  reservations: any[];
  tables: TableOption[];
  staffList?: any[];
  schedules?: any[];
  onRefresh: () => void;
  onFlash: (msg: string) => void;
}

type FilterMode =
  | 'ALL'
  | 'OVERDUE'
  | 'STANDARD'
  | 'PRE_ORDER'
  | 'PENDING_DEPOSIT'
  | 'CONFIRMED'
  | 'NO_SHOW';

export default function ManagerReservationsModule({
  token,
  isManager = true,
  reservations,
  tables,
  staffList = [],
  schedules = [],
  onRefresh,
  onFlash,
}: Props) {
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [assigningRes, setAssigningRes] = useState<any | null>(null);
  const [pickedTableId, setPickedTableId] = useState<string | null>(null);
  const [pickedStaffId, setPickedStaffId] = useState<string | null>(null);
  const [showAllZonesInPicker, setShowAllZonesInPicker] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [checkingInRes, setCheckingInRes] = useState<any | null>(null);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [noShowModalRes, setNoShowModalRes] = useState<any | null>(null);
  const [noShowDisposition, setNoShowDisposition] = useState<
    'FORFEITED' | 'PARTIAL_REFUND' | 'REFUNDED'
  >('FORFEITED');
  const [noShowReason, setNoShowReason] = useState('');

  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const formatStatusLabel = (status: string, isPreOrder: boolean) => {
    if (status === 'PENDING_DEPOSIT') return 'Chờ cọc QR';
    if (status === 'CONFIRMED') return isPreOrder ? 'Đã cọc QR' : 'Đã xác nhận';
    if (status === 'CHECKED_IN') return 'Đã nhận bàn';
    if (status === 'NO_SHOW') return 'Không đến (No-show)';
    if (status === 'CANCELLED') return 'Đã hủy';
    return status;
  };

  const formatDispositionLabel = (disp?: string | null) => {
    if (disp === 'PRESERVED') return 'Đã nhả bàn • Bảo lưu cọc';
    if (disp === 'FORFEITED') return 'Không hoàn cọc (No-show)';
    if (disp === 'PARTIAL_REFUND') return 'Giữ 30% phí NL • Hoàn 70%';
    if (disp === 'REFUNDED') return 'Hoàn cọc 100%';
    return null;
  };

  const stats = useMemo(() => {
    const active = reservations.filter(
      (r) => r.status !== 'CANCELLED' && r.status !== 'NO_SHOW',
    );
    const overdueCount = active.filter(
      (r) => r.holdState === 'OVERDUE_HOLD' || r.holdState === 'GRACE_PERIOD',
    ).length;
    const standardCount = active.filter((r) => r.type === 'STANDARD').length;
    const preOrderCount = active.filter((r) => r.type === 'PRE_ORDER').length;
    const paidDepositSum = reservations
      .filter(
        (r) =>
          r.type === 'PRE_ORDER' &&
          r.depositPaidAt &&
          r.status !== 'CANCELLED' &&
          r.depositDisposition !== 'REFUNDED',
      )
      .reduce((s, r) => s + Number(r.depositAmount || 0), 0);
    return {
      total: active.length,
      overdueCount,
      standardCount,
      preOrderCount,
      paidDepositSum,
    };
  }, [reservations]);

  const filtered = useMemo(() => {
    return reservations.filter((r) => {
      if (
        filter === 'OVERDUE' &&
        r.holdState !== 'OVERDUE_HOLD' &&
        r.holdState !== 'GRACE_PERIOD'
      ) {
        return false;
      }
      if (filter === 'STANDARD' && r.type !== 'STANDARD') return false;
      if (filter === 'PRE_ORDER' && r.type !== 'PRE_ORDER') return false;
      if (filter === 'PENDING_DEPOSIT' && r.status !== 'PENDING_DEPOSIT') return false;
      if (filter === 'CONFIRMED' && r.status !== 'CONFIRMED') return false;
      if (filter === 'NO_SHOW' && r.status !== 'NO_SHOW') return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          (r.code || '').toLowerCase().includes(q) ||
          (r.guestName || '').toLowerCase().includes(q) ||
          (r.guestPhone || '').toLowerCase().includes(q) ||
          (r.zone || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [reservations, filter, search]);

  const extendHold = async (r: any, minutes: number) => {
    setBusyId(r.id);
    try {
      const updated = await apiFetch<any>(`/reservations/${r.id}/extend-hold`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ minutes }),
      });
      const untilStr = updated?.holdUntil
        ? new Date(updated.holdUntil).toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
          })
        : '';
      onFlash(
        `Đã gia hạn giữ chỗ +${minutes} phút cho ${r.guestName} (${r.code}) đến ${untilStr}!`,
      );
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi gia hạn: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const releaseTableOnly = async (r: any) => {
    setBusyId(r.id);
    try {
      await apiFetch(`/reservations/${r.id}/release-table`, {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      onFlash(
        `Đã nhả ${r.assignedTable?.name || 'bàn'} cho khách vãng lai — vẫn bảo lưu đơn & tiền cọc của ${r.guestName}!`,
      );
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi nhả bàn: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const executeMarkNoShow = async (
    r: any,
    disposition?: 'FORFEITED' | 'PARTIAL_REFUND' | 'REFUNDED',
    reason?: string,
  ) => {
    setBusyId(r.id);
    try {
      await apiFetch(`/reservations/${r.id}/no-show`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          ...(disposition ? { depositDisposition: disposition } : {}),
          ...(reason?.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      onFlash(`Đã đánh dấu không đến (No-show) & nhả bàn cho ${r.guestName} (${r.code}).`);
      setNoShowModalRes(null);
      setNoShowReason('');
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleClickNoShow = (r: any) => {
    if (r.isPaidPreOrder || (r.type === 'PRE_ORDER' && r.depositPaidAt)) {
      setNoShowDisposition(r.isFullyPrepaid ? 'PARTIAL_REFUND' : 'FORFEITED');
      setNoShowReason('');
      setNoShowModalRes(r);
    } else {
      executeMarkNoShow(r);
    }
  };

  const updateStatus = async (r: any, status: 'CHECKED_IN' | 'CANCELLED') => {
    setBusyId(r.id);
    try {
      await apiFetch(`/reservations/${r.id}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          status,
          reason: status === 'CANCELLED' ? 'Quản lý hủy lịch đặt bàn' : undefined,
        }),
      });
      onFlash(
        status === 'CHECKED_IN'
          ? `Đã check-in khách ${r.guestName} (${r.code}) nhận bàn!`
          : `Đã hủy lịch đặt bàn ${r.code}.`,
      );
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const confirmDepositManual = async (r: any) => {
    setBusyId(r.id);
    try {
      await apiFetch(`/reservations/${r.code}/pay-deposit`, {
        method: 'POST',
        body: JSON.stringify({ providerRef: `MGR-CONFIRM-${Date.now()}` }),
      });
      onFlash(`Đã xác nhận nhận cọc VietQR ${formatVnd(r.depositAmount)} cho mã ${r.code}!`);
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const executeCheckIn = async (r: any, tableId?: string) => {
    setBusyId(r.id);
    setCheckInError(null);
    try {
      const res = await apiFetch<any>(`/reservations/${r.id}/check-in`, {
        method: 'POST',
        token,
        body: JSON.stringify(tableId ? { tableId } : {}),
      });
      const tableName = res?.table?.name || r.assignedTable?.name || 'bàn';
      const preCount = Number(res?.preOrderItemCount || 0);
      const dep = Number(res?.depositDeducted || 0);
      const extras = [
        preCount > 0 ? `đã đổ ${preCount} món đặt trước sang bếp` : null,
        dep > 0 ? `khấu trừ cọc ${formatVnd(dep)}` : null,
      ]
        .filter(Boolean)
        .join(' • ');
      onFlash(
        `Đã check-in ${r.guestName} vào ${tableName}${extras ? ` (${extras})` : ''}!`,
      );
      setCheckingInRes(null);
      onRefresh();
    } catch (e: any) {
      if (checkingInRes) {
        setCheckInError(e.message || 'Không thể check-in vào bàn này.');
      } else {
        onFlash(`Lỗi check-in: ${e.message}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleClickCheckIn = (r: any) => {
    const assigned = r.assignedTableId
      ? tables.find((t) => t.id === r.assignedTableId)
      : null;
    if (assigned && assigned.status === 'EMPTY') {
      executeCheckIn(r, assigned.id);
    } else {
      setCheckInError(null);
      setCheckingInRes(r);
    }
  };

  const handleAssignTable = async (
    r: any,
    tableId: string | null,
    assignedStaffId?: string | null,
  ) => {
    setBusyId(r.id);
    setAssignError(null);
    try {
      const updated = await apiFetch<any>(`/reservations/${r.id}/assign-table`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          tableId,
          assignedStaffId: assignedStaffId ?? null,
        }),
      });
      if (updated?.assignedTable) {
        const staffSuffix = updated.assignedStaff
          ? ` • Phụ trách: ${updated.assignedStaff.fullName}`
          : '';
        onFlash(
          `Đã xếp khách ${r.guestName} (${r.code}) vào ${updated.assignedTable.name} (${updated.assignedTable.zone})${staffSuffix}!`,
        );
      } else {
        onFlash(`Đã bỏ giữ chỗ bàn cho lịch ${r.code}.`);
      }
      setAssigningRes(null);
      onRefresh();
    } catch (e: any) {
      setAssignError(e.message || 'Không xếp được bàn giữ chỗ.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Thống kê nhanh: Quản lý thấy thêm doanh thu cọc VietQR; Nhân viên chỉ thấy số lịch cần đón */}
      <div
        className={`grid grid-cols-2 gap-4 ${
          isManager ? 'lg:grid-cols-4' : 'sm:grid-cols-3'
        }`}
      >
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
          <div className="text-xs font-semibold text-[#746358]">
            {isManager ? 'Lịch đặt đang hiệu lực' : 'Lịch khách sắp đến'}
          </div>
          <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
            {stats.total}
          </div>
        </div>
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
          <div className="text-xs font-semibold text-[#746358]">Đặt bàn thường (0đ cọc)</div>
          <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
            {stats.standardCount}
          </div>
        </div>
        <div className="rounded-3xl border border-[#F2CEB8] bg-[#FFF8F3] p-5">
          <div className="text-xs font-bold text-[#DC531F]">Đặt bàn + Chọn món</div>
          <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#DC531F]">
            {stats.preOrderCount}
          </div>
        </div>
        {isManager && (
          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5">
            <div className="text-xs font-bold text-emerald-800">Tiền cọc VietQR đã thu</div>
            <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-emerald-700">
              {formatVnd(stats.paidDepositSum)}
            </div>
          </div>
        )}
      </div>

      {/* Bộ lọc + tìm kiếm */}
      <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', `Tất cả (${reservations.length})`],
                ...(stats.overdueCount > 0
                  ? ([['OVERDUE', `⚠️ Trễ / Quá giờ (${stats.overdueCount})`]] as [
                      FilterMode,
                      string,
                    ][])
                  : []),
                ['STANDARD', '🪑 Đặt bàn thường'],
                ['PRE_ORDER', '🍽️ Đặt bàn + Chọn món'],
                ...(isManager ? ([['PENDING_DEPOSIT', '⏳ Chờ cọc QR']] as [FilterMode, string][]) : []),
                ['CONFIRMED', '✅ Đã xác nhận'],
                ...(isManager ? ([['NO_SHOW', '🚫 Không đến']] as [FilterMode, string][]) : []),
              ] as [FilterMode, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  filter === key
                    ? key === 'PRE_ORDER'
                      ? 'bg-[#DC531F] text-white'
                      : key === 'OVERDUE'
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#231914] text-white'
                    : key === 'OVERDUE'
                    ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A897D]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã RES, tên khách, SĐT..."
              className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
            />
          </div>
        </div>
      </div>

      {/* Danh sách thẻ đặt bàn với 2 UI tách biệt rõ ràng */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white p-12 text-center">
          <CalendarCheck2 className="mx-auto h-10 w-10 text-[#C4B5A5]" />
          <p className="mt-3 text-base font-bold text-[#231914]">Không có lịch đặt bàn phù hợp</p>
          <p className="mt-1 text-sm text-[#746358]">
            Khi khách đặt bàn từ trang chủ Web hoặc App Mobile, đơn sẽ xuất hiện ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((r) => {
            const isPreOrder = r.type === 'PRE_ORDER';
            const isBusy = busyId === r.id;
            const isExpanded = !!expandedIds[r.id];
            const remaining = Math.max(
              0,
              Number(r.preOrderTotal || 0) - Number(r.depositAmount || 0),
            );
            const itemCount = r.items?.length || 0;
            const statusLabel = formatStatusLabel(r.status, isPreOrder);
            const dispositionLabel = formatDispositionLabel(r.depositDisposition);
            const isOverduePaid =
              r.holdState === 'OVERDUE_HOLD' &&
              (r.isPaidPreOrder || (isPreOrder && Boolean(r.depositPaidAt)));
            const isGrace = r.holdState === 'GRACE_PERIOD';
            const isOverdueAny = r.holdState === 'OVERDUE_HOLD';
            const holdUntilStr = r.holdUntil
              ? new Date(r.holdUntil).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : null;
            const statusCls =
              r.status === 'PENDING_DEPOSIT'
                ? 'bg-amber-100 text-amber-800'
                : r.status === 'CONFIRMED'
                ? 'bg-emerald-100 text-emerald-800'
                : r.status === 'CHECKED_IN'
                ? 'bg-sky-100 text-sky-800'
                : r.status === 'NO_SHOW'
                ? 'bg-zinc-200 text-zinc-700'
                : 'bg-rose-100 text-rose-800';

            return (
              <div
                key={r.id}
                className={`overflow-hidden rounded-2xl border border-l-[5px] bg-white shadow-xs transition ${
                  isOverduePaid
                    ? 'border-rose-300 border-l-rose-600 ring-2 ring-rose-100'
                    : isPreOrder
                    ? 'border-[#F0CCB5] border-l-[#DC531F]'
                    : 'border-[#E8DDD0] border-l-[#231914]'
                }`}
              >
                {/* Hàng tóm tắt siêu gọn — bấm vào để mở rộng xem đầy đủ */}
                <div
                  onClick={() => toggleExpand(r.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && toggleExpand(r.id)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#FAF7F2]/60"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                    <span
                      className={`font-mono text-xs font-extrabold ${
                        isPreOrder ? 'text-[#DC531F]' : 'text-[#231914]'
                      }`}
                    >
                      {r.code}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        isPreOrder
                          ? 'bg-[#DC531F] text-white'
                          : 'bg-[#F3ECE1] text-[#231914]'
                      }`}
                    >
                      {isPreOrder && <Sparkles className="h-3 w-3" />}
                      {isPreOrder ? 'Bàn + Chọn món' : 'Bàn thường'}
                    </span>

                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusCls}`}>
                      {statusLabel}
                    </span>

                    {isOverdueAny && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                        <AlertTriangle className="h-3 w-3" />
                        Trễ {r.minutesOverdue || 15}p{isOverduePaid ? ' • Đã cọc' : ''}
                      </span>
                    )}

                    {isGrace && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                        <Clock className="h-3 w-3" />
                        Ân hạn đến {holdUntilStr} (còn {r.minutesLeftToHold}p)
                      </span>
                    )}

                    {Number(r.extendedMinutes || 0) > 0 &&
                      (r.status === 'CONFIRMED' || r.status === 'PENDING_DEPOSIT') && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10.5px] font-bold text-sky-800">
                          +{r.extendedMinutes}p gia hạn
                        </span>
                      )}

                    {dispositionLabel && (
                      <span className="rounded-full bg-[#F3ECE1] px-2.5 py-0.5 text-[10.5px] font-bold text-[#5E4E45]">
                        {dispositionLabel}
                      </span>
                    )}

                    {r.assignedTable && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-extrabold text-sky-800">
                        <MapPin className="h-3 w-3" />
                        Giữ {r.assignedTable.name}
                      </span>
                    )}

                    {r.assignedStaff && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                        <UserCheck className="h-3 w-3" />
                        {r.assignedStaff.fullName}
                      </span>
                    )}

                    <span className="text-sm font-extrabold text-[#231914]">{r.guestName}</span>
                    <span className="font-mono text-xs text-[#746358]">{r.guestPhone}</span>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#5E4E45]">
                      <Clock className="h-3.5 w-3.5 text-[#8A796E]" />
                      {new Date(r.reservedAt).toLocaleString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#5E4E45]">
                      <Users className="h-3.5 w-3.5 text-[#8A796E]" />
                      {r.guestCount} khách • {r.zone}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {isPreOrder ? (
                      <div className="text-right text-xs">
                        <div className="font-extrabold tabular-nums text-[#DC531F]">
                          {formatVnd(r.preOrderTotal)}
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#746358]">
                          {itemCount} món • Cọc {formatVnd(r.depositAmount)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-[#8A796E]">0đ cọc</span>
                    )}

                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#5E4E45]">
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180 text-[#DC531F]' : ''
                        }`}
                      />
                    </span>
                  </div>
                </div>

                {/* Phần chi tiết đầy đủ — chỉ mở ra khi click */}
                {isExpanded && (
                  <div className="border-t border-[#EFE6DA] bg-[#FAF7F2]/50 p-4">
                    {isOverduePaid && (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                        <div className="flex items-center gap-2 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                          <span>
                            Khách trễ <b>{r.minutesOverdue} phút</b> nhưng{' '}
                            <b>đã cọc {formatVnd(r.depositAmount)}</b> — hệ thống{' '}
                            <b>không tự hủy</b>. Hãy gọi khách xác nhận, gia hạn hoặc nhả bàn bảo lưu cọc.
                          </span>
                        </div>
                        <a
                          href={`tel:${r.guestPhone}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-extrabold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                        >
                          <Phone className="h-3.5 w-3.5" /> Gọi {r.guestPhone}
                        </a>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5E4E45]">
                      <div className="flex flex-wrap items-center gap-4">
                        <span>
                          Giờ hẹn: <b>{new Date(r.reservedAt).toLocaleString('vi-VN')}</b>
                        </span>
                        {holdUntilStr &&
                          (r.status === 'CONFIRMED' || r.status === 'PENDING_DEPOSIT') && (
                            <span>
                              Giữ chỗ đến: <b className="text-[#231914]">{holdUntilStr}</b>
                              {Number(r.extendedMinutes || 0) > 0 && (
                                <span className="ml-1 text-sky-700">
                                  (đã gia hạn +{r.extendedMinutes}p)
                                </span>
                              )}
                            </span>
                          )}
                        {isPreOrder && r.cancelDeadline && (
                          <span>
                            Khóa tự hủy từ:{' '}
                            <b>{new Date(r.cancelDeadline).toLocaleString('vi-VN')}</b>
                          </span>
                        )}
                        {r.note && (
                          <span>
                            Ghi chú: <b className="text-[#231914]">{r.note}</b>
                          </span>
                        )}
                        {r.cancelReason && (
                          <span className="text-rose-700">
                            Lý do: <b>{r.cancelReason}</b>
                          </span>
                        )}
                      </div>

                      {r.status !== 'CANCELLED' &&
                        r.status !== 'CHECKED_IN' &&
                        r.status !== 'NO_SHOW' && (
                          <div className="flex flex-wrap gap-2">
                            {isManager && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setAssignError(null);
                                    setShowAllZonesInPicker(false);
                                    setPickedTableId(r.assignedTableId || null);
                                    setPickedStaffId(r.assignedStaffId || null);
                                    setAssigningRes(r);
                                  }}
                                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                                    r.assignedTable
                                      ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                                      : 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F] hover:bg-[#DC531F] hover:text-white'
                                  }`}
                                >
                                  <MapPin className="h-3.5 w-3.5" />
                                  {r.assignedTable
                                    ? `Đổi bàn (${r.assignedTable.name})`
                                    : 'Xếp bàn giữ chỗ'}
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => extendHold(r, 15)}
                                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  <Plus className="h-3.5 w-3.5" /> Gia hạn 15p
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => extendHold(r, 30)}
                                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  <Plus className="h-3.5 w-3.5" /> +30p
                                </button>

                                {r.assignedTable && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => releaseTableOnly(r)}
                                    className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" /> Nhả bàn (giữ cọc)
                                  </button>
                                )}

                                {isPreOrder && r.status === 'PENDING_DEPOSIT' && (
                                  <button
                                    disabled={isBusy}
                                    onClick={() => confirmDepositManual(r)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                                  >
                                    <QrCode className="h-3.5 w-3.5" /> Xác nhận đã cọc
                                  </button>
                                )}
                              </>
                            )}

                            <button
                              disabled={isBusy}
                              onClick={() => handleClickCheckIn(r)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Khách đã đến
                            </button>

                            {isManager && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleClickNoShow(r)}
                                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-zinc-100 px-3 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-800 hover:text-white disabled:opacity-50"
                                >
                                  <UserX className="h-3.5 w-3.5" /> Không đến
                                </button>

                                <button
                                  disabled={isBusy}
                                  onClick={() => updateStatus(r, 'CANCELLED')}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50"
                                >
                                  <XCircle className="h-3.5 w-3.5" /> Hủy
                                </button>
                              </>
                            )}
                          </div>
                        )}
                    </div>

                    {isPreOrder && (
                      <div className="mt-3 grid gap-3 lg:grid-cols-3">
                        <div className="rounded-2xl border border-[#EFE2D4] bg-white p-3.5 lg:col-span-2">
                          <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#DC531F]">
                            <UtensilsCrossed className="h-3.5 w-3.5" />
                            Món bếp cần chuẩn bị trước ({itemCount} món)
                          </div>
                          <div className="divide-y divide-[#F5EDE4] text-xs">
                            {(r.items || []).map((it: any) => (
                              <div key={it.id} className="flex items-center justify-between py-1.5">
                                <span className="font-semibold text-[#231914]">
                                  {it.qty}x {it.itemNameSnapshot}
                                </span>
                                <span className="font-bold tabular-nums text-[#5E4E45]">
                                  {formatVnd(it.unitPriceSnapshot * it.qty)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col justify-between rounded-2xl border border-[#EFE2D4] bg-white p-3.5 text-xs">
                          <div className="space-y-1.5">
                            <div className="flex justify-between text-[#5E4E45]">
                              <span>Tổng tiền món:</span>
                              <span className="font-bold tabular-nums text-[#231914]">
                                {formatVnd(r.preOrderTotal)}
                              </span>
                            </div>
                            <div className="flex justify-between font-bold text-[#DC531F]">
                              <span>Cọc VietQR (30%):</span>
                              <span className="tabular-nums">{formatVnd(r.depositAmount)}</span>
                            </div>
                            <div className="flex justify-between border-t border-[#F0E6DA] pt-1.5 font-extrabold text-emerald-700">
                              <span>Còn thu tại quán:</span>
                              <span className="tabular-nums">{formatVnd(remaining)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal chọn bàn giữ chỗ + Tùy chọn gán nhân viên phụ trách (cho VIP / Tiệc đông) */}
      {assigningRes && (() => {
        const activeTables = tables.filter((t) => t.status !== 'DISABLED');
        const zoneTables = activeTables.filter((t) => t.zone === assigningRes.zone);
        const listToShow =
          showAllZonesInPicker || zoneTables.length === 0 ? activeTables : zoneTables;
        const guestCount = Number(assigningRes.guestCount || 4);
        const isBusy = busyId === assigningRes.id;

        // Xác định ngày hẹn (YYYY-MM-DD theo giờ local) để ưu tiên nhân viên có ca trực ngày đó
        const resDateObj = new Date(assigningRes.reservedAt);
        const resDateIso = `${resDateObj.getFullYear()}-${String(resDateObj.getMonth() + 1).padStart(
          2,
          '0',
        )}-${String(resDateObj.getDate()).padStart(2, '0')}`;

        const shiftByUser = new Map<string, { shiftName: string; startTime: string; endTime: string }>();
        for (const s of schedules) {
          if (s.workDate === resDateIso) {
            const uid = s.userId || s.user?.id;
            if (uid && !shiftByUser.has(uid)) {
              shiftByUser.set(uid, {
                shiftName: s.shiftName || 'Ca trực',
                startTime: s.startTime || '',
                endTime: s.endTime || '',
              });
            }
          }
        }

        const eligibleStaff = staffList
          .filter((u) => u.isActive !== false && u.role === 'STAFF')
          .sort((a, b) => {
            const aShift = shiftByUser.has(a.id) ? 0 : 1;
            const bShift = shiftByUser.has(b.id) ? 0 : 1;
            if (aShift !== bShift) return aShift - bShift;
            return (a.fullName || '').localeCompare(b.fullName || '');
          });

        return (
          <div
            onClick={() => setAssigningRes(null)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
            >
              <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-4">
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#231914]">
                    Xếp bàn giữ chỗ • {assigningRes.guestName}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-[#746358]">
                    {assigningRes.code} • {guestCount} khách • Khu yêu cầu:{' '}
                    <span className="font-bold text-[#DC531F]">{assigningRes.zone}</span> •{' '}
                    {resDateObj.toLocaleString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: '2-digit',
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssigningRes(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[78vh] space-y-5 overflow-y-auto p-6">
                {assignError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                    {assignError}
                  </div>
                )}

                {/* Bước 1: Chọn bàn giữ chỗ */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#231914]">
                      1. Chọn bàn giữ chỗ (
                      {showAllZonesInPicker
                        ? `Tất cả ${activeTables.length} bàn`
                        : `Khu ${assigningRes.zone}: ${zoneTables.length} bàn`}
                      )
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllZonesInPicker((v) => !v)}
                      className="rounded-lg border border-[#DFD4C5] bg-white px-3 py-1 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                    >
                      {showAllZonesInPicker
                        ? `Chỉ xem khu ${assigningRes.zone}`
                        : 'Xem tất cả khu vực'}
                    </button>
                  </div>

                  {listToShow.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-white py-8 text-center text-xs font-semibold text-[#746358]">
                      Chưa có bàn khả dụng nào trong khu này.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {listToShow.map((t) => {
                        const isPicked = pickedTableId === t.id;
                        const heldByOther =
                          t.heldReservation && t.heldReservation.id !== assigningRes.id;
                        const fits = t.capacity >= guestCount;

                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPickedTableId(t.id)}
                            className={`flex flex-col items-start justify-between rounded-2xl border p-3 text-left transition disabled:opacity-50 ${
                              isPicked
                                ? 'border-2 border-[#DC531F] bg-[#FFF8F3] ring-2 ring-[#DC531F]/20'
                                : heldByOther
                                ? 'border-amber-300 bg-amber-50/70 hover:border-amber-400'
                                : 'border-[#E6DDD0] bg-white hover:border-[#DC531F] hover:shadow-sm'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="truncate font-display text-sm font-extrabold text-[#231914]">
                                {t.name}
                              </span>
                              {isPicked && (
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DC531F] text-white">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                              <span className="font-semibold text-[#746358]">{t.zone}</span>
                              <span>•</span>
                              <span
                                className={`font-bold tabular-nums ${
                                  fits ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {t.capacity} chỗ {fits ? '(Đủ)' : '(Nhỏ)'}
                              </span>
                            </div>

                            <div className="mt-2 w-full border-t border-[#F0E8DE] pt-1.5 text-[10.5px] font-bold">
                              {isPicked ? (
                                <span className="text-[#DC531F]">Đang chọn giữ chỗ</span>
                              ) : heldByOther ? (
                                <span className="text-amber-800">
                                  Đã giữ: {t.heldReservation?.guestName}
                                </span>
                              ) : t.status === 'OCCUPIED' || t.status === 'WAITING_PAYMENT' ? (
                                <span className="text-emerald-700">Đang có khách hiện tại</span>
                              ) : (
                                <span className="text-[#8A796E]">Bàn đang trống</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Bước 2: Nhân viên phụ trách (Tùy chọn — mặc định để trống) */}
                {eligibleStaff.length > 0 && (
                  <div className="space-y-2.5 rounded-2xl border border-[#EAE0D3] bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#231914]">
                        <UserCheck className="h-3.5 w-3.5 text-[#DC531F]" />
                        2. Nhân viên phụ trách (Tùy chọn)
                      </span>
                      <span className="text-[11px] font-semibold text-[#8A796E]">
                        Phù hợp Phòng VIP / tiệc đông
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {/* Mặc định để trống */}
                      <button
                        type="button"
                        onClick={() => setPickedStaffId(null)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                          !pickedStaffId
                            ? 'border-[#231914] bg-[#231914] font-bold text-white'
                            : 'border-[#E6DDD0] bg-[#FAF7F2] font-semibold text-[#5E4E45] hover:border-[#231914]/40'
                        }`}
                      >
                        <span>Mặc định (Ai rảnh đón)</span>
                        {!pickedStaffId && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>

                      {eligibleStaff.map((u) => {
                        const active = pickedStaffId === u.id;
                        const shift = shiftByUser.get(u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => setPickedStaffId(u.id)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                              active
                                ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F] ring-1 ring-[#DC531F]/30'
                                : 'border-[#E6DDD0] bg-white text-[#231914] hover:border-[#DC531F]/50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold">{u.fullName}</div>
                              <div
                                className={`truncate text-[10.5px] font-semibold ${
                                  shift ? 'text-emerald-700' : 'text-[#8A796E]'
                                }`}
                              >
                                {shift
                                  ? `Có ca ${shift.startTime}–${shift.endTime}`
                                  : 'Chưa xếp ca ngày hẹn'}
                              </div>
                            </div>
                            {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.8]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE0D3] pt-3">
                  {assigningRes.assignedTableId ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAssignTable(assigningRes, null, null)}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50"
                    >
                      Bỏ giữ chỗ bàn
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAssigningRes(null)}
                      className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-xs font-bold text-[#5E4E45]"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !pickedTableId}
                      onClick={() =>
                        handleAssignTable(assigningRes, pickedTableId, pickedStaffId)
                      }
                      className="rounded-xl bg-[#DC531F] px-5 py-2.5 text-xs font-extrabold text-white shadow-md shadow-[#DC531F]/25 hover:bg-[#B94114] disabled:opacity-50"
                    >
                      {isBusy ? 'Đang lưu...' : 'Lưu xếp bàn'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal chọn bàn trống để Check-in ngay (khi đơn chưa xếp bàn giữ chỗ hoặc bàn giữ chỗ đang có khách) */}
      {checkingInRes && (() => {
        const emptyTables = tables.filter((t) => t.status === 'EMPTY');
        const preferred = emptyTables.filter((t) => t.zone === checkingInRes.zone);
        const others = emptyTables.filter((t) => t.zone !== checkingInRes.zone);
        const ordered = [...preferred, ...others];
        const isBusy = busyId === checkingInRes.id;
        const isPre = checkingInRes.type === 'PRE_ORDER';

        return (
          <div
            onClick={() => setCheckingInRes(null)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
            >
              <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-4">
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#231914]">
                    Chọn bàn trống đón khách • {checkingInRes.guestName}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-[#746358]">
                    {checkingInRes.code} • {checkingInRes.guestCount} khách • Khu{' '}
                    <span className="font-bold text-[#DC531F]">{checkingInRes.zone}</span>
                    {isPre
                      ? ` • Tự động đổ ${checkingInRes.items?.length || 0} món & trừ cọc ${formatVnd(
                          checkingInRes.depositPaidAt ? checkingInRes.depositAmount : 0,
                        )}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCheckingInRes(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[70vh] space-y-4 overflow-y-auto p-6">
                {checkInError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                    {checkInError}
                  </div>
                )}

                {ordered.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-white py-10 text-center text-xs font-semibold text-[#746358]">
                    Hiện không còn bàn trống nào — vui lòng chốt 1 bàn trước khi đón khách.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {ordered.map((t) => {
                      const inZone = t.zone === checkingInRes.zone;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={isBusy}
                          onClick={() => executeCheckIn(checkingInRes, t.id)}
                          className={`rounded-2xl border p-3.5 text-left transition hover:border-emerald-500 hover:bg-emerald-50/40 disabled:opacity-50 ${
                            inZone
                              ? 'border-emerald-300 bg-white'
                              : 'border-[#E6DDD0] bg-white/80'
                          }`}
                        >
                          <div className="font-display text-sm font-extrabold text-[#231914]">
                            {t.name}
                          </div>
                          <div className="mt-0.5 text-[11px] font-semibold text-[#746358]">
                            {t.zone} • {t.capacity} chỗ
                          </div>
                          <div className="mt-2 text-[10.5px] font-bold text-emerald-700">
                            {inZone ? 'Đúng khu yêu cầu • Chọn →' : 'Khu khác • Chọn →'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal xác nhận No-show cho đơn ĐÃ CỌC / ĐÃ THANH TOÁN TRƯỚC */}
      {noShowModalRes && (
        <div
          onClick={() => setNoShowModalRes(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
          >
            <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-4">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#231914]">
                  Xác nhận không đến (No-show)
                </h3>
                <p className="mt-0.5 text-xs font-semibold text-[#746358]">
                  {noShowModalRes.code} • {noShowModalRes.guestName} • Đã cọc{' '}
                  <b className="text-[#DC531F]">{formatVnd(noShowModalRes.depositAmount)}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoShowModalRes(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F5EFE6] text-[#5E4E45] hover:bg-[#EAE0D3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#746358]">
                Chọn phương án xử lý tiền đã cọc / thanh toán
              </div>

              {(
                [
                  [
                    'FORFEITED',
                    'Không hoàn cọc (mất cọc giữ chỗ)',
                    'Áp dụng chuẩn cho cọc 30% sau khi đã quá giờ ân hạn & khóa hủy 2 giờ.',
                  ],
                  [
                    'PARTIAL_REFUND',
                    'Giữ 30% phí nguyên liệu • Hoàn phần chênh lệch (70%)',
                    'Phù hợp khi khách đã thanh toán 100% trước nhưng bếp chưa lên đủ món.',
                  ],
                  [
                    'REFUNDED',
                    'Hoàn cọc 100% (duyệt ngoại lệ)',
                    'Dùng cho trường hợp bất khả kháng được quản lý đồng ý hoàn đủ.',
                  ],
                ] as const
              ).map(([val, title, desc]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setNoShowDisposition(val)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    noShowDisposition === val
                      ? 'border-[#DC531F] bg-[#FFF8F3] ring-2 ring-[#DC531F]/15'
                      : 'border-[#E6DDD0] bg-white hover:border-[#C8B9A6]'
                  }`}
                >
                  <div className="text-sm font-extrabold text-[#231914]">{title}</div>
                  <div className="mt-0.5 text-xs text-[#746358]">{desc}</div>
                </button>
              ))}

              <input
                value={noShowReason}
                onChange={(e) => setNoShowReason(e.target.value)}
                placeholder="Ghi chú xác minh (VD: Gọi 3 lần không bắt máy sau 19:30)..."
                className="w-full rounded-xl border border-[#DFD4C5] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#DC531F]"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNoShowModalRes(null)}
                  className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-xs font-bold text-[#5E4E45] hover:bg-[#F5EFE6]"
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  disabled={busyId === noShowModalRes.id}
                  onClick={() =>
                    executeMarkNoShow(noShowModalRes, noShowDisposition, noShowReason)
                  }
                  className="rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Xác nhận No-show & Nhả bàn
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
