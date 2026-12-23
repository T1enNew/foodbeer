import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Coins,
  CreditCard,
  Crown,
  ExternalLink,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Unlock,
  UserPlus,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  apiFetch,
  API_URL,
  clearStoredSession,
  createRealtimeSocket,
  formatVnd,
  getStoredSession,
  StoredSession,
} from '@/lib/api';
import MenuItemFormModal, { EditableMenuItem } from '@/components/MenuItemFormModal';
import MenuImageLightbox from '@/components/MenuImageLightbox';
import TableFormModal, { EditableTable } from '@/components/TableFormModal';
import MoneyInput from '@/components/MoneyInput';
import SoftIconSidebar, { SidebarNavGroup } from '@/components/SoftIconSidebar';
import ZoneSpaceStrip, { ZoneSpaceItem } from '@/components/ZoneSpaceStrip';
import DailySalesReportModule from '@/components/DailySalesReportModule';
import { DonutChartCard, VerticalBarChartCard } from '@/components/DashboardCharts';

type AdminModule = 'revenue' | 'report' | 'cogs' | 'rbac' | 'master' | 'audit';

const ADMIN_MODULES: readonly AdminModule[] = [
  'revenue',
  'report',
  'cogs',
  'rbac',
  'master',
  'audit',
];

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [session, setSession] = useState<StoredSession | null>(() => getStoredSession());
  const rawTab = searchParams.get('tab') as AdminModule | null;
  const activeModule: AdminModule =
    rawTab && ADMIN_MODULES.includes(rawTab) ? rawTab : 'revenue';
  const setActiveModule = useCallback(
    (next: AdminModule) => {
      if (next === activeModule) return;
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'revenue') params.delete('tab');
        else params.set('tab', next);
        return params;
      });
    },
    [activeModule, setSearchParams],
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dashboard, setDashboard] = useState<any>(null);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [reportTick, setReportTick] = useState(0);

  // Form tạo tài khoản RBAC (ADM-01)
  const [newUser, setNewUser] = useState({
    username: '',
    password: '123456',
    fullName: '',
    role: 'STAFF' as 'ADMIN' | 'MANAGER' | 'STAFF' | 'KDS',
  });

  // Cấu hình VietQR (ADM-03)
  const [bankCode, setBankCode] = useState('MB');
  const [bankAccount, setBankAccount] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');

  // Chỉnh COGS inline & Modal Thêm/Sửa món (ADM-02)
  const [cogsEditId, setCogsEditId] = useState<string | null>(null);
  const [cogsVal, setCogsVal] = useState<number>(0);
  const [priceVal, setPriceVal] = useState<number>(0);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState<EditableMenuItem | null>(null);
  const [previewMenuIdx, setPreviewMenuIdx] = useState<number | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [zones, setZones] = useState<ZoneSpaceItem[]>([]);
  const [editingTable, setEditingTable] = useState<EditableTable | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadAll = useCallback(async () => {
    if (!session || session.user.role !== 'ADMIN') return;
    const [dashData, menuData, usersData, tablesData, logsData, zoneData] = await Promise.all([
      apiFetch<any>('/admin/dashboard', { token: session.token }),
      apiFetch<any[]>('/menu/internal', { token: session.token }),
      apiFetch<any[]>('/admin/users', { token: session.token }),
      apiFetch<any[]>('/tables'),
      apiFetch<any[]>('/admin/audit-logs?limit=40', { token: session.token }),
      apiFetch<ZoneSpaceItem[]>('/zones', { token: session.token }).catch(() => []),
    ]);
    setDashboard(dashData);
    setMenuItems(menuData);
    setUsers(usersData);
    setTables(tablesData);
    setAuditLogs(logsData);
    setZones(zoneData);
    setReportTick((v) => v + 1);

    if (dashData?.branch) {
      setBankCode(dashData.branch.bankCode || 'MB');
      setBankAccount(dashData.branch.bankAccount || '');
      setBankAccountName(dashData.branch.bankAccountName || '');
    }
  }, [session]);

  useEffect(() => {
    if (!session || session.user.role !== 'ADMIN') return;
    loadAll();
    let timer: number | null = null;
    const refresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => loadAll(), 120);
    };
    const socket = createRealtimeSocket();
    socket.on('connect', refresh);
    socket.on('tables:updated', refresh);
    socket.on('order:updated', refresh);
    socket.on('reservations:updated', (payload: any) => {
      const r = payload?.reservation;
      if (r && payload?.action === 'created') {
        flash(`🔔 Đặt bàn mới: ${r.code} • ${r.guestName} (${r.guestCount} khách • ${r.zone})`);
      } else if (r && payload?.action === 'deposit_confirmed') {
        flash(`✅ Đã nhận cọc VietQR cho ${r.code} (${r.guestName})`);
      }
      refresh();
    });
    socket.on('requests:updated', refresh);
    socket.on('approvals:updated', refresh);
    socket.on('menu:updated', refresh);
    socket.on('zones:updated', refresh);
    socket.on('users:updated', refresh);
    socket.on('schedules:updated', refresh);
    socket.on('config:updated', refresh);
    return () => {
      if (timer) window.clearTimeout(timer);
      socket.disconnect();
    };
  }, [session, loadAll]);

  // Bảo vệ chặt: chỉ ADMIN vào /admin; các role khác tự chuyển đúng trang của mình
  if (!session) return <Navigate to="/login" replace />;
  if (session.user.role === 'MANAGER' || session.user.role === 'STAFF') {
    return <Navigate to="/manager" replace />;
  }
  if (session.user.role === 'KDS') {
    return <Navigate to="/kds" replace />;
  }

  const logout = () => {
    clearStoredSession();
    setSession(null);
    navigate('/login');
  };

  const saveCogsItem = async (id: string) => {
    await apiFetch(`/menu/${id}`, {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({
        costCogs: Math.max(0, cogsVal || 0),
        price: Math.max(0, priceVal || 0),
      }),
    });
    setCogsEditId(null);
    flash('Đã cập nhật Giá vốn (COGS) & Giá bán món!');
    loadAll();
  };

  const deleteMenuItem = async (item: any) => {
    if (!window.confirm(`Xóa món "${item.name}" khỏi thực đơn?`)) return;
    try {
      await apiFetch(`/menu/${item.id}`, {
        method: 'DELETE',
        token: session.token,
      });
      flash(`Đã xóa món "${item.name}" khỏi thực đơn!`);
      loadAll();
    } catch (err: any) {
      flash(err.message);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        token: session.token,
        body: JSON.stringify(newUser),
      });
      setNewUser({ username: '', password: '123456', fullName: '', role: 'STAFF' });
      flash('Đã tạo tài khoản phân quyền RBAC mới!');
      loadAll();
    } catch (err: any) {
      flash(err.message);
    }
  };

  const toggleUserLock = async (userId: string) => {
    try {
      const res = await apiFetch<any>(`/admin/users/${userId}/toggle`, {
        method: 'PATCH',
        token: session.token,
      });
      flash(
        res.isActive
          ? `Đã mở khóa tài khoản ${res.username}`
          : `Đã khóa & thu hồi phiên của ${res.username}`,
      );
      loadAll();
    } catch (err: any) {
      flash(err.message);
    }
  };

  const saveVietQrConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/config', {
      method: 'PATCH',
      token: session.token,
      body: JSON.stringify({ bankCode, bankAccount, bankAccountName }),
    });
    flash('Đã lưu cấu hình tài khoản ngân hàng VietQR!');
    loadAll();
  };

  const toggleDisableTable = async (t: any) => {
    try {
      const res = await apiFetch<any>(`/tables/${t.id}/toggle-disable`, {
        method: 'PATCH',
        token: session.token,
      });
      flash(res.status === 'DISABLED' ? `Đã vô hiệu hóa ${t.name}` : `Đã kích hoạt lại ${t.name}`);
      loadAll();
    } catch (err: any) {
      flash(err.message);
    }
  };

  const deleteTable = async (t: any) => {
    if (!window.confirm(`Xóa vĩnh viễn ${t.name}?`)) return;
    try {
      await apiFetch(`/tables/${t.id}`, { method: 'DELETE', token: session.token });
      flash(`Đã xóa ${t.name}`);
      loadAll();
    } catch (err: any) {
      flash(err.message);
    }
  };

  const navItems: Array<{ id: AdminModule; label: string; shortLabel: string; icon: any }> = [
    { id: 'revenue', label: 'Dashboard Doanh thu & Lãi', shortLabel: 'Doanh thu', icon: BarChart3 },
    { id: 'report', label: 'Thống kê Ngày & Giao dịch', shortLabel: 'Báo cáo', icon: Receipt },
    { id: 'cogs', label: 'Giá vốn (COGS) & Margin', shortLabel: 'COGS', icon: Coins },
    { id: 'rbac', label: 'Tài khoản & Phân quyền', shortLabel: 'RBAC', icon: Users },
    { id: 'master', label: 'VietQR & Mã QR Bàn', shortLabel: 'VietQR', icon: CreditCard },
    { id: 'audit', label: 'Audit Log & Hệ thống', shortLabel: 'Audit', icon: ShieldCheck },
  ];

  const adminSidebarGroups: SidebarNavGroup[] = [
    {
      id: 'adm-revenue',
      label: 'Tổng quan & Báo cáo',
      icon: BarChart3,
      items: [
        { id: 'revenue', label: 'Dashboard Doanh thu', icon: BarChart3 },
        { id: 'report', label: 'Thống kê Ngày & Giao dịch', icon: Receipt },
      ],
    },
    {
      id: 'adm-finance',
      label: 'Tài chính & Thanh toán',
      icon: Coins,
      items: [
        { id: 'cogs', label: 'Giá vốn (COGS) & Margin', icon: Coins },
        { id: 'master', label: 'VietQR & Mã QR Bàn', icon: CreditCard },
      ],
    },
    {
      id: 'adm-security',
      label: 'Quản trị & Bảo mật',
      icon: ShieldCheck,
      items: [
        { id: 'rbac', label: 'Tài khoản & Phân quyền', icon: Users },
        { id: 'audit', label: 'Audit Log & Hệ thống', icon: ShieldCheck },
      ],
    },
  ];

  const breakdown = dashboard?.paymentBreakdown || { CASH: 0, VIETQR: 0, CARD: 0, WALLET: 0 };

  return (
    <div className="flex min-h-screen bg-[#FAF7F2] text-[#231914]">
      {/* SIDEBAR SOFT UI CÓ PHÓNG TO / THU NHỎ & BỌC NHÓM MODULE CHO ADMIN */}
      <SoftIconSidebar
        variant="dark"
        session={session}
        groups={adminSidebarGroups}
        activeId={activeModule}
        onSelect={(id) => setActiveModule(id as AdminModule)}
        extraLinks={[
          { label: 'Khu Vận hành (Manager)', icon: LayoutGrid, to: '/manager' },
          { label: 'Swagger API Docs', icon: ExternalLink, href: `${API_URL}/docs` },
        ]}
        onLogout={logout}
      />

      {/* MAIN ADMIN AREA */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[#E8DDD0] bg-[#FAF7F2]/95 px-4 py-3 backdrop-blur-md sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Mở menu Admin"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1C1512] text-white lg:hidden"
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
              to="/manager"
              className="rounded-full border border-[#E8DDD0] bg-white px-3 py-1.5 text-xs font-bold text-[#231914] lg:hidden"
            >
              Vận hành
            </Link>
            <button
              onClick={loadAll}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#5E4E45]"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 space-y-6 p-4 sm:p-6">
          {notice && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
              {notice}
            </div>
          )}

          {/* ================= MODULE 1: DASHBOARD DOANH THU & LỢI NHUẬN ================= */}
          {activeModule === 'revenue' && dashboard && (() => {
            const paidRev = dashboard.summary.paidRevenue || 0;
            const provRev = dashboard.summary.provisionalRevenue || 0;
            const todayCogs = dashboard.cogsSummary?.totalCogs || 0;
            const todayProfit = dashboard.cogsSummary?.grossProfit || 0;
            const allTimeRev = dashboard.summary.totalAllTimeRevenue || 0;
            const allTimeProfit = dashboard.cogsSummary?.allTimeProfit || 0;
            const allTimeCogs = Math.max(0, allTimeRev - allTimeProfit);
            const useTodayForDonut = paidRev > 0;
            const donutCogs = useTodayForDonut ? todayCogs : allTimeCogs;
            const donutProfit = useTodayForDonut ? todayProfit : allTimeProfit;
            const donutBaseRev = useTodayForDonut ? paidRev : allTimeRev;
            const donutMarginPct =
              donutBaseRev > 0
                ? Math.round((donutProfit / donutBaseRev) * 100)
                : dashboard.cogsSummary?.marginPercent || 0;

            const adminCount = users.filter((u) => u.role === 'ADMIN').length;
            const managerCount = users.filter((u) => u.role === 'MANAGER').length;
            const staffCount = users.filter((u) => u.role === 'STAFF').length;
            const kdsCount = users.filter((u) => u.role === 'KDS').length;
            const activeUsersCount = users.filter((u) => u.isActive).length;

            return (
              <div className="space-y-6">
                {/* 4 KPI Tài chính độc quyền Admin */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="text-xs font-semibold text-[#8A796E]">Doanh thu đã thu hôm nay</div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-emerald-700">
                      {formatVnd(paidRev)}
                    </div>
                    <div className="mt-1 text-right text-xs font-semibold text-[#5E4E45] tabular-nums">
                      {dashboard.summary.paidOrdersCount} hóa đơn đã chốt
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="text-xs font-semibold text-[#8A796E]">Tạm tính bàn đang phục vụ</div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#DC531F]">
                      {formatVnd(provRev)}
                    </div>
                    <div className="mt-1 text-right text-xs text-[#746358] tabular-nums">
                      {dashboard.summary.occupiedTables} / {dashboard.summary.totalTables} bàn đang có khách
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#231914] bg-[#231914] p-5 text-white shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#C8B8AC]">
                      <span>Lợi nhuận gộp hôm nay</span>
                      <TrendingUp className="h-4 w-4 text-[#F38C63]" />
                    </div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-white">
                      {formatVnd(todayProfit)}
                    </div>
                    <div className="mt-1 text-right text-xs text-[#F38C63] tabular-nums">
                      COGS: {formatVnd(todayCogs)} • Biên lãi: {dashboard.cogsSummary?.marginPercent || 0}%
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
                    <div className="text-xs font-semibold text-[#8A796E]">Tổng doanh thu tích lũy</div>
                    <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
                      {formatVnd(allTimeRev)}
                    </div>
                    <div className="mt-1 text-right text-xs text-emerald-700 font-semibold tabular-nums">
                      Lãi gộp tích lũy: {formatVnd(allTimeProfit)}
                    </div>
                  </div>
                </div>

                {/* Hàng biểu đồ chính: Cột so sánh Tài chính + Donut Biên lợi nhuận COGS */}
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <VerticalBarChartCard
                      title="Biểu đồ So sánh Tài chính hôm nay"
                      subtitle="Đối chiếu trực quan giữa Tạm tính đang ăn, Thực thu, Giá vốn (COGS) & Lợi nhuận gộp"
                      action={
                        <button
                          onClick={() => setActiveModule('cogs')}
                          className="rounded-full border border-[#E8DDD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                        >
                          Quản lý COGS →
                        </button>
                      }
                      data={[
                        {
                          label: 'Tạm tính',
                          subLabel: `${dashboard.summary.occupiedTables} bàn mở`,
                          value: provRev,
                          displayValue: formatVnd(provRev),
                          color: '#DC531F',
                        },
                        {
                          label: 'Thực thu',
                          subLabel: `${dashboard.summary.paidOrdersCount} hóa đơn`,
                          value: paidRev,
                          displayValue: formatVnd(paidRev),
                          color: '#059669',
                        },
                        {
                          label: 'Giá vốn COGS',
                          subLabel: 'Chi phí nguyên liệu',
                          value: todayCogs,
                          displayValue: formatVnd(todayCogs),
                          color: '#94A3B8',
                        },
                        {
                          label: 'Lợi nhuận gộp',
                          subLabel: `Biên ${dashboard.cogsSummary?.marginPercent || 0}%`,
                          value: todayProfit,
                          displayValue: formatVnd(todayProfit),
                          color: '#231914',
                        },
                      ]}
                    />
                  </div>

                  <div className="lg:col-span-5">
                    <DonutChartCard
                      title="Cơ cấu Giá vốn & Lợi nhuận gộp"
                      subtitle={
                        useTodayForDonut
                          ? 'Tính trên doanh thu thực thu hôm nay (Admin Only)'
                          : 'Hiển thị theo doanh thu tích lũy toàn hệ thống'
                      }
                      centerValue={`${donutMarginPct}%`}
                      centerLabel="Biên lãi gộp"
                      segments={[
                        {
                          label: 'Lợi nhuận gộp',
                          value: donutProfit,
                          displayValue: formatVnd(donutProfit),
                          color: '#059669',
                        },
                        {
                          label: 'Giá vốn (COGS)',
                          value: donutCogs,
                          displayValue: formatVnd(donutCogs),
                          color: '#DC531F',
                        },
                      ]}
                    />
                  </div>
                </div>

                {/* Hàng biểu đồ thứ 2: Dòng tiền thanh toán + Phân bổ RBAC nhân sự */}
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-6">
                    <DonutChartCard
                      title="Cơ cấu Dòng tiền hôm nay"
                      subtitle="Phân tách thực thu theo từng phương thức thanh toán"
                      centerValue={`${dashboard.summary.paidOrdersCount}`}
                      centerLabel="Hóa đơn chốt"
                      segments={[
                        {
                          label: 'Tiền mặt (Két thu ngân)',
                          value: breakdown.CASH || 0,
                          displayValue: formatVnd(breakdown.CASH || 0),
                          color: '#10B981',
                        },
                        {
                          label: 'Chuyển khoản VietQR',
                          value: breakdown.VIETQR || 0,
                          displayValue: formatVnd(breakdown.VIETQR || 0),
                          color: '#DC531F',
                        },
                        {
                          label: 'Quẹt thẻ POS',
                          value: breakdown.CARD || 0,
                          displayValue: formatVnd(breakdown.CARD || 0),
                          color: '#0EA5E9',
                        },
                        {
                          label: 'Ví điện tử (MoMo/ZaloPay)',
                          value: breakdown.WALLET || 0,
                          displayValue: formatVnd(breakdown.WALLET || 0),
                          color: '#8B5CF6',
                        },
                      ]}
                    />
                  </div>

                  <div className="lg:col-span-6">
                    <DonutChartCard
                      title="Phân bổ Tài khoản Nhân sự (RBAC)"
                      subtitle={`${activeUsersCount}/${users.length} tài khoản đang hoạt động • ${tables.length} bàn trong ${zones.length} khu vực`}
                      centerValue={`${users.length}`}
                      centerLabel="Tài khoản"
                      segments={[
                        { label: 'Chủ quán (Admin)', value: adminCount, displayValue: `${adminCount} TK`, color: '#231914' },
                        { label: 'Quản lý ca (Manager)', value: managerCount, displayValue: `${managerCount} TK`, color: '#DC531F' },
                        { label: 'Phục vụ (Staff)', value: staffCount, displayValue: `${staffCount} TK`, color: '#059669' },
                        { label: 'Bếp / Bar (KDS)', value: kdsCount, displayValue: `${kdsCount} TK`, color: '#D97706' },
                      ]}
                    />
                  </div>
                </div>

                {/* Top Món bán chạy & Biên lợi nhuận */}
                <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#231914]">
                        Top Món Doanh thu &amp; Lợi nhuận cao nhất
                      </h2>
                      <p className="text-xs text-[#746358]">
                        Thống kê tự động theo hóa đơn đã thanh toán kèm tỷ suất biên lãi từng món
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveModule('cogs')}
                      className="rounded-full border border-[#E8DDD0] bg-[#FAF7F2] px-3.5 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                    >
                      Chỉnh giá vốn COGS ({menuItems.length} món) →
                    </button>
                  </div>
                  {(!dashboard.topItems || dashboard.topItems.length === 0) ? (
                    <div className="py-10 text-center text-xs text-[#8A796E]">
                      Chưa có hóa đơn đã thanh toán. Hãy thử thanh toán 1 bàn để xem biểu đồ &amp; bảng Top món tự động!
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-left text-xs">
                        <thead className="border-b border-[#EFE6DA] text-[#8A796E]">
                          <tr>
                            <th className="py-2.5">Món ăn / Đồ uống</th>
                            <th className="py-2.5 text-right">SL bán</th>
                            <th className="py-2.5 text-right">Doanh thu</th>
                            <th className="py-2.5 text-right">Giá vốn</th>
                            <th className="py-2.5 text-right">Lợi nhuận gộp</th>
                            <th className="py-2.5 pl-4">Biên lãi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F4EDE2]">
                          {dashboard.topItems.map((it: any) => {
                            const itemMargin =
                              it.revenue > 0 ? Math.round(((it.profit || 0) / it.revenue) * 100) : 0;
                            return (
                              <tr key={it.name}>
                                <td className="py-3 font-bold text-[#231914]">{it.name}</td>
                                <td className="py-3 text-right font-semibold tabular-nums">{it.qty}</td>
                                <td className="py-3 text-right font-semibold tabular-nums">
                                  {formatVnd(it.revenue)}
                                </td>
                                <td className="py-3 text-right tabular-nums text-[#8A796E]">
                                  {formatVnd(it.cogs || 0)}
                                </td>
                                <td className="py-3 text-right font-extrabold tabular-nums text-emerald-700">
                                  {formatVnd(it.profit || 0)}
                                </td>
                                <td className="py-3 pl-4">
                                  <div className="flex items-center gap-2">
                                    <div className="h-2 w-24 overflow-hidden rounded-full bg-[#F3ECE1]">
                                      <div
                                        className="h-full rounded-full bg-emerald-500"
                                        style={{ width: `${Math.min(100, Math.max(4, itemMargin))}%` }}
                                      />
                                    </div>
                                    <span className="font-bold tabular-nums text-emerald-700">
                                      {itemMargin}%
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ================= THỐNG KÊ NGÀY, MÓN ĐÃ GỌI & LỊCH SỬ GIAO DỊCH ================= */}
          {activeModule === 'report' && (
            <DailySalesReportModule
              token={session.token}
              isAdmin={true}
              refreshSignal={reportTick}
              onFlash={flash}
            />
          )}

          {/* ================= MODULE 2: QUẢN LÝ GIÁ VỐN (COGS) & MARGIN ================= */}
          {activeModule === 'cogs' && (
            <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#231914]">
                    Thực đơn, Giá vốn (COGS) &amp; Biên lợi nhuận (ADM-02)
                  </h2>
                  <p className="text-xs text-[#746358]">
                    Chủ quán có toàn quyền thêm món kèm giá vốn, chỉnh sửa chi tiết và xóa món (COGS ẩn khỏi Manager &amp; Staff).
                  </p>
                </div>
                <button
                  onClick={() => {
                    setEditingMenuItem(null);
                    setMenuModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#B94114]"
                >
                  <Plus className="h-4 w-4" /> Thêm món mới
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-[#EFE6DA] text-[#8A796E]">
                    <tr>
                      <th className="py-3">Món ăn</th>
                      <th className="py-3">Danh mục</th>
                      <th className="py-3 text-right">Giá bán</th>
                      <th className="py-3 text-right">Giá vốn (COGS)</th>
                      <th className="py-3 text-right">Lãi / món</th>
                      <th className="py-3 text-right">Biên lãi</th>
                      <th className="py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F4EDE2]">
                    {menuItems.map((m, mIdx) => {
                      const profit = (m.price || 0) - (m.costCogs || 0);
                      const margin = m.price > 0 ? Math.round((profit / m.price) * 100) : 0;
                      const editing = cogsEditId === m.id;
                      return (
                        <tr key={m.id}>
                          <td className="py-3 font-bold text-[#231914]">
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setPreviewMenuIdx(mIdx)}
                                title="Bấm để xem ảnh lớn"
                                className="group relative h-10 w-10 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-[#EFE6DA] bg-[#F3ECE1] transition hover:border-[#DC531F]"
                              >
                                <img
                                  src={
                                    m.imageUrl ||
                                    'https://placehold.co/100x100/F3ECE1/231914?text=Food'
                                  }
                                  alt={m.name}
                                  className="h-full w-full object-cover transition duration-200 group-hover:scale-110"
                                />
                                <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                                  <ZoomIn className="h-3.5 w-3.5 text-white" />
                                </span>
                              </button>
                              <span>{m.name}</span>
                            </div>
                          </td>
                          <td className="py-3 text-[#746358]">{m.category}</td>
                          <td className="py-3 text-right font-bold tabular-nums">
                            {editing ? (
                              <div className="ml-auto w-32">
                                <MoneyInput
                                  value={priceVal}
                                  onChange={setPriceVal}
                                  suffix="đ"
                                  className="border-[#DC531F] py-1 text-xs"
                                />
                              </div>
                            ) : (
                              formatVnd(m.price)
                            )}
                          </td>
                          <td className="py-3 text-right font-bold tabular-nums text-[#5E4E45]">
                            {editing ? (
                              <div className="ml-auto w-32">
                                <MoneyInput
                                  value={cogsVal}
                                  onChange={setCogsVal}
                                  suffix="đ"
                                  className="border-[#DC531F] py-1 text-xs"
                                />
                              </div>
                            ) : (
                              formatVnd(m.costCogs || 0)
                            )}
                          </td>
                          <td className="py-3 text-right font-extrabold tabular-nums text-emerald-700">
                            {formatVnd(profit)}
                          </td>
                          <td className="py-3 text-right tabular-nums">
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                              {margin}%
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            {editing ? (
                              <div className="inline-flex gap-1.5">
                                <button
                                  onClick={() => saveCogsItem(m.id)}
                                  className="rounded-lg bg-[#DC531F] px-2.5 py-1 font-bold text-white"
                                >
                                  Lưu
                                </button>
                                <button
                                  onClick={() => setCogsEditId(null)}
                                  className="text-[#8A796E]"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => {
                                    setCogsEditId(m.id);
                                    setCogsVal(Number(m.costCogs) || 0);
                                    setPriceVal(Number(m.price) || 0);
                                  }}
                                  className="rounded-lg border border-[#E8DDD0] bg-[#FAF7F2] px-2.5 py-1 font-bold text-[#231914] hover:border-[#DC531F]"
                                >
                                  Sửa giá
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingMenuItem(m);
                                    setMenuModalOpen(true);
                                  }}
                                  className="rounded-lg bg-[#FCECE4] px-2.5 py-1 font-bold text-[#DC531F]"
                                >
                                  Chi tiết
                                </button>
                                <button
                                  onClick={() => deleteMenuItem(m)}
                                  title="Xóa món (Chỉ Admin)"
                                  className="rounded-lg bg-rose-100 p-1.5 text-rose-700 hover:bg-rose-200"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= MODULE 3: TÀI KHOẢN & PHÂN QUYỀN RBAC ================= */}
          {activeModule === 'rbac' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={handleCreateUser}
                className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-4"
              >
                <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-bold text-[#231914]">
                  <UserPlus className="h-5 w-5 text-[#DC531F]" />
                  Tạo tài khoản mới (ADM-01)
                </h2>
                <div className="space-y-4 text-sm">
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Họ tên</label>
                    <input
                      required
                      value={newUser.fullName}
                      onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                      placeholder="VD: Trần Quản Lý 2"
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-base"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Tên đăng nhập</label>
                    <input
                      required
                      value={newUser.username}
                      onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                      placeholder="vd: manager2"
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-base"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Mật khẩu khởi tạo</label>
                    <input
                      required
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-base"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Vai trò (Role RBAC)</label>
                    <select
                      value={newUser.role}
                      onChange={(e) => setNewUser({ ...newUser, role: e.target.value as any })}
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-base font-bold"
                    >
                      <option value="MANAGER">MANAGER — Quản lý ca &amp; Nhân sự</option>
                      <option value="STAFF">STAFF — Phục vụ &amp; Thu ngân</option>
                      <option value="KDS">KDS — Màn hình Bếp / Bar</option>
                      <option value="ADMIN">ADMIN — Chủ quán toàn quyền</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-[#DC531F] py-3.5 text-base font-bold text-white hover:bg-[#B94114]"
                  >
                    Tạo tài khoản
                  </button>
                </div>
              </form>

              <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-8">
                <h2 className="mb-4 font-display text-lg font-bold text-[#231914]">
                  Danh sách Tài khoản Hệ thống ({users.length})
                </h2>
                <div className="space-y-2.5">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EFE6DA] bg-[#FAF7F2] p-3.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#231914]">{u.fullName}</span>
                          <span className="font-mono text-[#746358]">@{u.username}</span>
                          <span className="rounded-full bg-[#231914] px-2.5 py-0.5 text-[10px] font-bold text-white">
                            {u.role}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px]">
                          Trạng thái:{' '}
                          <b className={u.isActive ? 'text-emerald-700' : 'text-rose-600'}>
                            {u.isActive ? 'Đang hoạt động' : 'Đã khóa (Thu hồi token)'}
                          </b>
                        </div>
                      </div>
                      {u.id !== session.user.id && (
                        <button
                          onClick={() => toggleUserLock(u.id)}
                          className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold ${
                            u.isActive
                              ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                              : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          }`}
                        >
                          {u.isActive ? (
                            <>
                              <Lock className="h-3.5 w-3.5" /> Khóa
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3.5 w-3.5" /> Mở khóa
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= MODULE 4: VIETQR, KHU VỰC & MÃ QR BÀN ================= */}
          {activeModule === 'master' && (
            <div className="space-y-6">
              <ZoneSpaceStrip
                token={session.token}
                zones={zones}
                tableCounts={tables.reduce<Record<string, number>>((acc, t) => {
                  acc[t.zone] = (acc[t.zone] || 0) + 1;
                  return acc;
                }, {})}
                onChanged={(msg) => {
                  flash(msg);
                  loadAll();
                }}
              />

              <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={saveVietQrConfig}
                className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-5"
              >
                <h2 className="mb-4 font-display text-lg font-bold text-[#231914]">
                  Tài khoản Ngân hàng nhận tiền VietQR (ADM-03)
                </h2>
                <div className="space-y-4 text-sm">
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Mã Ngân hàng (VD: MB, VCB, TCB)</label>
                    <input
                      value={bankCode}
                      onChange={(e) => setBankCode(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-base font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Số tài khoản nhận tiền</label>
                    <input
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 font-mono text-base font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Tên chủ tài khoản</label>
                    <input
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-base font-bold"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-[#DC531F] py-3.5 text-base font-bold text-white hover:bg-[#B94114]"
                  >
                    Lưu cấu hình VietQR
                  </button>
                </div>
              </form>

              <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm lg:col-span-7">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#231914]">
                    <QrCode className="h-5 w-5 text-[#DC531F]" />
                    Quản lý Bàn &amp; Mã QR in Mica ({tables.length} bàn)
                  </h2>
                  <button
                    onClick={() => {
                      setEditingTable(null);
                      setTableModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#DC531F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#B94114]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Thêm bàn mới
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {tables.map((t) => (
                    <div
                      key={t.id}
                      className={`rounded-2xl border p-3 text-center ${
                        t.status === 'DISABLED'
                          ? 'border-dashed border-zinc-300 bg-zinc-100 opacity-75'
                          : 'border-[#EFE6DA] bg-[#FAF7F2]'
                      }`}
                    >
                      <div className="font-display text-sm font-bold text-[#231914]">{t.name}</div>
                      <div className="text-[10px] text-[#8A796E]">
                        {t.zone} • {t.capacity} chỗ
                      </div>
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(
                          `${window.location.origin}/menu/${t.qrToken}`,
                        )}`}
                        alt={t.name}
                        className="mx-auto my-2.5 w-28 rounded-lg bg-white p-1.5"
                      />
                      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px]">
                        <button
                          onClick={() => {
                            setEditingTable(t);
                            setTableModalOpen(true);
                          }}
                          className="rounded-lg border border-[#E8DDD0] bg-white px-2 py-1 font-bold text-[#231914]"
                        >
                          Sửa
                        </button>
                        <button
                          onClick={() => toggleDisableTable(t)}
                          className="rounded-lg bg-amber-100 px-2 py-1 font-bold text-amber-800"
                        >
                          {t.status === 'DISABLED' ? 'Mở lại' : 'Khóa'}
                        </button>
                        <button
                          onClick={() => deleteTable(t)}
                          className="rounded-lg bg-rose-100 px-2 py-1 font-bold text-rose-700"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            </div>
          )}

          {/* ================= MODULE 5: IMMUTABLE AUDIT LOG & SYSTEM HEALTH ================= */}
          {activeModule === 'audit' && (
            <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#231914]">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    Immutable Audit Log — Nhật ký bất biến toàn hệ thống (ADM-08)
                  </h2>
                  <p className="text-xs text-[#746358]">
                    Chỉ ghi thêm (append-only) — kể cả Admin không có nút xóa hay chỉnh sửa.
                  </p>
                </div>
                <a
                  href={`${API_URL}/docs`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#231914] px-4 py-2 text-xs font-bold text-white"
                >
                  Swagger API Docs <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="max-h-[520px] space-y-2 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#DC531F]">{log.action}</span>
                      <span className="text-[10px] text-[#8A796E]">
                        {new Date(log.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[#5E4E45]">
                      Bởi: <b className="text-[#231914]">{log.actor?.fullName || log.actorRole}</b> (
                      {log.actorRole}) • {log.entityType}
                    </div>
                    {log.reason && <div className="text-[#8A796E]">Lý do: {log.reason}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* BOTTOM TAB BAR CHO ADMIN TRÊN MOBILE & IPAD */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#332721] bg-[#1C1512]/95 px-2 pt-2 text-[#C8B8AC] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveModule(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-bold transition ${
                  active ? 'text-[#F38C63]' : 'text-[#A69589]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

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

      {/* Modal Thêm / Sửa món cho Admin (đầy đủ COGS & Biên lãi %) */}
      {menuModalOpen && (
        <MenuItemFormModal
          token={session.token}
          showCogs={true}
          existingCategories={Array.from(new Set(menuItems.map((m) => m.category)))}
          initialItem={editingMenuItem}
          onClose={() => setMenuModalOpen(false)}
          onSaved={(msg) => {
            flash(msg);
            loadAll();
          }}
        />
      )}

      {/* Lightbox xem ảnh món lớn trong bảng thực đơn Admin */}
      {previewMenuIdx !== null && (
        <MenuImageLightbox
          items={menuItems}
          index={previewMenuIdx}
          onChangeIndex={setPreviewMenuIdx}
          onClose={() => setPreviewMenuIdx(null)}
        />
      )}

      {/* DARK SLIDE-OUT DRAWER CHO ADMIN TRÊN MOBILE & IPAD */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-72 max-w-[82vw] flex-col justify-between bg-[#1C1512] p-5 text-[#FAF7F2] shadow-2xl"
          >
            <div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-hand text-3xl font-bold text-[#F38C63]">FoodBeer.</div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#B9A79B]">
                    Admin Executive Portal
                  </div>
                </div>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <Link
                to="/profile"
                onClick={() => setMobileNavOpen(false)}
                className="mt-4 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-3 hover:border-[#F38C63]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#DC531F] text-white">
                  <Crown className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-[#F38C63]">
                    ADMIN • Xem hồ sơ →
                  </div>
                  <div className="truncate text-xs font-bold text-white">{session.user.fullName}</div>
                </div>
              </Link>

              <nav className="mt-5 space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-bold ${
                        active ? 'bg-[#DC531F] text-white' : 'text-[#C8B8AC] hover:bg-white/5'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-4">
              <Link
                to="/manager"
                className="flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white"
              >
                Xem khu Vận hành (Manager)
              </Link>
              <a
                href={`${API_URL}/docs`}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 py-2 text-[11px] font-semibold text-[#C8B8AC]"
              >
                Swagger API Docs <ExternalLink className="h-3 w-3" />
              </a>
              <button
                onClick={logout}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 py-2.5 text-xs font-bold text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" /> Đăng xuất / Đổi Role
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
