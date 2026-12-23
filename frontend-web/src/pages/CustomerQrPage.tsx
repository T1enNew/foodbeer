import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Clock,
  Minus,
  Moon,
  Pencil,
  Plus,
  Receipt,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { apiFetch, createRealtimeSocket, formatVnd, STATUS_LABELS } from '@/lib/api';

interface MenuItem {
  id: string;
  category: string;
  name: string;
  description?: string;
  imageUrl?: string;
  unit: string;
  price: number;
  station: 'KITCHEN' | 'BAR';
  isAvailable: boolean;
  requireConfirm: boolean;
}

interface TableContext {
  table: {
    id: string;
    code: string;
    name: string;
    zone: string;
    qrToken: string;
    status: string;
    canOrder: boolean;
  };
  branch: {
    id: string;
    name: string;
    address: string;
    undoSeconds: number;
  };
  activeOrder: {
    id: string;
    orderNumber: string;
    status: string;
    subtotal: number;
    discount: number;
    total: number;
    paidAmount?: number;
    remainingDue?: number;
    preBillPrintedAt: string | null;
    vietQrUrl: string;
    batches: Array<{
      id: string;
      batchNo: number;
      source: string;
      status: string;
      undoExpiresAt: string | null;
      createdAt: string;
      items: Array<{
        id: string;
        itemNameSnapshot: string;
        qty: number;
        unitPriceSnapshot: number;
        discountAmount: number;
        status: string;
        priorityFlag: boolean;
        note: string | null;
      }>;
    }>;
  } | null;
}

const QUICK_REQUESTS = ['Thêm đá', 'Khăn lạnh', 'Thêm ly/chén', 'Gọi nhân viên', 'Tính tiền'];

