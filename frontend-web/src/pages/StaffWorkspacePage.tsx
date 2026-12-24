import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ArrowRightLeft,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  apiFetch,
  clearStoredSession,
  createRealtimeSocket,
  formatVnd,
  getStoredSession,
  StoredSession,
} from '@/lib/api';
import VisualFloorPlan, { FloorTable } from '@/components/VisualFloorPlan';
import StaffOrderModal from '@/components/StaffOrderModal';
import MenuManagementModule from '@/components/MenuManagementModule';
import MyScheduleModule, { StaffScheduleItem } from '@/components/MyScheduleModule';
import SoftIconSidebar, { SidebarNavGroup } from '@/components/SoftIconSidebar';
import NotificationsDrawer, {
  NotificationBellButton,
  WebNotificationItem,
} from '@/components/NotificationsDrawer';

type StaffModule = 'home' | 'floor' | 'menu' | 'schedule';
type QueueFilter = 'ALL' | 'REQUESTS' | 'READY' | 'CONFIRM' | 'PAYMENT';

const STAFF_MODULES: readonly StaffModule[] = ['home', 'floor', 'menu', 'schedule'];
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

function vietnameseGreeting(hour: number) {
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function formatViDateFull(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  const label = dow === 0 ? 'Chủ nhật' : `Thứ ${dow + 1}`;
  return `${label}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

function formatElapsed(iso?: string | null): string {
  if (!iso) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin}p trước`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `${h}g${m}p` : `${h}g`;
}

function formatOrderItemStatus(status: string): { label: string; cls: string } {
  switch (status) {
    case 'PENDING_UNDO':
      return { label: 'Khách đang chờ gửi', cls: 'bg-zinc-100 text-zinc-600' };
    case 'AWAIT_STAFF_CONFIRM':
      return { label: 'Chờ xác nhận', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' };
    case 'SENT_TO_KITCHEN':
      return { label: 'Đã chuyển bếp', cls: 'bg-sky-50 text-sky-700' };
    case 'PREPARING':
      return { label: 'Bếp đang làm', cls: 'bg-amber-50 text-amber-800' };
    case 'READY':
      return {
        label: 'Sẵn sàng bưng!',
        cls: 'bg-amber-500 text-white font-bold',
      };
    case 'SERVED':
      return { label: 'Đã phục vụ', cls: 'bg-emerald-50 text-emerald-700' };
    case 'VOIDED':
      return { label: 'Đã hủy', cls: 'bg-zinc-100 text-zinc-400 line-through' };
    default:
      return { label: status, cls: 'bg-[#F3ECE1] text-[#6B5B51]' };
  }
}

function getInitials(name: string) {
  const words = (name || 'NV').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return (words[0] || 'NV').slice(0, 2).toUpperCase();
}

export default function StaffWorkspacePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [session] = useState<StoredSession | null>(() => getStoredSession());

  const rawTab = searchParams.get('tab') as StaffModule | null;
  const activeModule: StaffModule =
    rawTab && STAFF_MODULES.includes(rawTab) ? rawTab : 'home';

  const setActiveModule = useCallback(
    (next: StaffModule) => {
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'home') params.delete('tab');
        else params.set('tab', next);
        return params;
      });
    },
    [setSearchParams],
  );

  // Đồng hồ thực
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Dữ liệu vận hành sàn
  const [tables, setTables] = useState<FloorTable[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<StaffScheduleItem[]>([]);
  const [serverNotifications, setServerNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Trạng thái thao tác
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [mobileTableSheetOpen, setMobileTableSheetOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Lịch tuần tương tác trên Trang chủ
  const todayStr = toYmd(now);
  const [weekOffset, setWeekOffset] = useState(0);
  const [pickedYmd, setPickedYmd] = useState<string>(todayStr);

  // Thanh toán & tích điểm thành viên trong ngăn kéo bàn
  const [checkoutPhone, setCheckoutPhone] = useState('');
  const [checkoutVoucher, setCheckoutVoucher] = useState('');
  const [checkoutMember, setCheckoutMember] = useState<{
    found: boolean;
    customer: { fullName: string; phone: string; points: number; tier: string } | null;
    activeVouchers: Array<{
      id: string;
      code: string;
      title: string;
      discountAmount: number;
      minOrderAmount: number;
    }>;
  } | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  const selectedTableIdRef = useRef<string | null>(selectedTableId);
  useEffect(() => {
    selectedTableIdRef.current = selectedTableId;
  }, [selectedTableId]);

  const flash = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4200);
  }, []);

  const loadAll = useCallback(async () => {
    if (!session) return;
    try {
      const [tablesData, reqData, menuData, schedData, notifRes] = await Promise.all([
        apiFetch<FloorTable[]>('/tables'),
        apiFetch<any[]>('/tables/quick-requests', { token: session.token }),
        apiFetch<any[]>('/menu/internal', { token: session.token }),
        apiFetch<StaffScheduleItem[]>('/admin/schedules', { token: session.token }).catch(() => []),
        apiFetch<{ unreadCount: number; items: any[] }>('/notifications/me', {
          token: session.token,
        }).catch(() => ({ unreadCount: 0, items: [] })),
      ]);

      setTables(tablesData);
      setRequests(reqData);
      setMenuItems(menuData);
      setSchedules(schedData);
      setServerNotifications(notifRes.items || []);

      if (!selectedTableIdRef.current && tablesData.length > 0) {
        const occupied = tablesData.find((t) => t.status !== 'EMPTY' && t.status !== 'DISABLED');
        setSelectedTableId((occupied || tablesData[0]).id);
      }
    } catch {
      // giữ dữ liệu cũ
    } finally {
      setLoading(false);
    }
  }, [session]);

  const loadAllRef = useRef(loadAll);
  useEffect(() => {
    loadAllRef.current = loadAll;
  }, [loadAll]);

  useEffect(() => {
    if (!session) return;
    loadAllRef.current();

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      Notification.requestPermission().catch(() => {});
    }

    const notifyDesktop = (title: string, body: string) => {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(title, { body });
        } catch {
          // ignore
        }
      }
    };

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        loadAllRef.current();
      }, 120);
    };

    const socket = createRealtimeSocket();
    socket.on('connect', scheduleRefresh);
    socket.on('tables:updated', scheduleRefresh);
    socket.on('order:updated', scheduleRefresh);
    socket.on('kds:updated', scheduleRefresh);
    socket.on('menu:updated', scheduleRefresh);
    socket.on('schedules:updated', scheduleRefresh);
    socket.on('requests:updated', (req: any) => {
      if (req?.status === 'PENDING' && req?.table?.name) {
        const msg = `${req.table.name} vừa gọi: ${req.type}`;
        flash(msg);
        notifyDesktop('Khách gọi phục vụ', msg);
      }
      scheduleRefresh();
    });
    socket.on('kitchen:item-ready', (payload: any) => {
      if (payload?.tableName) {
        const names = (payload.items || [])
          .slice(0, 2)
          .map((it: any) => `${it.qty}x ${it.name}`)
          .join(', ');
        const msg = `Bếp vừa xong món cho ${payload.tableName}: ${names || `${payload.count} món`}`;
        flash(msg);
        notifyDesktop('Món bếp vừa ra — Bưng ngay!', msg);
      }
      scheduleRefresh();
    });
    socket.on('notification:new', (payload: any) => {
      if (payload?.userId === session.user.id && payload?.notification) {
        const n = payload.notification;
        flash(`${n.title}: ${n.body}`);
        notifyDesktop(n.title, n.body);
        scheduleRefresh();
      }
    });

    const fallbackPoll = window.setInterval(() => loadAllRef.current(), 25000);
    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      window.clearInterval(fallbackPoll);
      socket.disconnect();
    };
  }, [session, flash]);

  // Reset form thanh toán khi đổi bàn chọn
  useEffect(() => {
    setCheckoutPhone('');
    setCheckoutVoucher('');
    setCheckoutMember(null);
  }, [selectedTableId]);

  // Dữ liệu lịch ca riêng của nhân viên đang đăng nhập
  const mySchedules = useMemo(() => {
    if (!session) return [];
    return schedules
      .filter((s) => s.userId === session.user.id)
      .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.startTime.localeCompare(b.startTime));
  }, [schedules, session]);

  const todayShifts = useMemo(
    () => mySchedules.filter((s) => s.workDate === todayStr && s.status !== 'OFF'),
    [mySchedules, todayStr],
  );

  const nextUpcomingShift = useMemo(
    () =>
      mySchedules.find((s) => s.workDate > todayStr && s.status !== 'OFF') || null,
    [mySchedules, todayStr],
  );

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(new Date());
    monday.setDate(monday.getDate() + weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(monday);
      dt.setDate(monday.getDate() + i);
      const ymd = toYmd(dt);
      const dayShifts = mySchedules.filter((s) => s.workDate === ymd);
      return {
        ymd,
        dayName: DAY_NAMES[i],
        dayNum: dt.getDate(),
        monthNum: dt.getMonth() + 1,
        isToday: ymd === todayStr,
        shifts: dayShifts,
      };
    });
  }, [mySchedules, weekOffset, todayStr]);

  const pickedDayShifts = useMemo(
    () => mySchedules.filter((s) => s.workDate === pickedYmd),
    [mySchedules, pickedYmd],
  );

  // Gom toàn bộ hàng đợi việc cần xử lý trên sàn
  const floorQueues = useMemo(() => {
    const readyByTable: Array<{
      table: FloorTable;
      items: Array<{ id: string; name: string; qty: number }>;
    }> = [];
    const confirmItems: Array<{
      table: FloorTable;
      item: { id: string; itemNameSnapshot: string; qty: number; unitPriceSnapshot: number };
    }> = [];
    const waitingPayTables: FloorTable[] = [];
    const activeTables: FloorTable[] = [];

    for (const t of tables) {
      if (t.status === 'OCCUPIED' || t.status === 'WAITING_PAYMENT') {
        activeTables.push(t);
      }
      if (t.status === 'WAITING_PAYMENT') {
        waitingPayTables.push(t);
      }
      const order = t.activeOrder;
      if (!order) continue;
      const readyHere: Array<{ id: string; name: string; qty: number }> = [];
      for (const b of order.batches || []) {
        for (const it of b.items || []) {
          if (it.status === 'READY') {
            readyHere.push({ id: it.id, name: it.itemNameSnapshot, qty: it.qty });
          } else if (it.status === 'AWAIT_STAFF_CONFIRM') {
            confirmItems.push({ table: t, item: it });
          }
        }
      }
      if (readyHere.length > 0) {
        readyByTable.push({ table: t, items: readyHere });
      }
    }

    const totalReadyDishes = readyByTable.reduce((s, g) => s + g.items.length, 0);
    const totalUrgent =
      requests.length + readyByTable.length + confirmItems.length + waitingPayTables.length;

    return {
      readyByTable,
      totalReadyDishes,
      confirmItems,
      waitingPayTables,
      activeTables,
      totalUrgent,
    };
  }, [tables, requests]);

  const operationalTables = useMemo(
    () => tables.filter((t) => t.status !== 'DISABLED'),
    [tables],
  );

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId],
  );

  const zones = useMemo(
    () => Array.from(new Set(operationalTables.map((t) => t.zone).filter(Boolean))),
    [operationalTables],
  );

  const visibleTables = useMemo(
    () =>
      zoneFilter
        ? operationalTables.filter((t) => t.zone === zoneFilter)
        : operationalTables,
    [operationalTables, zoneFilter],
  );

  // Bảo vệ route: chưa đăng nhập -> /login; role khác -> workspace của role đó
  if (!session) return <Navigate to="/login" replace />;
  if (session.user.role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (session.user.role === 'MANAGER') return <Navigate to="/manager" replace />;
  if (session.user.role === 'KDS') return <Navigate to="/kds" replace />;

  // ====== CÁC HÀNH ĐỘNG NGHIỆP VỤ 1 CHẠM CỦA NHÂN VIÊN ======
  const handleSelfShift = async (scheduleId: string, nextStatus: 'CHECKED_IN' | 'COMPLETED') => {
    setBusyKey(`shift-${scheduleId}`);
    try {
      await apiFetch(`/admin/schedules/${scheduleId}/self-status`, {
        method: 'PATCH',
        token: session.token,
        body: JSON.stringify({ status: nextStatus }),
      });
      flash(
        nextStatus === 'CHECKED_IN'
          ? 'Đã chấm công Vào ca thành công!'
          : 'Đã ghi nhận Kết ca làm việc!',
      );
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể cập nhật trạng thái ca', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkRequestDone = async (id: string) => {
    setBusyKey(`req-${id}`);
    try {
      await apiFetch(`/tables/quick-requests/${id}`, {
        method: 'PATCH',
        token: session.token,
        body: JSON.stringify({ status: 'DONE' }),
      });
      flash('Đã xử lý yêu cầu của khách.');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Lỗi xử lý yêu cầu', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleServeItems = async (itemIds: string[], tableName: string) => {
    if (itemIds.length === 0) return;
    setBusyKey(`serve-${itemIds[0]}`);
    try {
      if (itemIds.length === 1) {
        await apiFetch(`/orders/items/${itemIds[0]}/status`, {
          method: 'PATCH',
          token: session.token,
          body: JSON.stringify({ status: 'SERVED' }),
        });
      } else {
        await apiFetch('/orders/kds/bulk-status', {
          method: 'PATCH',
          token: session.token,
          body: JSON.stringify({ itemIds, status: 'SERVED' }),
        });
      }
      flash(`Đã xác nhận bưng ${itemIds.length} món ra ${tableName}!`);
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể cập nhật trạng thái món', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmHighValue = async (itemId: string) => {
    setBusyKey(`confirm-${itemId}`);
    try {
      await apiFetch(`/orders/items/${itemId}/confirm`, {
        method: 'POST',
        token: session.token,
      });
      flash('Đã xác nhận món & chuyển thẳng xuống Bếp!');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể xác nhận món', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenTable = async (tableId: string) => {
    setBusyKey(`open-${tableId}`);
    try {
      await apiFetch(`/tables/${tableId}/open`, {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({ guestCount: 2 }),
      });
      flash('Đã mở phiên bàn đón khách!');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể mở bàn', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCloseTable = async (tableId: string) => {
    setBusyKey(`close-${tableId}`);
    try {
      await apiFetch(`/tables/${tableId}/close`, {
        method: 'POST',
        token: session.token,
      });
      flash('Đã đóng bàn trống.');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể đóng bàn', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleMoveTable = async (fromTableId: string, toTableId: string) => {
    setBusyKey(`move-${toTableId}`);
    try {
      await apiFetch(`/tables/${fromTableId}/move`, {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({ toTableId }),
      });
      setMoveModalOpen(false);
      setSelectedTableId(toTableId);
      flash('Đã chuyển bàn thành công!');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể chuyển bàn', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleVoidItem = async (itemId: string) => {
    const reason = window.prompt('Nhập lý do hủy món (VD: Khách đổi ý / Hết món):', 'Khách đổi ý');
    if (reason === null) return;
    setBusyKey(`void-${itemId}`);
    try {
      const res = await apiFetch<any>(`/orders/items/${itemId}/adjust`, {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({
          action: 'VOID',
          reasonCode: 'STAFF_VOID',
          note: reason.trim() || 'Khách đổi ý',
        }),
      });
      flash(res?.message || 'Đã gửi xử lý hủy món.');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể hủy món', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePreBill = async (orderId: string) => {
    setBusyKey(`prebill-${orderId}`);
    try {
      await apiFetch(`/payments/orders/${orderId}/pre-bill`, {
        method: 'POST',
        token: session.token,
      });
      flash('Đã khóa tạm tính & gửi lệnh in phiếu 80mm!');
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Không thể in tạm tính', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleLookupMember = async () => {
    const clean = checkoutPhone.trim();
    if (clean.length < 9) {
      setCheckoutMember(null);
      return;
    }
    setLookupBusy(true);
    try {
      const res = await apiFetch<any>(
        `/customers/lookup-phone?phone=${encodeURIComponent(clean)}`,
        { token: session.token },
      );
      setCheckoutMember(res);
    } catch {
      setCheckoutMember(null);
    } finally {
      setLookupBusy(false);
    }
  };

  const handlePayOrder = async (orderId: string, amount: number, method: 'CASH' | 'VIETQR') => {
    setBusyKey(`pay-${method}`);
    try {
      const res = await apiFetch<any>('/payments/pay', {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({
          orderId,
          method,
          amount,
          customerPhone: checkoutPhone.trim() || undefined,
          voucherCode: checkoutVoucher.trim().toUpperCase() || undefined,
        }),
      });
      const loyaltyNote =
        res?.loyalty?.pointsEarned > 0
          ? ` (+${res.loyalty.pointsEarned}đ cho ${res.loyalty.customerName})`
          : '';
      flash(
        `Đã thu ${method === 'CASH' ? 'Tiền mặt' : 'VietQR'} thành công${loyaltyNote}!`,
      );
      setCheckoutPhone('');
      setCheckoutVoucher('');
      setCheckoutMember(null);
      setMobileTableSheetOpen(false);
      await loadAll();
    } catch (e: any) {
      flash(e.message || 'Thanh toán thất bại', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const jumpToTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setActiveModule('floor');
    setMobileTableSheetOpen(true);
  };

  const handleLogout = () => {
    clearStoredSession(true);
    navigate('/login', { replace: true });
  };

  // Trạng thái ca hiện tại
  const activeShiftToday =
    todayShifts.find((s) => s.status === 'CHECKED_IN') ||
    todayShifts.find((s) => s.status === 'SCHEDULED') ||
    todayShifts[0] ||
    null;
  const isOnShift = activeShiftToday?.status === 'CHECKED_IN';

  // Thông báo realtime cho Staff (chỉ nghiệp vụ sàn + lịch ca — KHÔNG đặt bàn)
  const notifications: WebNotificationItem[] = useMemo(() => {
    const list: WebNotificationItem[] = [];
    serverNotifications.forEach((n) =>
      list.push({
        id: `srv-${n.id}`,
        title: n.title,
        message: n.body,
        category: 'schedule',
        timeLabel: new Date(n.createdAt).toLocaleString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
        }),
        actionLabel: 'Xem lịch ca',
        onAction: () => setActiveModule('schedule'),
      }),
    );
    requests.forEach((r) =>
      list.push({
        id: `req-${r.id}`,
        title: `${r.table?.name || 'Bàn'} đang gọi phục vụ`,
        message: `Khách yêu cầu: ${r.type}`,
        category: 'urgent',
        timeLabel: formatElapsed(r.createdAt),
        actionLabel: 'Xử lý ngay',
        onAction: () => setActiveModule('home'),
      }),
    );
    floorQueues.readyByTable.forEach((g) =>
      list.push({
        id: `ready-${g.table.id}`,
        title: `Bếp xong ${g.items.length} món • ${g.table.name}`,
        message: g.items.map((it) => `${it.qty}x ${it.name}`).join(', '),
        category: 'urgent',
        timeLabel: 'Bưng ngay',
        actionLabel: 'Mở bàn',
        onAction: () => jumpToTable(g.table.id),
      }),
    );
    floorQueues.confirmItems.forEach((entry) =>
      list.push({
        id: `hv-${entry.item.id}`,
        title: `Xác nhận món • ${entry.table.name}`,
        message: `${entry.item.qty}x ${entry.item.itemNameSnapshot}`,
        category: 'urgent',
        timeLabel: 'Chờ thả bếp',
        actionLabel: 'Xem ngay',
        onAction: () => setActiveModule('home'),
      }),
    );
    return list;
  }, [serverNotifications, requests, floorQueues, setActiveModule]);

  const unreadNotifCount =
    serverNotifications.filter((n) => !n.isRead).length +
    requests.length +
    floorQueues.readyByTable.length +
    floorQueues.confirmItems.length;

  const sidebarGroups: SidebarNavGroup[] = [
    {
      id: 'home',
      label: 'Trang chủ & Ca trực',
      icon: Home,
      directItemId: 'home',
      badge: floorQueues.totalUrgent,
    },
    {
      id: 'floor',
      label: 'Sơ đồ Bàn phục vụ',
      icon: LayoutGrid,
      directItemId: 'floor',
      badge: floorQueues.activeTables.length,
    },
    {
      id: 'menu',
      label: 'Tra cứu Thực đơn',
      icon: UtensilsCrossed,
      directItemId: 'menu',
    },
    {
      id: 'schedule',
      label: 'Lịch làm việc',
      icon: CalendarClock,
      directItemId: 'schedule',
      badge: todayShifts.filter((s) => s.status === 'SCHEDULED').length,
    },
  ];

  // Nội dung chi tiết 1 bàn (dùng chung cho cột phải Desktop & Bottom Sheet Mobile Web)
  const renderTableServicePanel = () => {
    if (!selectedTable) {
      return (
        <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-white p-8 text-center text-sm text-[#8A796E]">
          Chọn một bàn trên sơ đồ để bắt đầu phục vụ, order hộ hoặc thu tiền.
        </div>
      );
    }

    const order = selectedTable.activeOrder;
    const isEmpty = selectedTable.status === 'EMPTY';
    const allItems = order?.batches?.flatMap((b) => b.items) || [];
    const readyItems = allItems.filter((i) => i.status === 'READY');
    const confirmItems = allItems.filter((i) => i.status === 'AWAIT_STAFF_CONFIRM');
    const total = order?.total || 0;
    const paidAmt = order?.paidAmount || 0;
    const remainingDue = order?.remainingDue ?? Math.max(0, total - paidAmt);

    // Tính preview voucher nếu khách có nhập mã
    const matchedVoucher = checkoutMember?.activeVouchers?.find(
      (v) => v.code.toUpperCase() === checkoutVoucher.trim().toUpperCase(),
    );
    const previewDiscount =
      matchedVoucher && remainingDue >= matchedVoucher.minOrderAmount
        ? Math.min(matchedVoucher.discountAmount, remainingDue)
        : 0;
    const finalPayDue = Math.max(0, remainingDue - previewDiscount);

    return (
      <div className="space-y-4">
        {/* Header thông tin bàn */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg font-bold text-[#1C1613]">
                {selectedTable.name}
              </h3>
              <span className="rounded-md bg-[#F3ECE1] px-2 py-0.5 text-[11px] font-semibold text-[#6B5B51]">
                {selectedTable.zone} • {selectedTable.capacity} chỗ
              </span>
            </div>
            <div className="mt-1 text-xs text-[#7A6A5F]">
              {isEmpty
                ? 'Bàn đang trống — sẵn sàng đón khách.'
                : `Đang phục vụ ${selectedTable.openedAt ? `• Mở ${formatElapsed(selectedTable.openedAt)}` : ''}`}
            </div>
          </div>

          {!isEmpty && (
            <button
              type="button"
              onClick={() => setMoveModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2D8CA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613]"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Đổi bàn
            </button>
          )}
        </div>

        {/* Yêu cầu gọi phục vụ đang chờ tại bàn này */}
        {(selectedTable.quickRequests?.length || 0) > 0 && (
          <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/90 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Khách đang gọi tại bàn
            </div>
            {selectedTable.quickRequests!.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs"
              >
                <span className="font-semibold text-[#1C1613]">{req.type}</span>
                <button
                  type="button"
                  disabled={busyKey === `req-${req.id}`}
                  onClick={() => handleMarkRequestDone(req.id)}
                  className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                >
                  Đã xử lý
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Món Bếp vừa ra tại bàn này -> 1 chạm bưng hết */}
        {readyItems.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <ChefHat className="h-4 w-4 text-amber-600" />
                Bếp đã xong {readyItems.length} món — Bưng ngay!
              </div>
              <button
                type="button"
                disabled={busyKey === `serve-${readyItems[0].id}`}
                onClick={() =>
                  handleServeItems(
                    readyItems.map((i) => i.id),
                    selectedTable.name,
                  )
                }
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
              >
                Đã bưng hết
              </button>
            </div>
          </div>
        )}

        {isEmpty ? (
          <div className="rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-4 space-y-3">
            {selectedTable.heldReservation && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                Bàn này đang được Quản lý giữ chỗ cho khách{' '}
                <strong>{selectedTable.heldReservation.guestName}</strong> (
                {selectedTable.heldReservation.guestCount} khách). Vui lòng hỏi Quản lý trước khi
                xếp khách vãng lai.
              </div>
            )}
            <button
              type="button"
              disabled={busyKey === `open-${selectedTable.id}`}
              onClick={() => handleOpenTable(selectedTable.id)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1C1613] text-sm font-semibold text-white transition hover:bg-[#DC531F]"
            >
              <Plus className="h-4 w-4" />
              Mở phiên bàn & Đón khách
            </button>
          </div>
        ) : (
          <>
            {/* Thẻ tổng tiền & 3 nút thao tác chính */}
            <div className="rounded-xl bg-[#1C1613] p-4 text-white">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-white/70">
                  {order ? `Đơn ${order.orderNumber}` : 'Chưa gọi món'}
                </span>
                <span className="font-display text-2xl font-bold tabular-nums text-amber-300">
                  {formatVnd(remainingDue)}
                </span>
              </div>
              {paidAmt > 0 && (
                <div className="mt-1 flex items-center justify-between text-[11.5px] text-emerald-300">
                  <span>Tổng món: {formatVnd(total)}</span>
                  <span>Đã cọc / trả trước: -{formatVnd(paidAmt)}</span>
                </div>
              )}

              <div className="mt-3.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(true)}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#DC531F] text-xs font-semibold text-white transition hover:bg-[#C14415]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Order hộ khách
                </button>
                <button
                  type="button"
                  disabled={!order || busyKey === `prebill-${order?.id}`}
                  onClick={() => order && handlePreBill(order.id)}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-40"
                >
                  <Printer className="h-3.5 w-3.5" />
                  In tạm tính
                </button>
              </div>
            </div>

            {/* Danh sách món đã gọi theo từng đợt */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#5C4F46]">
                <span>Danh sách món tại bàn ({allItems.filter((i) => i.status !== 'VOIDED').length})</span>
                {confirmItems.length > 0 && (
                  <span className="text-rose-600">{confirmItems.length} món chờ duyệt</span>
                )}
              </div>

              {!order || order.batches.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2D8CA] bg-[#FAF7F2] px-4 py-6 text-center text-xs text-[#8A796E]">
                  Khách chưa gọi món. Bấm <strong>Order hộ khách</strong> hoặc chờ khách gọi qua QR.
                </div>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {order.batches.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl border border-[#EAE2D7] bg-white p-3"
                    >
                      <div className="mb-2 flex items-center justify-between border-b border-[#F3ECE1] pb-1.5 text-[11px] font-semibold text-[#8A796E]">
                        <span>
                          Đợt #{b.batchNo} • {b.source === 'STAFF' ? 'Nhân viên order' : 'Khách quét QR'}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {b.items.map((it) => {
                          const st = formatOrderItemStatus(it.status);
                          const isVoided = it.status === 'VOIDED';
                          return (
                            <div
                              key={it.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div
                                  className={`truncate font-semibold ${
                                    isVoided ? 'text-[#A09084] line-through' : 'text-[#1C1613]'
                                  }`}
                                >
                                  {it.qty}x {it.itemNameSnapshot}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${st.cls}`}
                                  >
                                    {st.label}
                                  </span>
                                  <span className="tabular-nums text-[11px] text-[#7A6A5F]">
                                    {formatVnd(it.unitPriceSnapshot * it.qty)}
                                  </span>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                {it.status === 'READY' && (
                                  <button
                                    type="button"
                                    disabled={busyKey === `serve-${it.id}`}
                                    onClick={() => handleServeItems([it.id], selectedTable.name)}
                                    className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                  >
                                    Đã bưng
                                  </button>
                                )}
                                {it.status === 'AWAIT_STAFF_CONFIRM' && (
                                  <button
                                    type="button"
                                    disabled={busyKey === `confirm-${it.id}`}
                                    onClick={() => handleConfirmHighValue(it.id)}
                                    className="rounded-md bg-[#DC531F] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#B94114]"
                                  >
                                    Duyệt bếp
                                  </button>
                                )}
                                {!isVoided && it.status !== 'PENDING_UNDO' && (
                                  <button
                                    type="button"
                                    disabled={busyKey === `void-${it.id}`}
                                    onClick={() => handleVoidItem(it.id)}
                                    className="rounded-md px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                                  >
                                    Hủy
                                  </button>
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

            {/* Khối thanh toán & tích điểm thành viên */}
            {order && total > 0 ? (
              <div className="space-y-2.5 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-3.5">
                <div className="text-xs font-bold text-[#1C1613]">
                  Thanh toán & Tích điểm hội viên
                </div>

                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
                    <input
                      value={checkoutPhone}
                      onChange={(e) => setCheckoutPhone(e.target.value)}
                      onBlur={handleLookupMember}
                      placeholder="SĐT hội viên (tùy chọn)"
                      className="h-9 w-full rounded-lg border border-[#E2D8CA] bg-white pl-8 pr-2.5 text-xs outline-none focus:border-[#DC531F]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleLookupMember}
                    disabled={lookupBusy}
                    className="h-9 rounded-lg border border-[#E2D8CA] bg-white px-3 text-xs font-semibold text-[#1C1613] hover:border-[#1C1613]"
                  >
                    {lookupBusy ? '...' : 'Tra cứu'}
                  </button>
                </div>

                {checkoutMember?.found && checkoutMember.customer && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] font-semibold text-emerald-800">
                    Hội viên: {checkoutMember.customer.fullName} • {checkoutMember.customer.points}{' '}
                    điểm ({checkoutMember.customer.tier})
                  </div>
                )}

                <input
                  value={checkoutVoucher}
                  onChange={(e) => setCheckoutVoucher(e.target.value.toUpperCase())}
                  placeholder="Mã Voucher giảm giá (nếu có)"
                  className="h-9 w-full rounded-lg border border-[#E2D8CA] bg-white px-3 text-xs uppercase outline-none focus:border-[#DC531F]"
                />

                {(checkoutMember?.activeVouchers?.length || 0) > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {checkoutMember!.activeVouchers.map((v) => {
                      const eligible = remainingDue >= v.minOrderAmount;
                      const active = checkoutVoucher.trim().toUpperCase() === v.code;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={!eligible}
                          onClick={() => setCheckoutVoucher(active ? '' : v.code)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'border-[#DC531F] bg-[#DC531F] text-white'
                              : eligible
                              ? 'border-[#E2D8CA] bg-white text-[#1C1613] hover:border-[#DC531F]'
                              : 'cursor-not-allowed border-[#EFE8DF] bg-white/50 text-[#A09084]'
                          }`}
                        >
                          {v.code} (-{formatVnd(v.discountAmount)})
                        </button>
                      );
                    })}
                  </div>
                )}

                {previewDiscount > 0 && (
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                    <span>Giảm từ Voucher:</span>
                    <span className="tabular-nums">-{formatVnd(previewDiscount)}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyKey === 'pay-CASH'}
                    onClick={() => handlePayOrder(order.id, finalPayDue, 'CASH')}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Tiền mặt ({formatVnd(finalPayDue)})
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === 'pay-VIETQR'}
                    onClick={() => handlePayOrder(order.id, finalPayDue, 'VIETQR')}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#1C1613] text-xs font-semibold text-white transition hover:bg-black disabled:opacity-50"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    VietQR ({formatVnd(finalPayDue)})
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busyKey === `close-${selectedTable.id}`}
                onClick={() => handleCloseTable(selectedTable.id)}
                className="h-10 w-full rounded-xl border border-[#E2D8CA] bg-white text-xs font-semibold text-[#5C4F46] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
              >
                Đóng bàn trống
              </button>
            )}
          </>
        )}
      </div>
    );
  };

  // ====== RENDER TRANG CHỦ NHÂN VIÊN (F&B FLOOR BRIEFING) ======
  const renderHomeView = () => {
    const showRequests = queueFilter === 'ALL' || queueFilter === 'REQUESTS';
    const showReady = queueFilter === 'ALL' || queueFilter === 'READY';
    const showConfirm = queueFilter === 'ALL' || queueFilter === 'CONFIRM';
    const showPayment = queueFilter === 'ALL' || queueFilter === 'PAYMENT';

    const visibleQueueEmpty =
      (!showRequests || requests.length === 0) &&
      (!showReady || floorQueues.readyByTable.length === 0) &&
      (!showConfirm || floorQueues.confirmItems.length === 0) &&
      (!showPayment || floorQueues.waitingPayTables.length === 0);

    return (
      <div className="space-y-6">
        {/* HÀNG 1: THẺ CA TRỰC HÔM NAY + ĐỒNG HỒ + CHẤM CÔNG 1 CHẠM */}
        <section className="relative overflow-hidden rounded-2xl border border-[#2C473D] bg-gradient-to-br from-[#133026] via-[#1B4335] to-[#245946] p-5 text-white shadow-lg sm:p-6">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-sm">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isOnShift ? 'animate-pulse bg-emerald-400' : 'bg-amber-300'
                    }`}
                  />
                  {isOnShift
                    ? 'Đang trong ca phục vụ'
                    : activeShiftToday?.status === 'COMPLETED'
                    ? 'Đã hoàn thành ca hôm nay'
                    : activeShiftToday
                    ? 'Sắp vào ca hôm nay'
                    : 'Hôm nay không có ca trực'}
                </span>

                <span className="inline-flex items-center gap-1 rounded-md bg-black/25 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white/90">
                  <Clock className="h-3 w-3 text-emerald-300" />
                  {now.toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}{' '}
                  •{' '}
                  {now.toLocaleDateString('vi-VN', {
                    weekday: 'short',
                    day: '2-digit',
                    month: '2-digit',
                  })}
                </span>
              </div>

              <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                {vietnameseGreeting(now.getHours())}, {session.user.fullName}!
              </h2>

              <p className="max-w-xl text-xs leading-relaxed text-emerald-50/85 sm:text-sm">
                {floorQueues.totalUrgent > 0
                  ? `Hiện có ${floorQueues.totalUrgent} đầu việc tại sàn cần bạn xử lý — ưu tiên khách gọi và món bếp vừa ra.`
                  : 'Sàn đang vận hành êm ái. Kiểm tra lịch ca hôm nay hoặc mở Sơ đồ bàn để đón khách.'}
              </p>
            </div>

            {/* Hộp Ca làm việc hôm nay + Nút chấm công 1 chạm */}
            <div className="w-full shrink-0 rounded-xl border border-white/15 bg-black/25 p-4 backdrop-blur-md lg:w-[330px]">
              {activeShiftToday ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-200/80">
                        Ca làm việc hôm nay
                      </div>
                      <div className="mt-0.5 text-base font-bold text-white">
                        {activeShiftToday.shiftName}
                      </div>
                      <div className="mt-0.5 text-xs font-medium tabular-nums text-white/80">
                        {activeShiftToday.startTime} – {activeShiftToday.endTime}
                      </div>
                    </div>
                    <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10.5px] font-semibold text-white">
                      {activeShiftToday.status === 'CHECKED_IN'
                        ? 'Đang trực'
                        : activeShiftToday.status === 'COMPLETED'
                        ? 'Đã kết ca'
                        : 'Chờ vào ca'}
                    </span>
                  </div>

                  {activeShiftToday.note && (
                    <div className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11.5px] text-emerald-100">
                      Ghi chú quản lý: {activeShiftToday.note}
                    </div>
                  )}

                  {activeShiftToday.status === 'SCHEDULED' && (
                    <button
                      type="button"
                      disabled={busyKey === `shift-${activeShiftToday.id}`}
                      onClick={() => handleSelfShift(activeShiftToday.id, 'CHECKED_IN')}
                      className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-400 text-xs font-bold text-[#0F241C] transition hover:bg-emerald-300"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Bắt đầu vào ca ngay
                    </button>
                  )}

                  {activeShiftToday.status === 'CHECKED_IN' && (
                    <button
                      type="button"
                      disabled={busyKey === `shift-${activeShiftToday.id}`}
                      onClick={() => handleSelfShift(activeShiftToday.id, 'COMPLETED')}
                      className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-white/15 text-xs font-semibold text-white transition hover:bg-white/25"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                      Chấm công Kết ca
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-200/85">
                    Lịch trực hôm nay
                  </div>
                  <div className="text-sm font-bold text-white">
                    Bạn không có ca làm việc hôm nay
                  </div>
                  {nextUpcomingShift ? (
                    <div className="rounded-lg bg-white/10 px-3 py-2 text-xs text-emerald-100">
                      <span className="text-white/70">Ca gần nhất: </span>
                      <strong>{formatViDateFull(nextUpcomingShift.workDate)}</strong>
                      <div className="mt-0.5 tabular-nums text-amber-200">
                        {nextUpcomingShift.shiftName} ({nextUpcomingShift.startTime} –{' '}
                        {nextUpcomingShift.endTime})
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-white/75">
                      Quản lý chưa phân ca mới trong tuần tới.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4 chỉ số nhịp độ sàn thực tế */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-4 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveModule('floor')}
              className="rounded-xl bg-white/10 px-3.5 py-2.5 text-left transition hover:bg-white/15"
            >
              <div className="text-[11px] text-emerald-100/80">Bàn đang có khách</div>
              <div className="mt-0.5 font-display text-xl font-bold tabular-nums">
                {floorQueues.activeTables.length}/{operationalTables.length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setQueueFilter('READY')}
              className={`rounded-xl px-3.5 py-2.5 text-left transition ${
                floorQueues.totalReadyDishes > 0
                  ? 'bg-amber-400/25 ring-1 ring-amber-300/60 hover:bg-amber-400/35'
                  : 'bg-white/10 hover:bg-white/15'
              }`}
            >
              <div className="text-[11px] text-emerald-100/80">Món bếp ra (chờ bưng)</div>
              <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-amber-300">
                {floorQueues.totalReadyDishes} món
              </div>
            </button>
            <button
              type="button"
              onClick={() => setQueueFilter('REQUESTS')}
              className={`rounded-xl px-3.5 py-2.5 text-left transition ${
                requests.length + floorQueues.confirmItems.length > 0
                  ? 'bg-rose-500/25 ring-1 ring-rose-300/60 hover:bg-rose-500/35'
                  : 'bg-white/10 hover:bg-white/15'
              }`}
            >
              <div className="text-[11px] text-emerald-100/80">Khách gọi & Chờ duyệt</div>
              <div className="mt-0.5 font-display text-xl font-bold tabular-nums">
                {requests.length + floorQueues.confirmItems.length} mục
              </div>
            </button>
            <button
              type="button"
              onClick={() => setQueueFilter('PAYMENT')}
              className="rounded-xl bg-white/10 px-3.5 py-2.5 text-left transition hover:bg-white/15"
            >
              <div className="text-[11px] text-emerald-100/80">Bàn chờ thu tiền</div>
              <div className="mt-0.5 font-display text-xl font-bold tabular-nums">
                {floorQueues.waitingPayTables.length} bàn
              </div>
            </button>
          </div>
        </section>

        {/* HÀNG 2: BỐ CỤC 2 CỘT — TRÁI: HÀNG ĐỢI VIỆC CẦN LÀM NGAY | PHẢI: LỊCH TUẦN 7 NGÀY + BÀN ĐANG PHỤC VỤ */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* CỘT TRÁI (7/12): HÀNG ĐỢI VIỆC CẦN XỬ LÝ NGAY TẠI SÀN */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-[#EAE2D7] bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#1C1613]">
                    Việc cần làm ngay tại sàn
                  </h3>
                  <p className="text-xs text-[#7A6A5F]">
                    Tự động sắp theo thứ tự ưu tiên phục vụ — chạm 1 lần để hoàn tất.
                  </p>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-bold ${
                    floorQueues.totalUrgent > 0
                      ? 'bg-[#FCECE4] text-[#DC531F]'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {floorQueues.totalUrgent > 0
                    ? `${floorQueues.totalUrgent} việc đang chờ`
                    : 'Sàn đang gọn'}
                </span>
              </div>

              {/* Bộ lọc nhóm việc */}
              <div className="mt-3.5 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {(
                  [
                    { id: 'ALL', label: 'Tất cả', count: floorQueues.totalUrgent },
                    { id: 'REQUESTS', label: 'Khách gọi', count: requests.length },
                    { id: 'READY', label: 'Món bếp ra', count: floorQueues.readyByTable.length },
                    { id: 'CONFIRM', label: 'Duyệt món', count: floorQueues.confirmItems.length },
                    {
                      id: 'PAYMENT',
                      label: 'Thu tiền',
                      count: floorQueues.waitingPayTables.length,
                    },
                  ] as const
                ).map((f) => {
                  const active = queueFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQueueFilter(f.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-[#1C1613] bg-[#1C1613] text-white'
                          : 'border-[#E6DDD0] bg-[#FAF7F2] text-[#5C4F46] hover:border-[#1C1613]/40'
                      }`}
                    >
                      <span>{f.label}</span>
                      {f.count > 0 && (
                        <span
                          className={`rounded px-1.5 py-0.2 text-[10.5px] tabular-nums ${
                            active ? 'bg-white/20 text-white' : 'bg-white text-[#DC531F]'
                          }`}
                        >
                          {f.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Danh sách việc theo 4 tầng ưu tiên */}
              <div className="mt-4 space-y-2.5">
                {visibleQueueEmpty ? (
                  <div className="rounded-xl border border-dashed border-[#E2D8CA] bg-[#FAF7F2]/80 p-6 text-center">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                    <div className="mt-2.5 text-sm font-bold text-[#1C1613]">
                      Không có việc gấp nào đang chờ
                    </div>
                    <p className="mt-1 text-xs text-[#7A6A5F]">
                      Khi khách gọi từ mã QR, bếp làm xong món hoặc có bàn yêu cầu tính tiền, thông
                      tin sẽ hiện ngay tại đây.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveModule('floor')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1613] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        Mở Sơ đồ bàn
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveModule('menu')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2D8CA] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613]"
                      >
                        <UtensilsCrossed className="h-3.5 w-3.5 text-[#DC531F]" />
                        Xem món còn / hết
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* ƯU TIÊN 1: KHÁCH GỌI PHỤC VỤ TẠI BÀN */}
                    {showRequests &&
                      requests.map((r) => (
                        <div
                          key={`req-${r.id}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white">
                              <BellRing className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                  Khách gọi
                                </span>
                                <span className="text-sm font-bold text-[#1C1613]">
                                  {r.table?.name || 'Bàn'}
                                </span>
                                <span className="text-[11px] text-[#7A6A5F]">
                                  {formatElapsed(r.createdAt)}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs font-medium text-rose-900">
                                Yêu cầu: <strong>{r.type}</strong>
                                {r.note ? ` — ${r.note}` : ''}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyKey === `req-${r.id}`}
                            onClick={() => handleMarkRequestDone(r.id)}
                            className="h-9 shrink-0 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white transition hover:bg-rose-700"
                          >
                            Đã phục vụ
                          </button>
                        </div>
                      ))}

                    {/* ƯU TIÊN 2: MÓN BẾP VỪA XONG -> BƯNG RA BÀN */}
                    {showReady &&
                      floorQueues.readyByTable.map((group) => (
                        <div
                          key={`ready-${group.table.id}`}
                          className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white">
                                <ChefHat className="h-4 w-4" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                    Bưng món ngay
                                  </span>
                                  <span className="text-sm font-bold text-[#1C1613]">
                                    {group.table.name}
                                  </span>
                                  <span className="text-[11px] text-[#7A6A5F]">
                                    {group.table.zone}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-xs font-medium text-amber-950">
                                  {group.items.map((it) => `${it.qty}x ${it.name}`).join(' • ')}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={busyKey === `serve-${group.items[0]?.id}`}
                              onClick={() =>
                                handleServeItems(
                                  group.items.map((i) => i.id),
                                  group.table.name,
                                )
                              }
                              className="h-9 shrink-0 rounded-lg bg-amber-600 px-3.5 text-xs font-semibold text-white transition hover:bg-amber-700"
                            >
                              Đã bưng ({group.items.length})
                            </button>
                          </div>
                        </div>
                      ))}

                    {/* ƯU TIÊN 3: MÓN GIÁ CAO CHỜ XÁC NHẬN THẢ BẾP */}
                    {showConfirm &&
                      floorQueues.confirmItems.map((entry) => (
                        <div
                          key={`hv-${entry.item.id}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F2C7B0] bg-[#FFF6F1] p-3.5"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DC531F] text-white">
                              <ShieldCheck className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-[#DC531F] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                  Xác nhận món
                                </span>
                                <span className="text-sm font-bold text-[#1C1613]">
                                  {entry.table.name}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs font-medium text-[#5C4F46]">
                                <strong>
                                  {entry.item.qty}x {entry.item.itemNameSnapshot}
                                </strong>{' '}
                                • Đơn giá {formatVnd(entry.item.unitPriceSnapshot)}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyKey === `confirm-${entry.item.id}`}
                            onClick={() => handleConfirmHighValue(entry.item.id)}
                            className="h-9 shrink-0 rounded-lg bg-[#DC531F] px-3.5 text-xs font-semibold text-white transition hover:bg-[#B94114]"
                          >
                            Duyệt thả bếp
                          </button>
                        </div>
                      ))}

                    {/* ƯU TIÊN 4: BÀN ĐANG CHỜ THANH TOÁN */}
                    {showPayment &&
                      floorQueues.waitingPayTables.map((t) => (
                        <div
                          key={`pay-${t.id}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                              <Receipt className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                  Chờ thu tiền
                                </span>
                                <span className="text-sm font-bold text-[#1C1613]">{t.name}</span>
                                <span className="text-[11px] text-[#7A6A5F]">{t.zone}</span>
                              </div>
                              <div className="mt-0.5 text-xs font-medium text-emerald-950">
                                Cần thu:{' '}
                                <strong className="tabular-nums">
                                  {formatVnd(t.activeOrder?.remainingDue ?? t.activeOrder?.total ?? 0)}
                                </strong>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => jumpToTable(t.id)}
                            className="h-9 shrink-0 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                          >
                            Thu tiền ngay
                          </button>
                        </div>
                      ))}
                  </>
                )}
              </div>
            </div>

            {/* CÁC BÀN ĐANG PHỤC VỤ TRỰC TIẾP */}
            <div className="rounded-2xl border border-[#EAE2D7] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#1C1613]">
                    Bàn đang có khách ({floorQueues.activeTables.length})
                  </h3>
                  <p className="text-xs text-[#7A6A5F]">
                    Chạm vào bàn để order thêm món, xem tiến độ bếp hoặc thanh toán.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModule('floor')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#DC531F] hover:bg-[#FCECE4]"
                >
                  Sơ đồ đầy đủ <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {floorQueues.activeTables.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-[#E2D8CA] bg-[#FAF7F2]/60 py-6 text-center text-xs text-[#8A796E]">
                  Hiện chưa có bàn nào đang ngồi. Bấm <strong>Sơ đồ đầy đủ</strong> để mở bàn khi
                  khách đến.
                </div>
              ) : (
                <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                  {floorQueues.activeTables.map((t) => {
                    const ready = t.readyCount || 0;
                    const isPay = t.status === 'WAITING_PAYMENT';
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => jumpToTable(t.id)}
                        className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition hover:shadow-sm ${
                          isPay
                            ? 'border-[#EA8C61] bg-[#FFF5EE]'
                            : ready > 0
                            ? 'border-amber-300 bg-amber-50/50'
                            : 'border-[#EAE2D7] bg-[#FAF7F2]/60 hover:border-[#1C1613]/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#1C1613]">{t.name}</div>
                            <div className="text-[11px] text-[#7A6A5F]">
                              {t.zone} • {formatElapsed(t.openedAt)}
                            </div>
                          </div>
                          {ready > 0 ? (
                            <span className="rounded-md bg-amber-500 px-2 py-0.5 text-[10.5px] font-bold text-white">
                              Bưng {ready} món
                            </span>
                          ) : isPay ? (
                            <span className="rounded-md bg-[#DC531F] px-2 py-0.5 text-[10.5px] font-bold text-white">
                              Chờ thu tiền
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                              Đang ăn
                            </span>
                          )}
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-[#EAE2D7]/80 pt-2 text-xs">
                          <span className="text-[#7A6A5F]">
                            {t.unservedCount ? `${t.unservedCount} món bếp đang ra` : 'Đã đủ món'}
                          </span>
                          <span className="font-bold tabular-nums text-[#1C1613]">
                            {formatVnd(t.activeOrder?.remainingDue ?? t.activeOrder?.total ?? 0)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* CỘT PHẢI (5/12): LỊCH LÀM VIỆC TUẦN NÀY (T2 -> CN) + HƯỚNG DẪN CA */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-[#EAE2D7] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#1C1613]">
                    Lịch làm việc trong tuần
                  </h3>
                  <p className="text-xs text-[#7A6A5F]">
                    Bấm vào từng ngày để xem khung giờ ca & ghi chú từ Quản lý.
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Tuần trước"
                    onClick={() => setWeekOffset((w) => w - 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2D8CA] text-[#5C4F46] hover:border-[#1C1613]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWeekOffset(0);
                      setPickedYmd(todayStr);
                    }}
                    className="rounded-lg border border-[#E2D8CA] px-2 py-1 text-[11px] font-semibold text-[#5C4F46] hover:border-[#1C1613]"
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    aria-label="Tuần sau"
                    onClick={() => setWeekOffset((w) => w + 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2D8CA] text-[#5C4F46] hover:border-[#1C1613]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 7 ngày trong tuần */}
              <div className="mt-4 grid grid-cols-7 gap-1.5">
                {weekDays.map((d) => {
                  const hasWork = d.shifts.some((s) => s.status !== 'OFF');
                  const firstShift = d.shifts.find((s) => s.status !== 'OFF');
                  const selected = pickedYmd === d.ymd;
                  return (
                    <button
                      key={d.ymd}
                      type="button"
                      onClick={() => setPickedYmd(d.ymd)}
                      className={`flex flex-col items-center rounded-xl border px-1 py-2 text-center transition ${
                        selected
                          ? 'border-[#1C1613] bg-[#1C1613] text-white shadow-sm'
                          : d.isToday
                          ? 'border-[#DC531F] bg-[#FFF5EE] text-[#1C1613]'
                          : hasWork
                          ? 'border-emerald-200 bg-emerald-50/70 text-[#1C1613] hover:border-emerald-400'
                          : 'border-[#EFE8DF] bg-[#FAF7F2] text-[#8A796E] hover:border-[#D6C7B2]'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-semibold ${
                          selected ? 'text-white/75' : 'text-[#8A796E]'
                        }`}
                      >
                        {d.dayName}
                      </span>
                      <span className="mt-0.5 text-sm font-bold tabular-nums">{d.dayNum}</span>
                      <span
                        className={`mt-1 truncate text-[9.5px] font-semibold tabular-nums ${
                          selected
                            ? hasWork
                              ? 'text-amber-300'
                              : 'text-white/60'
                            : hasWork
                            ? 'text-emerald-700'
                            : 'text-[#B2A498]'
                        }`}
                      >
                        {firstShift ? firstShift.startTime : 'Nghỉ'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Chi tiết ngày đang chọn */}
              <div className="mt-4 rounded-xl border border-[#EFE8DF] bg-[#FAF7F2] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#1C1613]">{formatViDateFull(pickedYmd)}</span>
                  {pickedYmd === todayStr && (
                    <span className="rounded bg-[#FCECE4] px-2 py-0.5 text-[10px] font-bold text-[#DC531F]">
                      Hôm nay
                    </span>
                  )}
                </div>

                {pickedDayShifts.length === 0 ? (
                  <div className="mt-2 text-xs text-[#7A6A5F]">
                    Ngày này bạn không có ca trực được phân công.
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {pickedDayShifts.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-lg border border-[#E8DDD0] bg-white px-3 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1C1613]">{s.shiftName}</span>
                          <span className="font-semibold tabular-nums text-[#DC531F]">
                            {s.startTime} – {s.endTime}
                          </span>
                        </div>
                        {s.note && (
                          <div className="mt-1 text-[11.5px] text-[#6B5B51]">
                            Ghi chú: {s.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setActiveModule('schedule')}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#DC531F] hover:underline"
                >
                  Xem bảng lịch ca đầy đủ <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Lối tắt nhanh nghiệp vụ ca phục vụ */}
            <div className="rounded-2xl border border-[#EAE2D7] bg-white p-5 shadow-sm">
              <h3 className="font-display text-sm font-bold text-[#1C1613]">
                Thao tác phục vụ nhanh
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveModule('floor')}
                  className="flex items-center gap-2.5 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-3 text-left transition hover:border-[#DC531F] hover:bg-white"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FCECE4] text-[#DC531F]">
                    <LayoutGrid className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1C1613]">Sơ đồ Bàn</div>
                    <div className="truncate text-[11px] text-[#7A6A5F]">Mở bàn & Order</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveModule('menu')}
                  className="flex items-center gap-2.5 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-3 text-left transition hover:border-[#DC531F] hover:bg-white"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                    <UtensilsCrossed className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1C1613]">Thực đơn</div>
                    <div className="truncate text-[11px] text-[#7A6A5F]">
                      {menuItems.filter((m) => m.isAvailable).length}/{menuItems.length} món còn
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveModule('schedule')}
                  className="flex items-center gap-2.5 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-3 text-left transition hover:border-[#DC531F] hover:bg-white"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                    <CalendarClock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1C1613]">Lịch ca</div>
                    <div className="truncate text-[11px] text-[#7A6A5F]">Vào ca & Lịch tuần</div>
                  </div>
                </button>

                <Link
                  to="/profile"
                  className="flex items-center gap-2.5 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-3 text-left transition hover:border-[#DC531F] hover:bg-white"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-[#1C1613]">
                    <User className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1C1613]">Hồ sơ</div>
                    <div className="truncate text-[11px] text-[#7A6A5F]">Tài khoản & Mật khẩu</div>
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const pageTitle =
    activeModule === 'home'
      ? 'Trang chủ Phục vụ'
      : activeModule === 'floor'
      ? 'Sơ đồ Bàn phục vụ'
      : activeModule === 'menu'
      ? 'Tra cứu Thực đơn'
      : 'Lịch làm việc của tôi';

  return (
    <div className="flex min-h-screen bg-[#FAF7F2] text-[#1C1613]">
      {/* SIDEBAR TRÁI TRÊN DESKTOP (LG+) */}
      <div className="hidden lg:block">
        <SoftIconSidebar
          session={session}
          groups={sidebarGroups}
          activeId={activeModule}
          onSelect={(id) => setActiveModule(id as StaffModule)}
          onLogout={handleLogout}
        />
      </div>

      {/* KHU VỰC NỘI DUNG CHÍNH */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-8">
        {/* TOPBAR GỌN GÀNG CHO CẢ DESKTOP & MOBILE WEB */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[#EAE2D7] bg-[#FAF7F2]/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="font-display text-lg font-bold tracking-tight text-[#1C1613] lg:hidden">
              FoodBeer<span className="text-[#DC531F]">.</span>
            </span>
            <div className="hidden min-w-0 lg:block">
              <h1 className="truncate font-display text-lg font-bold text-[#1C1613]">
                {pageTitle}
              </h1>
            </div>
            <span
              className={`hidden items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold sm:inline-flex ${
                isOnShift
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-[#F3ECE1] text-[#6B5B51]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOnShift ? 'bg-emerald-500' : 'bg-[#A09084]'
                }`}
              />
              {isOnShift ? 'Đang trong ca' : 'Nhân viên phục vụ'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <NotificationBellButton
              count={unreadNotifCount}
              onClick={() => {
                setNotifOpen(true);
                if (serverNotifications.some((n) => !n.isRead)) {
                  apiFetch('/notifications/read-all', {
                    method: 'POST',
                    token: session.token,
                  })
                    .then(() => loadAll())
                    .catch(() => {});
                }
              }}
            />
            <button
              type="button"
              aria-label="Làm mới dữ liệu"
              onClick={loadAll}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#5E4E45] transition hover:border-[#1C1613] hover:text-[#1C1613]"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <Link
              to="/profile"
              title="Hồ sơ cá nhân"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1613] text-xs font-bold text-white transition hover:bg-[#DC531F] lg:hidden"
            >
              {getInitials(session.user.fullName)}
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Đăng xuất"
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-600 transition hover:bg-rose-600 hover:text-white sm:inline-flex lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 pt-5 sm:px-6">
          {notice && (
            <div
              className={`animate-panel-in flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
                notice.type === 'err'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-[#8A796E]">
              Đang tải dữ liệu ca làm việc...
            </div>
          ) : activeModule === 'home' ? (
            renderHomeView()
          ) : activeModule === 'floor' ? (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* CỘT TRÁI: SƠ ĐỒ BÀN PHỤC VỤ */}
              <div className="lg:col-span-7 xl:col-span-8">
                <VisualFloorPlan
                  tables={visibleTables}
                  selectedTableId={selectedTableId}
                  onSelect={(t) => {
                    setSelectedTableId(t.id);
                    setMobileTableSheetOpen(true);
                  }}
                  onOpenQr={() => {}}
                  showQrAction={false}
                  activeZoneFilter={zoneFilter}
                  onFocusZone={setZoneFilter}
                  topHeader={
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#F2EAE0] bg-[#FAF7F2]/80 px-4 py-3 sm:px-5">
                      <button
                        type="button"
                        onClick={() => setZoneFilter(null)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          !zoneFilter
                            ? 'bg-[#1C1613] text-white'
                            : 'bg-white text-[#5C4F46] hover:text-[#1C1613]'
                        }`}
                      >
                        Tất cả khu ({operationalTables.length})
                      </button>
                      {zones.map((z) => {
                        const active = zoneFilter === z;
                        const cnt = operationalTables.filter((t) => t.zone === z).length;
                        return (
                          <button
                            key={z}
                            type="button"
                            onClick={() => setZoneFilter(z)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              active
                                ? 'bg-[#1C1613] text-white'
                                : 'bg-white text-[#5C4F46] hover:text-[#1C1613]'
                            }`}
                          >
                            {z} ({cnt})
                          </button>
                        );
                      })}
                    </div>
                  }
                />
              </div>

              {/* CỘT PHẢI (DESKTOP): NGĂN KÉO PHỤC VỤ BÀN */}
              <div className="hidden lg:col-span-5 lg:block xl:col-span-4">
                <div className="sticky top-20 rounded-2xl border border-[#EAE2D7] bg-white p-5 shadow-sm">
                  {renderTableServicePanel()}
                </div>
              </div>
            </div>
          ) : activeModule === 'menu' ? (
            <MenuManagementModule
              token={session.token}
              role="STAFF"
              menuItems={menuItems}
              onRefresh={loadAll}
              onFlash={(msg) => flash(msg)}
            />
          ) : (
            <MyScheduleModule
              token={session.token}
              currentUserId={session.user.id}
              schedules={schedules}
              onRefresh={loadAll}
              onFlash={(msg) => flash(msg)}
            />
          )}
        </main>
      </div>

      {/* BOTTOM NAVIGATION BAR CỐ ĐỊNH TRÊN MOBILE & TABLET WEB (< LG) */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#E8DDD0] bg-white/95 backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-4 px-2 pt-1.5">
          {(
            [
              {
                id: 'home',
                label: 'Trang chủ',
                icon: Home,
                badge: floorQueues.totalUrgent,
              },
              {
                id: 'floor',
                label: 'Sơ đồ bàn',
                icon: LayoutGrid,
                badge: floorQueues.activeTables.length,
              },
              { id: 'menu', label: 'Thực đơn', icon: UtensilsCrossed, badge: 0 },
              {
                id: 'schedule',
                label: 'Lịch ca',
                icon: CalendarClock,
                badge: todayShifts.filter((s) => s.status === 'SCHEDULED').length,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 transition ${
                  active ? 'text-[#DC531F]' : 'text-[#7A6A5F]'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badge > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC531F] px-1 text-[9.5px] font-bold text-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="mt-1 text-[11px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* BOTTOM SHEET CHI TIẾT BÀN TRÊN MOBILE WEB (< LG) */}
      {mobileTableSheetOpen && activeModule === 'floor' && selectedTable && (
        <div
          onClick={() => setMobileTableSheetOpen(false)}
          className="fixed inset-0 z-50 flex items-end bg-black/45 backdrop-blur-[2px] lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-panel-in pb-safe max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#F2EAE0] pb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8A796E]">
                Phục vụ bàn
              </span>
              <button
                type="button"
                onClick={() => setMobileTableSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF7F2] text-[#1C1613]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderTableServicePanel()}
          </div>
        </div>
      )}

      {/* MODAL ORDER HỘ KHÁCH */}
      {orderModalOpen && selectedTable && (
        <StaffOrderModal
          token={session.token}
          table={{
            id: selectedTable.id,
            name: selectedTable.name,
            zone: selectedTable.zone,
          }}
          menuItems={menuItems}
          onClose={() => setOrderModalOpen(false)}
          onOrdered={(msg) => {
            setOrderModalOpen(false);
            flash(msg);
            loadAll();
          }}
        />
      )}

      {/* MODAL CHUYỂN BÀN */}
      {moveModalOpen && selectedTable && (
        <div
          onClick={() => setMoveModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-panel-in w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#F2EAE0] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#1C1613]">
                  Chuyển bàn cho {selectedTable.name}
                </h3>
                <p className="text-xs text-[#7A6A5F]">Chọn một bàn đang trống để chuyển khách sang.</p>
              </div>
              <button
                type="button"
                onClick={() => setMoveModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF7F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {operationalTables
                .filter((t) => t.status === 'EMPTY' && t.id !== selectedTable.id)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={busyKey === `move-${t.id}`}
                    onClick={() => handleMoveTable(selectedTable.id, t.id)}
                    className="flex w-full items-center justify-between rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] px-3.5 py-2.5 text-left text-xs transition hover:border-[#DC531F] hover:bg-white"
                  >
                    <div>
                      <div className="font-bold text-[#1C1613]">{t.name}</div>
                      <div className="text-[11px] text-[#7A6A5F]">
                        {t.zone} • {t.capacity} chỗ
                      </div>
                    </div>
                    <span className="font-semibold text-[#DC531F]">Chuyển sang →</span>
                  </button>
                ))}
              {operationalTables.filter((t) => t.status === 'EMPTY' && t.id !== selectedTable.id)
                .length === 0 && (
                <div className="py-6 text-center text-xs text-[#8A796E]">
                  Hiện không còn bàn trống nào để chuyển.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NGĂN KÉO THÔNG BÁO REALTIME */}
      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        roleLabel="PHỤC VỤ"
        items={notifications}
      />
    </div>
  );
}
