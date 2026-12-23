import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Minus,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { API_URL, apiFetch, formatVnd } from '@/lib/api';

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

function resolveZoneImage(url?: string) {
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

function defaultDateTimeInputs() {
  const target = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  const hh = String(target.getHours()).padStart(2, '0');
  const min = target.getMinutes() >= 30 ? '30' : '00';
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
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

function statusBadge(status: ReservationData['status']) {
  switch (status) {
    case 'PENDING_DEPOSIT':
      return { label: 'Chờ cọc VietQR', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    case 'CONFIRMED':
      return { label: 'Đã xác nhận', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    case 'CHECKED_IN':
      return { label: 'Đã nhận bàn', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
    case 'NO_SHOW':
      return { label: 'Quá giờ (No-show)', cls: 'bg-zinc-200 text-zinc-700 border-zinc-300' };
    case 'CANCELLED':
      return { label: 'Đã hủy', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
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
  const [mode, setMode] = useState<'STANDARD' | 'PRE_ORDER' | 'LOOKUP'>(initialMode);

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestCount, setGuestCount] = useState(4);
  const [zone, setZone] = useState(
    initialZone && zoneList.some((z) => z.name === initialZone)
      ? initialZone
      : zoneList[0]?.name || 'Sân vườn',
  );
  const [previewZone, setPreviewZone] = useState<PublicZoneSpace | null>(null);
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [note, setNote] = useState('');

  const [dishCategory, setDishCategory] = useState('Tất cả');
  const [dishSearch, setDishSearch] = useState('');
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [agreePolicy, setAgreePolicy] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [payingDeposit, setPayingDeposit] = useState(false);
  const [cancellingCode, setCancellingCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [activeRes, setActiveRes] = useState<ReservationData | null>(null);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<ReservationData[]>([]);
  const [searching, setSearching] = useState(false);

  const categories = useMemo(
    () => ['Tất cả', ...Array.from(new Set(menu.map((m) => m.category)))],
    [menu],
  );

  const filteredMenu = useMemo(
    () =>
      menu.filter((m) => {
        if (!m.isAvailable) return false;
        if (dishCategory !== 'Tất cả' && m.category !== dishCategory) return false;
        if (dishSearch.trim()) {
          const q = dishSearch.trim().toLowerCase();
          return (
            m.name.toLowerCase().includes(q) ||
            (m.description || '').toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [menu, dishCategory, dishSearch],
  );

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!guestName.trim() || !guestPhone.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Họ tên và Số điện thoại.');
      return;
    }

    if (mode === 'PRE_ORDER') {
      if (preOrderEntries.length === 0) {
        setErrorMsg('Vui lòng chọn ít nhất 1 món ăn/đồ uống cho hình thức Đặt bàn + Chọn món.');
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
          type: mode === 'PRE_ORDER' ? 'PRE_ORDER' : 'STANDARD',
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestCount,
          zone,
          reservedAt: reservedDate.toISOString(),
          note: note.trim() || undefined,
          items:
            mode === 'PRE_ORDER'
              ? preOrderEntries.map((x) => ({ menuItemId: x.item.id, qty: x.qty }))
              : undefined,
        }),
      });
      setActiveRes(created);
      setSuccessMsg(
        created.type === 'PRE_ORDER'
          ? `Đã tạo đơn ${created.code}. Vui lòng chuyển khoản cọc VietQR để bếp chuẩn bị món!`
          : `Giữ bàn thành công! Mã đặt bàn của bạn là ${created.code}.`,
      );
      setSelectedQty({});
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

  const selectedZoneMeta =
    zoneList.find((z) => z.name === zone) || zoneList[0] || FALLBACK_ZONES[0];

  const renderZonePicker = (accent: 'espresso' | 'terracotta') => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-[#5E4E45]">
          Chọn không gian khu vực *
        </label>
        <button
          type="button"
          onClick={() => setPreviewZone(selectedZoneMeta)}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#DC531F] hover:underline"
        >
          <Eye className="h-3.5 w-3.5" /> Xem ảnh chi tiết
        </button>
      </div>

      {/* Thẻ ảnh không gian gọn sạch, không chồng chữ rườm rà lên ảnh */}
      <div className="grid gap-3 sm:grid-cols-3">
        {zoneList.map((z) => {
          const active = zone === z.name;
          const img = resolveZoneImage(z.imageUrl);
          const activeRing =
            accent === 'terracotta'
              ? 'border-[#DC531F] ring-2 ring-[#DC531F]/15'
              : 'border-[#231914] ring-2 ring-[#231914]/15';
          const checkBg = accent === 'terracotta' ? 'bg-[#DC531F]' : 'bg-[#231914]';
          return (
            <button
              key={z.id || z.name}
              type="button"
              onClick={() => setZone(z.name)}
              className={`group overflow-hidden rounded-2xl border-2 bg-white text-left transition ${
                active ? activeRing : 'border-[#E6DACB] hover:border-[#CBBBA8]'
              }`}
            >
              <div className="relative h-28 w-full overflow-hidden bg-[#F3ECE1]">
                {img ? (
                  <img
                    src={img}
                    alt={z.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#8A796E]">
                    {z.name}
                  </div>
                )}
                {active && (
                  <span
                    className={`absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full text-white shadow ${checkBg}`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-[#231914]">{z.name}</span>
                  <span className="text-[11px] font-bold text-[#DC531F]">{z.capacityText}</span>
                </div>
                {(z.shortDesc || z.description) && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-[#746358]">
                    {z.shortDesc || z.description}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderReservationCard = (res: ReservationData) => {
    const badge = statusBadge(res.status);
    const isPreOrder = res.type === 'PRE_ORDER';
    const bankCode = res.branch?.bankCode || 'MB';
    const bankAccount = res.branch?.bankAccount || '0988888888';
    const bankName = res.branch?.bankAccountName || 'FOODBEER QUAN NHAU';
    const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(bankAccount)}-compact2.png?amount=${res.depositAmount}&addInfo=${encodeURIComponent(res.code)}&accountName=${encodeURIComponent(bankName)}`;

    return (
      <div
        key={res.id}
        className={`rounded-2xl border-l-4 border bg-white p-5 shadow-sm space-y-4 ${
          isPreOrder
            ? 'border-[#F2CEB8] border-l-[#DC531F] bg-gradient-to-br from-white to-[#FFF8F2]'
            : 'border-[#E6DACB] border-l-[#231914]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-extrabold text-[#DC531F]">{res.code}</span>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.cls}`}>
                {badge.label}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  isPreOrder
                    ? 'bg-[#FCECE4] text-[#DC531F]'
                    : 'bg-[#F3ECE1] text-[#231914]'
                }`}
              >
                {isPreOrder ? '🍽️ Đặt bàn + Chọn món' : '🪑 Đặt bàn thường'}
              </span>
            </div>
            <div className="mt-1.5 text-sm font-bold text-[#231914]">
              {res.guestName} • {res.guestPhone}
            </div>
            <div className="mt-0.5 text-xs text-[#746358]">
              {formatDateTimeVi(res.reservedAt)} • {res.guestCount} khách • {res.zone}
            </div>
          </div>

          {res.status !== 'CANCELLED' && res.status !== 'CHECKED_IN' && res.status !== 'NO_SHOW' && (
            <button
              type="button"
              disabled={!res.canSelfCancel || cancellingCode === res.code}
              onClick={() => handleCancel(res.code)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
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

        {res.items && res.items.length > 0 && (
          <div className="rounded-xl border border-[#F0E2D4] bg-white p-3.5 text-xs space-y-1.5">
            <div className="font-bold uppercase tracking-wider text-[#DC531F]">
              Thực đơn đặt trước ({res.items.length} món)
            </div>
            {res.items.map((it) => (
              <div key={it.id} className="flex items-center justify-between gap-2 text-[#231914]">
                <span className="font-medium">
                  {it.qty}x {it.itemNameSnapshot}
                </span>
                <span className="font-bold tabular-nums">
                  {formatVnd(it.unitPriceSnapshot * it.qty)}
                </span>
              </div>
            ))}
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#EFE6DA] pt-2.5 text-right">
              <div>
                <div className="text-[11px] text-[#8A796E]">Tổng món</div>
                <div className="font-bold tabular-nums text-[#231914]">
                  {formatVnd(res.preOrderTotal)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#DC531F]">Cọc 30%</div>
                <div className="font-extrabold tabular-nums text-[#DC531F]">
                  {formatVnd(res.depositAmount)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8A796E]">Còn lại</div>
                <div className="font-bold tabular-nums text-emerald-700">
                  {formatVnd(Math.max(0, res.preOrderTotal - res.depositAmount))}
                </div>
              </div>
            </div>
          </div>
        )}

        {res.status !== 'CANCELLED' && res.status !== 'CHECKED_IN' && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              res.canSelfCancel
                ? 'border-[#E8DDD0] bg-[#FAF7F2] text-[#5E4E45]'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#DC531F]" />
            <div>
              {isPreOrder ? (
                res.canSelfCancel ? (
                  <>
                    Được phép <strong>tự hủy &amp; hoàn cọc 100%</strong> trước{' '}
                    <strong>{formatDateTimeVi(res.cancelDeadline)}</strong> (trước giờ hẹn 2 tiếng).
                  </>
                ) : (
                  <>
                    <strong>Đã khóa tự hủy</strong> (trong vòng 2 tiếng trước giờ hẹn). Vui lòng gọi
                    Hotline <strong>{res.branch?.phone || '0909 888 666'}</strong> để hỗ trợ.
                  </>
                )
              ) : (
                <>
                  Đặt bàn thường <strong>0đ cọc</strong> — được hủy miễn phí trước giờ hẹn{' '}
                  <strong>{formatDateTimeVi(res.reservedAt)}</strong>.
                </>
              )}
            </div>
          </div>
        )}

        {isPreOrder && res.status === 'PENDING_DEPOSIT' && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4">
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <img
                src={qrUrl}
                alt={`VietQR cọc ${res.code}`}
                className="h-44 w-44 rounded-xl border border-amber-200 bg-white p-1.5 object-contain shadow-sm"
              />
              <div className="flex-1 space-y-1.5 text-xs text-[#231914]">
                <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-amber-900">
                  <QrCode className="h-4 w-4 text-[#DC531F]" /> Quét VietQR chuyển khoản cọc 30%
                </div>
                <p>
                  Ngân hàng: <strong>{bankCode}</strong> • STK:{' '}
                  <strong className="font-mono">{bankAccount}</strong>
                </p>
                <p>
                  Chủ TK: <strong>{bankName}</strong>
                </p>
                <p>
                  Số tiền cọc:{' '}
                  <strong className="text-sm tabular-nums text-[#DC531F]">
                    {formatVnd(res.depositAmount)}
                  </strong>
                </p>
                <p>
                  Nội dung CK: <strong className="font-mono text-[#DC531F]">{res.code}</strong>
                </p>
                <button
                  type="button"
                  disabled={payingDeposit}
                  onClick={() => handlePayDeposit(res.code)}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {payingDeposit
                    ? 'Đang xác nhận VietQR...'
                    : `Giả lập đã chuyển cọc ${formatVnd(res.depositAmount)}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`rounded-[1.75rem] border p-6 transition-colors sm:p-8 ${
        mode === 'PRE_ORDER'
          ? 'border-[#EFCAB4] bg-gradient-to-b from-[#FFF9F4] to-[#F7EDE3]'
          : 'border-[#E8DDD0] bg-[#F3ECE1]'
      }`}
    >
      {/* Header + nút tra cứu gọn góc phải */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow ${
              mode === 'PRE_ORDER' ? 'bg-[#DC531F]' : 'bg-[#231914]'
            }`}
          >
            {mode === 'PRE_ORDER' ? (
              <UtensilsCrossed className="h-5 w-5" />
            ) : (
              <Calendar className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="font-display text-xl font-bold text-[#231914]">
              Đặt Bàn{' '}
              <span className="font-hand text-3xl text-[#DC531F]">
                {mode === 'PRE_ORDER' ? 'Kèm Chọn Món' : 'Giữ Chỗ Đẹp'}
              </span>
            </h3>
            <p className="text-xs text-[#746358]">
              Chọn 1 trong 2 hình thức bên dưới phù hợp với nhu cầu của bạn
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'LOOKUP' ? 'STANDARD' : 'LOOKUP');
            setErrorMsg(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
            mode === 'LOOKUP'
              ? 'border-[#231914] bg-[#231914] text-white'
              : 'border-[#DFD4C5] bg-white text-[#231914] hover:border-[#DC531F]'
          }`}
        >
          <Search className="h-3.5 w-3.5" />
          {mode === 'LOOKUP' ? '← Quay lại đặt bàn' : 'Tra cứu / Hủy đặt bàn'}
        </button>
      </div>

      {/* 2 THẺ CHỌN HÌNH THỨC KHÁC BIỆT RÕ RÀNG */}
      {mode !== 'LOOKUP' && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setMode('STANDARD');
              setErrorMsg(null);
              setActiveRes(null);
            }}
            className={`group rounded-2xl border-2 p-4 text-left transition ${
              mode === 'STANDARD'
                ? 'border-[#231914] bg-white shadow-md'
                : 'border-[#E4D8C8] bg-[#FAF7F2]/80 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#231914]">
                <Calendar className="h-4 w-4 text-[#231914]" /> Đặt bàn thường
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                0đ cọc
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[#6E5E53]">
              Chỉ giữ chỗ trước, đến quán mới xem menu &amp; gọi món. Hủy miễn phí bất kỳ lúc nào.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('PRE_ORDER');
              setErrorMsg(null);
              setActiveRes(null);
            }}
            className={`group rounded-2xl border-2 p-4 text-left transition ${
              mode === 'PRE_ORDER'
                ? 'border-[#DC531F] bg-white shadow-md shadow-[#DC531F]/10'
                : 'border-[#E4D8C8] bg-[#FAF7F2]/80 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#DC531F]">
                <Sparkles className="h-4 w-4 text-[#DC531F]" /> Đặt bàn + Chọn món
              </span>
              <span className="rounded-full bg-[#FCECE4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#DC531F]">
                Cọc 30% QR
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[#6E5E53]">
              Bếp chuẩn bị sẵn, vào bàn là có món ngay. Hoàn cọc 100% trước 2h • Khóa hủy dưới 2h.
            </p>
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* TRA CỨU / HỦY */}
      {mode === 'LOOKUP' ? (
        <div className="mt-5 space-y-4">
          <form onSubmit={handleLookup} className="flex gap-2">
            <input
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Nhập mã đặt bàn (VD: RES-123456) hoặc Số điện thoại..."
              className="flex-1 rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-sm outline-none focus:border-[#DC531F]"
            />
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#231914] px-4 py-3 text-xs font-bold text-white hover:bg-[#DC531F]"
            >
              <Search className="h-4 w-4" />
              {searching ? 'Đang tìm...' : 'Tra cứu'}
            </button>
          </form>

          {lookupResults.length > 0 && (
            <div className="space-y-3">{lookupResults.map((r) => renderReservationCard(r))}</div>
          )}
        </div>
      ) : activeRes ? (
        <div className="mt-5 space-y-3">
          {renderReservationCard(activeRes)}
          <button
            type="button"
            onClick={() => {
              setActiveRes(null);
              setSuccessMsg(null);
            }}
            className="w-full rounded-xl border border-[#DFD4C5] bg-white py-2.5 text-xs font-bold text-[#231914] hover:border-[#DC531F]"
          >
            + Tạo lịch đặt bàn mới
          </button>
        </div>
      ) : mode === 'STANDARD' ? (
        /* ================= UI 1: ĐẶT BÀN THƯỜNG — NHANH GỌN, TỐI GIẢN ================= */
        <form onSubmit={handleCreate} className="mt-5 space-y-4 rounded-2xl border border-[#E6DACB] bg-white p-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-semibold text-[#5E4E45]">
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Không cần đặt cọc
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-emerald-600" /> Giữ bàn 15 phút
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-emerald-600" /> Hủy miễn phí
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Họ và tên *</label>
              <input
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="VD: Anh Minh"
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#231914] focus:bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Số điện thoại *</label>
              <input
                required
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="0909 xxx xxx"
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#231914] focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Ngày đến</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-sm outline-none focus:bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Giờ đến</label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-sm outline-none focus:bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Số khách</label>
              <div className="mt-1 flex items-center justify-between rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => setGuestCount((v) => Math.max(1, v - 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#231914]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="text-sm font-bold tabular-nums">{guestCount} khách</span>
                <button
                  type="button"
                  onClick={() => setGuestCount((v) => Math.min(40, v + 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#231914]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {renderZonePicker('espresso')}

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú thêm (VD: Bàn gần cửa sổ, cần ghế trẻ em...)"
            className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#231914] focus:bg-white"
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#231914] py-3.5 text-sm font-bold text-white transition hover:bg-black disabled:opacity-60"
          >
            {submitting ? 'Đang giữ bàn...' : 'Giữ bàn ngay • Miễn phí 0đ'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      ) : (
        /* ================= UI 2: ĐẶT BÀN + CHỌN MÓN — THEO BƯỚC RÕ RÀNG & BẢNG CỌC VIETQR ================= */
        <form onSubmit={handleCreate} className="mt-5 space-y-4">
          {/* Bước 1: Thông tin bàn */}
          <div className="rounded-2xl border border-[#F2CEB8] bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DC531F]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#DC531F] text-[11px] text-white">
                1
              </span>
              Thông tin bàn &amp; giờ vào tiệc
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Họ và tên khách đặt *"
                className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
              />
              <input
                required
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="Số điện thoại *"
                className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
              />
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
              />
              <div className="flex items-center justify-between rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => setGuestCount((v) => Math.max(1, v - 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#231914]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="text-xs font-bold tabular-nums">{guestCount} khách</span>
                <button
                  type="button"
                  onClick={() => setGuestCount((v) => Math.min(40, v + 1))}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#231914]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {renderZonePicker('terracotta')}
          </div>

          {/* Bước 2: Chọn món chuẩn bị trước — Lưới 2 cột thoáng rộng, dễ nhìn & có danh sách đã chọn */}
          <div className="rounded-2xl border border-[#F2CEB8] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DC531F]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#DC531F] text-[11px] text-white">
                    2
                  </span>
                  Chọn món bếp chuẩn bị trước ({preOrderEntries.reduce((s, e) => s + e.qty, 0)} món)
                </div>
                <p className="mt-1 text-xs text-[#746358]">
                  Bấm <strong>+ Thêm</strong> vào các món bạn muốn bếp chuẩn bị sẵn trước giờ đến.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A897D]" />
                <input
                  value={dishSearch}
                  onChange={(e) => setDishSearch(e.target.value)}
                  placeholder="Tìm món ăn, bia, lẩu..."
                  className="w-full rounded-xl border border-[#E6DACB] bg-[#FAF7F2] py-2 pl-9 pr-3 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
                />
              </div>
            </div>

            {/* Lọc danh mục */}
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDishCategory(c)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    dishCategory === c
                      ? 'bg-[#DC531F] text-white shadow-sm'
                      : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            {/* Lưới 2 cột thoáng mắt */}
            {filteredMenu.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E6DACB] bg-[#FAF7F2]/60 py-10 text-center text-xs text-[#746358]">
                Không tìm thấy món phù hợp với từ khóa của bạn.
              </div>
            ) : (
              <div className="grid max-h-[440px] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredMenu.map((item) => {
                  const q = selectedQty[item.id] || 0;
                  const img = item.imageUrl
                    ? item.imageUrl.startsWith('http')
                      ? item.imageUrl
                      : `${API_URL}${item.imageUrl}`
                    : 'https://placehold.co/160x160/F3ECE1/231914?text=FB';

                  return (
                    <div
                      key={item.id}
                      className={`flex gap-3 rounded-2xl border p-3 transition ${
                        q > 0
                          ? 'border-[#DC531F] bg-[#FFF8F3] shadow-sm'
                          : 'border-[#EAE0D3] bg-[#FAF7F2]/50 hover:border-[#D7C7B5] hover:bg-white'
                      }`}
                    >
                      <img
                        src={img}
                        alt={item.name}
                        className="h-20 w-20 shrink-0 rounded-xl object-cover bg-[#F3ECE1]"
                      />
                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC531F]">
                            {item.station === 'BAR' ? '🍺 Quầy Bar' : '🔥 Bếp nóng'}
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-sm font-extrabold text-[#231914]">
                            {item.name}
                          </div>
                          {item.description && (
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-[#746358]">
                              {item.description}
                            </p>
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="text-sm font-black tabular-nums text-[#DC531F]">
                            {formatVnd(item.price)}
                            <span className="text-[10.5px] font-medium text-[#8A796E]">
                              {' '}
                              / {item.unit}
                            </span>
                          </div>

                          {q === 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedQty((prev) => ({ ...prev, [item.id]: 1 }))
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-[#DC531F] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#B94114]"
                            >
                              <Plus className="h-3.5 w-3.5" /> Thêm
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#DC531F]/30 bg-white px-1.5 py-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedQty((prev) => ({
                                    ...prev,
                                    [item.id]: Math.max(0, q - 1),
                                  }))
                                }
                                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FAF7F2] text-[#231914] hover:bg-[#EFE6DA]"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[18px] text-center text-xs font-extrabold tabular-nums text-[#231914]">
                                {q}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedQty((prev) => ({ ...prev, [item.id]: q + 1 }))
                                }
                                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#DC531F] text-white"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tóm tắt trực quan các món khách vừa chọn */}
            {preOrderEntries.length > 0 && (
              <div className="rounded-2xl border border-[#F0D5C2] bg-[#FFF8F3] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#231914]">
                    Món đã chọn ({preOrderEntries.reduce((s, e) => s + e.qty, 0)} phần)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedQty({})}
                    className="text-[11px] font-bold text-rose-600 hover:underline"
                  >
                    Xóa tất cả
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {preOrderEntries.map(({ item, qty }) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EFCAB4] bg-white px-3 py-1 text-xs font-semibold text-[#231914]"
                    >
                      <strong className="text-[#DC531F]">{qty}x</strong> {item.name}
                      <span className="font-bold tabular-nums text-[#746358]">
                        ({formatVnd(item.price * qty)})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bước 3: Bảng tính Cọc 30% + Quy định khóa hủy 2 giờ */}
          <div className="rounded-2xl border border-[#F2CEB8] bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DC531F]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#DC531F] text-[11px] text-white">
                3
              </span>
              Thanh toán cọc VietQR &amp; Chính sách hủy
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF7F2] p-3 text-right">
              <div>
                <div className="text-[11px] font-medium text-[#746358]">Tổng tiền món</div>
                <div className="mt-0.5 text-sm font-extrabold tabular-nums text-[#231914]">
                  {formatVnd(preOrderTotal)}
                </div>
              </div>
              <div className="rounded-lg bg-[#FCECE4] px-2 py-1">
                <div className="text-[11px] font-bold text-[#DC531F]">Cọc QR (30%)</div>
                <div className="mt-0.5 text-sm font-black tabular-nums text-[#DC531F]">
                  {formatVnd(estimatedDeposit)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-[#746358]">Trả tại quán</div>
                <div className="mt-0.5 text-sm font-extrabold tabular-nums text-emerald-700">
                  {formatVnd(remainingAtTable)}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#DC531F]" />
              <div>
                <strong>Hoàn cọc 100%</strong> nếu hủy trước giờ hẹn <strong>≥ 2 tiếng</strong>.
                Trong vòng <strong>2 tiếng trước giờ hẹn</strong>, bếp đã chuẩn bị nguyên liệu nên{' '}
                <strong>khóa tự hủy</strong> (tiền cọc trừ thẳng vào hóa đơn khi đến quán).
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2 text-xs text-[#4A3B33]">
              <input
                type="checkbox"
                checked={agreePolicy}
                onChange={(e) => setAgreePolicy(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#DC531F]"
              />
              <span>
                Tôi đồng ý chuyển cọc <strong>30% qua VietQR</strong> và quy định khóa tự hủy trước
                2 giờ.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#DC531F] py-3.5 text-sm font-bold text-white shadow-md shadow-[#DC531F]/20 transition hover:bg-[#B94114] disabled:opacity-60"
            >
              <QrCode className="h-4 w-4" />
              {submitting
                ? 'Đang tạo mã VietQR...'
                : `Chốt món & Lấy mã VietQR cọc (${formatVnd(estimatedDeposit)})`}
            </button>
          </div>
        </form>
      )}

      {/* Modal phóng to hình ảnh không gian phòng/khu vực */}
      {previewZone && (
        <div
          onClick={() => setPreviewZone(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#E8DDD0] bg-[#FAF7F2] shadow-2xl"
          >
            <div className="relative h-64 w-full bg-[#231914]">
              <img
                src={resolveZoneImage(previewZone.imageUrl)}
                alt={previewZone.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setPreviewZone(null)}
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#231914] shadow"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="absolute bottom-3 left-3 rounded-full bg-[#DC531F] px-3 py-1 text-xs font-bold text-white">
                {previewZone.tag} • {previewZone.capacityText}
              </span>
            </div>
            <div className="p-5">
              <h4 className="font-display text-2xl font-bold text-[#231914]">
                Khu vực {previewZone.name}
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-[#5E4E45]">
                {previewZone.description || previewZone.shortDesc}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewZone(null)}
                  className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-xs font-bold text-[#231914]"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZone(previewZone.name);
                    setPreviewZone(null);
                  }}
                  className="rounded-xl bg-[#DC531F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#B94114]"
                >
                  Chọn khu vực {previewZone.name}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
