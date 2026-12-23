import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  CalendarCheck2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Flame,
  Images,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Tag,
  Trash2,
  Users,
  UtensilsCrossed,
  Wine,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  apiFetch,
  clearStoredSession,
  createRealtimeSocket,
  formatVnd,
  getStoredSession,
  STATUS_LABELS,
  StoredSession,
} from '@/lib/api';
import VisualFloorPlan, { FloorTable } from '@/components/VisualFloorPlan';
import MenuItemFormModal, { EditableMenuItem } from '@/components/MenuItemFormModal';
import MenuImageLightbox, { PreviewMenuItem } from '@/components/MenuImageLightbox';
import TableFormModal, { EditableTable } from '@/components/TableFormModal';
import StaffOrderModal from '@/components/StaffOrderModal';
import MoneyInput from '@/components/MoneyInput';
import SoftIconSidebar, { SidebarNavGroup } from '@/components/SoftIconSidebar';
import ManagerReservationsModule from '@/components/ManagerReservationsModule';
import ManagerHrRosterModule from '@/components/ManagerHrRosterModule';
import ManagerStaffModule from '@/components/ManagerStaffModule';
import MyScheduleModule from '@/components/MyScheduleModule';
import ZoneSpaceStrip, { ZoneSpaceItem } from '@/components/ZoneSpaceStrip';
import ManagerQrPrintModule from '@/components/ManagerQrPrintModule';
import DailySalesReportModule from '@/components/DailySalesReportModule';
import { DonutChartCard, VerticalBarChartCard } from '@/components/DashboardCharts';
import NotificationsDrawer, {
  NotificationBellButton,
  WebNotificationItem,
} from '@/components/NotificationsDrawer';

type ManagerModule =
  | 'overview'
  | 'report'
  | 'floor'
  | 'reservations'
  | 'approvals'
  | 'menu'
  | 'staff'
  | 'hr'
  | 'my_schedule'
  | 'zones'
  | 'qr'
  | 'config';

const MANAGER_MODULES: readonly ManagerModule[] = [
  'overview',
  'report',
  'floor',
  'reservations',
  'approvals',
  'menu',
  'staff',
  'hr',
  'my_schedule',
  'zones',
  'qr',
  'config',
];

const MANAGER_ONLY_MODULES = new Set<ManagerModule>([
  'report',
  'approvals',
  'staff',
  'hr',
  'zones',
  'qr',
  'config',
]);

