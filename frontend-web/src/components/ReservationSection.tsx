import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Minus,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { API_URL, apiFetch, formatVnd, getCustomerSession } from '@/lib/api';
import MenuImageLightbox, { PreviewMenuItem } from '@/components/MenuImageLightbox';

export interface PublicZoneSpace {
  id?: string;
  name: string;
  tag: string;
  capacityText: string;
  shortDesc?: string;
  description?: string;
  imageUrl?: string;
}

const FALLBACK_ZONES: PublicZoneSpace[] = [
  {
    name: 'Sân vườn',
    tag: 'Phổ biến',
    capacityText: '4 – 8 khách',
    shortDesc: 'Không gian mở, đèn vàng thoáng mát',
    description:
      'Khu vực ngoài trời rộng rãi dưới ánh đèn vàng ấm áp, đón gió tự nhiên — rất hợp tụ họp nhóm bạn.',
    imageUrl:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'Phòng lạnh',
    tag: 'Gia đình',
    capacityText: '4 – 10 khách',
    shortDesc: 'Điều hòa mát sâu, nhạc nhẹ ấm cúng',
    description:
      'Không gian trong nhà máy lạnh êm dịu, bàn ghế gỗ ấm cúng — lý tưởng cho gia đình, hẹn hò.',
    imageUrl:
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'Phòng VIP',
    tag: 'Riêng tư',
    capacityText: '10 – 16 khách',
    shortDesc: 'Cách âm riêng biệt, phục vụ riêng',
    description:
      'Phòng kín sang trọng cách âm tốt với bàn tiệc lớn 10–16 khách, có nhân viên chăm sóc riêng.',
    imageUrl:
      'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=800&q=80',
  },
];

function resolveMediaUrl(url?: string) {
  if (!url) return '';
  return url.startsWith('http') ? url : `${API_URL}${url}`;
}

export interface PublicMenuItem {
  id: string;
  category: string;
  name: string;
  description?: string;
  imageUrl?: string;
  unit: string;
  price: number;
  station: 'KITCHEN' | 'BAR';
  isAvailable: boolean;
  requireConfirm?: boolean;
}

interface ReservationData {
  id: string;
  code: string;
  type: 'STANDARD' | 'PRE_ORDER';
  status: 'PENDING_DEPOSIT' | 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED' | 'NO_SHOW';
  guestName: string;
  guestPhone: string;
  guestCount: number;
  zone: string;
  reservedAt: string;
  note?: string;
  preOrderTotal: number;
  depositAmount: number;
  depositPaidAt?: string;
  cancelDeadline: string;
  canSelfCancel: boolean;
  minutesUntilDeadline: number;
  items?: {
    id: string;
    itemNameSnapshot: string;
    unitPriceSnapshot: number;
    qty: number;
    note?: string;
  }[];
  branch?: {
    name: string;
    phone?: string;
    bankCode: string;
    bankAccount: string;
    bankAccountName: string;
  };
}

function isoDateWithOffset(dayOffset: number) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function defaultDateTimeInputs() {
  const target = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  const hh = String(target.getHours()).padStart(2, '0');
  const min = target.getMinutes() >= 30 ? '30' : '00';
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}

