import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  History,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  PackageX,
  Printer,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  Wine,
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
import SoftIconSidebar, { SidebarNavGroup } from '@/components/SoftIconSidebar';
import MyScheduleModule, { StaffScheduleItem } from '@/components/MyScheduleModule';
import NotificationsDrawer, {
  NotificationBellButton,
  WebNotificationItem,
} from '@/components/NotificationsDrawer';

interface KdsItem {
  id: string;
  itemNameSnapshot: string;
  stationSnapshot: 'KITCHEN' | 'BAR';
  qty: number;
  note: string | null;
  priorityFlag: boolean;
  status: 'SENT_TO_KITCHEN' | 'PREPARING' | 'READY' | 'SERVED' | 'VOIDED';
  createdAt: string;
  updatedAt?: string;
  batch: {
    id?: string;
    batchNo: number;
    source: string;
    createdAt?: string;
    order: {
      id?: string;
      orderNumber: string;
      session: {
        table: { id?: string; name: string; zone: string };
      };
    };
  };
}

interface PrintJob {
  id: string;
  type: 'KITCHEN_TICKET' | 'BAR_TICKET' | 'PRE_BILL' | 'RECEIPT';
  station: string;
  title: string;
  payloadJson: any;
  status: string;
  createdAt: string;
}

interface MenuItemRow {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  station: 'KITCHEN' | 'BAR';
  isAvailable: boolean;
  imageUrl?: string;
}

type KdsModule = 'queue' | 'history' | 'stock' | 'printer' | 'schedule';
const KDS_MODULES: readonly KdsModule[] = ['queue', 'history', 'stock', 'printer', 'schedule'];

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function minutesSince(iso: string, nowMs: number): number {
  const diff = nowMs - new Date(iso).getTime();
  return Math.max(0, Math.floor(diff / 60000));
}

