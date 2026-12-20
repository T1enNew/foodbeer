import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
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
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Tag,
  Trash2,
  UserPlus,
  UtensilsCrossed,
  Wine,
  X,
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
import TableFormModal, { EditableTable } from '@/components/TableFormModal';
import MoneyInput from '@/components/MoneyInput';
import SoftIconSidebar from '@/components/SoftIconSidebar';
import ManagerReservationsModule from '@/components/ManagerReservationsModule';
import ZoneSpaceStrip, { ZoneSpaceItem } from '@/components/ZoneSpaceStrip';
import { DonutChartCard, VerticalBarChartCard } from '@/components/DashboardCharts';

type ManagerModule = 'overview' | 'floor' | 'reservations' | 'approvals' | 'menu' | 'hr' | 'config';

const SHIFT_PRESETS = [
  { name: 'Ca Sáng', start: '09:30', end: '17:30' },
  { name: 'Ca Chiều', start: '14:00', end: '22:00' },
  { name: 'Ca Tối', start: '17:00', end: '23:30' },
  { name: 'Ca Gãy', start: '10:30', end: '14:30' },
];

export default function ManagerWorkspacePage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<StoredSession | null>(() => getStoredSession());
  const [activeModule, setActiveModule] = useState<ManagerModule>('overview');

  const [tables, setTables] = useState<FloorTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [mobileTableSheetOpen, setMobileTableSheetOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [qrModalTable, setQrModalTable] = useState<FloorTable | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<EditableTable | null>(null);
  const [zones, setZones] = useState<ZoneSpaceItem[]>([]);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);

  // Cấu hình vận hành ca (MGR-08)
  const [undoSeconds, setUndoSeconds] = useState(20);
  const [highValueThreshold, setHighValueThreshold] = useState(200000);
  const [staffVoidLimit, setStaffVoidLimit] = useState(50000);

  // Form xếp lịch làm việc nhân viên (MGR-10)
  const [schedUserId, setSchedUserId] = useState('');
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedShiftName, setSchedShiftName] = useState('Ca Chiều');
  const [schedStart, setSchedStart] = useState('14:00');
  const [schedEnd, setSchedEnd] = useState('22:00');
  const [schedNote, setSchedNote] = useState('');

  // Form thêm nhân viên nhanh
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'STAFF' | 'KDS'>('STAFF');

  // Sửa giá món inline, lọc tìm kiếm thực đơn & Modal Thêm/Sửa món
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState<number>(0);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState('Tất cả');
  const [menuStatusFilter, setMenuStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'OUT'>('ALL');
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState<EditableMenuItem | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const isManager = session?.user.role === 'MANAGER' || session?.user.role === 'ADMIN';

  const loadAll = useCallback(async () => {
    if (!session) return;
    try {
      const [tablesData, reqData, menuData, resData] = await Promise.all([
        apiFetch<FloorTable[]>('/tables'),
        apiFetch<any[]>('/tables/quick-requests', { token: session.token }),
        apiFetch<any[]>('/menu/internal', { token: session.token }),
        apiFetch<any[]>('/reservations', { token: session.token }).catch(() => []),
      ]);
      setTables(tablesData);
      setRequests(reqData);
      setMenuItems(menuData);
      setReservations(resData);

      if (!selectedTableId && tablesData.length > 0) {
        const occupied = tablesData.find((t) => t.status !== 'EMPTY') || tablesData[0];
        setSelectedTableId(occupied.id);
      }

      if (isManager) {
        const [dashData, ordersData, usersData, schedData, zoneData] = await Promise.all([
          apiFetch<any>('/admin/dashboard', { token: session.token }),
          apiFetch<any[]>('/admin/orders?limit=25', { token: session.token }),
          apiFetch<any[]>('/admin/users', { token: session.token }),
          apiFetch<any[]>('/admin/schedules', { token: session.token }),
          apiFetch<ZoneSpaceItem[]>('/zones', { token: session.token }).catch(() => []),
        ]);
        setDashboard(dashData);
        setOrders(ordersData);
        setStaffList(usersData);
        setSchedules(schedData);
        setZones(zoneData);
        if (!schedUserId) {
          const firstStaff = usersData.find((u) => u.role === 'STAFF' || u.role === 'KDS');
          if (firstStaff) setSchedUserId(firstStaff.id);
        }
        if (dashData?.branch) {
          setUndoSeconds(dashData.branch.undoSeconds);
          setHighValueThreshold(dashData.branch.highValueThreshold);
          setStaffVoidLimit(dashData.branch.staffVoidLimit);
        }
      }
    } catch {
      // keep existing UI state
    }
  }, [session, isManager, selectedTableId, schedUserId]);

  useEffect(() => {
    if (!session) return;
    loadAll();
    const socket = createRealtimeSocket();
    const refresh = () => loadAll();
    socket.on('tables:updated', refresh);
    socket.on('order:updated', refresh);
    socket.on('approvals:updated', refresh);
    socket.on('requests:updated', refresh);
    socket.on('menu:updated', refresh);
    socket.on('config:updated', refresh);
    return () => {
      socket.disconnect();
    };
  }, [session, loadAll]);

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
      body: JSON.stringify({ guestCount: 4 }),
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
    flash('Đã xác nhận món giá cao & bắn xuống Bếp/Bar!');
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

  // ===== ACTIONS: NHÂN SỰ & XẾP LỊCH LÀM VIỆC (MGR-10, MGR-11) =====
  const createSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedUserId) return;
    await apiFetch('/admin/schedules', {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({
        userId: schedUserId,
        workDate: schedDate,
        shiftName: schedShiftName,
        startTime: schedStart,
        endTime: schedEnd,
        note: schedNote || undefined,
      }),
    });
    setSchedNote('');
    flash(`Đã xếp lịch ${schedShiftName} (${schedStart} – ${schedEnd}) thành công!`);
    loadAll();
  };

  const updateScheduleStatus = async (id: string, status: string) => {
    await apiFetch(`/admin/schedules/${id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ status }),
    });
    loadAll();
  };

  const updateScheduleBonusPenalty = async (id: string, field: 'bonus' | 'penalty', current: number) => {
    const input = window.prompt(
      field === 'bonus' ? 'Nhập tiền thưởng ca (VNĐ):' : 'Nhập tiền phạt đi trễ/lỗi (VNĐ):',
      String(current),
    );
    if (input === null) return;
    const num = Math.max(0, Number(input) || 0);
    await apiFetch(`/admin/schedules/${id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ [field]: num }),
    });
    flash('Đã cập nhật thưởng/phạt ca làm việc!');
    loadAll();
  };

  const deleteSchedule = async (id: string) => {
    await apiFetch(`/admin/schedules/${id}`, { method: 'DELETE', token: session.token });
    flash('Đã xóa lịch làm việc.');
    loadAll();
  };

  const createStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({
          username: newStaffUsername,
          password: '123456',
          fullName: newStaffName,
          role: newStaffRole,
        }),
      });
      setShowAddStaff(false);
      setNewStaffUsername('');
      setNewStaffName('');
      flash('Đã tạo tài khoản nhân viên mới (mật khẩu mặc định: 123456)!');
      loadAll();
    } catch (err: any) {
      flash(err.message);
    }
  };

  const exportTimesheetCsv = () => {
    const header = ['Ngay', 'Nhan vien', 'Vai tro', 'Ca', 'Gio bat dau', 'Gio ket thuc', 'Trang thai', 'Thuong', 'Phat', 'Ghi chu'];
    const rows = schedules.map((s) => [
      s.workDate,
      s.user?.fullName || '',
      s.user?.role || '',
      s.shiftName,
      s.startTime,
      s.endTime,
      s.status,
      s.bonus || 0,
      s.penalty || 0,
      (s.note || '').replace(/,/g, ';'),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bang-cong-foodbeer-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Đã xuất file Bảng công CSV (mở trực tiếp bằng Excel)!');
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
    { id: 'floor', label: 'Sơ đồ Bàn trực quan', shortLabel: 'Bàn', icon: LayoutGrid, badge: requests.length },
    {
      id: 'reservations',
      label: 'Quản lý Đặt bàn',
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
    { id: 'menu', label: 'Thực đơn & Hết món', shortLabel: 'Menu', icon: UtensilsCrossed },
    { id: 'hr', label: 'Nhân sự & Lịch làm việc', shortLabel: 'Nhân sự', icon: CalendarClock, managerOnly: true },
    { id: 'config', label: 'Cấu hình Undo & Lọc', shortLabel: 'Cấu hình', icon: Settings, managerOnly: true },
  ];

  const visibleNavItems = navItems.filter((n) => !n.managerOnly || isManager);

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
            : 'sticky top-20 rounded-3xl border border-[#E5D9C8] bg-white p-5 shadow-md shadow-[#231914]/5'
        }
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#EFE6DA] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A796E]">
                {selectedTable.zone} • {selectedTable.capacity} chỗ
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${statusPill.cls}`}>
                {statusPill.text}
              </span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-[#231914]">
              {selectedTable.name}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => setQrModalTable(selectedTable)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#D8CBB9] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              <QrCode className="h-3.5 w-3.5" /> Mã QR
            </button>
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
            <p className="text-sm font-bold text-[#231914]">Bàn đang bị vô hiệu hóa</p>
            <p className="mt-1 text-xs text-[#746358]">
              Bàn tạm ngưng phục vụ / bảo trì — không thể mở bàn và khóa đặt món qua QR.
            </p>
            {isManager && (
              <button
                onClick={() => toggleDisableTable(selectedTable)}
                className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" /> Kích hoạt lại bàn này
              </button>
            )}
          </div>
        ) : selectedTable.status === 'EMPTY' ? (
          <div className="py-6 text-center">
            <p className="text-sm text-[#746358]">
              Bàn đang trống — Mã QR hiện chỉ cho xem thực đơn (0 PIN).
            </p>
            <button
              onClick={() => openTable(selectedTable.id)}
              className="mt-4 w-full rounded-xl bg-[#231914] py-3.5 text-sm font-bold text-white hover:bg-black"
            >
              Mở phiên bàn &amp; Kích hoạt QR
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-[#FAF7F2] p-3.5">
              <div>
                <div className="text-[11px] text-[#8A796E]">Mã hóa đơn</div>
                <div className="font-mono text-sm font-bold">
                  {selectedTable.activeOrder?.orderNumber}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#8A796E]">Tạm tính</div>
                <div className="font-display text-xl font-extrabold text-[#DC531F]">
                  {formatVnd(selectedTable.activeOrder?.total || 0)}
                </div>
              </div>
            </div>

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
                <div className="py-4 text-center text-xs text-[#8A796E]">
                  Chưa có món nào được đặt cho bàn này.
                </div>
              ) : (
                selectedItems.map((it) => (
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
                ))
              )}
            </div>

            {selectedTable.activeOrder && (
              <div className="space-y-2 border-t border-[#EFE6DA] pt-3">
                <div className="flex gap-2">
                  <button
                    onClick={() => printPreBill(selectedTable.activeOrder!.id)}
                    className="flex-1 rounded-xl border border-[#DC531F] bg-[#FCECE4] py-2.5 text-xs font-bold text-[#DC531F]"
                  >
                    Tạm tính 80mm
                  </button>
                  <button
                    onClick={() =>
                      payCash(selectedTable.activeOrder!.id, selectedTable.activeOrder!.total)
                    }
                    className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Thu tiền mặt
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
            )}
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
      {/* SIDEBAR SOFT UI ICON RAIL CHO MANAGER (sticky h-screen, có Hồ sơ & Đăng xuất) */}
      <SoftIconSidebar
        variant="light"
        session={session}
        items={visibleNavItems}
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
              <p className="hidden text-xs text-[#746358] sm:block">
                Quản lý vận hành ca trực — Tách biệt hoàn toàn khỏi tài chính COGS của Admin
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/kds"
              className="inline-flex items-center gap-1 rounded-full border border-[#E8DDD0] bg-white px-3 py-1.5 text-xs font-bold text-[#231914] lg:hidden"
            >
              <Printer className="h-3.5 w-3.5 text-[#DC531F]" /> KDS
            </Link>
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
                        <p className="text-xs text-[#746358]">
                          {isManager
                            ? 'Giám sát nhanh khách đặt bàn và lịch phân công nhân viên (COGS ẩn với Quản lý)'
                            : 'Theo dõi khách gọi phục vụ nhanh và lịch đặt bàn chuẩn bị đón'}
                        </p>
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
                {/* Bên trái (8/12): Thanh lọc Khu vực siêu gọn + Sơ đồ Bàn ngay đầu trang */}
                <div className="space-y-4 xl:col-span-8">
                  {isManager && (
                    <ZoneSpaceStrip
                      compact
                      token={session.token}
                      zones={zones}
                      tableCounts={tables.reduce<Record<string, number>>((acc, t) => {
                        acc[t.zone] = (acc[t.zone] || 0) + 1;
                        return acc;
                      }, {})}
                      selectedZoneFilter={zoneFilter}
                      onSelectZoneFilter={setZoneFilter}
                      onChanged={(msg) => {
                        flash(msg);
                        loadAll();
                      }}
                      rightAction={
                        <button
                          onClick={() => {
                            setEditingTable(null);
                            setTableModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#B94114]"
                        >
                          <Plus className="h-3.5 w-3.5" /> Thêm bàn
                        </button>
                      }
                    />
                  )}

                  <VisualFloorPlan
                    tables={zoneFilter ? tables.filter((t) => t.zone === zoneFilter) : tables}
                    selectedTableId={selectedTable?.id ?? null}
                    onSelect={handleSelectTable}
                    onOpenQr={(t) => setQrModalTable(t)}
                  />
                </div>

                {/* Bên phải (4/12): Panel chi tiết bàn cố định trên Desktop (>= xl) */}
                <div className="hidden xl:col-span-4 xl:block">
                  {renderTableDetailPanel(false)}
                </div>
              </div>
            </>
          )}

          {/* ================= MODULE ĐẶT BÀN RIÊNG BIỆT ================= */}
          {activeModule === 'reservations' && (
            <ManagerReservationsModule
              token={session.token}
              reservations={reservations}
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
                {/* Thanh công cụ tìm kiếm, lọc & nút Thêm món mới to rõ */}
                <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-[#231914]">
                        Quản lý Thực đơn &amp; Báo Hết món ({filteredMenuItems.length}/{menuItems.length} món)
                      </h2>
                      <p className="mt-0.5 text-sm text-[#746358]">
                        Gạt công tắc để báo Hết món tức thì • Đổi giá chỉ áp dụng lượt gọi mới (Price Snapshot)
                      </p>
                    </div>
                    {isManager && (
                      <button
                        onClick={() => {
                          setEditingMenuItem(null);
                          setMenuModalOpen(true);
                        }}
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#DC531F] px-5 py-3 text-sm font-bold text-white shadow-md shadow-[#DC531F]/25 transition hover:bg-[#B94114]"
                      >
                        <Plus className="h-4 w-4" /> Thêm món mới
                      </button>
                    )}
                  </div>

                  {/* Tìm kiếm + Lọc trạng thái + Lọc danh mục */}
                  <div className="mt-4 grid gap-3 md:grid-cols-12">
                    <div className="relative md:col-span-6">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A796E]" />
                      <input
                        value={menuSearch}
                        onChange={(e) => setMenuSearch(e.target.value)}
                        placeholder="Tìm nhanh theo tên món ăn, bia, danh mục..."
                        className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] py-2.5 pl-10 pr-4 text-sm text-[#231914] outline-none focus:border-[#DC531F] focus:bg-white"
                      />
                    </div>
                    <div className="flex gap-1.5 rounded-xl border border-[#E8DDD0] bg-[#FAF7F2] p-1 text-xs font-bold md:col-span-6">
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
                          onClick={() => setMenuStatusFilter(st.id)}
                          className={`flex-1 rounded-lg py-2 transition ${
                            menuStatusFilter === st.id
                              ? 'bg-[#231914] text-white shadow-sm'
                              : 'text-[#5E4E45] hover:bg-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
                    {menuCategories.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setMenuCategoryFilter(cat)}
                        className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                          menuCategoryFilter === cat
                            ? 'bg-[#DC531F] text-white'
                            : 'border border-[#E8DDD0] bg-[#FAF7F2] text-[#5E4E45] hover:border-[#DC531F]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Danh sách món ăn dạng Card rộng thoáng, nút bấm to rõ */}
                {filteredMenuItems.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-14 text-center text-sm text-[#8A796E]">
                    Không có món nào khớp với bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredMenuItems.map((m) => (
                      <div
                        key={m.id}
                        className={`flex flex-col justify-between rounded-3xl border bg-white p-4 shadow-sm transition sm:p-5 ${
                          m.isAvailable
                            ? 'border-[#E8DDD0] hover:border-[#DC531F]/40'
                            : 'border-rose-200 bg-rose-50/30'
                        }`}
                      >
                        {/* Phần trên: Ảnh lớn + Tên món + Giá to + Công tắc Đang bán/Hết món */}
                        <div className="flex items-start gap-4">
                          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-[#F3ECE1]">
                            <img
                              src={m.imageUrl || 'https://placehold.co/120x120/F3ECE1/231914?text=Food'}
                              alt={m.name}
                              className={`h-full w-full object-cover ${!m.isAvailable ? 'grayscale opacity-60' : ''}`}
                            />
                            {!m.isAvailable && (
                              <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[10px] font-extrabold uppercase text-white">
                                Hết món
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF7F2] px-2.5 py-0.5 text-[11px] font-bold text-[#746358]">
                                  {m.station === 'BAR' ? (
                                    <Wine className="h-3 w-3 text-[#DC531F]" />
                                  ) : (
                                    <Flame className="h-3 w-3 text-[#DC531F]" />
                                  )}
                                  {m.station === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'} • {m.category}
                                </span>
                                <h3 className="mt-1 font-display text-base font-bold leading-snug text-[#231914]">
                                  {m.name}
                                </h3>
                              </div>

                              {/* Công tắc gạt Đang bán / Tạm hết cực trực quan */}
                              <button
                                type="button"
                                onClick={() => toggleMenuAvailability(m)}
                                className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                                  m.isAvailable
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'border-rose-200 bg-rose-100 text-rose-700 hover:bg-rose-200'
                                }`}
                              >
                                <span
                                  className={`relative inline-flex h-4 w-7 items-center rounded-full transition ${
                                    m.isAvailable ? 'bg-emerald-500' : 'bg-rose-400'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-3 w-3 transform rounded-full bg-white transition ${
                                      m.isAvailable ? 'translate-x-3.5' : 'translate-x-0.5'
                                    }`}
                                  />
                                </span>
                                {m.isAvailable ? 'Đang bán' : 'Tạm hết'}
                              </button>
                            </div>

                            {/* Giá bán hoặc ô sửa giá nhanh (căn phải + tự format dấu chấm) */}
                            {editingPriceId === m.id ? (
                              <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                                <div className="w-40">
                                  <MoneyInput
                                    value={editingPriceVal}
                                    onChange={setEditingPriceVal}
                                    suffix="VNĐ"
                                    className="border-2 border-[#DC531F] py-1.5 text-sm text-[#231914]"
                                  />
                                </div>
                                <button
                                  onClick={() => saveMenuPrice(m.id)}
                                  className="rounded-xl bg-[#DC531F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#B94114]"
                                >
                                  Lưu giá
                                </button>
                                <button
                                  onClick={() => setEditingPriceId(null)}
                                  className="rounded-xl border border-[#DFD4C5] px-3 py-2 text-xs font-semibold text-[#5E4E45]"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <div className="mt-2 flex items-baseline justify-end gap-1.5 text-right">
                                <span className="font-display text-lg font-extrabold tabular-nums text-[#DC531F]">
                                  {formatVnd(m.price)}
                                </span>
                                <span className="text-xs font-medium text-[#8A796E]">
                                  / {m.unit || 'Phần'}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Phần dưới: Dãy 3 nút thao tác to rõ, dễ bấm */}
                        {isManager && (
                          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#F2EAE0] pt-3.5">
                            <button
                              type="button"
                              onClick={() => toggleMenuConfirm(m)}
                              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                                m.requireConfirm
                                  ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F]'
                                  : 'border-[#E8DDD0] bg-[#FAF7F2] text-[#5E4E45] hover:border-[#231914]'
                              }`}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              {m.requireConfirm ? 'Lọc ngầm: BẬT' : 'Lọc ngầm: Tắt'}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingPriceId(m.id);
                                setEditingPriceVal(Number(m.price) || 0);
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E8DDD0] bg-[#FAF7F2] py-2.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
                            >
                              <Tag className="h-3.5 w-3.5" /> Sửa giá
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingMenuItem(m);
                                setMenuModalOpen(true);
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#231914] py-2.5 text-xs font-bold text-white transition hover:bg-[#DC531F]"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ================= MODULE 4: QUẢN LÝ NHÂN SỰ & XẾP LỊCH LÀM VIỆC ================= */}
          {activeModule === 'hr' && isManager && (
            <div className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Form tự set thời gian làm việc cho nhân viên */}
                <form
                  onSubmit={createSchedule}
                  className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#231914]">
                      <CalendarClock className="h-5 w-5 text-[#DC531F]" />
                      Set Giờ Làm Việc Nhân Viên
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowAddStaff((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#FCECE4] px-3 py-1 text-[11px] font-bold text-[#DC531F]"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Thêm NV
                    </button>
                  </div>

                  {/* Form thêm nhân viên nhanh */}
                  {showAddStaff && (
                    <div className="mb-4 space-y-2.5 rounded-2xl border border-[#DC531F]/30 bg-[#FAF7F2] p-3.5 text-xs">
                      <div className="font-bold text-[#DC531F]">Tạo nhân viên mới (MK: 123456)</div>
                      <input
                        placeholder="Họ tên (VD: Phạm Gia Bảo)"
                        value={newStaffName}
                        onChange={(e) => setNewStaffName(e.target.value)}
                        className="w-full rounded-xl border border-[#DFD4C5] bg-white px-3 py-2"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          placeholder="Username (vd: staff3)"
                          value={newStaffUsername}
                          onChange={(e) => setNewStaffUsername(e.target.value)}
                          className="rounded-xl border border-[#DFD4C5] bg-white px-3 py-2"
                        />
                        <select
                          value={newStaffRole}
                          onChange={(e) => setNewStaffRole(e.target.value as 'STAFF' | 'KDS')}
                          className="rounded-xl border border-[#DFD4C5] bg-white px-3 py-2"
                        >
                          <option value="STAFF">Nhân viên (STAFF)</option>
                          <option value="KDS">Bếp / Bar (KDS)</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={createStaffAccount}
                        className="w-full rounded-xl bg-[#231914] py-2 font-bold text-white"
                      >
                        Lưu nhân viên mới
                      </button>
                    </div>
                  )}

                  <div className="space-y-3.5 text-xs">
                    <div>
                      <label className="font-semibold text-[#5E4E45]">Chọn nhân viên</label>
                      <select
                        required
                        value={schedUserId}
                        onChange={(e) => setSchedUserId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm font-medium text-[#231914]"
                      >
                        {staffList.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.fullName} ({u.role})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="font-semibold text-[#5E4E45]">Ngày làm việc</label>
                      <input
                        type="date"
                        required
                        value={schedDate}
                        onChange={(e) => setSchedDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#231914]"
                      />
                    </div>

                    {/* Chọn nhanh khung giờ mẫu */}
                    <div>
                      <label className="font-semibold text-[#5E4E45]">Chọn nhanh mẫu ca</label>
                      <div className="mt-1.5 grid grid-cols-2 gap-2">
                        {SHIFT_PRESETS.map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            onClick={() => {
                              setSchedShiftName(p.name);
                              setSchedStart(p.start);
                              setSchedEnd(p.end);
                            }}
                            className={`rounded-xl border px-3 py-2 text-left transition ${
                              schedShiftName === p.name
                                ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F]'
                                : 'border-[#E8DDD0] bg-[#FAF7F2] text-[#5E4E45]'
                            }`}
                          >
                            <div className="font-bold">{p.name}</div>
                            <div className="text-[10px]">
                              {p.start} – {p.end}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Tự set giờ bắt đầu & kết thúc tùy chỉnh */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-[#5E4E45]">Giờ vào ca</label>
                        <input
                          type="time"
                          required
                          value={schedStart}
                          onChange={(e) => setSchedStart(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-sm font-bold text-[#231914]"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-[#5E4E45]">Giờ tan ca</label>
                        <input
                          type="time"
                          required
                          value={schedEnd}
                          onChange={(e) => setSchedEnd(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-sm font-bold text-[#231914]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-semibold text-[#5E4E45]">Vị trí / Ghi chú ca</label>
                      <input
                        value={schedNote}
                        onChange={(e) => setSchedNote(e.target.value)}
                        placeholder="VD: Trực khu Sân vườn, mở bàn..."
                        className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#231914]"
                      />
                    </div>

                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] py-3 text-sm font-bold text-white shadow-md shadow-[#DC531F]/20 hover:bg-[#B94114]"
                    >
                      <Plus className="h-4 w-4" /> Xếp lịch làm việc
                    </button>
                  </div>
                </form>

                {/* Bảng Lịch làm việc, Chấm công & Xuất Excel CSV */}
                <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-7">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#231914]">
                        Lịch làm việc &amp; Bảng công ({schedules.length} ca)
                      </h2>
                      <p className="text-xs text-[#746358]">
                        Quản lý check-in ca, thưởng/phạt và xuất file CSV tính lương (MGR-11)
                      </p>
                    </div>
                    <button
                      onClick={exportTimesheetCsv}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#231914] px-4 py-2 text-xs font-bold text-white hover:bg-black"
                    >
                      <Download className="h-3.5 w-3.5" /> Xuất Excel / CSV
                    </button>
                  </div>

                  <div className="max-h-[520px] space-y-2.5 overflow-y-auto">
                    {schedules.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EFE6DA] bg-[#FAF7F2] p-3.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-[#231914] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                              {s.workDate}
                            </span>
                            <span className="font-bold text-[#231914]">{s.user?.fullName}</span>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#746358]">
                              {s.user?.role}
                            </span>
                          </div>
                          <div className="mt-1.5 font-semibold text-[#DC531F]">
                            {s.shiftName}: {s.startTime} – {s.endTime}
                            {s.note ? (
                              <span className="ml-2 font-normal text-[#746358]">• {s.note}</span>
                            ) : null}
                          </div>
                          {(s.bonus > 0 || s.penalty > 0) && (
                            <div className="mt-1 flex gap-3 text-[11px]">
                              {s.bonus > 0 && (
                                <span className="font-bold text-emerald-700">
                                  +Thưởng: {formatVnd(s.bonus)}
                                </span>
                              )}
                              {s.penalty > 0 && (
                                <span className="font-bold text-rose-700">
                                  -Phạt: {formatVnd(s.penalty)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={s.status}
                            onChange={(e) => updateScheduleStatus(s.id, e.target.value)}
                            className="rounded-lg border border-[#DFD4C5] bg-white px-2 py-1 text-[11px] font-bold"
                          >
                            <option value="SCHEDULED">Đã xếp ca</option>
                            <option value="CHECKED_IN">Đang trực</option>
                            <option value="COMPLETED">Hoàn thành</option>
                            <option value="OFF">Xin nghỉ</option>
                          </select>
                          <button
                            onClick={() => updateScheduleBonusPenalty(s.id, 'bonus', s.bonus)}
                            className="rounded-lg bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800"
                          >
                            +Thưởng
                          </button>
                          <button
                            onClick={() => updateScheduleBonusPenalty(s.id, 'penalty', s.penalty)}
                            className="rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800"
                          >
                            -Phạt
                          </button>
                          <button
                            onClick={() => deleteSchedule(s.id)}
                            className="rounded-lg bg-rose-100 p-1.5 text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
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
          onClose={() => setTableModalOpen(false)}
          onSaved={(msg) => {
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

      {/* Modal QR Bàn */}
      {qrModalTable && (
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
    </div>
  );
}