function formatDateDisplay(yyyyMmDd: string) {
  const parts = yyyyMmDd.split('-');
  if (parts.length !== 3) return yyyyMmDd;
  const today = isoDateWithOffset(0);
  const tomorrow = isoDateWithOffset(1);
  if (yyyyMmDd === today) return `Hôm nay, ${parts[2]}/${parts[1]}`;
  if (yyyyMmDd === tomorrow) return `Ngày mai, ${parts[2]}/${parts[1]}`;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDateTimeVi(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function statusMeta(status: ReservationData['status']) {
  switch (status) {
    case 'PENDING_DEPOSIT':
      return {
        label: 'Chờ cọc VietQR',
        dot: 'bg-amber-500',
        text: 'text-amber-700',
        bg: 'bg-amber-50 border-amber-200',
      };
    case 'CONFIRMED':
      return {
        label: 'Đã xác nhận',
        dot: 'bg-emerald-500',
        text: 'text-emerald-700',
        bg: 'bg-emerald-50 border-emerald-200',
      };
    case 'CHECKED_IN':
      return {
        label: 'Đã nhận bàn',
        dot: 'bg-sky-500',
        text: 'text-sky-700',
        bg: 'bg-sky-50 border-sky-200',
      };
    case 'NO_SHOW':
      return {
        label: 'Quá giờ (No-show)',
        dot: 'bg-zinc-400',
        text: 'text-zinc-600',
        bg: 'bg-zinc-100 border-zinc-200',
      };
    case 'CANCELLED':
      return {
        label: 'Đã hủy',
        dot: 'bg-rose-500',
        text: 'text-rose-700',
        bg: 'bg-rose-50 border-rose-200',
      };
  }
}

export default function ReservationSection({
  menu,
  zones,
  initialMode = 'STANDARD',
  initialZone,
}: {
  menu: PublicMenuItem[];
  zones?: PublicZoneSpace[];
  initialMode?: 'STANDARD' | 'PRE_ORDER' | 'LOOKUP';
  initialZone?: string;
}) {
  const zoneList = zones && zones.length > 0 ? zones : FALLBACK_ZONES;
  const defaults = useMemo(() => defaultDateTimeInputs(), []);
  const todayIso = useMemo(() => isoDateWithOffset(0), []);

  const [mode, setMode] = useState<'STANDARD' | 'PRE_ORDER' | 'LOOKUP'>(initialMode);

  const initialCustomer = useMemo(() => getCustomerSession()?.customer || null, []);
  const [guestName, setGuestName] = useState(initialCustomer?.fullName || '');
  const [guestPhone, setGuestPhone] = useState(initialCustomer?.phone || '');
  const [guestCount, setGuestCount] = useState(4);
  const [zone, setZone] = useState(
    initialZone && zoneList.some((z) => z.name === initialZone)
      ? initialZone
      : zoneList[0]?.name || 'Sân vườn',
  );
  const [previewZone, setPreviewZone] = useState<PublicZoneSpace | null>(null);
  const [previewDish, setPreviewDish] = useState<PreviewMenuItem | null>(null);
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [note, setNote] = useState('');

  const [dishCategory, setDishCategory] = useState('');
  const [dishSearch, setDishSearch] = useState('');
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [agreePolicy, setAgreePolicy] = useState(true);
  const dishListRef = useRef<HTMLDivElement | null>(null);
  const dishSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dishTabBarRef = useRef<HTMLDivElement | null>(null);
  const dishTabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const dishJumpLockRef = useRef<number>(0);
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [payingDeposit, setPayingDeposit] = useState(false);
  const [cancellingCode, setCancellingCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [activeRes, setActiveRes] = useState<ReservationData | null>(null);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<ReservationData[]>([]);
  const [searching, setSearching] = useState(false);

  const isPreOrder = mode === 'PRE_ORDER';
  const modeIndex = mode === 'STANDARD' ? 0 : mode === 'PRE_ORDER' ? 1 : 2;

  const groupedMenu = useMemo(() => {
    const q = dishSearch.trim().toLowerCase();
    const map = new Map<string, PublicMenuItem[]>();
    for (const m of menu) {
      if (!m.isAvailable) continue;
      if (q) {
        const hay = `${m.name} ${m.description || ''} ${m.category}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const key = m.category?.trim() || 'Món khác';
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [menu, dishSearch]);

  const activeDishCategory = useMemo(() => {
    if (groupedMenu.some(([cat]) => cat === dishCategory)) return dishCategory;
    return groupedMenu[0]?.[0] || '';
  }, [groupedMenu, dishCategory]);

  const updateTabBarArrows = useCallback(() => {
    const bar = dishTabBarRef.current;
    if (!bar) return;
    setCanScrollTabsLeft(bar.scrollLeft > 4);
    setCanScrollTabsRight(bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4);
  }, []);

  const scrollActiveTabIntoView = useCallback((cat: string) => {
    const bar = dishTabBarRef.current;
    const btn = dishTabBtnRefs.current[cat];
    if (!bar || !btn) return;
    const targetLeft = btn.offsetLeft - bar.clientWidth / 2 + btn.clientWidth / 2;
    bar.scrollTo({
      left: Math.max(0, Math.min(targetLeft, bar.scrollWidth - bar.clientWidth)),
      behavior: 'smooth',
    });
  }, []);

  useEffect(() => {
    if (!isPreOrder) return;
    const id = requestAnimationFrame(updateTabBarArrows);
    window.addEventListener('resize', updateTabBarArrows);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', updateTabBarArrows);
    };
  }, [isPreOrder, groupedMenu.length, updateTabBarArrows]);

  useEffect(() => {
    if (isPreOrder && activeDishCategory) {
      scrollActiveTabIntoView(activeDishCategory);
    }
  }, [isPreOrder, activeDishCategory, scrollActiveTabIntoView]);

  const scrollTabBarBy = (delta: number) => {
    const bar = dishTabBarRef.current;
    if (!bar) return;
    bar.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const jumpToDishCategory = (cat: string) => {
    setDishCategory(cat);
    scrollActiveTabIntoView(cat);
    dishJumpLockRef.current = Date.now() + 450;
    const container = dishListRef.current;
    const target = dishSectionRefs.current[cat];
    if (!container || !target) return;
    const top = Math.max(0, target.offsetTop - 12);
    container.scrollTo({ top, behavior: 'smooth' });
  };

  const handleDishListScroll = () => {
    if (Date.now() < dishJumpLockRef.current) return;
    const container = dishListRef.current;
    if (!container || groupedMenu.length === 0) return;

    const atBottom =
      container.scrollHeight - container.clientHeight > 24 &&
      container.scrollTop + container.clientHeight >= container.scrollHeight - 20;
    if (atBottom) {
      const lastCat = groupedMenu[groupedMenu.length - 1][0];
      if (lastCat !== dishCategory) setDishCategory(lastCat);
      return;
    }

    let current = groupedMenu[0][0];
    const scrollTop = container.scrollTop;
    for (const [cat] of groupedMenu) {
      const el = dishSectionRefs.current[cat];
      if (!el) continue;
      if (el.offsetTop - 36 <= scrollTop) {
        current = cat;
      }
    }
    if (current !== dishCategory) setDishCategory(current);
  };

  const preOrderEntries = useMemo(
    () =>
      Object.entries(selectedQty)
        .filter(([, q]) => q > 0)
        .map(([id, qty]) => {
          const item = menu.find((m) => m.id === id);
          return item ? { item, qty } : null;
        })
        .filter(Boolean) as { item: PublicMenuItem; qty: number }[],
    [selectedQty, menu],
  );

  const preOrderCount = useMemo(
    () => preOrderEntries.reduce((s, e) => s + e.qty, 0),
    [preOrderEntries],
  );

  const preOrderTotal = useMemo(
    () => preOrderEntries.reduce((sum, e) => sum + e.item.price * e.qty, 0),
    [preOrderEntries],
  );

  const estimatedDeposit = useMemo(() => {
    if (preOrderTotal <= 0) return 0;
    const raw = Math.round((preOrderTotal * 0.3) / 1000) * 1000;
    return Math.min(preOrderTotal, Math.max(50000, raw));
  }, [preOrderTotal]);

  const remainingAtTable = Math.max(0, preOrderTotal - estimatedDeposit);

  const selectedZoneMeta =
    zoneList.find((z) => z.name === zone) || zoneList[0] || FALLBACK_ZONES[0];

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1800);
  };

  const handleCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!guestName.trim() || !guestPhone.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Họ tên và Số điện thoại để quán xác nhận lịch.');
      return;
    }

    if (isPreOrder) {
      if (preOrderEntries.length === 0) {
        setErrorMsg('Vui lòng chọn ít nhất 1 món cho hình thức Đặt bàn + Chọn món.');
        return;
      }
      if (!agreePolicy) {
        setErrorMsg('Vui lòng xác nhận đồng ý chính sách cọc 30% và khóa hủy trước 2 giờ.');
        return;
      }
    }

    const reservedDate = new Date(`${date}T${time}:00`);
    if (Number.isNaN(reservedDate.getTime())) {
      setErrorMsg('Ngày hoặc giờ đặt bàn không hợp lệ.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiFetch<ReservationData>('/reservations', {
        method: 'POST',
        body: JSON.stringify({
          type: isPreOrder ? 'PRE_ORDER' : 'STANDARD',
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestCount,
          zone,
          reservedAt: reservedDate.toISOString(),
          note: note.trim() || undefined,
          items: isPreOrder
            ? preOrderEntries.map((x) => ({ menuItemId: x.item.id, qty: x.qty }))
            : undefined,
        }),
      });
      setActiveRes(created);
      setSuccessMsg(
        created.type === 'PRE_ORDER'
          ? `Đã tạo đơn ${created.code}. Vui lòng chuyển cọc VietQR để bếp chuẩn bị món.`
          : `Giữ bàn thành công! Mã đặt bàn của bạn là ${created.code}.`,
      );
      setSelectedQty({});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrorMsg(err.message || 'Không tạo được lịch đặt bàn.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayDeposit = async (code: string) => {
    setPayingDeposit(true);
    setErrorMsg(null);
    try {
      const updated = await apiFetch<ReservationData>(`/reservations/${code}/pay-deposit`, {
        method: 'POST',
        body: JSON.stringify({ providerRef: `WEB-VQR-${Date.now()}` }),
      });
      if (activeRes?.code === code) setActiveRes(updated);
      setLookupResults((prev) => prev.map((r) => (r.code === code ? updated : r)));
      setSuccessMsg(
        `Đã xác nhận nhận cọc VietQR ${formatVnd(updated.depositAmount)} cho mã ${updated.code}!`,
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Xác nhận cọc thất bại.');
    } finally {
      setPayingDeposit(false);
    }
  };

  const handleCancel = async (code: string) => {
    setCancellingCode(code);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const resp = await apiFetch<{ message: string; reservation: ReservationData }>(
        `/reservations/${code}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: 'Khách tự hủy trên Web' }),
        },
      );
      if (activeRes?.code === code) setActiveRes(resp.reservation);
      setLookupResults((prev) => prev.map((r) => (r.code === code ? resp.reservation : r)));
      setSuccessMsg(resp.message);
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể hủy lịch đặt bàn này.');
    } finally {
      setCancellingCode(null);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    setSearching(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const list = await apiFetch<ReservationData[]>(
        `/reservations/lookup?query=${encodeURIComponent(lookupQuery.trim())}`,
      );
      setLookupResults(list);
      if (list.length === 0) {
        setErrorMsg('Không tìm thấy lịch đặt bàn nào khớp với Mã hoặc Số điện thoại này.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Tra cứu thất bại.');
    } finally {
      setSearching(false);
    }
  };

  /* ================= THẺ XÁC NHẬN ĐẶT BÀN & VIETQR (DẠNG PHIẾU TINH GỌN) ================= */
  const renderReservationTicket = (res: ReservationData) => {
    const st = statusMeta(res.status);
    const resIsPreOrder = res.type === 'PRE_ORDER';
    const bankCode = res.branch?.bankCode || 'MB';
    const bankAccount = res.branch?.bankAccount || '0988888888';
    const bankName = res.branch?.bankAccountName || 'FOODBEER QUAN NHAU';
    const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(bankAccount)}-compact2.png?amount=${res.depositAmount}&addInfo=${encodeURIComponent(res.code)}&accountName=${encodeURIComponent(bankName)}`;

    return (
      <div
        key={res.id}
        className="animate-panel-in overflow-hidden rounded-xl border border-[#E5DBD0] bg-white shadow-sm"
      >
        {/* Header phiếu */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[#E5DBD0] bg-[#FDFBF8] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleCopyCode(res.code)}
              title="Sao chép mã đặt bàn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE0D5] bg-white px-2.5 py-1 font-mono text-sm font-bold text-[#1C1613] transition hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              {res.code}
              {copiedCode === res.code ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#9A897D]" />
              )}
            </button>

            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${st.bg} ${st.text}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
              {st.label}
            </span>

            <span className="text-xs font-medium text-[#746358]">
              {resIsPreOrder ? 'Đặt bàn + Chọn món' : 'Đặt bàn thường'}
            </span>
          </div>

          {res.status !== 'CANCELLED' &&
            res.status !== 'CHECKED_IN' &&
            res.status !== 'NO_SHOW' && (
              <button
                type="button"
                disabled={!res.canSelfCancel || cancellingCode === res.code}
                onClick={() => handleCancel(res.code)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                {cancellingCode === res.code
                  ? 'Đang hủy...'
                  : res.canSelfCancel
                  ? 'Hủy đặt bàn'
                  : 'Đã khóa tự hủy'}
              </button>
            )}
        </div>

        {/* Nội dung phiếu */}
        <div className="space-y-4 p-5">
          <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#9A897D]">
                Khách đặt
              </div>
              <div className="mt-0.5 font-semibold text-[#1C1613]">{res.guestName}</div>
              <div className="font-mono text-xs text-[#6B5B51]">{res.guestPhone}</div>
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#9A897D]">
                Thời gian
              </div>
              <div className="mt-0.5 font-semibold text-[#1C1613]">
                {formatDateTimeVi(res.reservedAt)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#9A897D]">
                Số khách
              </div>
              <div className="mt-0.5 font-semibold text-[#1C1613]">{res.guestCount} khách</div>
            </div>
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#9A897D]">
                Không gian
              </div>
              <div className="mt-0.5 font-semibold text-[#1C1613]">{res.zone}</div>
            </div>
          </div>

          {res.items && res.items.length > 0 && (
            <div className="rounded-lg border border-[#EFE7DD] bg-[#FAF7F2] p-4 text-xs">
              <div className="mb-2.5 flex items-center justify-between font-semibold text-[#1C1613]">
                <span>Thực đơn đặt trước ({res.items.length} món)</span>
                <span className="tabular-nums text-[#C84314]">{formatVnd(res.preOrderTotal)}</span>
              </div>
              <div className="divide-y divide-[#ECE3D8]">
                {res.items.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between py-1.5 text-[#3A2E28]"
                  >
                    <span>
                      <strong className="text-[#C84314]">{it.qty}×</strong> {it.itemNameSnapshot}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatVnd(it.unitPriceSnapshot * it.qty)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E6DCD0] pt-3 text-right">
                <div>
                  <div className="text-[11px] text-[#8A796E]">Tổng món</div>
                  <div className="font-semibold tabular-nums text-[#1C1613]">
                    {formatVnd(res.preOrderTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#C84314]">Cọc 30%</div>
                  <div className="font-bold tabular-nums text-[#C84314]">
                    {formatVnd(res.depositAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8A796E]">Còn tại quán</div>
                  <div className="font-semibold tabular-nums text-emerald-700">
                    {formatVnd(Math.max(0, res.preOrderTotal - res.depositAmount))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {resIsPreOrder && res.status === 'PENDING_DEPOSIT' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <div className="flex flex-col items-center gap-5 sm:flex-row">
                <img
                  src={qrUrl}
                  alt={`VietQR cọc ${res.code}`}
                  className="h-44 w-44 shrink-0 rounded-lg border border-amber-200 bg-white p-1.5 object-contain shadow-sm"
                />
                <div className="flex-1 space-y-2 text-xs text-[#231914]">
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-950">
                    <QrCode className="h-4 w-4 text-[#DC531F]" /> Quét VietQR chuyển khoản cọc 30%
                  </div>
                  <div className="grid gap-1 text-[#4A3B33]">
                    <div>
                      Ngân hàng: <strong>{bankCode}</strong> • STK:{' '}
                      <strong className="font-mono">{bankAccount}</strong>
                    </div>
                    <div>
                      Chủ tài khoản: <strong>{bankName}</strong>
                    </div>
                    <div>
                      Số tiền:{' '}
                      <strong className="text-sm tabular-nums text-[#DC531F]">
                        {formatVnd(res.depositAmount)}
                      </strong>{' '}
                      • Nội dung: <strong className="font-mono text-[#DC531F]">{res.code}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={payingDeposit}
                    onClick={() => handlePayDeposit(res.code)}
                    className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60 sm:w-auto"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {payingDeposit
                      ? 'Đang xác nhận VietQR...'
                      : `Xác nhận đã chuyển cọc ${formatVnd(res.depositAmount)}`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {res.status !== 'CANCELLED' && res.status !== 'CHECKED_IN' && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                res.canSelfCancel
                  ? 'border-[#ECE3D8] bg-[#FAF7F2] text-[#5C4F46]'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC531F]" />
              <span>
                {resIsPreOrder ? (
                  res.canSelfCancel ? (
                    <>
                      Được phép <strong>tự hủy &amp; hoàn cọc 100%</strong> trước{' '}
                      <strong>{formatDateTimeVi(res.cancelDeadline)}</strong> (trước giờ hẹn 2
                      tiếng).
                    </>
                  ) : (
                    <>
                      <strong>Đã khóa tự hủy</strong> (trong vòng 2 tiếng trước giờ hẹn). Liên hệ
                      Hotline <strong>{res.branch?.phone || '0909 888 666'}</strong> để được hỗ trợ.
                    </>
                  )
                ) : (
                  <>
                    Đặt bàn thường <strong>0đ cọc</strong> — giữ bàn 15 phút và hủy miễn phí trước{' '}
                    <strong>{formatDateTimeVi(res.reservedAt)}</strong>.
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* THANH CHUYỂN CHẾ ĐỘ TRƯỢT MƯỢT 60FPS (SLIDING SEGMENTED CONTROL) */}
      <div className="relative grid grid-cols-3 rounded-xl border border-[#E6DDD1] bg-[#EFE8DE]/75 p-1">
        {/* Nền trắng trượt GPU mượt mà theo tab đang chọn */}
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${modeIndex * 100}%, 0, 0)`,
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc((100%-8px)/3)] rounded-lg bg-white shadow-sm ring-1 ring-black/[0.04]"
        />

        {(
          [
            { id: 'STANDARD', label: 'Đặt bàn thường', sub: '0đ cọc', icon: Calendar },
            { id: 'PRE_ORDER', label: 'Đặt bàn + Món', sub: 'Cọc 30%', icon: UtensilsCrossed },
            { id: 'LOOKUP', label: 'Tra cứu / Hủy', sub: 'Mã RES / SĐT', icon: Search },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setErrorMsg(null);
                if (tab.id !== 'LOOKUP') setActiveRes(null);
              }}
              className={`relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-2.5 text-center transition-colors duration-200 sm:flex-row sm:gap-2 ${
                active ? 'text-[#1C1613]' : 'text-[#6B5B51] hover:text-[#1C1613]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors duration-200 ${
                  active
                    ? tab.id === 'PRE_ORDER'
                      ? 'text-[#DC531F]'
                      : 'text-[#1C1613]'
                    : 'text-[#9A897D]'
                }`}
              />
              <span className="text-xs font-semibold sm:text-[13.5px]">{tab.label}</span>
              <span
                className={`hidden rounded px-1.5 py-0.5 text-[10.5px] font-semibold md:inline ${
                  active
                    ? tab.id === 'PRE_ORDER'
                      ? 'bg-[#FCECE4] text-[#DC531F]'
                      : 'bg-[#F3ECE1] text-[#5C4F46]'
                    : 'text-[#9A897D]'
                }`}
              >
                {tab.sub}
              </span>
            </button>
          );
        })}
      </div>

      {/* THÔNG BÁO LỖI / THÀNH CÔNG */}
      {errorMsg && (
        <div className="animate-panel-in flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="animate-panel-in flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* ================= CHẾ ĐỘ TRA CỨU / HỦY ================= */}
      {mode === 'LOOKUP' ? (
        <div key="lookup-panel" className="animate-panel-in mx-auto max-w-3xl space-y-4">
          <form
            onSubmit={handleLookup}
            className="rounded-xl border border-[#EAE2D7] bg-white p-5 shadow-sm"
          >
            <label className="text-xs font-semibold text-[#5C4F46]">
              Tra cứu lịch đặt bàn đã tạo
            </label>
            <p className="mt-0.5 text-xs text-[#8A796E]">
              Nhập mã đặt bàn (ví dụ <span className="font-mono">RES-123456</span>) hoặc số điện
              thoại bạn đã dùng để đặt bàn.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A897D]" />
                <input
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Mã RES-... hoặc số điện thoại..."
                  className="h-11 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] pl-10 pr-3 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#1C1613] px-5 text-sm font-semibold text-white transition hover:bg-[#DC531F] disabled:opacity-60"
              >
                <Search className="h-4 w-4" />
                {searching ? 'Đang tìm...' : 'Tra cứu'}
              </button>
            </div>
          </form>

          {lookupResults.length > 0 && (
            <div className="space-y-3">{lookupResults.map((r) => renderReservationTicket(r))}</div>
          )}
        </div>
      ) : activeRes ? (
        /* ================= KẾT QUẢ SAU KHI ĐẶT THÀNH CÔNG ================= */
        <div key="result-panel" className="animate-panel-in mx-auto max-w-3xl space-y-4">
          {renderReservationTicket(activeRes)}
          <button
            type="button"
            onClick={() => {
              setActiveRes(null);
              setSuccessMsg(null);
            }}
            className="w-full rounded-lg border border-[#E2D8CA] bg-white py-3 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613]"
          >
            + Tạo lịch đặt bàn mới
          </button>
        </div>
      ) : (
        /* ================= BỐ CỤC 2 CỘT DESKTOP (TRÁI: FORM GỌN SẠCH | PHẢI: PHIẾU TÓM TẮT STICKY) ================= */
        <form
          key={mode}
          onSubmit={handleCreate}
          className="animate-panel-in grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"
        >
          {/* CỘT TRÁI: 1 KHỐI TRẮNG DUY NHẤT PHÂN TÁCH BẰNG ĐƯỜNG KẺ MẢNH */}
          <div className="divide-y divide-[#EFE8DF] overflow-hidden rounded-xl border border-[#EAE2D7] bg-white shadow-sm">
            {/* MỤC 1: THỜI GIAN & SỐ KHÁCH */}
            <section className="space-y-4 p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[15.5px] font-semibold text-[#1C1613]">
                  1. Thời gian &amp; Số lượng khách
                </h2>
                <span className="text-xs text-[#8A796E]">Mở cửa 10:00 – 23:30</span>
              </div>

              {/* 1 hàng duy nhất gọn sạch: Ngày đến | Giờ đến | Số khách */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#6B5B51]">Ngày đến *</label>
                  <input
                    type="date"
                    required
                    min={todayIso}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5DBD0] bg-[#FAF7F2] px-3 text-sm font-medium text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#6B5B51]">Giờ dự kiến *</label>
                  <input
                    type="time"
                    required
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5DBD0] bg-[#FAF7F2] px-3 text-sm font-medium tabular-nums text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#6B5B51]">Số khách</label>
                  <div className="flex h-10 items-center justify-between rounded-lg border border-[#E5DBD0] bg-[#FAF7F2] px-1.5">
                    <button
                      type="button"
                      onClick={() => setGuestCount((v) => Math.max(1, v - 1))}
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#1C1613] shadow-sm transition hover:bg-[#EFE7DC]"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums text-[#1C1613]">
                      <Users className="h-3.5 w-3.5 text-[#8A796E]" />
                      {guestCount} khách
                    </span>
                    <button
                      type="button"
                      onClick={() => setGuestCount((v) => Math.min(40, v + 1))}
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#1C1613] shadow-sm transition hover:bg-[#EFE7DC]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* MỤC 2: CHỌN KHÔNG GIAN CHỖ NGỒI */}
            <section className="space-y-3.5 p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[15.5px] font-semibold text-[#1C1613]">
                  2. Chọn không gian chỗ ngồi
                </h2>
                <button
                  type="button"
                  onClick={() => setPreviewZone(selectedZoneMeta)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC531F] transition hover:underline"
                >
                  <Eye className="h-3.5 w-3.5" /> Xem ảnh không gian
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {zoneList.map((z) => {
                  const active = zone === z.name;
                  const img = resolveMediaUrl(z.imageUrl);
                  return (
                    <button
                      key={z.id || z.name}
                      type="button"
                      onClick={() => setZone(z.name)}
                      className={`group overflow-hidden rounded-xl border text-left transition-all duration-200 ${
                        active
                          ? isPreOrder
                            ? 'border-[#DC531F] bg-[#FFFBF8] ring-2 ring-[#DC531F]/15'
                            : 'border-[#1C1613] bg-[#FDFBF8] ring-2 ring-[#1C1613]/10'
                          : 'border-[#EAE2D7] bg-white hover:border-[#CBBBA8]'
                      }`}
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3ECE1]">
                        {img ? (
                          <img
                            src={img}
                            alt={z.name}
                            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-[#8A796E]">
                            {z.name}
                          </div>
                        )}
                        <span
                          className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white transition-all duration-200 ${
                            active
                              ? isPreOrder
                                ? 'scale-100 bg-[#DC531F] opacity-100'
                                : 'scale-100 bg-[#1C1613] opacity-100'
                              : 'scale-75 bg-black/30 opacity-0'
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[2.5]" />
                        </span>
                      </div>
                      <div className="p-3">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-[#1C1613]">
                            {z.name}
                          </span>
                          <span className="shrink-0 text-[11px] font-medium text-[#8A796E]">
                            {z.capacityText}
                          </span>
                        </div>
                        {(z.shortDesc || z.description) && (
                          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-[#7A6A5F]">
                            {z.shortDesc || z.description}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* MỤC 3: THÔNG TIN LIÊN HỆ */}
            <section className="space-y-3.5 p-5 sm:p-6">
              <h2 className="font-display text-[15.5px] font-semibold text-[#1C1613]">
                3. Thông tin người đặt
              </h2>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-[#6B5B51]">Họ và tên *</label>
                  <input
                    required
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="VD: Anh Minh"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#6B5B51]">Số điện thoại *</label>
                  <input
                    required
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="0909 xxx xxx"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#6B5B51]">
                  Ghi chú thêm <span className="text-[#9A897D]">(tùy chọn)</span>
                </label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Bàn gần cửa sổ, tổ chức sinh nhật, cần ghế trẻ em..."
                  className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                />
              </div>
            </section>

            {/* MỤC 4 (CHỈ HIỆN KHI ĐẶT BÀN + CHỌN MÓN): KHUNG CHỌN MÓN LIỀN MẠCH CÓ GOM NHÓM & SCROLL-SPY */}
            {isPreOrder && (
              <section className="animate-panel-in space-y-3.5 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-[15.5px] font-semibold text-[#1C1613]">
                      4. Chọn món bếp chuẩn bị trước
                    </h2>
                    <p className="mt-0.5 text-xs text-[#7A6A5F]">
                      Bếp sơ chế sẵn trước giờ hẹn để bạn vào bàn thưởng thức ngay.
                    </p>
                  </div>

                  <div className="relative w-full sm:w-60">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A897D]" />
                    <input
                      value={dishSearch}
                      onChange={(e) => setDishSearch(e.target.value)}
                      placeholder="Tìm món ăn, bia, lẩu..."
                      className="h-9 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] pl-8 pr-8 text-xs text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                    />
                    {dishSearch && (
                      <button
                        type="button"
                        onClick={() => setDishSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A897D] hover:text-[#1C1613]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Khung chọn món liền khối: Thanh danh mục gắn liền phía trên + Danh sách gom nhóm bên dưới */}
                <div className="overflow-hidden rounded-xl border border-[#E6DDD1] bg-[#FAF7F2]/70">
                  {/* Thanh danh mục 1 hàng gọn sắc — có nút trượt trái/phải & tự căn giữa mục đang cuộn */}
                  {groupedMenu.length > 0 && (
                    <div className="relative border-b border-[#EAE2D7] bg-white">
                      {canScrollTabsLeft && (
                        <div className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 flex items-center bg-gradient-to-r from-white via-white/95 to-transparent pl-2 pr-5">
                          <button
                            type="button"
                            onClick={() => scrollTabBarBy(-200)}
                            aria-label="Cuộn danh mục sang trái"
                            className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-[#E5DBD0] bg-white text-[#1C1613] shadow-sm transition hover:border-[#1C1613]"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                        </div>
                      )}

                      <div
                        ref={dishTabBarRef}
                        onScroll={updateTabBarArrows}
                        className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto px-3 py-2.5"
                      >
                        {groupedMenu.map(([cat, items]) => {
                          const active = activeDishCategory === cat;
                          const pickedCount = items.reduce(
                            (acc, it) => acc + (selectedQty[it.id] || 0),
                            0,
                          );
                          return (
                            <button
                              key={cat}
                              ref={(el) => {
                                dishTabBtnRefs.current[cat] = el;
                              }}
                              type="button"
                              onClick={() => jumpToDishCategory(cat)}
                              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 ${
                                active
                                  ? 'border-[#1C1613] bg-[#1C1613] text-white'
                                  : 'border-[#E8DFD3] bg-[#FAF7F2] text-[#5C4F46] hover:border-[#CFC1AF] hover:bg-white hover:text-[#1C1613]'
                              }`}
                            >
                              <span>{cat}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums ${
                                  pickedCount > 0
                                    ? 'bg-[#DC531F] text-white'
                                    : active
                                    ? 'bg-white/15 text-white'
                                    : 'bg-white text-[#8A796E]'
                                }`}
                              >
                                {pickedCount > 0 ? `${pickedCount}/${items.length}` : items.length}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {canScrollTabsRight && (
                        <div className="pointer-events-none absolute bottom-0 right-0 top-0 z-10 flex items-center bg-gradient-to-l from-white via-white/95 to-transparent pl-5 pr-2">
                          <button
                            type="button"
                            onClick={() => scrollTabBarBy(200)}
                            aria-label="Cuộn danh mục sang phải"
                            className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-[#E5DBD0] bg-white text-[#1C1613] shadow-sm transition hover:border-[#1C1613]"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Danh sách món gom theo từng mục tổng thoáng rãi, đọc trọn tên món */}
                  {groupedMenu.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#8A796E]">
                      Không tìm thấy món phù hợp với từ khóa của bạn.
                    </div>
                  ) : (
                    <div
                      ref={dishListRef}
                      onScroll={handleDishListScroll}
                      className="relative max-h-[440px] space-y-5 overflow-y-auto p-3.5 sm:p-4"
                    >
                      {groupedMenu.map(([cat, items]) => (
                        <div
                          key={cat}
                          ref={(el) => {
                            dishSectionRefs.current[cat] = el;
                          }}
                        >
                          {/* Tiêu đề mục tổng */}
                          <div className="mb-2 flex items-center justify-between px-0.5">
                            <div className="flex items-center gap-2">
                              <span className="h-3.5 w-1 rounded-full bg-[#DC531F]" />
                              <h3 className="text-[13px] font-bold text-[#1C1613]">{cat}</h3>
                            </div>
                            <span className="text-[11px] font-medium text-[#8A796E]">
                              {items.length} món
                            </span>
                          </div>

                          {/* Thẻ nhóm món sạch sẽ, ngăn dòng nhẹ nhàng, rộng rãi dễ đọc */}
                          <div className="divide-y divide-[#F2EAE0] overflow-hidden rounded-xl border border-[#EAE2D7] bg-white">
                            {items.map((item) => {
                              const q = selectedQty[item.id] || 0;
                              const img = resolveMediaUrl(item.imageUrl);
                              return (
                                <div
                                  key={item.id}
                                  className={`flex items-center gap-3.5 px-3.5 py-3 transition-colors duration-150 ${
                                    q > 0 ? 'bg-[#FFFBF7]' : 'hover:bg-[#FDFBF8]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDish(item)}
                                    title="Bấm để xem ảnh lớn"
                                    className="relative h-14 w-14 shrink-0 cursor-zoom-in overflow-hidden rounded-lg bg-[#F3ECE1] ring-1 ring-black/[0.04]"
                                  >
                                    <img
                                      src={
                                        img ||
                                        'https://placehold.co/160x160/F3ECE1/231914?text=FB'
                                      }
                                      alt={item.name}
                                      className="h-full w-full object-cover transition duration-200 hover:scale-105"
                                    />
                                    {q > 0 && (
                                      <span className="absolute right-1 top-1 rounded bg-[#DC531F] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow">
                                        ×{q}
                                      </span>
                                    )}
                                  </button>

                                  <div className="min-w-0 flex-1">
                                    <div className="text-[13.5px] font-semibold leading-snug text-[#1C1613]">
                                      {item.name}
                                    </div>
                                    {item.description && (
                                      <p className="mt-0.5 line-clamp-1 text-xs text-[#7A6A5F]">
                                        {item.description}
                                      </p>
                                    )}
                                    <div className="mt-1 text-[13px] font-semibold tabular-nums text-[#C84314]">
                                      {formatVnd(item.price)}
                                      <span className="font-normal text-[#9A897D]">
                                        {' '}
                                        / {item.unit}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="shrink-0">
                                    {q === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedQty((prev) => ({
                                            ...prev,
                                            [item.id]: 1,
                                          }))
                                        }
                                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2D8CA] bg-white px-3 text-xs font-semibold text-[#1C1613] transition hover:border-[#DC531F] hover:bg-[#DC531F] hover:text-white"
                                      >
                                        <Plus className="h-3.5 w-3.5" /> Thêm
                                      </button>
                                    ) : (
                                      <div className="inline-flex items-center gap-1 rounded-lg border border-[#DC531F]/40 bg-white p-0.5 shadow-sm">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedQty((prev) => ({
                                              ...prev,
                                              [item.id]: Math.max(0, q - 1),
                                            }))
                                          }
                                          className="flex h-7 w-7 items-center justify-center rounded-md text-[#1C1613] transition hover:bg-[#FAF7F2]"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <span className="min-w-[22px] text-center text-xs font-bold tabular-nums text-[#1C1613]">
                                          {q}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedQty((prev) => ({
                                              ...prev,
                                              [item.id]: q + 1,
                                            }))
                                          }
                                          className="flex h-7 w-7 items-center justify-center rounded-md bg-[#DC531F] text-white transition hover:bg-[#B94114]"
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* CỘT PHẢI: PHIẾU TÓM TẮT ĐẶT BÀN STICKY (LUÔN THẤY RÕ MỌI Ý CHÍNH & NÚT XÁC NHẬN) */}
          <aside className="overflow-hidden rounded-xl border border-[#EAE2D7] bg-white shadow-sm lg:sticky lg:top-20">
            {/* Ảnh mini khu vực đang chọn */}
            <div className="relative h-28 w-full overflow-hidden bg-[#F3ECE1]">
              {selectedZoneMeta.imageUrl && (
                <img
                  src={resolveMediaUrl(selectedZoneMeta.imageUrl)}
                  alt={selectedZoneMeta.name}
                  className="h-full w-full object-cover transition-all duration-300"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                <div>
                  <div className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-white/80">
                    {isPreOrder ? 'Đặt bàn + Chọn món' : 'Đặt bàn giữ chỗ'}
                  </div>
                  <div className="font-display text-base font-semibold">
                    {selectedZoneMeta.name}
                  </div>
                </div>
                <span className="rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                  {selectedZoneMeta.capacityText}
                </span>
              </div>
            </div>

            <div className="space-y-4 p-5">
              {/* Tóm tắt lịch hẹn */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#8A796E]">Ngày giờ</span>
                  <span className="font-semibold text-[#1C1613]">
                    {time} • {formatDateDisplay(date)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8A796E]">Số khách</span>
                  <span className="font-semibold text-[#1C1613]">{guestCount} người</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8A796E]">Khu vực</span>
                  <span className="font-semibold text-[#1C1613]">{zone}</span>
                </div>
                {guestName.trim() && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#8A796E]">Người đặt</span>
                    <span className="max-w-[180px] truncate font-semibold text-[#1C1613]">
                      {guestName.trim()}
                    </span>
                  </div>
                )}
              </div>

              <div className="h-px bg-[#EFE8DF]" />

              {/* Chi tiết tiền cọc hoặc cam kết đặt bàn thường */}
              {isPreOrder ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1C1613]">
                      Món đã chọn ({preOrderCount})
                    </span>
                    {preOrderEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedQty({})}
                        className="text-[11px] font-medium text-rose-600 hover:underline"
                      >
                        Xóa hết
                      </button>
                    )}
                  </div>

                  {preOrderEntries.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#E5DBD0] bg-[#FAF7F2] px-3 py-4 text-center text-xs text-[#8A796E]">
                      Chưa chọn món — thêm món ở mục 4 bên trái.
                    </div>
                  ) : (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {preOrderEntries.map(({ item, qty }) => (
                        <div key={item.id} className="flex items-center justify-between gap-2">
                          <span className="truncate text-[#4A3B33]">
                            <strong className="text-[#DC531F]">{qty}×</strong> {item.name}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-[#1C1613]">
                            {formatVnd(item.price * qty)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5 rounded-lg bg-[#FAF7F2] p-3 text-xs">
                    <div className="flex justify-between text-[#6B5B51]">
                      <span>Tổng tiền món</span>
                      <span className="font-semibold tabular-nums text-[#1C1613]">
                        {formatVnd(preOrderTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#DC531F]">
                      <span className="font-semibold">Cọc VietQR (30%)</span>
                      <span className="text-sm font-bold tabular-nums">
                        {formatVnd(estimatedDeposit)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-[#EAE0D5] pt-1.5 text-[#6B5B51]">
                      <span>Thanh toán tại quán</span>
                      <span className="font-semibold tabular-nums text-emerald-700">
                        {formatVnd(remainingAtTable)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 text-[11.5px] leading-relaxed text-[#6B5B51]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#DC531F]" />
                    <span>
                      Hoàn cọc 100% khi hủy trước giờ hẹn ≥ 2 tiếng. Dưới 2 tiếng khóa tự hủy vì bếp
                      đã chuẩn bị món.
                    </span>
                  </div>

                  <label className="flex cursor-pointer items-start gap-2 text-xs text-[#4A3B33]">
                    <input
                      type="checkbox"
                      checked={agreePolicy}
                      onChange={(e) => setAgreePolicy(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#DC531F]"
                    />
                    <span>Tôi đồng ý chuyển cọc 30% qua VietQR và quy định hủy.</span>
                  </label>
                </div>
              ) : (
                <ul className="space-y-2 text-xs text-[#5C4F46]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Miễn phí giữ chỗ (0đ đặt cọc)
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Giữ bàn tự động 15 phút sau giờ hẹn
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đổi giờ hoặc hủy miễn phí bất kỳ lúc nào
                  </li>
                </ul>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white transition-all duration-150 disabled:opacity-60 ${
                  isPreOrder
                    ? 'bg-[#DC531F] hover:bg-[#B94114]'
                    : 'bg-[#1C1613] hover:bg-[#DC531F]'
                }`}
              >
                {isPreOrder ? (
                  <>
                    <QrCode className="h-4 w-4" />
                    {submitting
                      ? 'Đang tạo mã VietQR...'
                      : `Chốt món & Cọc ${formatVnd(estimatedDeposit)}`}
                  </>
                ) : (
                  <>
                    {submitting ? 'Đang giữ bàn...' : 'Xác nhận giữ bàn • 0đ'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </aside>

          {/* THANH CỐ ĐỊNH ĐÁY CHO WEB MOBILE (< lg) */}
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E6DDD1] bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(24,18,14,0.08)] backdrop-blur-md pb-safe lg:hidden">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[#1C1613]">
                  {zone} • {guestCount} khách • {time}
                </div>
                <div className="text-[11.5px] font-medium text-[#7A6A5F]">
                  {isPreOrder
                    ? preOrderCount > 0
                      ? `${preOrderCount} món • Cọc ${formatVnd(estimatedDeposit)}`
                      : 'Chọn ít nhất 1 món bên trên'
                    : 'Giữ bàn miễn phí 0đ'}
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold text-white transition disabled:opacity-60 ${
                  isPreOrder ? 'bg-[#DC531F]' : 'bg-[#1C1613]'
                }`}
              >
                {isPreOrder ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    {submitting ? 'Đang tạo...' : 'Lấy mã cọc'}
                  </>
                ) : (
                  <>
                    {submitting ? 'Đang giữ...' : 'Giữ bàn ngay'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* MODAL XEM ẢNH KHÔNG GIAN EDITORIAL SÁNG */}
      {previewZone && (
        <div
          onClick={() => setPreviewZone(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#18120E]/55 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-panel-in relative w-full max-w-lg overflow-hidden rounded-xl bg-white text-[#1C1613] shadow-2xl ring-1 ring-black/[0.06]"
          >
            <div className="relative aspect-[16/10] w-full bg-[#F3ECE1]">
              <img
                src={resolveMediaUrl(previewZone.imageUrl)}
                alt={previewZone.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setPreviewZone(null)}
                aria-label="Đóng"
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#1C1613] shadow-sm backdrop-blur transition hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9A897D]">
                <span>{previewZone.tag}</span>
                <span>•</span>
                <span>{previewZone.capacityText}</span>
              </div>
              <h4 className="mt-1.5 font-display text-xl font-semibold text-[#1C1613]">
                Khu vực {previewZone.name}
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-[#5C4F46]">
                {previewZone.description || previewZone.shortDesc}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewZone(null)}
                  className="rounded-lg border border-[#E2D8CA] bg-white px-4 py-2 text-xs font-semibold text-[#5C4F46] hover:text-[#1C1613]"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZone(previewZone.name);
                    setPreviewZone(null);
                  }}
                  className="rounded-lg bg-[#1C1613] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
                >
                  Chọn {previewZone.name}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL XEM ẢNH MÓN ĂN KHI BẤM VÀO ẢNH TRONG MỤC CHỌN MÓN */}
      {previewDish && (
        <MenuImageLightbox item={previewDish} onClose={() => setPreviewDish(null)} />
      )}
    </div>
  );
}