export default function ManagerWorkspacePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [session, setSession] = useState<StoredSession | null>(() => getStoredSession());
  const canUseManagerModules =
    session?.user.role === 'MANAGER' || session?.user.role === 'ADMIN';
  const rawTab = searchParams.get('tab') as ManagerModule | null;
  const activeModule: ManagerModule =
    rawTab &&
    MANAGER_MODULES.includes(rawTab) &&
    (canUseManagerModules || !MANAGER_ONLY_MODULES.has(rawTab))
      ? rawTab
      : 'overview';
  const setActiveModule = useCallback(
    (next: ManagerModule) => {
      if (next === activeModule) return;
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'overview') params.delete('tab');
        else params.set('tab', next);
        return params;
      });
    },
    [activeModule, setSearchParams],
  );

  const [tables, setTables] = useState<FloorTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [mobileTableSheetOpen, setMobileTableSheetOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [qrModalTable, setQrModalTable] = useState<FloorTable | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<EditableTable | null>(null);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [zones, setZones] = useState<ZoneSpaceItem[]>([]);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [serverNotifications, setServerNotifications] = useState<any[]>([]);

  const [dashboard, setDashboard] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [reportTick, setReportTick] = useState(0);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);

  // Cấu hình vận hành ca (MGR-08)
  const [undoSeconds, setUndoSeconds] = useState(20);
  const [highValueThreshold, setHighValueThreshold] = useState(200000);
  const [staffVoidLimit, setStaffVoidLimit] = useState(50000);

  // Sửa giá món inline, lọc tìm kiếm thực đơn & Modal Thêm/Sửa món
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState<number>(0);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState('Tất cả');
  const [menuStatusFilter, setMenuStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'OUT'>('ALL');
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState<EditableMenuItem | null>(null);
  const [previewMenuState, setPreviewMenuState] = useState<{
    items: PreviewMenuItem[];
    index: number;
  } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const flash = useCallback((msg: string) => {
    setNotice(msg);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setNotice(null), 5000);
  }, []);

  const selectedTableIdRef = useRef<string | null>(selectedTableId);
  useEffect(() => {
    selectedTableIdRef.current = selectedTableId;
  }, [selectedTableId]);

  const isManager = session?.user.role === 'MANAGER' || session?.user.role === 'ADMIN';

  const loadAll = useCallback(async () => {
    if (!session) return;
    try {
      const [tablesData, reqData, menuData, resData, notifRes, schedData] = await Promise.all([
        apiFetch<FloorTable[]>('/tables'),
        apiFetch<any[]>('/tables/quick-requests', { token: session.token }),
        apiFetch<any[]>('/menu/internal', { token: session.token }),
        apiFetch<any[]>('/reservations', { token: session.token }).catch(() => []),
        apiFetch<{ unreadCount: number; items: any[] }>('/notifications/me', {
          token: session.token,
        }).catch(() => ({ unreadCount: 0, items: [] })),
        apiFetch<any[]>('/admin/schedules', { token: session.token }).catch(() => []),
      ]);
      setTables(tablesData);
      setRequests(reqData);
      setMenuItems(menuData);
      setReservations(resData);
      setServerNotifications(notifRes.items || []);
      setSchedules(schedData);

      if (!selectedTableIdRef.current && tablesData.length > 0) {
        const occupied = tablesData.find((t) => t.status !== 'EMPTY') || tablesData[0];
        setSelectedTableId(occupied.id);
      }

      if (isManager) {
        const [dashData, ordersData, usersData, zoneData] = await Promise.all([
          apiFetch<any>('/admin/dashboard', { token: session.token }),
          apiFetch<any[]>('/admin/orders?limit=25', { token: session.token }),
          apiFetch<any[]>('/admin/users', { token: session.token }),
          apiFetch<ZoneSpaceItem[]>('/zones', { token: session.token }).catch(() => []),
        ]);
        setDashboard(dashData);
        setOrders(ordersData);
        setReportTick((v) => v + 1);
        setStaffList(usersData);
        setZones(zoneData);
        if (dashData?.branch) {
          setUndoSeconds(dashData.branch.undoSeconds);
          setHighValueThreshold(dashData.branch.highValueThreshold);
          setStaffVoidLimit(dashData.branch.staffVoidLimit);
        }
      }
    } catch {
      // keep existing UI state
    }
  }, [session, isManager]);

  const loadAllRef = useRef(loadAll);
  useEffect(() => {
    loadAllRef.current = loadAll;
  }, [loadAll]);

  useEffect(() => {
    if (!session) return;
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      Notification.requestPermission().catch(() => {});
    }
    loadAllRef.current();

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
    socket.on('approvals:updated', () => {
      flash('🔔 Có yêu cầu ngoại lệ mới cần xem xét');
      scheduleRefresh();
    });
    socket.on('requests:updated', (req: any) => {
      if (req?.status === 'PENDING' && req?.table?.name) {
        const msg = `${req.table.name} vừa gọi: ${req.type}`;
        flash(`🔔 ${msg}`);
        notifyDesktop('Khách gọi phục vụ', msg);
      }
      scheduleRefresh();
    });
    socket.on('reservations:updated', (payload: any) => {
      const r = payload?.reservation;
      if (r) {
        if (payload?.action === 'created') {
          const msg = `${r.code} • ${r.guestName} (${r.guestCount} khách • ${r.zone})`;
          flash(`🔔 Đặt bàn mới: ${msg}`);
          notifyDesktop('Đặt bàn mới', msg);
        } else if (payload?.action === 'deposit_confirmed') {
          const msg = `Khách ${r.guestName} đã chuyển khoản cọc VietQR (${r.code})`;
          flash(`✅ ${msg}`);
          notifyDesktop('Đã nhận cọc đặt bàn', msg);
        } else if (payload?.action === 'cancelled_by_guest') {
          const msg = `Khách ${r.guestName} vừa hủy lịch đặt bàn ${r.code}`;
          flash(`⚠️ ${msg}`);
          notifyDesktop('Khách hủy đặt bàn', msg);
        }
      }
      scheduleRefresh();
    });
    socket.on('menu:updated', scheduleRefresh);
    socket.on('zones:updated', scheduleRefresh);
    socket.on('users:updated', scheduleRefresh);
    socket.on('config:updated', scheduleRefresh);
    socket.on('schedules:updated', scheduleRefresh);
    socket.on('notification:new', (payload: any) => {
      if (payload?.userId === session.user.id && payload?.notification) {
        const n = payload.notification;
        flash(`🔔 ${n.title}: ${n.body}`);
        notifyDesktop(n.title, n.body);
        scheduleRefresh();
      }
    });
    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      socket.disconnect();
    };
  }, [session, flash]);

  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (session.user.role === 'KDS') {
    return <Navigate to="/kds" replace />;
  }

  const selectedTable = tables.find((t) => t.id === selectedTableId) || tables[0] || null;
  const pendingApprovalsCount = dashboard?.pendingApprovals?.length || 0;

  const logout = () => {
    clearStoredSession();
    setSession(null);
    navigate('/login');
  };

  // ===== ACTIONS: SƠ ĐỒ BÀN =====
  const openTable = async (tableId: string) => {
    await apiFetch(`/tables/${tableId}/open`, {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({}),
    });
    flash('Đã mở phiên bàn & kích hoạt QR 0 PIN!');
    loadAll();
  };

  const closeTable = async (tableId: string) => {
    try {
      await apiFetch(`/tables/${tableId}/close`, { method: 'POST', token: session.token });
      flash('Đã đóng bàn trống.');
      loadAll();
    } catch (e: any) {
      flash(e.message);
    }
  };

  const toggleDisableTable = async (table: FloorTable) => {
    try {
      const res = await apiFetch<any>(`/tables/${table.id}/toggle-disable`, {
        method: 'PATCH',
        token: session.token,
      });
      flash(
        res.status === 'DISABLED'
          ? `Đã vô hiệu hóa ${table.name} (khách không thể mở/đặt QR).`
          : `Đã kích hoạt lại ${table.name} sẵn sàng phục vụ!`,
      );
      loadAll();
    } catch (e: any) {
      flash(e.message);
    }
  };

  const regenerateTableQr = async (table: FloorTable) => {
    if (!window.confirm(`Đổi mã QR mới cho ${table.name}? Mã QR cũ sẽ không còn sử dụng được.`)) {
      return;
    }
    try {
      await apiFetch(`/tables/${table.id}/regenerate-qr`, {
        method: 'POST',
        token: session.token,
      });
      flash(`Đã tạo mã QR mới cho ${table.name}!`);
      loadAll();
    } catch (e: any) {
      flash(e.message);
    }
  };

  const deleteTable = async (table: FloorTable) => {
    if (!window.confirm(`Xóa vĩnh viễn ${table.name} khỏi sơ đồ quán?`)) return;
    try {
      await apiFetch(`/tables/${table.id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setSelectedTableId(null);
      setMobileTableSheetOpen(false);
      flash(`Đã xóa ${table.name} khỏi hệ thống.`);
      loadAll();
    } catch (e: any) {
      flash(e.message);
    }
  };

  const confirmItem = async (itemId: string) => {
    await apiFetch(`/orders/items/${itemId}/confirm`, { method: 'POST', token: session.token });
    flash('Đã xác nhận món giá cao & bắn xuống Bếp!');
    loadAll();
  };

  const requestVoid = async (itemId: string) => {
    const res = await apiFetch<any>(`/orders/items/${itemId}/adjust`, {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({
        action: 'VOID',
        reasonCode: 'KHACH_BAM_NHAM',
        note: 'Xử lý từ màn hình Quản lý ca',
      }),
    });
    flash(res.message);
    loadAll();
  };

  const printPreBill = async (orderId: string) => {
    await apiFetch(`/orders/${orderId}/pre-bill`, { method: 'POST', token: session.token });
    flash('Đã xuất tạm tính 80mm sang Máy in ảo & khóa tự hủy NV!');
    loadAll();
  };

  const payCash = async (orderId: string, amount: number) => {
    await apiFetch('/payments/pay', {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({ orderId, method: 'CASH', amount }),
    });
    flash('Đã thu tiền mặt, xuất hóa đơn 80mm & đóng phiên bàn!');
    loadAll();
  };

  const markRequestDone = async (id: string) => {
    await apiFetch(`/tables/quick-requests/${id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ status: 'DONE' }),
    });
    loadAll();
  };

  // ===== ACTIONS: DUYỆT NGOẠI LỆ =====
  const reviewApproval = async (id: string, approve: boolean) => {
    await apiFetch(`/orders/adjustments/${id}/review`, {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({ approve, approvalNote: approve ? 'Quản lý ca duyệt' : 'Từ chối' }),
    });
    flash(approve ? 'Đã duyệt ngoại lệ & cập nhật hóa đơn!' : 'Đã từ chối yêu cầu.');
    loadAll();
  };

  // ===== ACTIONS: THỰC ĐƠN REALTIME =====
  const toggleMenuAvailability = async (item: any) => {
    await apiFetch(`/menu/${item.id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ isAvailable: !item.isAvailable }),
    });
    flash(`Đã đổi trạng thái "${item.name}" thành ${!item.isAvailable ? 'Còn món' : 'Tạm hết'}!`);
    loadAll();
  };

  const toggleMenuConfirm = async (item: any) => {
    await apiFetch(`/menu/${item.id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ requireConfirm: !item.requireConfirm }),
    });
    flash(`Đã cập nhật lọc ngầm cho "${item.name}".`);
    loadAll();
  };

  const saveMenuPrice = async (id: string) => {
    const val = Math.max(0, editingPriceVal || 0);
    await apiFetch(`/menu/${id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ price: val }),
    });
    setEditingPriceId(null);
    flash('Đã cập nhật giá bán Realtime (chỉ áp dụng lượt gọi mới — Price Snapshot)!');
    loadAll();
  };

  const saveConfig = async () => {
    await apiFetch('/admin/config', {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({
        undoSeconds: Number(undoSeconds),
        highValueThreshold: Number(highValueThreshold),
        staffVoidLimit: Number(staffVoidLimit),
      }),
    });
    flash('Đã lưu cấu hình vận hành Realtime!');
    loadAll();
  };

  const copyQrLink = async (qrToken: string) => {
    const fullUrl = `${window.location.origin}/menu/${qrToken}`;
    await navigator.clipboard.writeText(fullUrl);
    flash(`Đã copy link QR: ${fullUrl}`);
  };

  const navItems: Array<{
    id: ManagerModule;
    label: string;
    shortLabel: string;
    icon: any;
    badge?: number;
    managerOnly?: boolean;
  }> = [
    { id: 'overview', label: 'Dashboard Tổng quan', shortLabel: 'Dashboard', icon: LayoutDashboard },
    { id: 'report', label: 'Doanh thu & Giao dịch', shortLabel: 'Báo cáo', icon: Receipt, managerOnly: true },
    {
      id: 'floor',
      label: isManager ? 'Sơ đồ Bàn trực quan' : 'Sơ đồ Bàn phục vụ',
      shortLabel: 'Bàn',
      icon: LayoutGrid,
      badge: requests.length,
    },
    {
      id: 'reservations',
      label: isManager ? 'Quản lý Đặt bàn' : 'Lịch đón khách đặt bàn',
      shortLabel: 'Đặt bàn',
      icon: CalendarCheck2,
      badge: reservations.filter((r) => r.status === 'PENDING_DEPOSIT' || r.status === 'CONFIRMED').length,
    },
    {
      id: 'approvals',
      label: 'Duyệt Ngoại lệ & Đơn',
      shortLabel: 'Duyệt',
      icon: AlertTriangle,
      badge: pendingApprovalsCount,
      managerOnly: true,
    },
    {
      id: 'menu',
      label: isManager ? 'Thực đơn & Hết món' : 'Thực đơn quán',
      shortLabel: 'Menu',
      icon: UtensilsCrossed,
    },
    { id: 'staff', label: 'Quản lý Nhân sự', shortLabel: 'Nhân sự', icon: Users, managerOnly: true },
    { id: 'hr', label: 'Phân lịch làm việc', shortLabel: 'Phân ca', icon: CalendarClock, managerOnly: true },
    ...(!isManager
      ? [{ id: 'my_schedule' as ManagerModule, label: 'Lịch làm việc của tôi', shortLabel: 'Lịch ca', icon: CalendarClock }]
      : []),
    { id: 'zones', label: 'Khu vực & Không gian', shortLabel: 'Khu vực', icon: Images, managerOnly: true },
    { id: 'qr', label: 'In mã QR Bàn', shortLabel: 'In QR', icon: QrCode, managerOnly: true },
    { id: 'config', label: 'Cấu hình Undo & Lọc', shortLabel: 'Cấu hình', icon: Settings, managerOnly: true },
  ];

  const visibleNavItems = navItems.filter((n) => !n.managerOnly || isManager);

  // Bọc các module liên quan vào từng mục tổng rõ ràng (dùng cho Sidebar mở rộng/thu gọn)
  const sidebarGroups: SidebarNavGroup[] = [
    {
      id: 'grp-overview',
      label: 'Tổng quan & Báo cáo',
      icon: LayoutDashboard,
      items: [
        { id: 'overview', label: 'Dashboard Tổng quan', icon: LayoutDashboard },
        ...(isManager
          ? [{ id: 'report', label: 'Doanh thu & Giao dịch', icon: Receipt }]
          : []),
      ],
    },
    {
      id: 'grp-operations',
      label: 'Vận hành phục vụ',
      icon: LayoutGrid,
      items: [
        { id: 'floor', label: isManager ? 'Sơ đồ Bàn' : 'Sơ đồ Bàn phục vụ', icon: LayoutGrid, badge: requests.length },
        {
          id: 'reservations',
          label: isManager ? 'Quản lý Đặt bàn' : 'Lịch đón khách',
          icon: CalendarCheck2,
          badge: reservations.filter(
            (r) => r.status === 'PENDING_DEPOSIT' || r.status === 'CONFIRMED',
          ).length,
        },
        ...(isManager
          ? [
              {
                id: 'approvals',
                label: 'Duyệt Ngoại lệ',
                icon: AlertTriangle,
                badge: pendingApprovalsCount,
              },
            ]
          : []),
      ],
    },
    ...(isManager
      ? [
          {
            id: 'grp-catalog',
            label: 'Không gian & Thực đơn',
            icon: UtensilsCrossed,
            items: [
              { id: 'menu', label: 'Thực đơn & Hết món', icon: UtensilsCrossed },
              { id: 'zones', label: 'Khu vực & Không gian', icon: Images },
              { id: 'qr', label: 'In mã QR Bàn', icon: QrCode },
            ],
          },
        ]
      : [
          {
            id: 'grp-menu-readonly',
            label: 'Thực đơn quán',
            icon: UtensilsCrossed,
            directItemId: 'menu',
          },
        ]),
    ...(isManager
      ? [
          {
            id: 'grp-hr',
            label: 'Nhân sự & Lịch làm',
            icon: Users,
            items: [
              { id: 'staff', label: 'Quản lý Nhân sự', icon: Users },
              { id: 'hr', label: 'Phân lịch làm việc', icon: CalendarClock },
            ],
          },
          {
            id: 'grp-system',
            label: 'Cấu hình vận hành',
            icon: Settings,
            directItemId: 'config',
          },
        ]
      : [
          {
            id: 'grp-my-schedule',
            label: 'Lịch ca của tôi',
            icon: CalendarClock,
            directItemId: 'my_schedule',
          },
        ]),
  ];

  const selectedItems = selectedTable?.activeOrder?.batches?.flatMap((b) => b.items) || [];
  const selectedAwaitConfirm = selectedItems.filter((i) => i.status === 'AWAIT_STAFF_CONFIRM');

  const handleSelectTable = (t: FloorTable) => {
    setSelectedTableId(t.id);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileTableSheetOpen(true);
    }
  };

  const renderTableDetailPanel = (isModal = false) => {
    if (!selectedTable) return null;
    const isOccupiedOrWait =
      selectedTable.status === 'OCCUPIED' || selectedTable.status === 'WAITING_PAYMENT';
    const statusPill =
      selectedTable.status === 'DISABLED'
        ? { text: 'Vô hiệu hóa', cls: 'bg-zinc-200 text-zinc-700' }
        : selectedTable.status === 'WAITING_PAYMENT'
        ? { text: 'Chờ thanh toán', cls: 'bg-[#FCECE4] text-[#C84314]' }
        : selectedTable.status === 'OCCUPIED'
        ? { text: 'Đang phục vụ', cls: 'bg-emerald-100 text-emerald-800' }
        : { text: 'Bàn trống', cls: 'bg-[#F3ECE1] text-[#5E4E45]' };

    return (
      <div
        className={
          isModal
            ? 'p-5'
            : 'sticky top-[84px] max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-sm shadow-[#231914]/[0.04]'
        }
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#EFE6DA] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A796E]">
                {selectedTable.zone} • {selectedTable.capacity} chỗ
              </span>
              <span className={`rounded-md px-2 py-0.5 text-[10.5px] font-extrabold ${statusPill.cls}`}>
                {statusPill.text}
              </span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-[#231914]">
              {selectedTable.name}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isManager && (
              <button
                onClick={() => setQrModalTable(selectedTable)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5DACB] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
              >
                <QrCode className="h-3.5 w-3.5" /> Mã QR
              </button>
            )}
            {isModal && (
              <button
                onClick={() => setMobileTableSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {selectedTable.status === 'DISABLED' ? (
          <div className="py-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
              <Ban className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-[#231914]">Bàn đang tạm ngưng phục vụ</p>
            <p className="mt-1 text-xs text-[#746358]">
              Kích hoạt lại bàn để mở phiên phục vụ và nhận đơn qua QR.
            </p>
            {isManager && (
              <button
                onClick={() => toggleDisableTable(selectedTable)}
                className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" /> Kích hoạt lại bàn
              </button>
            )}
          </div>
        ) : selectedTable.status === 'EMPTY' ? (
          <div className="py-5 text-center">
            {selectedTable.heldReservation ? (() => {
              const hr = selectedTable.heldReservation;
              const isPaidHold = hr.type === 'PRE_ORDER' && Boolean(hr.depositPaidAt);
              const holdEndMs = hr.holdUntil
                ? new Date(hr.holdUntil).getTime()
                : new Date(hr.reservedAt).getTime() + (isPaidHold ? 30 : 15) * 60 * 1000;
              const isLate = Date.now() > new Date(hr.reservedAt).getTime();
              const isOverdueHold = Date.now() > holdEndMs || (isPaidHold && Date.now() > new Date(hr.reservedAt).getTime() + 15 * 60 * 1000 && !hr.extendedMinutes);
              return (
                <div
                  className={`mb-4 rounded-2xl border p-3.5 text-left ${
                    isOverdueHold
                      ? 'border-rose-300 bg-rose-50'
                      : isLate
                      ? 'border-amber-300 bg-amber-50'
                      : 'border-sky-200 bg-sky-50'
                  }`}
                >
                  <div
                    className={`text-[11px] font-extrabold uppercase tracking-wider ${
                      isOverdueHold
                        ? 'text-rose-700'
                        : isLate
                        ? 'text-amber-800'
                        : 'text-sky-700'
                    }`}
                  >
                    {isOverdueHold
                      ? isPaidHold
                        ? `Quá giờ giữ chỗ (Đã cọc) • ${hr.code}`
                        : `Quá giờ giữ chỗ • ${hr.code}`
                      : `Đang giữ chỗ đặt trước • ${hr.code}`}
                  </div>
                  <div className="mt-1 text-sm font-extrabold text-[#231914]">
                    {hr.guestName} ({hr.guestCount} khách)
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-[#3F312A]">
                    Giờ hẹn:{' '}
                    {new Date(hr.reservedAt).toLocaleString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: '2-digit',
                    })}{' '}
                    • Giữ đến{' '}
                    <b>
                      {new Date(holdEndMs).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </b>
                    {' '}• SĐT: {hr.guestPhone}
                  </div>
                  {hr.assignedStaff && (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-violet-800 ring-1 ring-violet-200">
                      Phụ trách: {hr.assignedStaff.fullName}
                    </div>
                  )}
                </div>
              );
            })() : (
              <p className="text-sm text-[#746358]">
                Bàn đang trống — sẵn sàng đón khách.
              </p>
            )}
            <button
              onClick={() => openTable(selectedTable.id)}
              className="mt-2 w-full rounded-xl bg-[#231914] py-3 text-sm font-bold text-white hover:bg-black"
            >
              {selectedTable.heldReservation
                ? `Mở bàn đón khách ${selectedTable.heldReservation.guestName}`
                : 'Mở phiên bàn & Đón khách'}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Thẻ tổng quan phiên bàn: nổi bật phong cách POS, có khấu trừ cọc tự động */}
            {(() => {
              const total = selectedTable.activeOrder?.total || 0;
              const paidAmt = selectedTable.activeOrder?.paidAmount || 0;
              const due = selectedTable.activeOrder?.remainingDue ?? Math.max(0, total - paidAmt);
              return (
                <div className="overflow-hidden rounded-2xl bg-[#231914] p-4 text-white shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#CBB8A6]">
                        Hóa đơn hiện tại
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-white">
                        {selectedTable.activeOrder?.orderNumber}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#CBB8A6]">
                        {paidAmt > 0 ? 'Còn phải thu' : 'Tạm tính'}
                      </div>
                      <div className="mt-0.5 font-display text-2xl font-extrabold tabular-nums text-[#F58F66]">
                        {formatVnd(due)}
                      </div>
                    </div>
                  </div>

                  {paidAmt > 0 && (
                    <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-[11px]">
                      <span className="text-[#E6D6C7]">
                        Tổng món: <b className="tabular-nums text-white">{formatVnd(total)}</b>
                      </span>
                      <span className="font-extrabold tabular-nums text-emerald-300">
                        Đã cọc: -{formatVnd(paidAmt)}
                      </span>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
                    <div className="rounded-xl bg-white/10 px-2 py-1.5">
                      <div className="text-[10px] text-[#CBB8A6]">
                        {selectedTable.guestCount > 0 ? 'Khách' : 'Sức chứa'}
                      </div>
                      <div className="text-xs font-extrabold tabular-nums">
                        {selectedTable.guestCount > 0
                          ? `${selectedTable.guestCount}/${selectedTable.capacity}`
                          : `${selectedTable.capacity} chỗ`}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/10 px-2 py-1.5">
                      <div className="text-[10px] text-[#CBB8A6]">Thời gian</div>
                      <div className="text-xs font-extrabold tabular-nums">
                        {selectedTable.openedAt
                          ? `${Math.max(
                              1,
                              Math.floor(
                                (Date.now() - new Date(selectedTable.openedAt).getTime()) / 60000,
                              ),
                            )} phút`
                          : 'Vừa mở'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/10 px-2 py-1.5">
                      <div className="text-[10px] text-[#CBB8A6]">Số món</div>
                      <div className="text-xs font-extrabold tabular-nums">
                        {selectedItems.length} món
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {selectedAwaitConfirm.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-[#DC531F]/40 bg-[#FCECE4] p-3">
                <div className="text-xs font-bold text-[#DC531F]">
                  Món giá cao chờ xác nhận thả bếp:
                </div>
                {selectedAwaitConfirm.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white p-2.5 text-xs"
                  >
                    <span className="font-bold">
                      {it.qty}x {it.itemNameSnapshot}
                    </span>
                    <button
                      onClick={() => confirmItem(it.id)}
                      className="rounded-lg bg-[#DC531F] px-3 py-1 font-bold text-white"
                    >
                      Duyệt bếp
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="max-h-60 space-y-2 overflow-y-auto">
              {selectedItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-[#FAF7F2] px-4 py-5 text-center">
                  <p className="text-xs font-semibold text-[#5E4E45]">
                    Chưa có món nào trên hóa đơn bàn này.
                  </p>
                  <button
                    type="button"
                    onClick={() => setOrderModalOpen(true)}
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-[#DC531F] px-4 py-2 text-xs font-extrabold text-white shadow-sm shadow-[#DC531F]/20 transition hover:bg-[#B94114]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Mở thực đơn gọi món hộ
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#746358]">
                      Danh sách món ({selectedItems.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setOrderModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#FCECE4] px-2.5 py-1 text-[11px] font-extrabold text-[#DC531F] hover:bg-[#DC531F] hover:text-white"
                    >
                      <Plus className="h-3 w-3" /> Gọi thêm món
                    </button>
                  </div>
                  {selectedItems.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold">
                        {it.qty}x {it.itemNameSnapshot}
                      </div>
                      <span
                        className={`mt-0.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          STATUS_LABELS[it.status]?.color || ''
                        }`}
                      >
                        {STATUS_LABELS[it.status]?.label || it.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="min-w-[72px] text-right font-bold tabular-nums">
                        {formatVnd(it.unitPriceSnapshot * it.qty)}
                      </span>
                      {it.status !== 'VOIDED' && it.status !== 'PENDING_UNDO' && (
                        <button
                          onClick={() => requestVoid(it.id)}
                          className="rounded-lg bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-700"
                        >
                          Hủy
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                </>
              )}
            </div>

            {selectedTable.activeOrder && (() => {
              const due =
                selectedTable.activeOrder.remainingDue ??
                Math.max(
                  0,
                  selectedTable.activeOrder.total - (selectedTable.activeOrder.paidAmount || 0),
                );
              return (
                <div className="space-y-2 border-t border-[#EFE6DA] pt-3">
                  <div className="flex gap-2">
                    <button
                      onClick={() => printPreBill(selectedTable.activeOrder!.id)}
                      className="flex-1 rounded-xl border border-[#DC531F] bg-[#FCECE4] py-2.5 text-xs font-bold text-[#DC531F]"
                    >
                      Tạm tính 80mm
                    </button>
                    <button
                      onClick={() => payCash(selectedTable.activeOrder!.id, due)}
                      className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Thu tiền ({formatVnd(due)})
                    </button>
                  </div>
                  {selectedTable.activeOrder.total === 0 && (
                    <button
                      onClick={() => {
                        closeTable(selectedTable.id);
                        if (isModal) setMobileTableSheetOpen(false);
                      }}
                      className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] py-2 text-xs font-semibold text-[#5E4E45]"
                    >
                      Đóng bàn trống
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* Khu vực Quản lý Bàn (Sửa / Vô hiệu hóa / Đổi QR / Xóa bàn) cho Manager & Admin */}
        {isManager && (
          <div className="mt-5 border-t border-[#EFE6DA] pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5E4E45]">
                Quản lý cấu hình bàn
              </span>
              {isOccupiedOrWait && (
                <span className="text-[10px] font-semibold text-[#8A796E]">
                  Đóng bàn để xóa / tắt
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                onClick={() => {
                  setEditingTable(selectedTable);
                  setTableModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D8CBB9] bg-white py-2.5 font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
              >
                <Pencil className="h-3.5 w-3.5" /> Sửa bàn
              </button>

              <button
                onClick={() => toggleDisableTable(selectedTable)}
                disabled={isOccupiedOrWait}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 font-bold transition disabled:cursor-not-allowed disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-500 ${
                  selectedTable.status === 'DISABLED'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                }`}
              >
                {selectedTable.status === 'DISABLED' ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mở lại
                  </>
                ) : (
                  <>
                    <Ban className="h-3.5 w-3.5" /> Vô hiệu hóa
                  </>
                )}
              </button>

              <button
                onClick={() => regenerateTableQr(selectedTable)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D8CBB9] bg-white py-2.5 font-bold text-[#231914] transition hover:border-[#231914] hover:bg-[#FAF7F2]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Đổi mã QR
              </button>

              <button
                onClick={() => deleteTable(selectedTable)}
                disabled={isOccupiedOrWait}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 py-2.5 font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-500"
              >
                <Trash2 className="h-3.5 w-3.5" /> Xóa bàn
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#FAF7F2] text-[#231914]">
      {/* SIDEBAR SOFT UI CÓ PHÓNG TO / THU NHỎ & BỌC NHÓM MODULE */}
      <SoftIconSidebar
        variant="light"
        session={session}
        groups={sidebarGroups}
        activeId={activeModule}
        onSelect={(id) => setActiveModule(id as ManagerModule)}
        extraLinks={[
          { label: 'Mở KDS & Máy in 80mm', icon: Printer, to: '/kds' },
          ...(session.user.role === 'ADMIN'
            ? [{ label: 'Sang trang Chủ quán (Admin)', icon: Crown, to: '/admin' }]
            : []),
        ]}
        onLogout={logout}
      />

      {/* MAIN CONTENT */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        {/* Top Bar Responsive (Mobile + iPad + Desktop) */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[#E8DDD0] bg-[#FAF7F2]/95 px-4 py-3 backdrop-blur-md sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Mở menu quản lý"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#231914] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold text-[#231914] sm:text-xl">
                {navItems.find((n) => n.id === activeModule)?.label}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/kds"
              className="inline-flex items-center gap-1 rounded-full border border-[#E8DDD0] bg-white px-3 py-1.5 text-xs font-bold text-[#231914] lg:hidden"
            >
              <Printer className="h-3.5 w-3.5 text-[#DC531F]" /> KDS
            </Link>
            <NotificationBellButton
              count={
                serverNotifications.filter((n) => !n.isRead).length +
                requests.length +
                (isManager ? pendingApprovalsCount : 0) +
                reservations.filter(
                  (r) => r.status === 'PENDING_DEPOSIT' || r.status === 'CONFIRMED',
                ).length
              }
              onClick={() => setNotifOpen(true)}
            />
            <button
              onClick={loadAll}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#5E4E45]"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 space-y-5 p-4 sm:p-5">
          {notice && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
              {notice}
            </div>
          )}

          {/* ================= MODULE 0: DASHBOARD TIÊU CHUẨN THEO ROLE (MANAGER / STAFF) ================= */}
          {activeModule === 'overview' && (() => {
            const occupiedCount = tables.filter((t) => t.status === 'OCCUPIED').length;
            const waitingPayCount = tables.filter((t) => t.status === 'WAITING_PAYMENT').length;
            const emptyCount = tables.filter((t) => t.status === 'EMPTY').length;
            const disabledCount = tables.filter((t) => t.status === 'DISABLED').length;
            const activeCount = occupiedCount + waitingPayCount;
            const occupancyPct =
              tables.length > 0 ? Math.round((activeCount / Math.max(1, tables.length - disabledCount)) * 100) : 0;

            const activeRes = reservations.filter(
              (r) => r.status === 'PENDING_DEPOSIT' || r.status === 'CONFIRMED',
            );
            const stdResCount = activeRes.filter((r) => r.type === 'STANDARD').length;
            const preResCount = activeRes.filter((r) => r.type === 'PRE_ORDER').length;

            const todayIso = new Date().toISOString().slice(0, 10);
            const scheduledTodayIds = new Set(
              schedules
                .filter((s) => s.workDate === todayIso)
                .map((s) => s.userId || s.user?.id),
            );
            const unscheduledToday = isManager
              ? staffList.filter(
                  (u) =>
                    u.isActive !== false &&
                    (u.role === 'STAFF' || u.role === 'KDS') &&
                    !scheduledTodayIds.has(u.id),
                )
              : [];

            // Dữ liệu biểu đồ công suất theo khu vực
            const zoneNames = Array.from(
              new Set([...zones.map((z) => z.name), ...tables.map((t) => t.zone)]),
            );
            const zoneBarData = zoneNames.map((zName) => {
              const zTables = tables.filter((t) => t.zone === zName);
              const zActive = zTables.filter(
                (t) => t.status === 'OCCUPIED' || t.status === 'WAITING_PAYMENT',
              ).length;
              return {
                label: zName,
                value: zActive,
                displayValue: `${zActive}/${zTables.length}`,
                subLabel: `${zTables.length > 0 ? Math.round((zActive / zTables.length) * 100) : 0}% lấp đầy`,
                color: zActive > 0 ? '#DC531F' : '#DFD4C5',
              };
            });

            const pendingHighValueCount = tables.reduce(
              (sum, t) => sum + (t.pendingConfirmCount || 0),
              0,
            );

            return (
              <div className="space-y-6">
                {/* Cảnh báo Nhân sự chưa xếp lịch hôm nay (dành cho Manager) */}
                {isManager && unscheduledToday.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-amber-200 bg-amber-50/90 px-5 py-4">
                    <div>
                      <div className="text-sm font-extrabold text-amber-950">
                        {unscheduledToday.length} nhân sự chưa được xếp lịch làm việc hôm nay ({todayIso})
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {unscheduledToday.map((u) => (
                          <span
                            key={u.id}
                            className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-xs font-bold text-[#231914]"
                          >
                            {u.fullName} ({u.role})
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveModule('hr')}
                      className="rounded-full bg-[#231914] px-4 py-2 text-xs font-bold text-white hover:bg-black"
                    >
                      + Xếp lịch ngay →
                    </button>
                  </div>
                )}

                {/* Hàng 1: 4 thẻ KPI tiêu chuẩn đúng phân quyền role */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
                      <span>Công suất bàn đang phục vụ</span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-extrabold text-emerald-700">
                        {occupancyPct}%
                      </span>
                    </div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
                      {activeCount} / {tables.length - disabledCount} bàn
                    </div>
                    <div className="mt-1 text-right text-xs text-[#8A796E]">
                      Trống: {emptyCount} • Tắt: {disabledCount}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
                      <span>Lịch đặt bàn hiệu lực</span>
                      <span className="rounded-full bg-[#FCECE4] px-2 py-0.5 font-extrabold text-[#DC531F]">
                        {preResCount} chọn món
                      </span>
                    </div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#DC531F]">
                      {activeRes.length} lịch
                    </div>
                    <div className="mt-1 text-right text-xs text-[#8A796E]">
                      Bàn thường: {stdResCount} • Bàn + Món: {preResCount}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
                      <span>{isManager ? 'Ngoại lệ & Yêu cầu bàn' : 'Xác nhận & Khách gọi'}</span>
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 font-extrabold text-rose-700">
                        Ưu tiên
                      </span>
                    </div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-rose-600">
                      {isManager
                        ? pendingApprovalsCount + requests.length + pendingHighValueCount
                        : pendingHighValueCount + requests.length}
                    </div>
                    <div className="mt-1 text-right text-xs text-[#8A796E]">
                      {isManager
                        ? `Duyệt hủy: ${pendingApprovalsCount} • Gọi bàn: ${requests.length}`
                        : `Món lọc ngầm: ${pendingHighValueCount} • Gọi bàn: ${requests.length}`}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
                      <span>{isManager ? 'Thực đơn & Nhân sự ca' : 'Tình trạng thực đơn'}</span>
                      <span className="rounded-full bg-[#FAF7F2] px-2 py-0.5 font-extrabold text-[#231914]">
                        {session.user.role}
                      </span>
                    </div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
                      {menuItems.filter((m) => m.isAvailable).length}/{menuItems.length} món
                    </div>
                    <div className="mt-1 text-right text-xs text-[#8A796E]">
                      {isManager
                        ? `${schedules.length} ca làm việc đang phân công`
                        : 'Cập nhật realtime theo bếp'}
                    </div>
                  </div>
                </div>

                {/* Hàng 2: 2 Biểu đồ tiêu chuẩn — Donut trạng thái bàn + Cột công suất khu vực */}
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-6">
                    <DonutChartCard
                      title="Biểu đồ Trạng thái Bàn trực tiếp"
                      subtitle="Phân bổ toàn bộ bàn trong nhà hàng theo trạng thái hiện tại"
                      centerValue={`${occupancyPct}%`}
                      centerLabel="Công suất"
                      segments={[
                        { label: 'Đang phục vụ', value: occupiedCount, color: '#059669' },
                        { label: 'Chờ thanh toán', value: waitingPayCount, color: '#DC531F' },
                        { label: 'Bàn trống', value: emptyCount, color: '#D6C7B2' },
                        { label: 'Vô hiệu hóa', value: disabledCount, color: '#9CA3AF' },
                      ]}
                    />
                  </div>

                  <div className="lg:col-span-6">
                    <VerticalBarChartCard
                      title="Công suất bàn theo Khu vực"
                      subtitle="Số bàn đang có khách trên tổng số bàn từng khu vực"
                      data={zoneBarData}
                      action={
                        <button
                          type="button"
                          onClick={() => setActiveModule('floor')}
                          className="rounded-full border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                        >
                          Mở Sơ đồ bàn →
                        </button>
                      }
                    />
                  </div>
                </div>

                {/* Hàng 3: Chi tiết vận hành theo từng Role */}
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* Biểu đồ cơ cấu Đặt bàn + Danh sách đặt bàn sắp tới */}
                  <div className="lg:col-span-5">
                    <DonutChartCard
                      title="Cơ cấu Đặt bàn (Thường vs Chọn món)"
                      subtitle="Tỷ lệ khách giữ chỗ miễn phí so với đặt kèm món có cọc VietQR"
                      centerValue={`${activeRes.length}`}
                      centerLabel="Lịch hẹn"
                      segments={[
                        { label: 'Đặt bàn thường (0đ)', value: stdResCount, color: '#231914' },
                        { label: 'Đặt bàn + Chọn món (30%)', value: preResCount, color: '#DC531F' },
                      ]}
                    />
                  </div>

                  {/* Bảng chi tiết theo Role (Manager thấy Lịch đặt bàn & Ca làm việc; Staff thấy Yêu cầu hỗ trợ & Đặt bàn) */}
                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-7">
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#231914]">
                          {isManager ? 'Lịch Đặt bàn & Ca trực sắp tới' : 'Việc cần xử lý ngay tại sàn'}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveModule('reservations')}
                        className="rounded-full bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#DC531F] hover:bg-[#FCECE4]"
                      >
                        Xem tất cả →
                      </button>
                    </div>

                    {activeRes.length === 0 && requests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-[#E6DACB] bg-[#FAF7F2]/60 py-10 text-center text-xs text-[#8A796E]">
                        Hiện tại vận hành ổn định — chưa có yêu cầu tồn đọng hay lịch đặt mới.
                      </div>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        {requests.slice(0, 3).map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3"
                          >
                            <div>
                              <span className="font-extrabold text-[#231914]">
                                {r.table?.name}
                              </span>{' '}
                              • Khách gọi: <b className="text-[#DC531F]">{r.type}</b>
                            </div>
                            <button
                              onClick={() => markRequestDone(r.id)}
                              className="rounded-xl bg-[#231914] px-3 py-1.5 font-bold text-white"
                            >
                              Đã phục vụ
                            </button>
                          </div>
                        ))}

                        {activeRes.slice(0, 4).map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EFE6DA] bg-[#FAF7F2] px-4 py-3"
                          >
                            <div>
                              <span className="font-mono font-extrabold text-[#DC531F]">
                                {r.code}
                              </span>{' '}
                              • <b className="text-[#231914]">{r.guestName}</b> ({r.guestCount}{' '}
                              khách • {r.zone})
                              <div className="mt-0.5 text-[11px] text-[#746358]">
                                {new Date(r.reservedAt).toLocaleString('vi-VN')} •{' '}
                                {r.type === 'PRE_ORDER'
                                  ? `Chọn món (Cọc ${formatVnd(r.depositAmount)})`
                                  : 'Đặt bàn thường'}
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                r.type === 'PRE_ORDER'
                                  ? 'bg-[#FCECE4] text-[#DC531F]'
                                  : 'bg-white text-[#231914]'
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ================= MODULE 1: SƠ ĐỒ BÀN TRỰC QUAN ================= */}
          {activeModule === 'floor' && (
            <>
              {/* Cảnh báo khách gọi nhanh */}
              {requests.length > 0 && (
                <div className="rounded-2xl border border-[#DC531F]/40 bg-[#FCECE4] p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#DC531F]">
                    <BellRing className="h-4 w-4" /> Khách gọi phục vụ nhanh ({requests.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {requests.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs shadow-sm"
                      >
                        <b>{r.table?.name}:</b>
                        <span className="font-semibold text-[#DC531F]">{r.type}</span>
                        <button
                          onClick={() => markRequestDone(r.id)}
                          className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white"
                        >
                          Xong
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-6 xl:grid-cols-12">
                {/* Bên trái (8/12): Khối điều khiển thống nhất (Tab Khu vực + Tìm kiếm + Trạng thái) & Sơ đồ Bàn */}
                <div className="xl:col-span-8">
                  <VisualFloorPlan
                    tables={(isManager ? tables : tables.filter((t) => t.status !== 'DISABLED')).filter(
                      (t) => !zoneFilter || t.zone === zoneFilter,
                    )}
                    selectedTableId={selectedTable?.id ?? null}
                    onSelect={handleSelectTable}
                    onOpenQr={(t) => {
                      if (isManager) setQrModalTable(t);
                    }}
                    showQrAction={isManager}
                    activeZoneFilter={zoneFilter}
                    onFocusZone={setZoneFilter}
                    topHeader={
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE7DC] px-4 pt-2 sm:px-5">
                        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
                          <button
                            type="button"
                            onClick={() => setZoneFilter(null)}
                            className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-3 text-xs font-bold outline-none transition ${
                              !zoneFilter ? 'text-[#231914]' : 'text-[#746358] hover:text-[#231914]'
                            }`}
                          >
                            <span>Tất cả khu</span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold tabular-nums ${
                                !zoneFilter
                                  ? 'bg-[#231914] text-white'
                                  : 'bg-[#F3ECE1] text-[#6B5A4E]'
                              }`}
                            >
                              {tables.length}
                            </span>
                            {!zoneFilter && (
                              <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-[#DC531F]" />
                            )}
                          </button>
                          {(zones.length > 0
                            ? zones.map((z) => z.name)
                            : Array.from(new Set(tables.map((t) => t.zone)))
                          ).map((zName) => {
                            const active = zoneFilter === zName;
                            const count = tables.filter((t) => t.zone === zName).length;
                            return (
                              <button
                                key={zName}
                                type="button"
                                onClick={() => setZoneFilter(active ? null : zName)}
                                className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-3 text-xs font-bold outline-none transition ${
                                  active
                                    ? 'text-[#DC531F]'
                                    : 'text-[#746358] hover:text-[#231914]'
                                }`}
                              >
                                <span>{zName}</span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold tabular-nums ${
                                    active
                                      ? 'bg-[#FCECE4] text-[#DC531F]'
                                      : 'bg-[#F3ECE1] text-[#6B5A4E]'
                                  }`}
                                >
                                  {count}
                                </span>
                                {active && (
                                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-[#DC531F]" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {isManager && (
                          <div className="flex shrink-0 items-center pb-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTable(null);
                                setTableModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC531F] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm shadow-[#DC531F]/20 hover:bg-[#B94114]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>{zoneFilter ? `Thêm vào ${zoneFilter}` : 'Thêm bàn'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    }
                  />
                </div>

                {/* Bên phải (4/12): Cột kéo hết chiều cao danh sách bàn để card Sticky trượt mượt theo khi cuộn */}
                <aside className="hidden xl:col-span-4 xl:block">
                  {renderTableDetailPanel(false)}
                </aside>
              </div>
            </>
          )}

          {/* ================= MODULE ĐẶT BÀN RIÊNG BIỆT ================= */}
          {activeModule === 'reservations' && (
            <ManagerReservationsModule
              token={session.token}
              isManager={isManager}
              reservations={reservations}
              tables={tables}
              staffList={staffList}
              schedules={schedules}
              onRefresh={loadAll}
              onFlash={flash}
            />
          )}

          {/* ================= MODULE 2: DUYỆT NGOẠI LỆ & ĐƠN HÀNG ================= */}
          {activeModule === 'approvals' && isManager && (
            <div className="space-y-6">
              <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-6">
                <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-rose-900">
                  <AlertTriangle className="h-5 w-5 text-rose-600" />
                  Yêu cầu Hủy / Giảm giá chờ Quản lý duyệt ({pendingApprovalsCount})
                </h2>
                {pendingApprovalsCount === 0 ? (
                  <p className="text-xs text-rose-700/80">
                    Hiện không có yêu cầu ngoại lệ nào cần duyệt.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {dashboard.pendingApprovals.map((adj: any) => (
                      <div
                        key={adj.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white p-4 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#231914]">
                            {adj.orderItem.batch.order.session.table.name}
                          </span>{' '}
                          • <b>{adj.action}</b> món{' '}
                          <span className="font-bold text-[#DC531F]">
                            {adj.orderItem.itemNameSnapshot}
                          </span>{' '}
                          • Lý do: {adj.reasonCode} (NV: {adj.requestedBy.fullName})
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => reviewApproval(adj.id, true)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white"
                          >
                            <Check className="h-3.5 w-3.5" /> Duyệt ngay
                          </button>
                          <button
                            onClick={() => reviewApproval(adj.id, false)}
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-4 py-2 font-bold text-white"
                          >
                            <X className="h-3.5 w-3.5" /> Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6">
                <h2 className="mb-4 font-display text-lg font-bold text-[#231914]">
                  Lịch sử Đơn hàng gần đây ({orders.length})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EFE6DA] text-[#8A796E]">
                      <tr>
                        <th className="py-2.5">Mã đơn</th>
                        <th className="py-2.5">Bàn</th>
                        <th className="py-2.5">Trạng thái</th>
                        <th className="py-2.5 text-right">Số món</th>
                        <th className="py-2.5 text-right">Tổng tiền</th>
                        <th className="py-2.5 text-right">Thời gian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F4EDE2]">
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td className="py-3 font-mono font-bold">{o.orderNumber}</td>
                          <td className="py-3 font-semibold">{o.session?.table?.name}</td>
                          <td className="py-3">
                            <span className="rounded-full bg-[#FAF7F2] px-2.5 py-1 text-[10px] font-bold">
                              {o.status}
                            </span>
                          </td>
                          <td className="py-3 text-right font-semibold tabular-nums">
                            {o.batches?.reduce((s: number, b: any) => s + b.items.length, 0) || 0} món
                          </td>
                          <td className="py-3 text-right font-bold tabular-nums text-[#DC531F]">
                            {formatVnd(o.total)}
                          </td>
                          <td className="py-3 text-right tabular-nums text-[#8A796E]">
                            {new Date(o.createdAt).toLocaleString('vi-VN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= MODULE 3: THỰC ĐƠN & BÁO HẾT MÓN (TO RÕ, DỄ THAO TÁC) ================= */}
          {activeModule === 'menu' && (() => {
            const menuCategories = ['Tất cả', ...Array.from(new Set(menuItems.map((m) => m.category)))];
            const q = menuSearch.trim().toLowerCase();
            const filteredMenuItems = menuItems.filter((m) => {
              if (menuCategoryFilter !== 'Tất cả' && m.category !== menuCategoryFilter) return false;
              if (menuStatusFilter === 'AVAILABLE' && !m.isAvailable) return false;
              if (menuStatusFilter === 'OUT' && m.isAvailable) return false;
              if (q && !`${m.name} ${m.category} ${m.description || ''}`.toLowerCase().includes(q)) {
                return false;
              }
              return true;
            });

            return (
              <div className="space-y-4">
                {/* Thanh công cụ tìm kiếm, lọc & nút Thêm món mới gọn gàng */}
                <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-1 flex-wrap items-center gap-2.5">
                      <div className="relative w-full sm:w-72">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
                        <input
                          value={menuSearch}
                          onChange={(e) => setMenuSearch(e.target.value)}
                          placeholder={`Tìm trong ${menuItems.length} món...`}
                          className="h-9 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] pl-9 pr-3 text-xs font-medium text-[#231914] outline-none transition focus:border-[#DC531F] focus:bg-white"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { id: 'ALL', label: `Tất cả (${menuItems.length})` },
                          {
                            id: 'AVAILABLE',
                            label: `Đang bán (${menuItems.filter((x) => x.isAvailable).length})`,
                          },
                          {
                            id: 'OUT',
                            label: `Tạm hết (${menuItems.filter((x) => !x.isAvailable).length})`,
                          },
                        ] as const).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setMenuStatusFilter(st.id)}
                            className={`h-9 rounded-full px-3.5 text-xs font-bold transition ${
                              menuStatusFilter === st.id
                                ? 'bg-[#231914] text-white'
                                : 'bg-[#FAF7F2] text-[#6B5B51] hover:bg-[#EFE6DA]'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {isManager && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMenuItem(null);
                          setMenuModalOpen(true);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#DC531F] px-4 text-xs font-extrabold text-white shadow-sm shadow-[#DC531F]/25 transition hover:bg-[#B94114]"
                      >
                        <Plus className="h-4 w-4" /> Thêm món mới
                      </button>
                    )}
                  </div>

                  {/* Hàng lọc Danh mục */}
                  <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto border-t border-[#F3ECE1] pt-3">
                    {menuCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setMenuCategoryFilter(cat)}
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          menuCategoryFilter === cat
                            ? 'bg-[#DC531F] text-white'
                            : 'bg-[#FAF7F2] text-[#6B5B51] hover:bg-[#EFE6DA]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Danh sách món ăn dạng List thẳng hàng, dễ quản lý */}
                <div className="overflow-hidden rounded-2xl border border-[#E8DDD0] bg-white shadow-sm">
                  {filteredMenuItems.length === 0 ? (
                    <div className="py-14 text-center text-sm text-[#8A796E]">
                      Không có món nào khớp với bộ lọc hiện tại.
                    </div>
                  ) : (
                    <>
                      {/* Tiêu đề cột (Desktop) */}
                      <div
                        className={`hidden items-center gap-4 border-b border-[#EFE6DA] bg-[#FAF7F2] px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-[#8A796E] lg:grid ${
                          isManager
                            ? 'lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1.1fr)_165px_125px_210px]'
                            : 'lg:grid-cols-[minmax(0,2.5fr)_minmax(0,1.2fr)_165px_135px]'
                        }`}
                      >
                        <span>Món ăn / Đồ uống</span>
                        <span>Danh mục</span>
                        <span className="text-right">Giá bán</span>
                        <span className="text-center">Trạng thái</span>
                        {isManager && <span className="text-right">Thao tác</span>}
                      </div>

                      <div className="divide-y divide-[#F3ECE1]">
                        {filteredMenuItems.map((m) => (
                          <div
                            key={m.id}
                            className={`flex flex-col gap-3 px-4 py-3.5 transition lg:grid lg:items-center lg:gap-4 lg:px-5 ${
                              isManager
                                ? 'lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1.1fr)_165px_125px_210px]'
                                : 'lg:grid-cols-[minmax(0,2.5fr)_minmax(0,1.2fr)_165px_135px]'
                            } ${
                              m.isAvailable
                                ? 'hover:bg-[#FAF7F2]/60'
                                : 'bg-rose-50/35 hover:bg-rose-50/60'
                            }`}
                          >
                            {/* Cột 1: Ảnh (bấm phóng to) + Tên món + Mô tả ngắn */}
                            <div className="flex min-w-0 items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  const idx = filteredMenuItems.findIndex((x) => x.id === m.id);
                                  setPreviewMenuState({
                                    items: filteredMenuItems,
                                    index: idx >= 0 ? idx : 0,
                                  });
                                }}
                                title="Bấm để xem ảnh lớn"
                                className="group relative h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-[#EFE6DA] bg-[#F3ECE1] transition hover:border-[#DC531F]"
                              >
                                <img
                                  src={
                                    m.imageUrl ||
                                    'https://placehold.co/100x100/F3ECE1/231914?text=Food'
                                  }
                                  alt={m.name}
                                  className={`h-full w-full object-cover transition duration-200 group-hover:scale-110 ${
                                    !m.isAvailable ? 'grayscale opacity-60' : ''
                                  }`}
                                />
                                <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                                  <ZoomIn className="h-4 w-4 text-white" />
                                </span>
                              </button>
                              <div className="min-w-0">
                                <div className="truncate text-sm font-extrabold text-[#231914]">
                                  {m.name}
                                </div>
                                {m.description && (
                                  <div className="truncate text-xs text-[#8A796E]">
                                    {m.description}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Cột 2: Danh mục */}
                            <div className="flex items-center">
                              <span className="inline-flex rounded-full bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-bold text-[#5E4E45] ring-1 ring-[#E8DDD0]">
                                {m.category}
                              </span>
                            </div>

                            {/* Cột 3: Giá bán hoặc sửa giá inline */}
                            <div className="flex items-center justify-between lg:justify-end">
                              <span className="text-xs font-semibold text-[#8A796E] lg:hidden">
                                Giá bán
                              </span>
                              {editingPriceId === m.id ? (
                                <div className="flex items-center gap-1.5">
                                  <div className="w-28">
                                    <MoneyInput
                                      value={editingPriceVal}
                                      onChange={setEditingPriceVal}
                                      suffix="đ"
                                      className="border-2 border-[#DC531F] py-1 text-xs text-[#231914]"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => saveMenuPrice(m.id)}
                                    className="h-7 rounded-lg bg-[#DC531F] px-2.5 text-[11px] font-bold text-white hover:bg-[#B94114]"
                                  >
                                    Lưu
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPriceId(null)}
                                    className="h-7 rounded-lg border border-[#DFD4C5] bg-white px-2 text-[11px] font-semibold text-[#5E4E45]"
                                  >
                                    Hủy
                                  </button>
                                </div>
                              ) : (
                                <div className="text-right tabular-nums">
                                  <span className="font-display text-sm font-extrabold text-[#DC531F]">
                                    {formatVnd(m.price)}
                                  </span>
                                  <span className="ml-1 text-[11px] font-medium text-[#8A796E]">
                                    /{m.unit || 'Phần'}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Cột 4: Công tắc Đang bán / Tạm hết (chỉ Manager/Admin được gạt; Staff chỉ xem) */}
                            <div className="flex items-center justify-between lg:justify-center">
                              <span className="text-xs font-semibold text-[#8A796E] lg:hidden">
                                Trạng thái
                              </span>
                              {isManager ? (
                                <button
                                  type="button"
                                  onClick={() => toggleMenuAvailability(m)}
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                                    m.isAvailable
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                      : 'border-rose-200 bg-rose-100 text-rose-700 hover:bg-rose-200'
                                  }`}
                                >
                                  <span
                                    className={`relative inline-flex h-3.5 w-6 items-center rounded-full transition ${
                                      m.isAvailable ? 'bg-emerald-500' : 'bg-rose-400'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white transition ${
                                        m.isAvailable ? 'translate-x-3' : 'translate-x-0.5'
                                      }`}
                                    />
                                  </span>
                                  {m.isAvailable ? 'Đang bán' : 'Tạm hết'}
                                </button>
                              ) : (
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                    m.isAvailable
                                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                      : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                                  }`}
                                >
                                  <span
                                    className={`h-2 w-2 rounded-full ${
                                      m.isAvailable ? 'bg-emerald-500' : 'bg-rose-500'
                                    }`}
                                  />
                                  {m.isAvailable ? 'Đang bán' : 'Tạm hết'}
                                </span>
                              )}
                            </div>

                            {/* Cột 5: Thao tác gọn */}
                            {isManager && (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleMenuConfirm(m)}
                                  title="Bật/tắt lọc ngầm xác nhận trước khi gửi bếp"
                                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition ${
                                    m.requireConfirm
                                      ? 'border-[#DC531F]/50 bg-[#FCECE4] text-[#DC531F]'
                                      : 'border-[#E6DACD] bg-white text-[#6B5B51] hover:border-[#231914] hover:text-[#231914]'
                                  }`}
                                >
                                  <ShieldAlert className="h-3 w-3" />
                                  {m.requireConfirm ? 'Lọc: Bật' : 'Lọc: Tắt'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPriceId(m.id);
                                    setEditingPriceVal(Number(m.price) || 0);
                                  }}
                                  title="Sửa giá nhanh"
                                  aria-label={`Sửa giá ${m.name}`}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E6DACD] bg-white text-[#5E4E45] transition hover:border-[#DC531F] hover:text-[#DC531F]"
                                >
                                  <Tag className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMenuItem(m);
                                    setMenuModalOpen(true);
                                  }}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6DACD] bg-white px-2.5 text-xs font-bold text-[#231914] transition hover:border-[#231914] hover:bg-[#231914] hover:text-white"
                                >
                                  <Pencil className="h-3 w-3" /> Sửa
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ================= MODULE 4A: QUẢN LÝ NHÂN SỰ DƯỚI QUYỀN (RIÊNG BIỆT) ================= */}
          {activeModule === 'staff' && isManager && (
            <ManagerStaffModule
              token={session.token}
              actorRole={session.user.role}
              staffList={staffList}
              onRefresh={loadAll}
              onFlash={flash}
            />
          )}

          {/* ================= MODULE 4B: PHÂN LỊCH LÀM VIỆC (PHÂN CA TAY + IMPORT EXCEL) ================= */}
          {activeModule === 'hr' && isManager && (
            <ManagerHrRosterModule
              token={session.token}
              actorRole={session.user.role}
              staffList={staffList}
              schedules={schedules}
              onRefresh={loadAll}
              onFlash={flash}
            />
          )}

          {/* ================= MODULE KHU VỰC & KHÔNG GIAN RIÊNG BIỆT ================= */}
          {activeModule === 'zones' && isManager && (
            <ZoneSpaceStrip
              token={session.token}
              zones={zones}
              tableCounts={tables.reduce<Record<string, number>>((acc, t) => {
                acc[t.zone] = (acc[t.zone] || 0) + 1;
                return acc;
              }, {})}
              onSelectZoneFilter={(zName) => {
                if (zName) {
                  setZoneFilter(zName);
                  setActiveModule('floor');
                }
              }}
              onChanged={(msg) => {
                flash(msg);
                loadAll();
              }}
            />
          )}

          {/* ================= MODULE DOANH THU, MÓN ĐÃ GỌI & GIAO DỊCH ================= */}
          {activeModule === 'report' && isManager && (
            <DailySalesReportModule
              token={session.token}
              isAdmin={session.user.role === 'ADMIN'}
              refreshSignal={reportTick}
              onFlash={flash}
            />
          )}

          {/* ================= MODULE IN MÃ QR BÀN ================= */}
          {activeModule === 'qr' && isManager && (
            <ManagerQrPrintModule
              token={session.token}
              tables={tables}
              isManager={isManager}
              onRefresh={loadAll}
              onFlash={flash}
            />
          )}

          {/* ================= MODULE 5: CẤU HÌNH UNDO & LỌC NGẦM ================= */}
          {activeModule === 'config' && isManager && (
            <div className="max-w-2xl rounded-3xl border border-[#E8DDD0] bg-white p-7 shadow-sm">
              <h2 className="mb-5 flex items-center gap-2 font-display text-2xl font-bold text-[#231914]">
                <Settings className="h-5 w-5 text-[#DC531F]" />
                Cấu hình Đệm Hoàn tác Undo &amp; Ngưỡng Lọc ngầm (MGR-08)
              </h2>
              <div className="space-y-5 text-sm">
                <div>
                  <label className="font-semibold text-[#5E4E45]">
                    Thời gian đệm Hoàn tác Undo cho đơn QR (giây, 0 = tắt)
                  </label>
                  <div className="mt-1">
                    <MoneyInput
                      value={undoSeconds}
                      onChange={setUndoSeconds}
                      max={60}
                      suffix="giây"
                      className="bg-[#FAF7F2] py-3 text-sm text-[#231914]"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-[#5E4E45]">
                    Ngưỡng lọc ngầm món giá cao chờ NV xác nhận (VNĐ)
                  </label>
                  <div className="mt-1">
                    <MoneyInput
                      value={highValueThreshold}
                      onChange={setHighValueThreshold}
                      suffix="VNĐ"
                      className="bg-[#FAF7F2] py-3 text-sm text-[#231914]"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-[#5E4E45]">
                    Hạn mức Nhân viên tự hủy trước khi xuất tạm tính (VNĐ)
                  </label>
                  <div className="mt-1">
                    <MoneyInput
                      value={staffVoidLimit}
                      onChange={setStaffVoidLimit}
                      suffix="VNĐ"
                      className="bg-[#FAF7F2] py-3 text-sm text-[#231914]"
                    />
                  </div>
                </div>
                <button
                  onClick={saveConfig}
                  className="w-full rounded-xl bg-[#DC531F] py-4 text-base font-bold text-white shadow-md shadow-[#DC531F]/20 hover:bg-[#B94114]"
                >
                  Lưu cấu hình vận hành (Áp dụng ngay)
                </button>
              </div>
            </div>
          )}

          {/* ================= MODULE: LỊCH CA CỦA TÔI (CHO NHÂN VIÊN STAFF) ================= */}
          {activeModule === 'my_schedule' && (
            <MyScheduleModule
              token={session.token}
              currentUserId={session.user.id}
              schedules={schedules}
              onRefresh={loadAll}
              onFlash={flash}
            />
          )}
        </main>
      </div>

      {/* BOTTOM TAB BAR CHO MOBILE & IPAD (lg:hidden) */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#E8DDD0] bg-white/95 px-2 pt-2 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-around">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveModule(item.id)}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-bold transition ${
                  active ? 'text-[#DC531F]' : 'text-[#746358]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.shortLabel}</span>
                {item.badge ? (
                  <span className="absolute right-1 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC531F] px-1 text-[9px] font-extrabold text-white">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* SLIDE-OUT DRAWER CHO MOBILE & IPAD */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-sm lg:hidden"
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
                    Manager Workspace
                  </div>
                </div>
                <button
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
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-bold ${
                        active ? 'bg-[#DC531F] text-white' : 'text-[#5E4E45] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.badge ? (
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#DC531F]">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-[#EFE6DA] pt-4">
              <Link
                to="/kds"
                className="flex w-full items-center gap-2 rounded-xl border border-[#E8DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-bold text-[#231914]"
              >
                <Printer className="h-4 w-4 text-[#DC531F]" /> Mở KDS &amp; In 80mm
              </Link>
              {session.user.role === 'ADMIN' && (
                <Link
                  to="/admin"
                  className="flex w-full items-center justify-center rounded-xl bg-[#231914] py-2.5 text-xs font-bold text-white"
                >
                  Sang Trang Chủ Quán (Admin)
                </Link>
              )}
              <button
                onClick={logout}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-bold text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" /> Đổi tài khoản / Thoát
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM SHEET CHI TIẾT BÀN KHI BẤM VÀO BÀN TRÊN MOBILE / IPAD (< xl) */}
      {mobileTableSheetOpen && selectedTable && (
        <div
          onClick={() => setMobileTableSheetOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4 xl:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] border border-[#E8DDD0] bg-white shadow-2xl sm:rounded-[2rem]"
          >
            {renderTableDetailPanel(true)}
          </div>
        </div>
      )}

      {/* Modal Thêm / Sửa Bàn */}
      {tableModalOpen && (
        <TableFormModal
          token={session.token}
          existingZones={Array.from(
            new Set([...zones.map((z) => z.name), ...tables.map((t) => t.zone)]),
          )}
          initialTable={editingTable}
          lockedZone={!editingTable ? zoneFilter : null}
          defaultCapacity={(() => {
            if (editingTable || !zoneFilter) return 4;
            const z = zones.find((x) => x.name === zoneFilter);
            const nums = (z?.capacityText || '').match(/\d+/g)?.map(Number) || [];
            if (nums.length > 0) return nums[nums.length - 1];
            return zoneFilter.toUpperCase().includes('VIP') ? 12 : 4;
          })()}
          onClose={() => setTableModalOpen(false)}
          onSaved={(msg) => {
            flash(msg);
            loadAll();
          }}
        />
      )}

      {/* Modal Gọi món hộ trực tiếp tại chỗ (không cần mở tab mới) */}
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
            flash(msg);
            loadAll();
          }}
        />
      )}

      {/* Modal Thêm / Sửa món cho Manager (ẩn COGS nếu không phải Admin) */}
      {menuModalOpen && (
        <MenuItemFormModal
          token={session.token}
          showCogs={session.user.role === 'ADMIN'}
          existingCategories={Array.from(new Set(menuItems.map((m) => m.category)))}
          initialItem={editingMenuItem}
          onClose={() => setMenuModalOpen(false)}
          onSaved={(msg) => {
            flash(msg);
            loadAll();
          }}
        />
      )}

      {/* Lightbox xem ảnh món lớn trong danh sách thực đơn */}
      {previewMenuState && (
        <MenuImageLightbox
          items={previewMenuState.items}
          index={previewMenuState.index}
          onChangeIndex={(next) =>
            setPreviewMenuState((prev) => (prev ? { ...prev, index: next } : null))
          }
          onClose={() => setPreviewMenuState(null)}
        />
      )}

      {/* Modal QR Bàn (chỉ dành cho Quản lý / Admin) */}
      {qrModalTable && isManager && (
        <div
          onClick={() => setQrModalTable(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[#E8DDD0] bg-[#FAF7F2] p-6 text-center shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#DC531F]">
                Mã QR Dán Bàn
              </span>
              <button
                onClick={() => setQrModalTable(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#231914]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-[#231914]">
              {qrModalTable.name}
            </div>
            <div className="text-xs text-[#746358]">
              {qrModalTable.zone} • {qrModalTable.status}
            </div>
            <div className="mx-auto my-5 w-52 rounded-2xl border border-[#E8DDD0] bg-white p-3 shadow-sm">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
                  `${window.location.origin}/menu/${qrModalTable.qrToken}`,
                )}`}
                alt={`QR ${qrModalTable.name}`}
                className="w-full rounded-lg"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => copyQrLink(qrModalTable.qrToken)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DFD4C5] bg-white py-2.5 text-xs font-bold text-[#231914]"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Link
              </button>
              <a
                href={`/menu/${qrModalTable.qrToken}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] py-2.5 text-xs font-bold text-white"
              >
                Mở Menu Bàn <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
      {/* Trung tâm Thông báo Web đồng bộ Mobile */}
      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        roleLabel={session.user.role}
        items={(() => {
          const list: WebNotificationItem[] = [];
          serverNotifications.forEach((n) =>
            list.push({
              id: `srv-${n.id}`,
              title: n.title || 'Thông báo lịch làm việc',
              message: n.body || '',
              category: 'schedule',
              timeLabel: n.createdAt
                ? new Date(n.createdAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Mới',
              actionLabel: 'Xem lịch ca',
              onAction: () => {
                apiFetch(`/notifications/${n.id}/read`, {
                  method: 'PATCH',
                  token: session.token,
                }).catch(() => {});
                if (isManager) {
                  setActiveModule('hr');
                } else {
                  navigate('/profile');
                }
              },
            }),
          );
          requests.forEach((r) =>
            list.push({
              id: `req-${r.id}`,
              title: `${r.table?.name || 'Bàn'} gọi phục vụ nhanh`,
              message: `Khách yêu cầu: ${r.type}`,
              category: 'urgent',
              timeLabel: 'Đang chờ',
              actionLabel: 'Mở sơ đồ bàn',
              onAction: () => setActiveModule('floor'),
            }),
          );
          if (isManager && dashboard?.pendingApprovals?.length) {
            dashboard.pendingApprovals.forEach((a: any) =>
              list.push({
                id: `app-${a.id}`,
                title: `Yêu cầu ngoại lệ ${a.type}`,
                message: `Lý do: ${a.reason || 'Chờ quản lý duyệt'}`,
                category: 'urgent',
                timeLabel: 'Chờ duyệt',
                actionLabel: 'Duyệt ngay',
                onAction: () => setActiveModule('approvals'),
              }),
            );
          }
          const todayIso = new Date().toISOString().slice(0, 10);
          const schedIds = new Set(
            schedules.filter((s) => s.workDate === todayIso).map((s) => s.userId || s.user?.id),
          );
          const unsched = isManager
            ? staffList.filter(
                (u) =>
                  u.isActive !== false &&
                  (u.role === 'STAFF' || u.role === 'KDS') &&
                  !schedIds.has(u.id),
              )
            : [];
          if (unsched.length > 0) {
            list.push({
              id: `unsched-${todayIso}`,
              title: `${unsched.length} nhân sự chưa có lịch hôm nay`,
              message: unsched.map((u) => u.fullName).join(', '),
              category: 'schedule',
              timeLabel: todayIso,
              actionLabel: 'Xếp ca ngay',
              onAction: () => setActiveModule('hr'),
            });
          }
          reservations
            .filter((r) => r.status === 'PENDING_DEPOSIT' || r.status === 'CONFIRMED')
            .slice(0, 5)
            .forEach((r) =>
              list.push({
                id: `res-${r.id}`,
                title: `Đặt bàn ${r.code} • ${r.guestName} (${r.guestCount} khách)`,
                message: `Khu ${r.zone} • ${
                  r.type === 'PRE_ORDER'
                    ? `Kèm món (Cọc ${formatVnd(r.depositAmount)})`
                    : 'Bàn thường 0đ'
                }`,
                category: 'booking',
                timeLabel: r.status === 'PENDING_DEPOSIT' ? 'Chờ cọc' : 'Đã xác nhận',
                actionLabel: 'Quản lý đặt bàn',
                onAction: () => setActiveModule('reservations'),
              }),
            );
          return list;
        })()}
      />
    </div>
  );
}
