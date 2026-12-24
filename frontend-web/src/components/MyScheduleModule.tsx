import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  LogIn,
  StickyNote,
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
  const dow = d.getDay();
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

function formatShortDay(ymd: string): { weekday: string; dayMonth: string } {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return { weekday: '', dayMonth: ymd };
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  return {
    weekday: dow === 0 ? 'CN' : `T${dow + 1}`,
    dayMonth: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
  };
}

function calcShiftHours(startTime: string, endTime: string): number {
  const [sh, sm] = (startTime || '').split(':').map(Number);
  const [eh, em] = (endTime || '').split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return 0;
  const startMin = sh * 60 + (sm || 0);
  let endMin = eh * 60 + (em || 0);
  if (endMin <= startMin) endMin += 24 * 60;
  return Math.round(((endMin - startMin) / 60) * 10) / 10;
}

function formatHours(h: number): string {
  if (h <= 0) return '0g';
  return Number.isInteger(h) ? `${h}g` : `${h.toFixed(1)}g`;
}

const STATUS_META: Record<
  string,
  { label: string; badgeCls: string; barCls: string; dotCls: string }
> = {
  SCHEDULED: {
    label: 'Đã xếp ca',
    badgeCls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
    barCls: 'bg-sky-500',
    dotCls: 'bg-sky-500',
  },
  CHECKED_IN: {
    label: 'Đang trong ca',
    badgeCls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    barCls: 'bg-emerald-500',
    dotCls: 'bg-emerald-500',
  },
  COMPLETED: {
    label: 'Hoàn thành',
    badgeCls: 'bg-[#F3ECE1] text-[#5C4F46] ring-1 ring-[#E2D8CA]',
    barCls: 'bg-[#8A796E]',
    dotCls: 'bg-[#8A796E]',
  },
  OFF: {
    label: 'Nghỉ phép',
    badgeCls: 'bg-zinc-100 text-zinc-600 ring-1 ring-zinc-200',
    barCls: 'bg-zinc-300',
    dotCls: 'bg-zinc-400',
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
  const [selectedYmd, setSelectedYmd] = useState<string>(todayStr);
  const [listTab, setListTab] = useState<'week' | 'upcoming' | 'all'>('week');
  const [busyId, setBusyId] = useState<string | null>(null);

  const mySchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.userId === currentUserId)
        .sort(
          (a, b) =>
            a.workDate.localeCompare(b.workDate) || a.startTime.localeCompare(b.startTime),
        ),
    [schedules, currentUserId],
  );

  const todayShifts = useMemo(
    () => mySchedules.filter((s) => s.workDate === todayStr && s.status !== 'OFF'),
    [mySchedules, todayStr],
  );

  const nextUpcomingShift = useMemo(
    () => mySchedules.find((s) => s.workDate > todayStr && s.status !== 'OFF') || null,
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

  const weekStats = useMemo(() => {
    const workShifts = weekDays.flatMap((d) => d.shifts.filter((s) => s.status !== 'OFF'));
    const totalHours = workShifts.reduce(
      (sum, s) => sum + calcShiftHours(s.startTime, s.endTime),
      0,
    );
    const completed = workShifts.filter((s) => s.status === 'COMPLETED').length;
    return {
      shiftCount: workShifts.length,
      totalHours: Math.round(totalHours * 10) / 10,
      completed,
    };
  }, [weekDays]);

  // Ngày đang chọn hiển thị ở Agenda mobile (mặc định nằm trong tuần đang xem)
  const effectiveSelectedYmd = useMemo(() => {
    const inWeek = weekDays.some((d) => d.ymd === selectedYmd);
    if (inWeek) return selectedYmd;
    const todayInWeek = weekDays.find((d) => d.isToday);
    return todayInWeek ? todayInWeek.ymd : weekDays[0].ymd;
  }, [weekDays, selectedYmd]);

  const selectedDayObj = useMemo(
    () => weekDays.find((d) => d.ymd === effectiveSelectedYmd) || weekDays[0],
    [weekDays, effectiveSelectedYmd],
  );

  const listRows = useMemo(() => {
    if (listTab === 'week') {
      const start = weekDays[0].ymd;
      const end = weekDays[6].ymd;
      return mySchedules.filter((s) => s.workDate >= start && s.workDate <= end);
    }
    if (listTab === 'upcoming') {
      return mySchedules.filter((s) => s.workDate >= todayStr);
    }
    return [...mySchedules].reverse();
  }, [mySchedules, listTab, weekDays, todayStr]);

  const updateSelfStatus = async (
    shift: StaffScheduleItem,
    nextStatus: 'CHECKED_IN' | 'COMPLETED',
  ) => {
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
          : `Đã ghi nhận hoàn thành ca "${shift.shiftName}"!`,
      );
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi chấm công: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const activeToday =
    todayShifts.find((s) => s.status === 'CHECKED_IN') ||
    todayShifts.find((s) => s.status === 'SCHEDULED') ||
    todayShifts[0] ||
    null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. THẺ TỔNG QUAN CA HÔM NAY & THỐNG KÊ TUẦN */}
      <section className="overflow-hidden rounded-2xl border border-[#2C211C] bg-gradient-to-br from-[#1C1613] via-[#2A201B] to-[#3B2A22] p-5 text-white shadow-md">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-md bg-white/12 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Lịch làm việc cá nhân</span>
            </div>
            <h2 className="mt-2.5 font-display text-xl font-bold tracking-tight sm:text-2xl">
              {formatViDate(todayStr)}
            </h2>
            <p className="mt-0.5 text-xs text-white/75">
              {activeToday
                ? activeToday.status === 'CHECKED_IN'
                  ? `Bạn đang trực ${activeToday.shiftName} (${activeToday.startTime} – ${activeToday.endTime}).`
                  : activeToday.status === 'COMPLETED'
                  ? `Bạn đã hoàn thành ca làm việc hôm nay.`
                  : `Hôm nay có ${todayShifts.length} ca trực — nhớ bấm Vào ca đúng giờ.`
                : nextUpcomingShift
                ? `Hôm nay bạn nghỉ • Ca gần nhất: ${formatViDate(nextUpcomingShift.workDate)} (${nextUpcomingShift.startTime} – ${nextUpcomingShift.endTime}).`
                : 'Hôm nay bạn không có ca trực được phân công.'}
            </p>
          </div>

          {/* 3 chỉ số tuần gọn gàng */}
          <div className="grid grid-cols-3 gap-2 sm:shrink-0">
            <div className="rounded-xl border border-white/12 bg-white/8 px-3 py-2 text-center">
              <div className="font-display text-lg font-bold tabular-nums text-white">
                {weekStats.shiftCount}
              </div>
              <div className="text-[10.5px] text-white/70">Ca tuần này</div>
            </div>
            <div className="rounded-xl border border-white/12 bg-white/8 px-3 py-2 text-center">
              <div className="font-display text-lg font-bold tabular-nums text-amber-300">
                {formatHours(weekStats.totalHours)}
              </div>
              <div className="text-[10.5px] text-white/70">Tổng giờ</div>
            </div>
            <div className="rounded-xl border border-white/12 bg-white/8 px-3 py-2 text-center">
              <div className="font-display text-lg font-bold tabular-nums text-emerald-300">
                {weekStats.completed}/{weekStats.shiftCount}
              </div>
              <div className="text-[10.5px] text-white/70">Hoàn thành</div>
            </div>
          </div>
        </div>

        {/* Các ca hôm nay (nếu có) kèm nút chấm công 1 chạm */}
        {todayShifts.length > 0 && (
          <div className="mt-4 grid gap-2.5 border-t border-white/12 pt-4 sm:grid-cols-2">
            {todayShifts.map((sh) => {
              const st = STATUS_META[sh.status] || STATUS_META.SCHEDULED;
              const hours = calcShiftHours(sh.startTime, sh.endTime);
              const isBusy = busyId === sh.id;
              return (
                <div
                  key={sh.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-black/25 p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-white">
                        {sh.shiftName}
                      </span>
                      <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs tabular-nums text-amber-200">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {sh.startTime} – {sh.endTime} ({formatHours(hours)})
                      </span>
                    </div>
                    {sh.note && (
                      <div className="mt-1 text-[11px] text-white/70">Ghi chú: {sh.note}</div>
                    )}
                  </div>

                  {sh.status === 'SCHEDULED' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void updateSelfStatus(sh, 'CHECKED_IN')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DC531F] px-3.5 text-xs font-semibold text-white transition hover:bg-[#B94114] disabled:opacity-50"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Vào ca
                    </button>
                  )}
                  {sh.status === 'CHECKED_IN' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void updateSelfStatus(sh, 'COMPLETED')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Kết ca
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. LỊCH TUẦN 7 NGÀY — DẢI NGANG CÂN ĐỐI TRÊN MOBILE + BẢNG 7 CỘT TRÊN DESKTOP */}
      <section className="rounded-2xl border border-[#EAE2D7] bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="font-display text-base font-bold text-[#1C1613]">
              Lịch làm việc theo tuần
            </h3>
            <p className="text-xs text-[#7A6A5F] tabular-nums">Tuần {weekRangeLabel}</p>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Tuần trước"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekOffset(0);
                setSelectedYmd(todayStr);
              }}
              className="h-8 rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3 text-xs font-semibold text-[#1C1613] transition hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              Tuần này
            </button>
            <button
              type="button"
              aria-label="Tuần sau"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* MOBILE & TABLET (< lg): Dải 7 ngày cân đối trên đúng 1 hàng + Agenda ngày đang chọn */}
        <div className="mt-4 lg:hidden">
          <div className="grid grid-cols-7 gap-1">
            {weekDays.map((day) => {
              const workShifts = day.shifts.filter((s) => s.status !== 'OFF');
              const hasWork = workShifts.length > 0;
              const selected = effectiveSelectedYmd === day.ymd;
              return (
                <button
                  key={day.ymd}
                  type="button"
                  onClick={() => setSelectedYmd(day.ymd)}
                  className={`flex flex-col items-center rounded-xl border py-2 transition-all ${
                    selected
                      ? 'border-[#1C1613] bg-[#1C1613] text-white shadow-sm'
                      : day.isToday
                      ? 'border-[#DC531F] bg-[#FFF5EE] text-[#1C1613]'
                      : hasWork
                      ? 'border-emerald-200 bg-emerald-50/70 text-[#1C1613]'
                      : 'border-transparent bg-[#FAF7F2] text-[#7A6A5F]'
                  }`}
                >
                  <span
                    className={`text-[10px] font-semibold ${
                      selected
                        ? 'text-white/75'
                        : day.isToday
                        ? 'text-[#DC531F]'
                        : 'text-[#8A796E]'
                    }`}
                  >
                    {day.dayName}
                  </span>
                  <span className="mt-0.5 text-sm font-bold tabular-nums">{day.dayNum}</span>
                  <div className="mt-1.5 flex h-1.5 items-center justify-center gap-0.5">
                    {hasWork ? (
                      workShifts.slice(0, 3).map((sh) => {
                        const meta = STATUS_META[sh.status] || STATUS_META.SCHEDULED;
                        return (
                          <span
                            key={sh.id}
                            className={`h-1.5 w-1.5 rounded-full ${
                              selected ? 'bg-amber-300' : meta.dotCls
                            }`}
                          />
                        );
                      })
                    ) : (
                      <span
                        className={`h-0.5 w-2.5 rounded-full ${
                          selected ? 'bg-white/30' : 'bg-[#D8CEC2]'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Thẻ chi tiết ngày đang chọn */}
          <div
            key={selectedDayObj.ymd}
            className="animate-panel-in mt-3.5 rounded-xl border border-[#EFE8DF] bg-[#FAF7F2] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#1C1613]">
                {formatViDate(selectedDayObj.ymd)}
              </div>
              {selectedDayObj.isToday && (
                <span className="rounded-md bg-[#FCECE4] px-2 py-0.5 text-[10px] font-bold text-[#DC531F]">
                  Hôm nay
                </span>
              )}
            </div>

            {selectedDayObj.shifts.length === 0 ? (
              <div className="mt-2.5 flex items-center gap-2.5 rounded-lg bg-white px-3 py-2.5 text-xs text-[#7A6A5F]">
                <Coffee className="h-4 w-4 shrink-0 text-[#B4A698]" />
                <span>Không có ca làm việc trong ngày này.</span>
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                {selectedDayObj.shifts.map((sh) => {
                  const st = STATUS_META[sh.status] || STATUS_META.SCHEDULED;
                  const hours = calcShiftHours(sh.startTime, sh.endTime);
                  const isBusy = busyId === sh.id;
                  return (
                    <div
                      key={sh.id}
                      className="flex overflow-hidden rounded-xl border border-[#EAE2D7] bg-white"
                    >
                      <div className={`w-1 shrink-0 ${st.barCls}`} />
                      <div className="flex flex-1 flex-wrap items-center justify-between gap-2.5 p-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#1C1613]">
                              {sh.shiftName}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${st.badgeCls}`}
                            >
                              {st.label}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold tabular-nums text-[#DC531F]">
                            <Clock className="h-3.5 w-3.5" />
                            <span>
                              {sh.startTime} – {sh.endTime} • {formatHours(hours)}
                            </span>
                          </div>
                          {sh.note && (
                            <div className="mt-1 flex items-start gap-1 text-[11.5px] text-[#6B5B51]">
                              <StickyNote className="mt-0.5 h-3 w-3 shrink-0 text-[#9A8B7E]" />
                              <span>{sh.note}</span>
                            </div>
                          )}
                        </div>

                        {selectedDayObj.isToday && sh.status === 'SCHEDULED' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void updateSelfStatus(sh, 'CHECKED_IN')}
                            className="h-8 rounded-lg bg-[#DC531F] px-3 text-xs font-semibold text-white hover:bg-[#B94114]"
                          >
                            Vào ca
                          </button>
                        )}
                        {sh.status === 'CHECKED_IN' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void updateSelfStatus(sh, 'COMPLETED')}
                            className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Kết ca
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* DESKTOP (lg+): Bảng 7 cột gọn sắc nét */}
        <div className="mt-4 hidden grid-cols-7 gap-2 lg:grid">
          {weekDays.map((day) => {
            const hasWork = day.shifts.some((s) => s.status !== 'OFF');
            return (
              <div
                key={day.ymd}
                className={`flex min-h-[126px] flex-col rounded-xl border p-2.5 transition ${
                  day.isToday
                    ? 'border-[#DC531F] bg-[#FFF8F3]'
                    : hasWork
                    ? 'border-[#EAE2D7] bg-white'
                    : 'border-[#F2EAE0] bg-[#FAF7F2]/65'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[#F2EAE0] pb-2">
                  <span
                    className={`text-[11px] font-bold ${
                      day.isToday ? 'text-[#DC531F]' : 'text-[#8A796E]'
                    }`}
                  >
                    {day.dayName}
                  </span>
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                      day.isToday
                        ? 'bg-[#DC531F] text-white'
                        : 'text-[#1C1613]'
                    }`}
                  >
                    {day.dayNum}
                  </span>
                </div>

                <div className="mt-2 flex flex-1 flex-col gap-1.5">
                  {day.shifts.length === 0 ? (
                    <div className="my-auto text-center text-[11px] text-[#B8AAA0]">Nghỉ</div>
                  ) : (
                    day.shifts.map((sh) => {
                      const st = STATUS_META[sh.status] || STATUS_META.SCHEDULED;
                      return (
                        <div
                          key={sh.id}
                          className="relative overflow-hidden rounded-lg border border-[#EAE2D7] bg-[#FAF7F2] py-2 pl-2.5 pr-2 text-[11px]"
                        >
                          <div className={`absolute inset-y-0 left-0 w-1 ${st.barCls}`} />
                          <div className="truncate font-bold text-[#1C1613]">{sh.shiftName}</div>
                          <div className="mt-0.5 text-[10.5px] font-semibold tabular-nums text-[#5C4F46]">
                            {sh.startTime} – {sh.endTime}
                          </div>
                          {sh.note && (
                            <div className="mt-0.5 truncate text-[10px] text-[#8A796E]">
                              {sh.note}
                            </div>
                          )}
                          <span
                            className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${st.badgeCls}`}
                          >
                            {st.label}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. DANH SÁCH CHI TIẾT CÁC CA */}
      <section className="overflow-hidden rounded-2xl border border-[#EAE2D7] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#F2EAE0] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#DC531F]" />
            <h3 className="font-display text-sm font-bold text-[#1C1613]">
              Danh sách ca làm việc ({listRows.length})
            </h3>
          </div>

          <div className="flex rounded-lg bg-[#FAF7F2] p-0.5 ring-1 ring-[#EAE2D7]">
            {(
              [
                ['week', 'Tuần đang xem'],
                ['upcoming', 'Sắp tới'],
                ['all', 'Tất cả'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setListTab(k)}
                className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition ${
                  listTab === k
                    ? 'bg-[#1C1613] text-white shadow-sm'
                    : 'text-[#6B5B51] hover:text-[#1C1613]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {listRows.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#FAF7F2] text-[#B4A698]">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div className="mt-2.5 text-sm font-semibold text-[#1C1613]">
              Chưa có ca làm việc nào
            </div>
            <p className="mt-1 text-xs text-[#8A796E]">
              Khi Quản lý phân công lịch ca, lịch trực của bạn sẽ xuất hiện đầy đủ tại đây.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#F2EAE0]">
            {listRows.map((sh) => {
              const st = STATUS_META[sh.status] || STATUS_META.SCHEDULED;
              const isToday = sh.workDate === todayStr;
              const { weekday, dayMonth } = formatShortDay(sh.workDate);
              const hours = calcShiftHours(sh.startTime, sh.endTime);
              const isBusy = busyId === sh.id;

              return (
                <div
                  key={sh.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 ${
                    isToday ? 'bg-[#FFF8F3]/75' : 'hover:bg-[#FAF7F2]/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-11 w-12 shrink-0 flex-col items-center justify-center rounded-xl border text-center ${
                        isToday
                          ? 'border-[#DC531F] bg-[#DC531F] text-white'
                          : 'border-[#E6DDD0] bg-[#FAF7F2] text-[#1C1613]'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-semibold ${
                          isToday ? 'text-white/85' : 'text-[#8A796E]'
                        }`}
                      >
                        {weekday}
                      </span>
                      <span className="text-xs font-bold tabular-nums">{dayMonth}</span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#1C1613]">{sh.shiftName}</span>
                        {isToday && (
                          <span className="rounded bg-[#FCECE4] px-1.5 py-0.5 text-[10px] font-bold text-[#DC531F]">
                            Hôm nay
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B5B51]">
                        <span className="font-semibold tabular-nums text-[#DC531F]">
                          {sh.startTime} – {sh.endTime} ({formatHours(hours)})
                        </span>
                        {sh.note && <span className="truncate">• {sh.note}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${st.badgeCls}`}>
                      {st.label}
                    </span>
                    {isToday && sh.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateSelfStatus(sh, 'CHECKED_IN')}
                        className="h-8 rounded-lg bg-[#DC531F] px-3 text-xs font-semibold text-white hover:bg-[#B94114]"
                      >
                        Vào ca
                      </button>
                    )}
                    {sh.status === 'CHECKED_IN' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateSelfStatus(sh, 'COMPLETED')}
                        className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Kết ca
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