export default function KdsPrinterPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [session, setSession] = useState<StoredSession | null>(() => getStoredSession());

  const rawTab = searchParams.get('tab') as KdsModule | null;
  const activeModule: KdsModule =
    rawTab && KDS_MODULES.includes(rawTab) ? rawTab : 'queue';
  const setActiveModule = useCallback(
    (next: KdsModule) => {
      if (next === activeModule) return;
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'queue') params.delete('tab');
        else params.set('tab', next);
        return params;
      });
    },
    [activeModule, setSearchParams],
  );

  const rawStation = searchParams.get('station');
  const stationFilter: 'ALL' | 'KITCHEN' | 'BAR' =
    rawStation === 'KITCHEN' || rawStation === 'BAR' ? rawStation : 'ALL';
  const setStationFilter = useCallback(
    (next: 'ALL' | 'KITCHEN' | 'BAR') => {
      if (next === stationFilter) return;
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === 'ALL') params.delete('station');
          else params.set('station', next);
          return params;
        },
        { replace: true },
      );
    },
    [stationFilter, setSearchParams],
  );

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SENT_TO_KITCHEN' | 'PREPARING' | 'READY'>('ALL');
  const [queueViewMode, setQueueViewMode] = useState<'tickets' | 'summary'>('tickets');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [items, setItems] = useState<KdsItem[]>([]);
  const [historyItems, setHistoryItems] = useState<KdsItem[]>([]);
  const [historyDate, setHistoryDate] = useState<string>(() => todayYmd());
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | 'SERVED' | 'VOIDED'>('ALL');
  const [historySearch, setHistorySearch] = useState('');

  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([]);
  const [stockSearch, setStockSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'AVAILABLE' | 'OUT'>('ALL');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [printTypeFilter, setPrintTypeFilter] = useState<'ALL' | 'KITCHEN_TICKET' | 'BAR_TICKET' | 'BILL'>('ALL');
  const [selectedJob, setSelectedJob] = useState<PrintJob | null>(null);

  const [schedules, setSchedules] = useState<StaffScheduleItem[]>([]);
  const [soundOn, setSoundOn] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [serverNotifications, setServerNotifications] = useState<any[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const flash = useCallback((msg: string) => {
    setNotice(msg);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
  }, []);

  const logout = () => {
    clearStoredSession();
    setSession(null);
    navigate('/login');
  };

  const playTing = useCallback(() => {
    if (!soundOn || typeof window === 'undefined') return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // ignore audio context block
    }
  }, [soundOn]);

  const loadAll = useCallback(async () => {
    if (!session) return;
    try {
      const qStation = stationFilter === 'ALL' ? '' : `?station=${stationFilter}`;
      const histParams = new URLSearchParams();
      if (historyDate) histParams.set('date', historyDate);
      if (stationFilter !== 'ALL') histParams.set('station', stationFilter);

      const [kdsData, histData, jobsData, menuData, schedData, notifRes] = await Promise.all([
        apiFetch<KdsItem[]>(`/orders/kds${qStation}`),
        apiFetch<KdsItem[]>(`/orders/kds/history?${histParams.toString()}`).catch(() => []),
        apiFetch<PrintJob[]>('/print/jobs?limit=40'),
        apiFetch<MenuItemRow[]>('/menu/internal', { token: session.token }).catch(() => []),
        apiFetch<StaffScheduleItem[]>('/admin/schedules', { token: session.token }).catch(() => []),
        apiFetch<{ unreadCount: number; items: any[] }>('/notifications/me', {
          token: session.token,
        }).catch(() => ({ unreadCount: 0, items: [] })),
      ]);

      setItems(kdsData);
      setHistoryItems(histData);
      setPrintJobs(jobsData);
      setMenuItems(menuData);
      setSchedules(schedData);
      setServerNotifications(notifRes.items || []);
      setSelectedJob((prev) =>
        prev ? jobsData.find((j) => j.id === prev.id) || jobsData[0] || null : jobsData[0] || null,
      );
    } catch {
      // ignore transient errors
    }
  }, [session, stationFilter, historyDate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!session) return;
    const socket = createRealtimeSocket();
    const refresh = () => {
      void loadAll();
    };
    socket.on('kds:updated', () => {
      playTing();
      refresh();
    });
    socket.on('print:new', () => {
      playTing();
      refresh();
    });
    socket.on('menu:updated', refresh);
    socket.on('schedules:updated', refresh);
    socket.on('notification:new', (payload: any) => {
      if (payload?.userId === session.user.id) {
        playTing();
        refresh();
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [session, loadAll, playTing]);

  // ===== ACTIONS =====
  const advanceItem = async (id: string, nextStatus: 'PREPARING' | 'READY' | 'SERVED') => {
    setBusyKey(id);
    try {
      await apiFetch(`/orders/items/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll();
    } catch (e: any) {
      flash(`Lỗi cập nhật món: ${e.message}`);
    } finally {
      setBusyKey(null);
    }
  };

  const bulkAdvance = async (
    ticketKey: string,
    itemIds: string[],
    nextStatus: 'PREPARING' | 'READY' | 'SERVED',
  ) => {
    if (itemIds.length === 0) return;
    setBusyKey(ticketKey);
    try {
      await apiFetch('/orders/kds/bulk-status', {
        method: 'PATCH',
        body: JSON.stringify({ itemIds, status: nextStatus }),
      });
      flash(
        nextStatus === 'PREPARING'
          ? `Đã bắt đầu làm ${itemIds.length} món!`
          : nextStatus === 'READY'
          ? `Đã báo xong ${itemIds.length} món — gọi phục vụ ra bàn!`
          : `Đã đánh dấu ra bàn ${itemIds.length} món!`,
      );
      await loadAll();
    } catch (e: any) {
      flash(`Lỗi cập nhật phiếu: ${e.message}`);
    } finally {
      setBusyKey(null);
    }
  };

  const toggleMenuAvailability = async (m: MenuItemRow) => {
    if (!session) return;
    setTogglingId(m.id);
    try {
      await apiFetch(`/menu/${m.id}`, {
        method: 'PATCH',
        token: session.token,
        body: JSON.stringify({ isAvailable: !m.isAvailable }),
      });
      flash(
        m.isAvailable
          ? `Đã báo HẾT MÓN "${m.name}" — thực đơn QR đã cập nhật!`
          : `Đã mở bán lại "${m.name}"!`,
      );
      await loadAll();
    } catch (e: any) {
      flash(`Lỗi cập nhật món: ${e.message}`);
    } finally {
      setTogglingId(null);
    }
  };

  const triggerTestPrint = async () => {
    try {
      await apiFetch('/print/test', { method: 'POST' });
      flash('Đã gửi phiếu kiểm tra sang Máy in 80mm!');
      await loadAll();
    } catch (e: any) {
      flash(`Lỗi in thử: ${e.message}`);
    }
  };

  // ===== DERIVED DATA =====
  const filteredQueueItems = useMemo(() => {
    return items.filter((it) => {
      if (statusFilter !== 'ALL' && it.status !== statusFilter) return false;
      return true;
    });
  }, [items, statusFilter]);

  // Gom nhóm theo từng Phiếu Bàn + Đợt gọi món (cực kỳ trực quan khi có nhiều bàn & nhiều đợt)
  const groupedTickets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        tableName: string;
        zone: string;
        orderNumber: string;
        batchNo: number;
        source: string;
        oldestCreatedAt: string;
        hasPriority: boolean;
        items: KdsItem[];
      }
    >();

    for (const it of filteredQueueItems) {
      const orderNum = it.batch.order.orderNumber;
      const batchNo = it.batch.batchNo;
      const key = `${orderNum}__batch_${batchNo}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(it);
        if (it.priorityFlag) existing.hasPriority = true;
        if (new Date(it.createdAt).getTime() < new Date(existing.oldestCreatedAt).getTime()) {
          existing.oldestCreatedAt = it.createdAt;
        }
      } else {
        map.set(key, {
          key,
          tableName: it.batch.order.session.table.name,
          zone: it.batch.order.session.table.zone,
          orderNumber: orderNum,
          batchNo,
          source: it.batch.source,
          oldestCreatedAt: it.createdAt,
          hasPriority: it.priorityFlag,
          items: [it],
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.hasPriority !== b.hasPriority) return a.hasPriority ? -1 : 1;
      return new Date(a.oldestCreatedAt).getTime() - new Date(b.oldestCreatedAt).getTime();
    });
  }, [filteredQueueItems]);

  // Tổng hợp theo món (All-Day Prep Board): xem tổng số lượng mỗi món cần chế biến trên tất cả các bàn
  const dishSummaryList = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        station: 'KITCHEN' | 'BAR';
        queuedQty: number;
        preparingQty: number;
        readyQty: number;
        totalQty: number;
        entries: Array<{ itemId: string; tableName: string; batchNo: number; qty: number; note: string | null; status: string }>;
      }
    >();

    for (const it of filteredQueueItems) {
      const key = `${it.itemNameSnapshot}__${it.stationSnapshot}`;
      const row = map.get(key) || {
        name: it.itemNameSnapshot,
        station: it.stationSnapshot,
        queuedQty: 0,
        preparingQty: 0,
        readyQty: 0,
        totalQty: 0,
        entries: [],
      };
      row.totalQty += it.qty;
      if (it.status === 'SENT_TO_KITCHEN') row.queuedQty += it.qty;
      else if (it.status === 'PREPARING') row.preparingQty += it.qty;
      else if (it.status === 'READY') row.readyQty += it.qty;
      row.entries.push({
        itemId: it.id,
        tableName: it.batch.order.session.table.name,
        batchNo: it.batch.batchNo,
        qty: it.qty,
        note: it.note,
        status: it.status,
      });
      map.set(key, row);
    }

    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [filteredQueueItems]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return historyItems.filter((it) => {
      if (historyStatusFilter !== 'ALL' && it.status !== historyStatusFilter) return false;
      if (!q) return true;
      return (
        it.itemNameSnapshot.toLowerCase().includes(q) ||
        it.batch.order.session.table.name.toLowerCase().includes(q) ||
        it.batch.order.orderNumber.toLowerCase().includes(q)
      );
    });
  }, [historyItems, historyStatusFilter, historySearch]);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (stationFilter !== 'ALL' && m.station !== stationFilter) return false;
      if (stockFilter === 'AVAILABLE' && !m.isAvailable) return false;
      if (stockFilter === 'OUT' && m.isAvailable) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [menuItems, stationFilter, stockFilter, stockSearch]);

  const filteredPrintJobs = useMemo(() => {
    return printJobs.filter((j) => {
      if (printTypeFilter === 'ALL') return true;
      if (printTypeFilter === 'BILL') return j.type === 'PRE_BILL' || j.type === 'RECEIPT';
      return j.type === printTypeFilter;
    });
  }, [printJobs, printTypeFilter]);

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const queuedCount = items.filter((i) => i.status === 'SENT_TO_KITCHEN').length;
  const prepCount = items.filter((i) => i.status === 'PREPARING').length;
  const readyCount = items.filter((i) => i.status === 'READY').length;
  const outOfStockCount = menuItems.filter((m) => !m.isAvailable).length;
  const todayShiftCount = schedules.filter(
    (s) => s.userId === session.user.id && s.workDate === todayYmd() && s.status !== 'OFF',
  ).length;

  const navItems: Array<{ id: KdsModule; label: string; shortLabel: string; icon: any; badge?: number }> = [
    { id: 'queue', label: 'Màn hình Bếp / Bar', shortLabel: 'Bếp/Bar', icon: ChefHat, badge: queuedCount + prepCount },
    { id: 'history', label: 'Lịch sử món đã làm', shortLabel: 'Lịch sử', icon: History },
    { id: 'stock', label: 'Báo Hết món nhanh', shortLabel: 'Hết món', icon: PackageX, badge: outOfStockCount },
    { id: 'printer', label: 'Máy in nhiệt 80mm', shortLabel: 'In 80mm', icon: Printer },
    { id: 'schedule', label: 'Lịch ca làm của tôi', shortLabel: 'Lịch ca', icon: CalendarClock, badge: todayShiftCount },
  ];

  const sidebarGroups: SidebarNavGroup[] = [
    {
      id: 'kds-queue',
      label: 'Chế biến Realtime',
      icon: ChefHat,
      directItemId: 'queue',
      badge: queuedCount + prepCount,
    },
    {
      id: 'kds-ops',
      label: 'Quản lý Bếp & Bar',
      icon: Layers,
      items: [
        { id: 'history', label: 'Lịch sử món đã làm', icon: History },
        { id: 'stock', label: 'Báo Hết món nhanh', icon: PackageX, badge: outOfStockCount },
        { id: 'printer', label: 'Máy in nhiệt 80mm', icon: Printer },
      ],
    },
    {
      id: 'kds-schedule',
      label: 'Lịch ca của tôi',
      icon: CalendarClock,
      directItemId: 'schedule',
      badge: todayShiftCount,
    },
  ];

  const canGoManager =
    session.user.role === 'ADMIN' ||
    session.user.role === 'MANAGER' ||
    session.user.role === 'STAFF';

  const kdsNotifications: WebNotificationItem[] = [
    ...serverNotifications.map((n: any) => ({
      id: `srv-${n.id}`,
      title: n.title,
      message: n.body,
      category: (n.type === 'SCHEDULE_ASSIGNED' ? 'schedule' : 'system') as
        | 'schedule'
        | 'system',
      timeLabel: new Date(n.createdAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      actionLabel: n.type === 'SCHEDULE_ASSIGNED' ? 'Xem lịch ca' : undefined,
      onAction: () => {
        if (n.type === 'SCHEDULE_ASSIGNED') setActiveModule('schedule');
        if (!n.isRead) {
          void apiFetch(`/notifications/${n.id}/read`, {
            method: 'PATCH',
            token: session.token,
          }).then(() => loadAll());
        }
      },
    })),
    ...groupedTickets.slice(0, 8).map((tk) => ({
      id: `tk-${tk.key}`,
      title: `${tk.tableName} • Đợt #${tk.batchNo} (${tk.items.length} món)`,
      message: tk.items.map((i) => `${i.qty}x ${i.itemNameSnapshot}`).join(', '),
      category: 'urgent' as const,
      timeLabel: new Date(tk.oldestCreatedAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      actionLabel: 'Mở phiếu',
      onAction: () => setActiveModule('queue'),
    })),
  ];

  return (
    <div className="flex min-h-screen bg-[#FAF7F2] text-[#231914]">
      {/* SIDEBAR ĐỒNG BỘ VỚI MANAGER & ADMIN */}
      <div className="no-print">
        <SoftIconSidebar
          variant="light"
          session={session}
          groups={sidebarGroups}
          activeId={activeModule}
          onSelect={(id) => setActiveModule(id as KdsModule)}
          extraLinks={[
            ...(canGoManager
              ? [{ label: 'Về Sơ đồ bàn / Quản lý', icon: LayoutDashboard, to: '/manager' }]
              : []),
          ]}
          onLogout={logout}
        />
      </div>

      {/* MAIN WORKSPACE */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* TOP HEADER */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#EFE6DA] bg-[#FAF7F2]/95 px-4 py-3 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Mở menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#231914] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-extrabold text-[#231914] sm:text-xl">
                {navItems.find((n) => n.id === activeModule)?.label}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Bộ lọc trạm dùng chung cho Bếp/Bar */}
            {(activeModule === 'queue' || activeModule === 'history' || activeModule === 'stock') && (
              <div className="hidden items-center gap-1 rounded-full border border-[#E8DDD0] bg-white p-0.5 text-xs font-bold sm:flex">
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['KITCHEN', 'Bếp nóng'],
                    ['BAR', 'Quầy Bar'],
                  ] as const
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStationFilter(st)}
                    className={`rounded-full px-3 py-1 transition ${
                      stationFilter === st
                        ? 'bg-[#231914] text-white'
                        : 'text-[#6B5B51] hover:text-[#231914]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              title={soundOn ? 'Đang bật âm báo món mới' : 'Đang tắt âm báo'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition ${
                soundOn
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-[#E8DDD0] bg-white text-[#8A796E]'
              }`}
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{soundOn ? 'Âm báo' : 'Tắt âm'}</span>
            </button>

            <NotificationBellButton
              count={
                serverNotifications.filter((n) => !n.isRead).length + queuedCount
              }
              onClick={() => setNotifOpen(true)}
            />

            <button
              type="button"
              onClick={() => void loadAll()}
              aria-label="Làm mới dữ liệu"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#5E4E45] transition hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 pb-24 lg:px-6 lg:pb-8">
          {notice && (
            <div className="no-print mb-4 flex items-center justify-between rounded-2xl border border-[#DC531F]/30 bg-[#FCECE4] px-4 py-2.5 text-xs font-bold text-[#9A3412]">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* ================= MODULE 1: MÀN HÌNH CHẾ BIẾN REALTIME (KDS BOARD) ================= */}
          {activeModule === 'queue' && (
            <div className="space-y-5">
              {/* 4 KPI Tổng quan */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Phiếu bàn đang xử lý</div>
                  <div className="mt-1.5 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
                    {groupedTickets.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Món chờ chế biến</div>
                  <div className="mt-1.5 text-right font-display text-3xl font-extrabold tabular-nums text-[#DC531F]">
                    {queuedCount}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Đang trên bếp / bar</div>
                  <div className="mt-1.5 text-right font-display text-3xl font-extrabold tabular-nums text-amber-600">
                    {prepCount}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Sẵn sàng ra bàn</div>
                  <div className="mt-1.5 text-right font-display text-3xl font-extrabold tabular-nums text-emerald-600">
                    {readyCount}
                  </div>
                </div>
              </div>

              {/* Thanh lọc trạng thái + chuyển kiểu xem Theo Bàn/Đợt hoặc Tổng hợp món */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['ALL', `Tất cả (${items.length})`],
                      ['SENT_TO_KITCHEN', `Chờ làm (${queuedCount})`],
                      ['PREPARING', `Đang làm (${prepCount})`],
                      ['READY', `Sẵn sàng (${readyCount})`],
                    ] as const
                  ).map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        statusFilter === st
                          ? 'bg-[#231914] text-white'
                          : 'bg-[#FAF7F2] text-[#6B5B51] hover:bg-[#EFE6DA]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Bộ lọc trạm cho mobile */}
                <div className="flex items-center gap-1.5 sm:hidden">
                  {(['ALL', 'KITCHEN', 'BAR'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStationFilter(st)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        stationFilter === st
                          ? 'bg-[#DC531F] text-white'
                          : 'bg-[#FAF7F2] text-[#6B5B51]'
                      }`}
                    >
                      {st === 'ALL' ? 'Cả 2 trạm' : st === 'KITCHEN' ? 'Bếp' : 'Bar'}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-xl border border-[#E8DDD0] bg-[#FAF7F2] p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setQueueViewMode('tickets')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                      queueViewMode === 'tickets'
                        ? 'bg-white text-[#231914] shadow-sm'
                        : 'text-[#746358]'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" /> Theo Bàn / Đợt
                  </button>
                  <button
                    type="button"
                    onClick={() => setQueueViewMode('summary')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                      queueViewMode === 'summary'
                        ? 'bg-white text-[#231914] shadow-sm'
                        : 'text-[#746358]'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" /> Gom theo món ({dishSummaryList.length})
                  </button>
                </div>
              </div>

              {/* CHẾ ĐỘ 1: GOM PHIẾU THEO TỪNG BÀN & ĐỢT GỌI MÓN */}
              {queueViewMode === 'tickets' ? (
                groupedTickets.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-16 text-center">
                    <ChefHat className="mx-auto mb-2.5 h-10 w-10 text-[#CBBCA9]" />
                    <div className="font-display text-base font-extrabold text-[#231914]">
                      Hàng đợi chế biến đang trống
                    </div>
                    <p className="mt-1 text-xs text-[#8A796E]">
                      Món mới từ QR bàn hoặc nhân viên order sẽ tự động đổ về đây kèm âm báo.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {groupedTickets.map((ticket) => {
                      const mins = minutesSince(ticket.oldestCreatedAt, nowMs);
                      const isLate = mins >= 15;
                      const isWarn = mins >= 8 && mins < 15;
                      const queuedIds = ticket.items
                        .filter((i) => i.status === 'SENT_TO_KITCHEN')
                        .map((i) => i.id);
                      const prepIds = ticket.items
                        .filter((i) => i.status === 'PREPARING')
                        .map((i) => i.id);
                      const readyIds = ticket.items
                        .filter((i) => i.status === 'READY')
                        .map((i) => i.id);
                      const isTicketBusy = busyKey === ticket.key;

                      return (
                        <div
                          key={ticket.key}
                          className={`flex flex-col justify-between overflow-hidden rounded-3xl border bg-white shadow-sm transition ${
                            ticket.hasPriority
                              ? 'border-rose-400 ring-2 ring-rose-500/15'
                              : isLate
                              ? 'border-amber-400'
                              : 'border-[#E8DDD0]'
                          }`}
                        >
                          {/* Header phiếu bàn */}
                          <div>
                            <div
                              className={`flex items-start justify-between gap-2 border-b px-4 py-3.5 ${
                                ticket.hasPriority
                                  ? 'border-rose-200 bg-rose-50/70'
                                  : ticket.batchNo > 1
                                  ? 'border-[#F2CEB8] bg-[#FFF8F3]'
                                  : 'border-[#F0E6DA] bg-[#FAF7F2]/80'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded-lg bg-[#231914] px-2.5 py-0.5 font-display text-sm font-extrabold text-white">
                                    {ticket.tableName}
                                  </span>
                                  <span
                                    className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold ${
                                      ticket.batchNo > 1
                                        ? 'bg-[#DC531F] text-white'
                                        : 'bg-white text-[#5E4E45] ring-1 ring-[#E6DACD]'
                                    }`}
                                  >
                                    {ticket.batchNo > 1
                                      ? `+ Đợt #${ticket.batchNo} (Gọi thêm)`
                                      : 'Đợt #1'}
                                  </span>
                                  {ticket.hasPriority && (
                                    <span className="rounded-lg bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                                      ƯU TIÊN
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1.5 flex items-center gap-2 text-[11px] font-medium text-[#746358]">
                                  <span>{ticket.zone}</span>
                                  <span>•</span>
                                  <span className="font-mono">{ticket.orderNumber}</span>
                                  <span>•</span>
                                  <span>
                                    {ticket.source === 'CUSTOMER_QR' ? 'QR Khách' : 'NV gọi'}
                                  </span>
                                </div>
                              </div>

                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold tabular-nums ${
                                  isLate
                                    ? 'bg-rose-100 text-rose-700'
                                    : isWarn
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                <Clock className="h-3 w-3" />
                                {mins < 1 ? 'Vừa vào' : `${mins} phút`}
                              </span>
                            </div>

                            {/* Danh sách món trong phiếu bàn */}
                            <div className="divide-y divide-[#F3ECE1] px-4">
                              {ticket.items.map((it) => {
                                const isBar = it.stationSnapshot === 'BAR';
                                const isItemBusy = busyKey === it.id;
                                return (
                                  <div
                                    key={it.id}
                                    className="flex items-start justify-between gap-2.5 py-3"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-start gap-2">
                                        <span className="mt-0.5 flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-lg bg-[#FCECE4] px-1.5 text-xs font-black tabular-nums text-[#DC531F]">
                                          {it.qty}x
                                        </span>
                                        <div className="min-w-0">
                                          <div className="text-sm font-extrabold leading-snug text-[#231914]">
                                            {it.itemNameSnapshot}
                                          </div>
                                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                isBar
                                                  ? 'bg-sky-50 text-sky-700'
                                                  : 'bg-orange-50 text-[#DC531F]'
                                              }`}
                                            >
                                              {isBar ? (
                                                <Wine className="h-2.5 w-2.5" />
                                              ) : (
                                                <Flame className="h-2.5 w-2.5" />
                                              )}
                                              {isBar ? 'Quầy Bar' : 'Bếp nóng'}
                                            </span>
                                            <span
                                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                it.status === 'READY'
                                                  ? 'bg-emerald-100 text-emerald-800'
                                                  : it.status === 'PREPARING'
                                                  ? 'bg-amber-100 text-amber-800'
                                                  : 'bg-[#FAF7F2] text-[#746358]'
                                              }`}
                                            >
                                              {it.status === 'READY'
                                                ? 'Sẵn sàng'
                                                : it.status === 'PREPARING'
                                                ? 'Đang làm'
                                                : 'Chờ làm'}
                                            </span>
                                          </div>
                                          {it.note && (
                                            <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                                              Ghi chú: {it.note}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Nút chuyển trạng thái từng món */}
                                    <div className="shrink-0">
                                      {it.status === 'SENT_TO_KITCHEN' && (
                                        <button
                                          type="button"
                                          disabled={isItemBusy}
                                          onClick={() => void advanceItem(it.id, 'PREPARING')}
                                          className="h-8 rounded-xl bg-[#231914] px-3 text-[11px] font-bold text-white transition hover:bg-black disabled:opacity-50"
                                        >
                                          Làm
                                        </button>
                                      )}
                                      {it.status === 'PREPARING' && (
                                        <button
                                          type="button"
                                          disabled={isItemBusy}
                                          onClick={() => void advanceItem(it.id, 'READY')}
                                          className="h-8 rounded-xl bg-[#DC531F] px-3 text-[11px] font-bold text-white transition hover:bg-[#B94114] disabled:opacity-50"
                                        >
                                          Xong
                                        </button>
                                      )}
                                      {it.status === 'READY' && (
                                        <button
                                          type="button"
                                          disabled={isItemBusy}
                                          onClick={() => void advanceItem(it.id, 'SERVED')}
                                          className="h-8 rounded-xl bg-emerald-600 px-3 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                        >
                                          Ra bàn
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Nút thao tác nhanh cho CẢ PHIẾU BÀN */}
                          <div className="border-t border-[#F0E6DA] bg-[#FAF7F2]/60 p-3">
                            {queuedIds.length > 0 ? (
                              <button
                                type="button"
                                disabled={isTicketBusy}
                                onClick={() =>
                                  void bulkAdvance(ticket.key, queuedIds, 'PREPARING')
                                }
                                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#231914] text-xs font-extrabold text-white transition hover:bg-black disabled:opacity-50"
                              >
                                Bắt đầu làm cả phiếu ({queuedIds.length} món) →
                              </button>
                            ) : prepIds.length > 0 ? (
                              <button
                                type="button"
                                disabled={isTicketBusy}
                                onClick={() => void bulkAdvance(ticket.key, prepIds, 'READY')}
                                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] text-xs font-extrabold text-white transition hover:bg-[#B94114] disabled:opacity-50"
                              >
                                Báo xong cả phiếu ({prepIds.length} món) ✓
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isTicketBusy}
                                onClick={() => void bulkAdvance(ticket.key, readyIds, 'SERVED')}
                                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-4 w-4" /> Xác nhận đã ra bàn hết (
                                {readyIds.length})
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : /* CHẾ ĐỘ 2: TỔNG HỢP THEO MÓN (ALL-DAY PREP BOARD) */
              dishSummaryList.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-14 text-center text-sm text-[#8A796E]">
                  Không có món nào đang chờ chế biến.
                </div>
              ) : (
                <div className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-sm">
                  <div className="hidden grid-cols-[minmax(0,2fr)_110px_110px_minmax(0,2fr)] items-center gap-4 border-b border-[#EFE6DA] bg-[#FAF7F2] px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-[#8A796E] sm:grid">
                    <span>Tên món cần làm</span>
                    <span>Trạm</span>
                    <span className="text-center">Tổng SL</span>
                    <span>Phân bổ theo bàn</span>
                  </div>
                  <div className="divide-y divide-[#F3ECE1]">
                    {dishSummaryList.map((row) => (
                      <div
                        key={`${row.name}-${row.station}`}
                        className="flex flex-col gap-2 px-5 py-3.5 sm:grid sm:grid-cols-[minmax(0,2fr)_110px_110px_minmax(0,2fr)] sm:items-center sm:gap-4"
                      >
                        <div className="font-display text-sm font-extrabold text-[#231914]">
                          {row.name}
                        </div>
                        <div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              row.station === 'BAR'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-[#FCECE4] text-[#DC531F]'
                            }`}
                          >
                            {row.station === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'}
                          </span>
                        </div>
                        <div className="text-left sm:text-center">
                          <span className="inline-flex h-8 min-w-[36px] items-center justify-center rounded-xl bg-[#231914] px-2.5 font-display text-sm font-extrabold tabular-nums text-white">
                            {row.totalQty}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {row.entries.map((e) => (
                            <span
                              key={e.itemId}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E8DDD0] bg-[#FAF7F2] px-2 py-1 text-[11px] font-bold text-[#231914]"
                            >
                              {e.tableName} (Đ{e.batchNo}):{' '}
                              <b className="text-[#DC531F]">{e.qty}</b>
                              {e.note ? <span className="text-amber-700">• {e.note}</span> : null}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= MODULE 2: LỊCH SỬ MÓN ĐÃ LÀM ================= */}
          {activeModule === 'history' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Đã hoàn thành ra bàn</div>
                  <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-emerald-700">
                    {historyItems
                      .filter((i) => i.status === 'SERVED')
                      .reduce((s, i) => s + i.qty, 0)}{' '}
                    phần
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Bếp nóng / Quầy Bar</div>
                  <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-[#231914]">
                    {historyItems
                      .filter((i) => i.status === 'SERVED' && i.stationSnapshot === 'KITCHEN')
                      .reduce((s, i) => s + i.qty, 0)}{' '}
                    /{' '}
                    {historyItems
                      .filter((i) => i.status === 'SERVED' && i.stationSnapshot === 'BAR')
                      .reduce((s, i) => s + i.qty, 0)}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="text-xs font-semibold text-[#746358]">Đã hủy (VOID)</div>
                  <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-rose-600">
                    {historyItems
                      .filter((i) => i.status === 'VOIDED')
                      .reduce((s, i) => s + i.qty, 0)}{' '}
                    phần
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={historyDate}
                    onChange={(e) => setHistoryDate(e.target.value)}
                    className="h-9 rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 text-xs font-bold text-[#231914] outline-none focus:border-[#DC531F] focus:bg-white"
                  />
                  {(
                    [
                      ['ALL', 'Tất cả'],
                      ['SERVED', 'Đã ra bàn'],
                      ['VOIDED', 'Đã hủy'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setHistoryStatusFilter(k)}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        historyStatusFilter === k
                          ? 'bg-[#231914] text-white'
                          : 'bg-[#FAF7F2] text-[#6B5B51] hover:bg-[#EFE6DA]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
                  <input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Tìm tên món, bàn, mã đơn..."
                    className="h-9 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] pl-8 pr-3 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-sm">
                {filteredHistory.length === 0 ? (
                  <div className="py-14 text-center text-sm text-[#8A796E]">
                    Chưa có món nào hoàn thành trong ngày {historyDate}.
                  </div>
                ) : (
                  <>
                    <div className="hidden grid-cols-[110px_minmax(0,1.2fr)_minmax(0,2fr)_110px_110px] items-center gap-4 border-b border-[#EFE6DA] bg-[#FAF7F2] px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-[#8A796E] sm:grid">
                      <span>Hoàn thành</span>
                      <span>Bàn &amp; Đợt</span>
                      <span>Món ăn</span>
                      <span>Trạm</span>
                      <span className="text-right">Trạng thái</span>
                    </div>
                    <div className="divide-y divide-[#F3ECE1]">
                      {filteredHistory.map((it) => {
                        const isVoid = it.status === 'VOIDED';
                        return (
                          <div
                            key={it.id}
                            className="flex flex-col gap-2 px-5 py-3 sm:grid sm:grid-cols-[110px_minmax(0,1.2fr)_minmax(0,2fr)_110px_110px] sm:items-center sm:gap-4"
                          >
                            <span className="font-mono text-xs font-bold text-[#746358]">
                              {new Date(it.updatedAt || it.createdAt).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-[#231914]">
                                {it.batch.order.session.table.name} • Đợt #{it.batch.batchNo}
                              </div>
                              <div className="font-mono text-[10.5px] text-[#8A796E]">
                                {it.batch.order.orderNumber}
                              </div>
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#231914]">
                                <span className="mr-1.5 font-extrabold text-[#DC531F]">
                                  {it.qty}x
                                </span>
                                {it.itemNameSnapshot}
                              </div>
                              {it.note && (
                                <div className="text-[11px] text-amber-700">Ghi chú: {it.note}</div>
                              )}
                            </div>
                            <div>
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                  it.stationSnapshot === 'BAR'
                                    ? 'bg-sky-50 text-sky-700'
                                    : 'bg-[#FCECE4] text-[#DC531F]'
                                }`}
                              >
                                {it.stationSnapshot === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'}
                              </span>
                            </div>
                            <div className="sm:text-right">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                  isVoid
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                }`}
                              >
                                {isVoid ? 'Đã hủy' : 'Đã ra bàn'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ================= MODULE 3: BÁO HẾT MÓN NHANH (86 MENU) ================= */}
          {activeModule === 'stock' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['ALL', `Tất cả (${menuItems.length})`],
                      ['AVAILABLE', `Đang bán (${menuItems.length - outOfStockCount})`],
                      ['OUT', `Đang tạm hết (${outOfStockCount})`],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setStockFilter(k)}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        stockFilter === k
                          ? 'bg-[#231914] text-white'
                          : 'bg-[#FAF7F2] text-[#6B5B51] hover:bg-[#EFE6DA]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
                  <input
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Tìm nhanh món để báo hết..."
                    className="h-9 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] pl-8 pr-3 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-sm">
                <div className="divide-y divide-[#F3ECE1]">
                  {filteredStock.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition ${
                        !m.isAvailable ? 'bg-rose-50/40' : 'hover:bg-[#FAF7F2]/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={m.imageUrl || 'https://placehold.co/80x80/F3ECE1/231914?text=Food'}
                          alt={m.name}
                          className={`h-11 w-11 shrink-0 rounded-xl border border-[#EFE6DA] object-cover ${
                            !m.isAvailable ? 'grayscale opacity-60' : ''
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-extrabold text-[#231914]">
                            {m.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-[#746358]">
                            <span>{m.category}</span>
                            <span>•</span>
                            <span className="font-bold text-[#DC531F]">
                              {formatVnd(m.price)}/{m.unit}
                            </span>
                            <span>•</span>
                            <span>{m.station === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={togglingId === m.id}
                        onClick={() => void toggleMenuAvailability(m)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition disabled:opacity-50 ${
                          m.isAvailable
                            ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {m.isAvailable ? (
                          <>
                            <Ban className="h-3.5 w-3.5" /> Báo hết món
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Mở bán lại
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= MODULE 4: MÁY IN PHIẾU NHIỆT 80MM ================= */}
          {activeModule === 'printer' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                  <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-extrabold text-[#231914]">
                      Xem trước phiếu 80mm
                    </h2>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void triggerTestPrint()}
                        className="rounded-xl border border-[#E6DACD] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F]"
                      >
                        In thử
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="rounded-xl bg-[#DC531F] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#B94114]"
                      >
                        In / Lưu PDF
                      </button>
                    </div>
                  </div>

                  {selectedJob ? (
                    <div className="flex justify-center rounded-2xl border border-[#E8DDD0] bg-[#EFE9E1] p-5">
                      <div className="thermal-paper w-[302px] rounded-xl bg-white p-5 font-mono text-black shadow-xl">
                        <div className="border-b-2 border-dashed border-black pb-2 text-center">
                          <div className="text-base font-black tracking-wider">FOODBEER GARDEN</div>
                          <div className="mt-1 inline-block bg-black px-2 py-0.5 text-[11px] font-bold text-white">
                            {selectedJob.title}
                          </div>
                        </div>

                        <div className="mt-2 space-y-1 border-b border-dashed border-black pb-2 text-[11px]">
                          {selectedJob.payloadJson?.tableName && (
                            <div className="flex justify-between">
                              <span>Bàn:</span>
                              <span className="font-bold">{selectedJob.payloadJson.tableName}</span>
                            </div>
                          )}
                          {selectedJob.payloadJson?.orderNumber && (
                            <div className="flex justify-between">
                              <span>Mã đơn:</span>
                              <span className="font-bold">
                                {selectedJob.payloadJson.orderNumber}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span>Giờ in:</span>
                            <span>{new Date(selectedJob.createdAt).toLocaleString('vi-VN')}</span>
                          </div>
                        </div>

                        {Array.isArray(selectedJob.payloadJson?.items) && (
                          <div className="mt-2 space-y-1.5 border-b border-dashed border-black pb-2">
                            {selectedJob.payloadJson.items.map((it: any, idx: number) => (
                              <div key={idx}>
                                <div className="flex justify-between font-bold">
                                  <span>
                                    {it.qty}x {it.name}
                                  </span>
                                  {it.price ? <span>{formatVnd(it.price * it.qty)}</span> : null}
                                </div>
                                {it.note && <div className="text-[10px]">* {it.note}</div>}
                              </div>
                            ))}
                          </div>
                        )}

                        {selectedJob.payloadJson?.total != null && (
                          <div className="mt-2 flex justify-between border-b border-dashed border-black pb-2 text-sm font-black">
                            <span>TỔNG CỘNG:</span>
                            <span>{formatVnd(selectedJob.payloadJson.total)}</span>
                          </div>
                        )}

                        {selectedJob.payloadJson?.message && (
                          <p className="mt-2 text-center text-[11px]">
                            {selectedJob.payloadJson.message}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-12 text-center text-xs text-[#8A796E]">
                      Chưa có phiếu in nào.
                    </div>
                  )}
                </div>
              </div>

              <div className="no-print lg:col-span-7">
                <div className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE6DA] px-5 py-3.5">
                    <h2 className="font-display text-sm font-extrabold text-[#231914]">
                      Hàng đợi phiếu 80mm ({filteredPrintJobs.length})
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['ALL', 'Tất cả'],
                          ['KITCHEN_TICKET', 'Bếp nóng'],
                          ['BAR_TICKET', 'Quầy Bar'],
                          ['BILL', 'Tạm tính / Bill'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setPrintTypeFilter(k)}
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            printTypeFilter === k
                              ? 'bg-[#231914] text-white'
                              : 'bg-[#FAF7F2] text-[#6B5B51]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="max-h-[600px] divide-y divide-[#F3ECE1] overflow-y-auto">
                    {filteredPrintJobs.map((job) => (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className={`flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition ${
                          selectedJob?.id === job.id ? 'bg-[#FCECE4]/70' : 'hover:bg-[#FAF7F2]'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-extrabold text-[#231914]">{job.title}</div>
                          <div className="mt-0.5 text-xs text-[#746358]">
                            {job.station} •{' '}
                            {new Date(job.createdAt).toLocaleString('vi-VN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </div>
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-1 font-mono text-[10.5px] font-bold text-[#5E4E45] ring-1 ring-[#E8DDD0]">
                          {job.type}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= MODULE 5: LỊCH CA LÀM CỦA TÔI ================= */}
          {activeModule === 'schedule' && (
            <MyScheduleModule
              token={session.token}
              currentUserId={session.user.id}
              schedules={schedules}
              onRefresh={() => void loadAll()}
              onFlash={flash}
            />
          )}
        </main>
      </div>

      {/* BOTTOM TAB BAR CHO MOBILE */}
      <nav className="no-print pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#E8DDD0] bg-white/95 px-2 pt-2 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-bold ${
                  active ? 'text-[#DC531F]' : 'text-[#746358]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.shortLabel}</span>
                {item.badge ? (
                  <span className="absolute right-0.5 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC531F] px-1 text-[9px] font-extrabold text-white">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* SLIDE-OUT DRAWER CHO MOBILE */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="no-print fixed inset-0 z-50 flex bg-black/50 backdrop-blur-sm lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-72 max-w-[82vw] flex-col justify-between bg-white p-5 shadow-2xl"
          >
            <div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-hand text-3xl font-bold text-[#DC531F]">FoodBeer.</div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8A796E]">
                    Kitchen &amp; Bar KDS
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#231914]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <Link
                to="/profile"
                onClick={() => setMobileNavOpen(false)}
                className="mt-4 block rounded-2xl border border-[#EFE6DA] bg-[#FAF7F2] p-3 hover:border-[#DC531F]"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#DC531F]">
                  {session.user.role} • Xem hồ sơ →
                </div>
                <div className="text-sm font-bold text-[#231914]">{session.user.fullName}</div>
              </Link>

              <nav className="mt-5 space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-bold ${
                        active ? 'bg-[#DC531F] text-white' : 'text-[#5E4E45] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.badge ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            active ? 'bg-white text-[#DC531F]' : 'bg-[#FCECE4] text-[#DC531F]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </div>

            <button
              type="button"
              onClick={logout}
              className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-bold text-rose-700"
            >
              Đăng xuất
            </button>
          </div>
        </div>
      )}

      {/* THÔNG BÁO REALTIME */}
      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        roleLabel="Bếp / Quầy Bar (KDS)"
        items={kdsNotifications}
      />
    </div>
  );
}