export default function CustomerQrPage() {
  const { qrToken = '' } = useParams<{ qrToken: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [ctx, setCtx] = useState<TableContext | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('Tất cả');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickServiceOpen, setQuickServiceOpen] = useState(false);
  const tab: 'menu' | 'bill' = searchParams.get('tab') === 'bill' ? 'bill' : 'menu';
  const setTab = useCallback(
    (next: 'menu' | 'bill') => {
      if (next === tab) return;
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === 'menu') params.delete('tab');
          else params.set('tab', next);
          return params;
        },
        { replace: true },
      );
    },
    [tab, setSearchParams],
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [darkPubMode, setDarkPubMode] = useState(false);
  const [cart, setCart] = useState<Record<string, { item: MenuItem; qty: number; note: string }>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const headerRef = useRef<HTMLElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const programmaticScrollUntilRef = useRef(0);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = useCallback(async () => {
    if (!qrToken) return;
    try {
      const [tableData, menuData] = await Promise.all([
        apiFetch<TableContext>(`/tables/public/${qrToken}`),
        apiFetch<MenuItem[]>('/menu/public'),
      ]);
      setCtx(tableData);
      setMenu(menuData);
      setLoadError(null);
    } catch (e: any) {
      const msg = e?.message || 'Không tải được dữ liệu bàn';
      setLoadError(msg);
      showToast('err', msg);
    } finally {
      setLoading(false);
    }
  }, [qrToken]);

  useEffect(() => {
    loadData();
    const socket = createRealtimeSocket();
    const refresh = () => loadData();
    socket.on('tables:updated', refresh);
    socket.on('order:updated', refresh);
    socket.on('kds:updated', refresh);
    socket.on('menu:updated', refresh);
    return () => {
      socket.disconnect();
    };
  }, [loadData]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const groupedMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, MenuItem[]>();
    for (const item of menu) {
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.description || '').toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(item.category);
      if (list) list.push(item);
      else map.set(item.category, [item]);
    }
    return Array.from(map.entries()).map(([category, items]) => ({ category, items }));
  }, [menu, searchQuery]);

  const categories = useMemo(
    () => ['Tất cả', ...groupedMenu.map((g) => g.category)],
    [groupedMenu],
  );

  const scrollToCategory = useCallback((cat: string) => {
    setSelectedCategory(cat);
    programmaticScrollUntilRef.current = Date.now() + 700;
    pillRefs.current[cat]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });

    if (cat === 'Tất cả') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const el = sectionRefs.current[cat];
    if (!el) return;
    const headerH = headerRef.current?.offsetHeight || 132;
    const top = el.getBoundingClientRect().top + window.scrollY - headerH - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (tab !== 'menu' || groupedMenu.length === 0) return;
    let rafId = 0;

    const onScroll = () => {
      if (Date.now() < programmaticScrollUntilRef.current) return;
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (window.scrollY < 32) {
          setSelectedCategory((prev) => (prev === 'Tất cả' ? prev : 'Tất cả'));
          return;
        }
        const triggerY = (headerRef.current?.offsetHeight || 132) + 28;
        let currentCat = groupedMenu[0].category;
        for (const group of groupedMenu) {
          const el = sectionRefs.current[group.category];
          if (el && el.getBoundingClientRect().top <= triggerY) {
            currentCat = group.category;
          }
        }
        setSelectedCategory((prev) => {
          if (prev !== currentCat) {
            pillRefs.current[currentCat]?.scrollIntoView({
              behavior: 'smooth',
              inline: 'center',
              block: 'nearest',
            });
          }
          return currentCat;
        });
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [tab, groupedMenu]);

  const cartList = Object.values(cart);
  const cartQty = cartList.reduce((s, c) => s + c.qty, 0);
  const cartTotal = cartList.reduce((s, c) => s + c.item.price * c.qty, 0);

  const pendingUndoBatches = useMemo(() => {
    if (!ctx?.activeOrder) return [];
    return ctx.activeOrder.batches.filter(
      (b) => b.status === 'PENDING_UNDO' && b.undoExpiresAt && new Date(b.undoExpiresAt).getTime() > nowMs - 1500,
    );
  }, [ctx, nowMs]);

  const updateCart = (item: MenuItem, delta: number) => {
    if (!ctx?.table.canOrder) {
      showToast('err', 'Bàn đang TRỐNG — vui lòng nhờ nhân viên mở bàn để đặt món.');
      return;
    }
    setCart((prev) => {
      const curr = prev[item.id];
      const nextQty = (curr?.qty || 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return { ...prev, [item.id]: { item, qty: nextQty, note: curr?.note || '' } };
    });
  };

  const updateCartNote = (itemId: string, note: string) => {
    setCart((prev) => {
      const curr = prev[itemId];
      if (!curr) return prev;
      return { ...prev, [itemId]: { ...curr, note } };
    });
  };

  const removeCartItem = (itemId: string) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
  };

  const placeOrder = async () => {
    if (!cartList.length || !ctx?.table.canOrder) return;
    setSubmitting(true);
    try {
      await apiFetch('/orders/qr', {
        method: 'POST',
        body: JSON.stringify({
          qrToken,
          items: cartList.map((c) => ({ menuItemId: c.item.id, qty: c.qty, note: c.note || undefined })),
        }),
      });
      setCart({});
      setCartOpen(false);
      showToast('ok', `Đã đặt món! Bạn có ${ctx.branch.undoSeconds} giây để Hủy nếu lỡ bấm nhầm.`);
      await loadData();
    } catch (e: any) {
      showToast('err', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const cancelBatch = async (batchId: string) => {
    try {
      const res = await apiFetch<{ message: string }>(`/orders/batches/${batchId}/cancel`, {
        method: 'POST',
      });
      showToast('ok', res.message);
      await loadData();
    } catch (e: any) {
      showToast('err', e.message);
    }
  };

  const sendBatchNow = async (batchId: string) => {
    try {
      await apiFetch(`/orders/batches/${batchId}/send-now`, { method: 'POST' });
      showToast('ok', 'Đã gửi đơn xuống Bếp/Bar ngay lập tức!');
      await loadData();
    } catch (e: any) {
      showToast('err', e.message);
    }
  };

  const sendQuickRequest = async (type: string) => {
    try {
      await apiFetch(`/tables/public/${qrToken}/quick-request`, {
        method: 'POST',
        body: JSON.stringify({ type }),
      });
      showToast('ok', `Đã gửi yêu cầu "${type}" tới nhân viên phục vụ!`);
    } catch (e: any) {
      showToast('err', e.message);
    }
  };

  const simulateVietQrPayment = async () => {
    if (!ctx?.activeOrder) return;
    const due = ctx.activeOrder.remainingDue ?? ctx.activeOrder.total;
    if (due <= 0) return;
    try {
      const txId = `MOCK-${ctx.activeOrder.orderNumber}-${Date.now()}`;
      const res = await apiFetch<any>('/payments/webhook/vietqr', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: ctx.activeOrder.orderNumber,
          amount: due,
          transactionId: txId,
        }),
      });
      showToast(
        'ok',
        res.duplicateIgnored
          ? res.message
          : 'Webhook VietQR đã xác nhận thanh toán thành công & tự xuất hóa đơn 80mm!',
      );
      await loadData();
    } catch (e: any) {
      showToast('err', e.message);
    }
  };

  const bgMain = darkPubMode ? 'bg-[#1C1512] text-[#FAF7F2]' : 'bg-[#FAF7F2] text-[#231914]';
  const cardCls = darkPubMode
    ? 'border-[#332721] bg-[#261D18]'
    : 'border-[#E8DDD0] bg-white shadow-sm';
  const mutedText = darkPubMode ? 'text-[#B9A79B]' : 'text-[#746358]';

  if (loading) {
    return (
      <div className={`flex min-h-screen items-center justify-center ${bgMain}`}>
        Đang mở thực đơn bàn...
      </div>
    );
  }

  if (!ctx) {
    return (
      <div className={`flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-center ${bgMain}`}>
        <AlertCircle className="h-10 w-10 text-[#DC531F]" />
        <p className="max-w-sm font-display text-base font-bold">
          {loadError || 'Mã QR bàn không hợp lệ.'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadData();
            }}
            className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-sm font-semibold text-[#231914]"
          >
            Thử lại
          </button>
          <Link to="/" className="rounded-xl bg-[#DC531F] px-5 py-2.5 text-sm font-semibold text-white">
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen pb-28 transition-colors ${bgMain}`}>
      {/* Sticky Header gọn gàng: Tên bàn + Tab + Thanh nhảy nhanh danh mục */}
      <header
        ref={headerRef}
        className={`sticky top-0 z-30 border-b backdrop-blur-md ${
          darkPubMode
            ? 'border-[#332721] bg-[#1C1512]/95'
            : 'border-[#EAE0D5] bg-[#FAF7F2]/95'
        }`}
      >
        <div className="mx-auto max-w-3xl px-3.5 py-2.5">
          {/* Hàng 1: Tên bàn + nút Gọi phục vụ + Dark mode */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <Link
                to="/"
                aria-label="Về trang chủ"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                  darkPubMode
                    ? 'border-[#3A2D26] bg-[#261D18] text-[#FAF7F2]'
                    : 'border-[#E6DACD] bg-white text-[#231914]'
                }`}
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      ctx.table.canOrder ? 'bg-emerald-500' : 'bg-amber-400'
                    }`}
                  />
                  <span className="truncate font-display text-[15px] font-extrabold leading-tight">
                    {ctx.table.name}
                  </span>
                  {!ctx.table.canOrder && (
                    <span className="shrink-0 rounded-full bg-[#E8DDD0] px-2 py-0.5 text-[10px] font-bold text-[#5E4E45]">
                      Chờ mở
                    </span>
                  )}
                </div>
                <p className={`truncate text-[11px] leading-tight ${mutedText}`}>
                  {ctx.table.zone} • {ctx.branch.name}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {ctx.table.canOrder && (
                <button
                  type="button"
                  onClick={() => setQuickServiceOpen((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition ${
                    quickServiceOpen
                      ? 'border-[#DC531F] bg-[#DC531F] text-white'
                      : darkPubMode
                      ? 'border-[#3A2D26] bg-[#261D18] text-[#FAF7F2] hover:border-[#DC531F]'
                      : 'border-[#E6DACD] bg-white text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  Gọi NV
                </button>
              )}

              <button
                type="button"
                onClick={() => setDarkPubMode((v) => !v)}
                aria-label="Đổi chế độ sáng tối"
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                  darkPubMode
                    ? 'border-[#3A2D26] bg-[#261D18] text-amber-300'
                    : 'border-[#E6DACD] bg-white text-[#5E4E45]'
                }`}
              >
                {darkPubMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Bảng chọn Gọi phục vụ nhanh thả xuống khi bấm nút Gọi NV */}
          {ctx.table.canOrder && quickServiceOpen && (
            <div
              className={`mt-2.5 rounded-2xl border p-2.5 ${
                darkPubMode
                  ? 'border-[#3A2D26] bg-[#261D18]'
                  : 'border-[#E8DDD0] bg-white shadow-sm'
              }`}
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <span className={`text-[11px] font-bold ${mutedText}`}>
                  Chạm để gửi yêu cầu tới nhân viên
                </span>
                <button
                  type="button"
                  onClick={() => setQuickServiceOpen(false)}
                  className={`text-[11px] font-semibold ${mutedText}`}
                >
                  Đóng
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REQUESTS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setQuickServiceOpen(false);
                      void sendQuickRequest(label);
                    }}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                      darkPubMode
                        ? 'border-[#3A2D26] bg-[#1C1512] text-[#FAF7F2] hover:border-[#DC531F]'
                        : 'border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Hàng 2: Chuyển tab Thực đơn / Đã gọi rõ ràng */}
          {ctx.table.canOrder && (
            <div
              className={`mt-2.5 grid grid-cols-2 gap-1 rounded-xl border p-1 text-xs font-bold ${
                darkPubMode
                  ? 'border-[#332721] bg-[#261D18]'
                  : 'border-[#E8DDD0] bg-[#EFE8DF]/80'
              }`}
            >
              <button
                type="button"
                onClick={() => setTab('menu')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                  tab === 'menu'
                    ? 'bg-[#DC531F] text-white shadow-sm'
                    : `${mutedText} hover:text-[#231914]`
                }`}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                <span>Thực đơn</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('bill')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 tabular-nums transition ${
                  tab === 'bill'
                    ? 'bg-[#DC531F] text-white shadow-sm'
                    : `${mutedText} hover:text-[#231914]`
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>
                  Đã gọi • {ctx.activeOrder ? formatVnd(ctx.activeOrder.total) : '0đ'}
                </span>
              </button>
            </div>
          )}

          {/* Hàng 3: Thanh danh mục ghim cố định — bấm nhảy thẳng xuống đúng mục */}
          {ctx.table.canOrder && tab === 'menu' && groupedMenu.length > 0 && (
            <div className="no-scrollbar -mx-3.5 mt-2 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  ref={(el) => {
                    pillRefs.current[cat] = el;
                  }}
                  type="button"
                  onClick={() => scrollToCategory(cat)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11.5px] font-bold transition ${
                    selectedCategory === cat
                      ? darkPubMode
                        ? 'bg-[#DC531F] text-white shadow-sm'
                        : 'bg-[#231914] text-white shadow-sm'
                      : darkPubMode
                      ? 'border border-[#3A2D26] bg-[#261D18] text-[#B9A79B] hover:border-[#DC531F]'
                      : 'border border-[#E8DDD0] bg-white text-[#6B5B51] hover:border-[#DC531F]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-3.5 pt-3.5">
        {toast && (
          <div
            className={`mb-4 flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {/* Chờ nhân viên mở phiên bàn — tự động mở thực đơn realtime ngay khi bàn được mở */}
        {!ctx.table.canOrder && (
          <div className="mb-5 rounded-3xl border border-[#DC531F]/30 bg-[#FCECE4] p-5 text-sm text-[#7A2D10]">
            {ctx.table.status === 'DISABLED' ? (
              <>
                <p className="font-bold">Bàn này đang tạm ngưng phục vụ</p>
                <p className="mt-1 text-xs opacity-90">
                  Vui lòng liên hệ nhân viên để được sắp xếp bàn khác hoặc quét lại mã QR bàn mới.
                </p>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                    Realtime • Đang chờ nhân viên mở bàn
                  </div>
                  <p className="mt-2 font-bold text-[#231914]">
                    Đã nhận diện {ctx.table.name} ({ctx.table.zone})
                  </p>
                  <p className="mt-0.5 text-xs text-[#7A2D10]/90">
                    Ngay khi nhân viên bấm <b>Mở bàn</b>, thực đơn gọi món sẽ tự động mở khóa tại
                    đây mà không cần quét lại.
                  </p>
                </div>
                <Link
                  to="/scan"
                  className="shrink-0 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-[#DC531F] shadow-xs ring-1 ring-[#DC531F]/25 hover:bg-[#DC531F] hover:text-white"
                >
                  Quét bàn khác
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Lớp 2: Thanh đếm ngược Hoàn tác 20s */}
        {pendingUndoBatches.map((batch) => {
          const remainSec = Math.max(
            0,
            Math.ceil((new Date(batch.undoExpiresAt!).getTime() - nowMs) / 1000),
          );
          const totalSec = Math.max(1, ctx.branch.undoSeconds);
          const pct = Math.min(100, Math.round((remainSec / totalSec) * 100));

          return (
            <div
              key={batch.id}
              className="mb-5 rounded-3xl border-2 border-[#DC531F] bg-[#FCECE4] p-5 text-[#231914] shadow-lg shadow-[#DC531F]/15"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-[#DC531F]">
                  <Clock className="h-5 w-5 animate-pulse" />
                  <span>Đang gửi Đợt #{batch.batchNo} xuống bếp sau {remainSec}s...</span>
                </div>
              </div>

              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white">
                <div
                  className="h-full bg-[#DC531F] transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <ul className="mt-3 space-y-1 text-xs font-medium text-[#5E4E45]">
                {batch.items.map((it) => (
                  <li key={it.id} className="flex justify-between">
                    <span>
                      {it.qty}x {it.itemNameSnapshot}
                    </span>
                    <span className="text-right font-bold tabular-nums text-[#231914]">
                      {formatVnd(it.unitPriceSnapshot * it.qty)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex gap-2.5">
                <button
                  onClick={() => cancelBatch(batch.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#231914] px-4 py-3 text-xs font-bold text-white hover:bg-black"
                >
                  <Undo2 className="h-4 w-4" /> Hủy ngay (Bấm nhầm)
                </button>
                <button
                  onClick={() => sendBatchNow(batch.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] px-4 py-3 text-xs font-bold text-white hover:bg-[#B94114]"
                >
                  <Send className="h-4 w-4" /> Gửi bếp ngay
                </button>
              </div>
            </div>
          );
        })}

        {!ctx.table.canOrder ? null : tab === 'menu' ? (
          <>
            {/* Ô tìm nhanh món */}
            <div className="relative mb-4">
              <Search
                className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedText}`}
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nhanh món ăn, bia, đồ uống..."
                className={`h-10 w-full rounded-xl border pl-10 pr-9 text-xs font-medium outline-none transition focus:border-[#DC531F] ${
                  darkPubMode
                    ? 'border-[#332721] bg-[#261D18] text-white placeholder:text-[#8A796E]'
                    : 'border-[#E8DDD0] bg-white text-[#231914] placeholder:text-[#9A8B80]'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa tìm kiếm"
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 ${mutedText}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Danh sách món gom theo từng danh mục — bấm pill ở trên nhảy thẳng tới đúng mục */}
            {groupedMenu.length === 0 ? (
              <div className={`rounded-2xl border py-10 text-center text-xs ${cardCls} ${mutedText}`}>
                Không tìm thấy món phù hợp với &ldquo;{searchQuery}&rdquo;.
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('Tất cả');
                  }}
                  className="ml-1.5 font-bold text-[#DC531F] underline"
                >
                  Xem tất cả
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {groupedMenu.map((group) => (
                  <section
                    key={group.category}
                    ref={(el) => {
                      sectionRefs.current[group.category] = el;
                    }}
                  >
                    {/* Tiêu đề mục tổng của từng loại món */}
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="h-4 w-1 rounded-full bg-[#DC531F]" />
                        <h2 className="font-display text-[15px] font-extrabold tracking-tight">
                          {group.category}
                        </h2>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          darkPubMode
                            ? 'bg-[#261D18] text-[#B9A79B]'
                            : 'bg-[#EFE8DF] text-[#746358]'
                        }`}
                      >
                        {group.items.length} món
                      </span>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {group.items.map((item) => {
                        const qtyInCart = cart[item.id]?.qty || 0;
                        return (
                          <div
                            key={item.id}
                            className={`flex items-stretch gap-3 rounded-2xl border p-2.5 transition ${cardCls} ${
                              qtyInCart > 0 ? 'border-[#DC531F]/45' : ''
                            } ${!item.isAvailable ? 'opacity-50' : ''}`}
                          >
                            <img
                              src={item.imageUrl || 'https://placehold.co/160x160/F3ECE1/231914?text=Food'}
                              alt={item.name}
                              className={`h-20 w-20 shrink-0 rounded-xl border object-cover ${
                                darkPubMode ? 'border-[#3A2D26]' : 'border-[#EFE6DA]'
                              }`}
                            />
                            <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
                              <div>
                                <div className="flex items-start justify-between gap-1.5">
                                  <h3 className="line-clamp-2 font-display text-[14px] font-bold leading-snug">
                                    {item.name}
                                  </h3>
                                  {item.requireConfirm && (
                                    <span className="mt-0.5 shrink-0 rounded-full bg-[#FCECE4] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#DC531F]">
                                      Chef Pick
                                    </span>
                                  )}
                                </div>
                                {item.description && (
                                  <p className={`mt-0.5 line-clamp-1 text-[11.5px] ${mutedText}`}>
                                    {item.description}
                                  </p>
                                )}
                              </div>

                              <div className="mt-2 flex items-center justify-between gap-2">
                                <div className="min-w-0 truncate">
                                  <span className="font-display text-[14px] font-extrabold tabular-nums text-[#DC531F]">
                                    {formatVnd(item.price)}
                                  </span>
                                  <span className={`ml-1 text-[11px] ${mutedText}`}>
                                    /{item.unit}
                                  </span>
                                </div>

                                {!item.isAvailable ? (
                                  <span className="shrink-0 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                                    Hết món
                                  </span>
                                ) : qtyInCart === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => updateCart(item, 1)}
                                    disabled={!ctx.table.canOrder}
                                    aria-label={`Thêm ${item.name}`}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DC531F] text-white shadow-sm shadow-[#DC531F]/25 transition active:scale-95 hover:bg-[#B94114] disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <Plus className="h-4 w-4" />
                                  </button>
                                ) : (
                                  <div
                                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border p-0.5 ${
                                      darkPubMode
                                        ? 'border-[#3A2D26] bg-[#1C1512]'
                                        : 'border-[#E8DDD0] bg-[#FAF7F2]'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => updateCart(item, -1)}
                                      aria-label={`Bớt ${item.name}`}
                                      className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 ${
                                        darkPubMode
                                          ? 'bg-[#261D18] text-white hover:bg-[#332721]'
                                          : 'bg-white text-[#231914] shadow-sm hover:bg-[#F3ECE1]'
                                      }`}
                                    >
                                      <Minus className="h-3 w-3" />
                                    </button>
                                    <span className="min-w-[20px] text-center text-xs font-extrabold tabular-nums">
                                      {qtyInCart}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateCart(item, 1)}
                                      aria-label={`Thêm ${item.name}`}
                                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DC531F] text-white transition active:scale-95 hover:bg-[#B94114]"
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
                  </section>
                ))}
              </div>
            )}
          </>
        ) : (
          /* Tab Bill Tạm tính & VietQR */
          <div className="space-y-4">
            {!ctx.activeOrder || ctx.activeOrder.batches.length === 0 ? (
              <div className={`rounded-3xl border py-14 text-center text-sm ${cardCls} ${mutedText}`}>
                <UtensilsCrossed className="mx-auto mb-2 h-8 w-8 opacity-40" />
                Chưa có món nào được đặt cho bàn này.
              </div>
            ) : (
              <>
                <div className={`rounded-3xl border p-5 ${cardCls}`}>
                  <div className="flex items-center justify-between border-b border-[#E8DDD0] pb-4">
                    <div>
                      <div className={`text-xs ${mutedText}`}>Hóa đơn tạm tính</div>
                      <div className="font-mono text-base font-bold">
                        {ctx.activeOrder.orderNumber}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-xs ${mutedText}`}>Tổng thanh toán</div>
                      <div className="font-display text-2xl font-bold text-[#DC531F]">
                        {formatVnd(ctx.activeOrder.total)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-3">
                    {ctx.activeOrder.batches.map((b) => (
                      <div
                        key={b.id}
                        className={`rounded-2xl border p-3.5 ${
                          darkPubMode
                            ? 'border-[#3A2D26] bg-[#1C1512]'
                            : 'border-[#EFE6DA] bg-[#FAF7F2]'
                        }`}
                      >
                        <div className={`mb-2 flex items-center justify-between text-xs ${mutedText}`}>
                          <span className="font-bold">
                            Đợt #{b.batchNo} •{' '}
                            {b.source === 'STAFF' ? 'Nhân viên đặt hộ' : 'Khách quét QR'}
                          </span>
                          <span>{new Date(b.createdAt).toLocaleTimeString('vi-VN')}</span>
                        </div>

                        <div className="space-y-2.5">
                          {b.items.map((it) => {
                            const st = STATUS_LABELS[it.status] || {
                              label: it.status,
                              color: 'bg-zinc-100 text-zinc-700 border-zinc-300',
                            };
                            return (
                              <div
                                key={it.id}
                                className="flex items-center justify-between gap-2 text-sm"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={
                                        it.status === 'VOIDED'
                                          ? 'opacity-50 line-through'
                                          : 'font-semibold'
                                      }
                                    >
                                      {it.qty}x {it.itemNameSnapshot}
                                    </span>
                                    {it.priorityFlag && (
                                      <span className="rounded bg-[#DC531F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                        ƯU TIÊN
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${st.color}`}
                                  >
                                    {st.label}
                                  </span>
                                </div>
                                <div className="text-right font-bold tabular-nums">
                                  {it.status === 'VOIDED'
                                    ? '0đ'
                                    : formatVnd(it.unitPriceSnapshot * it.qty - it.discountAmount)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {(ctx.activeOrder.remainingDue ?? ctx.activeOrder.total) > 0 && (
                  <div className={`rounded-3xl border p-6 text-center ${cardCls}`}>
                    <h3 className="font-display text-xl font-bold">
                      Thanh toán{' '}
                      <span className="font-hand text-3xl text-[#DC531F]">VietQR</span> Tự động
                    </h3>
                    {(ctx.activeOrder.paidAmount || 0) > 0 && (
                      <div className="mx-auto mt-3 max-w-xs space-y-1 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs text-[#231914]">
                        <div className="flex justify-between">
                          <span>Tổng hóa đơn:</span>
                          <b className="tabular-nums">{formatVnd(ctx.activeOrder.total)}</b>
                        </div>
                        <div className="flex justify-between font-bold text-emerald-700">
                          <span>Đã cọc trước (VietQR):</span>
                          <span className="tabular-nums">
                            -{formatVnd(ctx.activeOrder.paidAmount || 0)}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-emerald-200 pt-1 text-sm font-extrabold text-[#DC531F]">
                          <span>Còn thanh toán:</span>
                          <span className="tabular-nums">
                            {formatVnd(ctx.activeOrder.remainingDue ?? ctx.activeOrder.total)}
                          </span>
                        </div>
                      </div>
                    )}
                    <p className={`mt-2 text-xs ${mutedText}`}>
                      Quét mã QR đúng số tiền &amp; nội dung <b>{ctx.activeOrder.orderNumber}</b>
                    </p>
                    <div className="mx-auto my-4 w-56 overflow-hidden rounded-2xl border border-[#E8DDD0] bg-white p-2.5 shadow-md">
                      <img
                        src={ctx.activeOrder.vietQrUrl}
                        alt="VietQR"
                        className="w-full rounded-xl"
                      />
                    </div>
                    <button
                      onClick={simulateVietQrPayment}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#DC531F] px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#DC531F]/25 hover:bg-[#B94114]"
                    >
                      <Sparkles className="h-4 w-4" />
                      Giả lập Ngân hàng báo đã nhận tiền (Test Webhook)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Floating Bottom Cart Bar — Bấm để xem tổng quan giỏ trước khi đặt */}
      {ctx.table.canOrder && tab === 'menu' && cartQty > 0 && !cartOpen && (
        <div
          className={`pb-safe fixed inset-x-0 bottom-0 z-40 border-t px-3 pt-3 backdrop-blur-md ${
            darkPubMode ? 'border-[#332721] bg-[#1C1512]/95' : 'border-[#E8DDD0] bg-[#FAF7F2]/95'
          }`}
        >
          <div className="mx-auto max-w-3xl">
            <button
              onClick={() => setCartOpen(true)}
              className="flex w-full items-center justify-between rounded-2xl bg-[#DC531F] px-5 py-4 text-white shadow-xl shadow-[#DC531F]/25 transition active:scale-[0.99] hover:bg-[#B94114]"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-extrabold text-[#DC531F]">
                  {cartQty}
                </span>
                <span className="text-base font-bold">Xem giỏ hàng &amp; Đặt món</span>
              </div>
              <div className="flex items-center gap-1.5 text-base font-extrabold">
                <ShoppingBag className="h-4 w-4" />
                {formatVnd(cartTotal)}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Sheet Tổng quan Giỏ hàng trước khi bấm Đặt */}
      {cartOpen && (
        <div
          onClick={() => setCartOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[1.75rem] border shadow-2xl sm:rounded-[1.75rem] ${
              darkPubMode
                ? 'border-[#3A2D26] bg-[#1C1512] text-[#FAF7F2]'
                : 'border-[#E8DDD0] bg-[#FAF7F2] text-[#231914]'
            }`}
          >
            {/* Thanh kéo gọn cho mobile */}
            <div className="flex justify-center pt-2.5 sm:hidden">
              <div
                className={`h-1 w-10 rounded-full ${
                  darkPubMode ? 'bg-[#3A2D26]' : 'bg-[#D9CCBE]'
                }`}
              />
            </div>

            {/* Header ngăn kéo giỏ hàng */}
            <div
              className={`flex items-center justify-between gap-3 border-b px-4 pb-3.5 pt-3 sm:px-5 sm:py-4 ${
                darkPubMode ? 'border-[#332721]' : 'border-[#EAE0D5]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-[17px] font-extrabold tracking-tight">
                    Giỏ món đã chọn
                  </h2>
                  <span className="shrink-0 rounded-full bg-[#DC531F]/10 px-2 py-0.5 text-[11px] font-extrabold text-[#DC531F]">
                    {cartQty} món
                  </span>
                </div>
                <p className={`mt-0.5 truncate text-[11.5px] ${mutedText}`}>
                  {ctx.table.name} • Kiểm tra món &amp; ghi chú trước khi gửi
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {cartList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCart({});
                      setCartOpen(false);
                    }}
                    className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition ${
                      darkPubMode
                        ? 'text-rose-400 hover:bg-rose-500/10'
                        : 'text-rose-600 hover:bg-rose-50'
                    }`}
                  >
                    Xóa hết
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="Đóng giỏ hàng"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                    darkPubMode
                      ? 'border-[#3A2D26] bg-[#261D18] text-white hover:bg-[#332721]'
                      : 'border-[#E8DDD0] bg-white text-[#231914] hover:bg-[#F3ECE1]'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Danh sách món trong giỏ kèm ảnh thu nhỏ, chỉnh SL & ghi chú */}
            <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3.5 sm:px-5">
              {cartList.length === 0 ? (
                <div className={`py-12 text-center text-sm ${mutedText}`}>
                  Giỏ hàng đang trống. Hãy chọn thêm món từ thực đơn nhé!
                </div>
              ) : (
                cartList.map(({ item, qty, note }) => (
                  <div key={item.id} className={`rounded-2xl border p-3 ${cardCls}`}>
                    <div className="flex items-start gap-3">
                      <img
                        src={item.imageUrl || 'https://placehold.co/120x120/F3ECE1/231914?text=Food'}
                        alt={item.name}
                        className={`h-16 w-16 shrink-0 rounded-xl border object-cover ${
                          darkPubMode ? 'border-[#3A2D26]' : 'border-[#EFE6DA]'
                        }`}
                      />
                      <div className="flex min-h-[64px] min-w-0 flex-1 flex-col justify-between">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#DC531F]">
                              {item.station === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'}
                            </span>
                            <h3 className="line-clamp-2 font-display text-[13.5px] font-bold leading-snug">
                              {item.name}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeCartItem(item.id)}
                            title="Xóa món này"
                            aria-label={`Xóa ${item.name}`}
                            className={`-mr-1 -mt-0.5 shrink-0 rounded-lg p-1.5 transition ${
                              darkPubMode
                                ? 'text-[#8A796E] hover:bg-rose-500/15 hover:text-rose-400'
                                : 'text-[#9A8B80] hover:bg-rose-50 hover:text-rose-600'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-display text-[14px] font-extrabold tabular-nums text-[#DC531F]">
                              {formatVnd(item.price * qty)}
                            </span>
                            {qty > 1 && (
                              <span className={`ml-1.5 text-[11px] tabular-nums ${mutedText}`}>
                                {qty} × {formatVnd(item.price)}
                              </span>
                            )}
                          </div>

                          <div
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border p-0.5 ${
                              darkPubMode
                                ? 'border-[#3A2D26] bg-[#1C1512]'
                                : 'border-[#E8DDD0] bg-[#FAF7F2]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => updateCart(item, -1)}
                              aria-label="Giảm số lượng"
                              className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 ${
                                darkPubMode
                                  ? 'bg-[#261D18] text-white hover:bg-[#332721]'
                                  : 'bg-white text-[#231914] shadow-sm hover:bg-[#F3ECE1]'
                              }`}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[22px] text-center text-xs font-extrabold tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCart(item, 1)}
                              aria-label="Tăng số lượng"
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DC531F] text-white transition active:scale-95 hover:bg-[#B94114]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Ô ghi chú gọn cho từng món */}
                    <div className="relative mt-2.5">
                      <Pencil
                        className={`pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 ${
                          darkPubMode ? 'text-[#8A796E]' : 'text-[#9A8B80]'
                        }`}
                      />
                      <input
                        value={note}
                        onChange={(e) => updateCartNote(item.id, e.target.value)}
                        placeholder="Ghi chú món (ít cay, thêm đá...)"
                        className={`w-full rounded-xl border py-1.5 pl-7 pr-3 text-[11.5px] outline-none transition focus:border-[#DC531F] ${
                          darkPubMode
                            ? 'border-[#332721] bg-[#1C1512] text-white placeholder:text-[#7E6E63]'
                            : 'border-[#EFE6DA] bg-[#FAF7F2] text-[#231914] placeholder:text-[#9A8B80]'
                        }`}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Tổng kết & Nút Xác nhận đặt món */}
            {cartList.length > 0 && (
              <div
                className={`pb-safe border-t px-4 pt-3.5 sm:px-5 sm:pb-4 ${
                  darkPubMode ? 'border-[#332721] bg-[#261D18]' : 'border-[#EAE0D5] bg-white'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`text-[13px] font-medium ${mutedText}`}>
                    Tạm tính ({cartQty} món)
                  </span>
                  <span className="font-display text-xl font-extrabold tabular-nums text-[#DC531F]">
                    {formatVnd(cartTotal)}
                  </span>
                </div>

                <div
                  className={`mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] leading-snug ${
                    darkPubMode
                      ? 'bg-[#1C1512] text-[#B9A79B]'
                      : 'bg-[#FAF7F2] text-[#746358]'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#DC531F]" />
                  <span>
                    Có <b>{ctx.branch.undoSeconds} giây</b> để Hủy nếu đổi ý sau khi bấm đặt món.
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCartOpen(false)}
                    className={`h-12 shrink-0 whitespace-nowrap rounded-xl border px-4 text-[13px] font-bold transition active:scale-[0.99] ${
                      darkPubMode
                        ? 'border-[#3A2D26] bg-[#1C1512] text-white hover:bg-[#332721]'
                        : 'border-[#DFD4C5] bg-[#FAF7F2] text-[#231914] hover:bg-[#F3ECE1]'
                    }`}
                  >
                    Chọn thêm
                  </button>
                  <button
                    type="button"
                    onClick={placeOrder}
                    disabled={submitting}
                    className="flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#DC531F] px-4 text-[14px] font-extrabold text-white shadow-md shadow-[#DC531F]/25 transition active:scale-[0.99] hover:bg-[#B94114] disabled:opacity-60"
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    <span>{submitting ? 'Đang gửi bếp...' : 'Xác nhận đặt món'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
