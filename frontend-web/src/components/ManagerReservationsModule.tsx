import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  QrCode,
  Search,
  Sparkles,
  Users,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatVnd } from '@/lib/api';

interface Props {
  token: string;
  reservations: any[];
  onRefresh: () => void;
  onFlash: (msg: string) => void;
}

type FilterMode = 'ALL' | 'STANDARD' | 'PRE_ORDER' | 'PENDING_DEPOSIT' | 'CONFIRMED';

export default function ManagerReservationsModule({
  token,
  reservations,
  onRefresh,
  onFlash,
}: Props) {
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const active = reservations.filter((r) => r.status !== 'CANCELLED');
    const standardCount = active.filter((r) => r.type === 'STANDARD').length;
    const preOrderCount = active.filter((r) => r.type === 'PRE_ORDER').length;
    const paidDepositSum = reservations
      .filter((r) => r.type === 'PRE_ORDER' && r.depositPaidAt && r.status !== 'CANCELLED')
      .reduce((s, r) => s + Number(r.depositAmount || 0), 0);
    return {
      total: active.length,
      standardCount,
      preOrderCount,
      paidDepositSum,
    };
  }, [reservations]);

  const filtered = useMemo(() => {
    return reservations.filter((r) => {
      if (filter === 'STANDARD' && r.type !== 'STANDARD') return false;
      if (filter === 'PRE_ORDER' && r.type !== 'PRE_ORDER') return false;
      if (filter === 'PENDING_DEPOSIT' && r.status !== 'PENDING_DEPOSIT') return false;
      if (filter === 'CONFIRMED' && r.status !== 'CONFIRMED') return false;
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

  return (
    <div className="space-y-6">
      {/* Thống kê nhanh 4 ô */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
          <div className="text-xs font-semibold text-[#746358]">Lịch đặt đang hiệu lực</div>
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
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5">
          <div className="text-xs font-bold text-emerald-800">Tiền cọc VietQR đã thu</div>
          <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-emerald-700">
            {formatVnd(stats.paidDepositSum)}
          </div>
        </div>
      </div>

      {/* Bộ lọc + tìm kiếm */}
      <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', `Tất cả (${reservations.length})`],
                ['STANDARD', '🪑 Đặt bàn thường'],
                ['PRE_ORDER', '🍽️ Đặt bàn + Chọn món'],
                ['PENDING_DEPOSIT', '⏳ Chờ cọc QR'],
                ['CONFIRMED', '✅ Đã xác nhận'],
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
                      : 'bg-[#231914] text-white'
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
        <div className="space-y-4">
          {filtered.map((r) => {
            const isPreOrder = r.type === 'PRE_ORDER';
            const isBusy = busyId === r.id;
            const remaining = Math.max(0, Number(r.preOrderTotal || 0) - Number(r.depositAmount || 0));

            if (!isPreOrder) {
              /* ========== CARD 1: ĐẶT BÀN THƯỜNG — GỌN NHẸ, NỀN TRẮNG VIỀN TRÁI ĐEN ========== */
              return (
                <div
                  key={r.id}
                  className="rounded-3xl border border-[#E8DDD0] border-l-[6px] border-l-[#231914] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#231914]">
                          {r.code}
                        </span>
                        <span className="rounded-full bg-[#F3ECE1] px-3 py-0.5 text-xs font-bold text-[#231914]">
                          🪑 Đặt bàn thường • 0đ cọc
                        </span>
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                            r.status === 'CONFIRMED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.status === 'CHECKED_IN'
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>

                      <div className="text-base font-extrabold text-[#231914]">
                        {r.guestName}{' '}
                        <span className="font-mono text-sm font-semibold text-[#746358]">
                          • {r.guestPhone}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[#5E4E45]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#8A796E]" />
                          {new Date(r.reservedAt).toLocaleString('vi-VN')}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-[#8A796E]" />
                          {r.guestCount} khách • {r.zone}
                        </span>
                        {r.note && <span className="text-[#746358]">Ghi chú: {r.note}</span>}
                      </div>
                    </div>

                    {r.status !== 'CANCELLED' && r.status !== 'CHECKED_IN' && (
                      <div className="flex gap-2">
                        <button
                          disabled={isBusy}
                          onClick={() => updateStatus(r, 'CHECKED_IN')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Khách đã đến
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={() => updateStatus(r, 'CANCELLED')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50"
                        >
                          <XCircle className="h-4 w-4" /> Hủy
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            /* ========== CARD 2: ĐẶT BÀN + CHỌN MÓN — NỔI BẬT TERRACOTTA, CÓ BẢNG MÓN & CỌC QR ========== */
            return (
              <div
                key={r.id}
                className="rounded-3xl border border-[#F0CCB5] border-l-[6px] border-l-[#DC531F] bg-gradient-to-br from-white via-[#FFFBF7] to-[#FFF4EB] p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#DC531F]">
                        {r.code}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#DC531F] px-3 py-0.5 text-xs font-bold text-white">
                        <Sparkles className="h-3 w-3" /> Đặt bàn + Chọn món
                      </span>
                      <span
                        className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                          r.status === 'PENDING_DEPOSIT'
                            ? 'bg-amber-100 text-amber-800'
                            : r.status === 'CONFIRMED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'CHECKED_IN'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {r.status === 'PENDING_DEPOSIT'
                          ? '⏳ Chờ chuyển khoản cọc'
                          : r.status === 'CONFIRMED'
                          ? '✅ Đã nhận cọc VietQR'
                          : r.status}
                      </span>
                    </div>

                    <div className="text-base font-extrabold text-[#231914]">
                      {r.guestName}{' '}
                      <span className="font-mono text-sm font-semibold text-[#746358]">
                        • {r.guestPhone}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[#5E4E45]">
                      <span className="inline-flex items-center gap-1 text-[#DC531F]">
                        <Clock className="h-3.5 w-3.5" />
                        Giờ hẹn: {new Date(r.reservedAt).toLocaleString('vi-VN')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {r.guestCount} khách • {r.zone}
                      </span>
                      <span className="text-[#8A796E]">
                        Khóa tự hủy từ: {new Date(r.cancelDeadline).toLocaleString('vi-VN')}
                      </span>
                    </div>
                  </div>

                  {r.status !== 'CANCELLED' && r.status !== 'CHECKED_IN' && (
                    <div className="flex flex-wrap gap-2">
                      {r.status === 'PENDING_DEPOSIT' && (
                        <button
                          disabled={isBusy}
                          onClick={() => confirmDepositManual(r)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                        >
                          <QrCode className="h-4 w-4" /> Xác nhận đã cọc
                        </button>
                      )}
                      <button
                        disabled={isBusy}
                        onClick={() => updateStatus(r, 'CHECKED_IN')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Khách đã đến
                      </button>
                      <button
                        disabled={isBusy}
                        onClick={() => updateStatus(r, 'CANCELLED')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" /> Hủy
                      </button>
                    </div>
                  )}
                </div>

                {/* Khối bảng món đặt trước + Tài chính cọc */}
                <div className="mt-4 grid gap-3 lg:grid-cols-3">
                  <div className="rounded-2xl border border-[#EFE2D4] bg-white p-3.5 lg:col-span-2">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#DC531F]">
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      Món bếp cần chuẩn bị trước ({r.items?.length || 0} món)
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
                    {r.note && (
                      <div className="mt-2 rounded-lg bg-[#FAF7F2] px-2.5 py-1.5 text-[11px] text-[#6E5E53]">
                        Ghi chú: {r.note}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
