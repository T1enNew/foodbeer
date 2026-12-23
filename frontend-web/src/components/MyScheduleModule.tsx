import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LogIn,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

export interface StaffScheduleItem {
  id: string;
  userId: string;
  workDate: string; // YYYY-MM-DD
  shiftName: string;
  startTime: string;
  endTime: string;
  status: 'SCHEDULED' | 'CHECKED_IN' | 'COMPLETED' | 'OFF' | string;
  note?: string | null;
  user?: {
    id: string;
    username: string;
    fullName: string;
    role: string;
  };
}

interface Props {
  token: string;
  currentUserId: string;
  schedules: StaffScheduleItem[];
  onRefresh: () => void;
  onFlash: (msg: string) => void;
}

const DAY_NAMES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(base: Date): Date {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay(); // 0=CN, 1=T2...
  const diff = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatViDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  const label = dow === 0 ? 'Chủ nhật' : `Thứ ${dow + 1}`;
  return `${label}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  SCHEDULED: {
    label: 'Đã xếp ca',
    cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  },
  CHECKED_IN: {
    label: 'Đang trong ca',
    cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
  COMPLETED: {
    label: 'Hoàn thành',
    cls: 'bg-[#FAF7F2] text-[#5E4E45] ring-1 ring-[#E8DDD0]',
  },
  OFF: {
    label: 'Nghỉ phép',
    cls: 'bg-zinc-100 text-zinc-600 ring-1 ring-zinc-200',
  },
};

export default function MyScheduleModule({
  token,
  currentUserId,
  schedules,
  onRefresh,
  onFlash,
}: Props) {
  const todayStr = toYmd(new Date());
  const [weekOffset, setWeekOffset] = useState(0);
  const [listFilter, setListFilter] = useState<'upcoming' | 'all'>('upcoming');
  const [busyId, setBusyId] = useState<string | null>(null);

  const mySchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.userId === currentUserId)
        .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.startTime.localeCompare(b.startTime)),
    [schedules, currentUserId],
  );

  const todayShifts = useMemo(
    () => mySchedules.filter((s) => s.workDate === todayStr && s.status !== 'OFF'),
    [mySchedules, todayStr],
  );

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(new Date());
    monday.setDate(monday.getDate() + weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(monday);
      dt.setDate(monday.getDate() + i);
      const ymd = toYmd(dt);
      const shifts = mySchedules.filter((s) => s.workDate === ymd);
      return {
        ymd,
        dayName: DAY_NAMES[i],
        dayNum: dt.getDate(),
        monthNum: dt.getMonth() + 1,
        isToday: ymd === todayStr,
        shifts,
      };
    });
  }, [weekOffset, mySchedules, todayStr]);

  const weekRangeLabel = `${String(weekDays[0].dayNum).padStart(2, '0')}/${String(
    weekDays[0].monthNum,
  ).padStart(2, '0')} – ${String(weekDays[6].dayNum).padStart(2, '0')}/${String(
    weekDays[6].monthNum,
  ).padStart(2, '0')}`;

  const weekShiftCount = useMemo(
    () => weekDays.reduce((sum, d) => sum + d.shifts.filter((s) => s.status !== 'OFF').length, 0),
    [weekDays],
  );

  const listRows = useMemo(() => {
    if (listFilter === 'upcoming') {
      return mySchedules.filter((s) => s.workDate >= todayStr);
    }
    return [...mySchedules].reverse();
  }, [mySchedules, listFilter, todayStr]);

  const updateSelfStatus = async (shift: StaffScheduleItem, nextStatus: 'CHECKED_IN' | 'COMPLETED') => {
    setBusyId(shift.id);
    try {
      await apiFetch(`/admin/schedules/${shift.id}/self-status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status: nextStatus }),
      });
      onFlash(
        nextStatus === 'CHECKED_IN'
          ? `Đã chấm công vào ca "${shift.shiftName}"!`
          : `Đã đánh dấu hoàn thành ca "${shift.shiftName}"!`,
      );
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi chấm công: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Thẻ nổi bật: Ca làm của bạn hôm nay */}
      <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FCECE4] text-[#DC531F]">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#DC531F]">
                Ca làm hôm nay
              </div>
              <div className="font-display text-base font-extrabold text-[#231914]">
                {formatViDate(todayStr)}
              </div>
            </div>
          </div>

          <div className="rounded-full bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#5E4E45] ring-1 ring-[#E8DDD0]">
            Tuần này: <span className="text-[#DC531F]">{weekShiftCount} ca</span>
          </div>
        </div>

        {todayShifts.length === 0 ? (
          <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-dashed border-[#DFD4C5] bg-[#FAF7F2]/70 px-4 py-4 text-xs font-medium text-[#746358]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#DC531F]" />
            <span>
              Hôm nay bạn chưa được xếp ca làm việc nào. Lịch làm việc sẽ tự động cập nhật realtime
              ngay khi Quản lý phân ca.
            </span>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {todayShifts.map((sh) => {
              const st = STATUS_STYLE[sh.status] || STATUS_STYLE.SCHEDULED;
              const isBusy = busyId === sh.id;
              return (
                <div
                  key={sh.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DC531F]/25 bg-[#FFF8F3] p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-extrabold text-[#231914]">
                        {sh.shiftName}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${st.cls}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold tabular-nums text-[#5E4E45]">
                      <Clock className="h-3.5 w-3.5 text-[#DC531F]" />
                      {sh.startTime} – {sh.endTime}
                    </div>
                    {sh.note && <p className="mt-1 text-xs text-[#746358]">Ghi chú: {sh.note}</p>}
                  </div>

                  <div className="flex items-center gap-2">
                    {sh.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateSelfStatus(sh, 'CHECKED_IN')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC531F] px-3.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#B94114] disabled:opacity-50"
                      >
                        <LogIn className="h-3.5 w-3.5" /> Vào ca
                      </button>
                    )}
                    {sh.status === 'CHECKED_IN' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateSelfStatus(sh, 'COMPLETED')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Kết ca
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lịch tuần 7 ngày trực quan */}
      <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-[#231914]">
              Lịch làm việc theo tuần
            </h3>
            <p className="text-xs text-[#746358]">Tuần {weekRangeLabel}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E6DACD] bg-[#FAF7F2] text-[#231914] hover:border-[#DC531F]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className="h-8 rounded-xl border border-[#E6DACD] bg-white px-3 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              Tuần này
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E6DACD] bg-[#FAF7F2] text-[#231914] hover:border-[#DC531F]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {weekDays.map((day) => (
            <div
              key={day.ymd}
              className={`flex min-h-[120px] flex-col rounded-2xl border p-3 transition ${
                day.isToday
                  ? 'border-[#DC531F] bg-[#FFF8F3] ring-2 ring-[#DC531F]/15'
                  : 'border-[#EFE6DA] bg-[#FAF7F2]/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[11px] font-extrabold ${
                    day.isToday ? 'text-[#DC531F]' : 'text-[#8A796E]'
                  }`}
                >
                  {day.dayName}
                </span>
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${
                    day.isToday ? 'bg-[#DC531F] text-white' : 'text-[#231914]'
                  }`}
                >
                  {day.dayNum}
                </span>
              </div>

              <div className="mt-2.5 flex flex-1 flex-col gap-1.5">
                {day.shifts.length === 0 ? (
                  <div className="my-auto text-center text-[11px] text-[#B3A498]">Trống</div>
                ) : (
                  day.shifts.map((sh) => {
                    const st = STATUS_STYLE[sh.status] || STATUS_STYLE.SCHEDULED;
                    return (
                      <div
                        key={sh.id}
                        className="rounded-xl border border-[#E8DDD0] bg-white p-2 text-[11px] shadow-sm"
                      >
                        <div className="truncate font-extrabold text-[#231914]">{sh.shiftName}</div>
                        <div className="mt-0.5 font-mono text-[10px] font-semibold text-[#746358]">
                          {sh.startTime}-{sh.endTime}
                        </div>
                        <span
                          className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${st.cls}`}
                        >
                          {st.label}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Danh sách chi tiết các ca */}
      <div className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE6DA] px-5 py-3.5">
          <h3 className="font-display text-sm font-extrabold text-[#231914]">
            Chi tiết lịch ca ({listRows.length})
          </h3>
          <div className="flex gap-1.5">
            {(
              [
                ['upcoming', 'Sắp tới'],
                ['all', 'Tất cả lịch sử'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setListFilter(k)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  listFilter === k
                    ? 'bg-[#231914] text-white'
                    : 'bg-[#FAF7F2] text-[#6B5B51] hover:bg-[#EFE6DA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {listRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#8A796E]">
            Chưa có lịch ca nào trong mục này.
          </div>
        ) : (
          <div className="divide-y divide-[#F3ECE1]">
            {listRows.map((sh) => {
              const st = STATUS_STYLE[sh.status] || STATUS_STYLE.SCHEDULED;
              const isToday = sh.workDate === todayStr;
              return (
                <div
                  key={sh.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 ${
                    isToday ? 'bg-[#FFF8F3]/60' : 'hover:bg-[#FAF7F2]/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={`rounded-xl px-2.5 py-1 text-xs font-extrabold ${
                        isToday
                          ? 'bg-[#DC531F] text-white'
                          : 'bg-[#FAF7F2] text-[#231914] ring-1 ring-[#E8DDD0]'
                      }`}
                    >
                      {formatViDate(sh.workDate)}
                    </span>
                    <div>
                      <div className="text-sm font-extrabold text-[#231914]">{sh.shiftName}</div>
                      <div className="text-xs font-semibold tabular-nums text-[#746358]">
                        {sh.startTime} – {sh.endTime}
                        {sh.note ? ` • ${sh.note}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${st.cls}`}>
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
