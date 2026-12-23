import { Link, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  ChefHat,
  Flame,
  LayoutDashboard,
  LogOut,
  Printer,
  RefreshCw,
  User,
  Volume2,
  VolumeX,
  Wine,
} from 'lucide-react';
import {
  apiFetch,
  clearStoredSession,
  createRealtimeSocket,
  formatVnd,
  getStoredSession,
  saveStoredSession,
  StoredSession,
} from '@/lib/api';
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
  status: 'SENT_TO_KITCHEN' | 'PREPARING' | 'READY';
  createdAt: string;
  batch: {
    batchNo: number;
    source: string;
    order: {
      orderNumber: string;
      session: {
        table: { name: string; zone: string };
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

export default function KdsPrinterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [session, setSession] = useState<StoredSession | null>(() => getStoredSession());
  const [username, setUsername] = useState('kitchen');
  const [password, setPassword] = useState('123456');
  const [loginError, setLoginError] = useState('');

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

  const mobilePane: 'kds' | 'printer' =
    searchParams.get('pane') === 'printer' ? 'printer' : 'kds';
  const setMobilePane = useCallback(
    (next: 'kds' | 'printer') => {
      if (next === mobilePane) return;
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === 'kds') params.delete('pane');
          else params.set('pane', next);
          return params;
        },
        { replace: true },
      );
    },
    [mobilePane, setSearchParams],
  );
  const [items, setItems] = useState<KdsItem[]>([]);
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [selectedJob, setSelectedJob] = useState<PrintJob | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [serverNotifications, setServerNotifications] = useState<any[]>([]);

  const login = async (u = username, p = password) => {
    try {
      setLoginError('');
      const res = await apiFetch<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: u, password: p }),
      });
      const next: StoredSession = { token: res.accessToken, user: res.user };
      saveStoredSession(next);
      setSession(next);
    } catch (e: any) {
      setLoginError(e.message || 'Đăng nhập thất bại');
    }
  };

  const logout = () => {
    clearStoredSession();
    setSession(null);
  };

  const playTing = useCallback(() => {
    if (!soundOn || typeof window === 'undefined') return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // Ignore autoplay restriction
    }
  }, [soundOn]);

  const loadAll = useCallback(async () => {
    if (!session) return;
    const [kdsData, jobsData, notifRes] = await Promise.all([
      apiFetch<KdsItem[]>(
        stationFilter === 'ALL' ? '/orders/kds' : `/orders/kds?station=${stationFilter}`,
      ),
      apiFetch<PrintJob[]>('/print/jobs?limit=25'),
      apiFetch<{ unreadCount: number; items: any[] }>('/notifications/me', {
        token: session.token,
      }).catch(() => ({ unreadCount: 0, items: [] })),
    ]);
    setItems(kdsData);
    setPrintJobs(jobsData);
    setServerNotifications(notifRes.items || []);
    setSelectedJob((curr) => curr ?? (jobsData.length > 0 ? jobsData[0] : null));
  }, [stationFilter, session]);

  useEffect(() => {
    if (!session) return;
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    loadAll();
    const socket = createRealtimeSocket();
    socket.on('connect', () => loadAll());
    socket.on('kds:updated', () => {
      playTing();
      loadAll();
    });
    socket.on('order:updated', () => loadAll());
    socket.on('reservations:updated', () => loadAll());
    socket.on('schedules:updated', () => loadAll());
    socket.on('print:new', (job: PrintJob) => {
      playTing();
      setPrintJobs((prev) => [job, ...prev.slice(0, 24)]);
      setSelectedJob(job);
    });
    socket.on('notification:new', (payload: any) => {
      if (payload?.userId === session.user.id && payload?.notification) {
        const n = payload.notification;
        playTing();
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification(n.title, { body: n.body });
          } catch {
            // ignore
          }
        }
        loadAll();
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [loadAll, playTing, session]);

  const advanceStatus = async (item: KdsItem) => {
    const next =
      item.status === 'SENT_TO_KITCHEN'
        ? 'PREPARING'
        : item.status === 'PREPARING'
        ? 'READY'
        : 'SERVED';
    await apiFetch(`/orders/items/${item.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    loadAll();
  };

  const triggerTestPrint = async () => {
    const job = await apiFetch<PrintJob>('/print/test', { method: 'POST' });
    setSelectedJob(job);
    loadAll();
  };

  // Bảo vệ KDS theo đúng Role nội bộ (KDS / STAFF / MANAGER / ADMIN)
  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-5 text-[#231914]">
        <div className="w-full max-w-md rounded-[2rem] border border-[#E8DDD0] bg-white p-8 shadow-xl shadow-[#231914]/10">
          <Link to="/" className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A796E] hover:text-[#DC531F]">
            <ArrowLeft className="h-3.5 w-3.5" /> Về trang chủ quán
          </Link>
          <div className="font-hand text-4xl font-bold text-[#DC531F]">FoodBeer KDS.</div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#231914]">
            Đăng nhập Bếp / Quầy Bar
          </h1>
          <p className="mt-1 text-xs text-[#746358]">
            Khu vực nhận phiếu chế biến &amp; máy in nhiệt ảo 80mm — chỉ dành cho nhân sự quán.
          </p>

          {loginError && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {loginError}
            </div>
          )}

          <div className="mt-5 space-y-3.5">
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Tài khoản</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-sm text-[#231914] outline-none focus:border-[#DC531F]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Mật khẩu</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 py-3 text-sm text-[#231914] outline-none focus:border-[#DC531F]"
              />
            </div>
            <button
              onClick={() => login()}
              className="w-full rounded-xl bg-[#DC531F] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#DC531F]/25 hover:bg-[#B94114]"
            >
              Vào màn hình Bếp / Bar
            </button>
          </div>

          <div className="mt-5 border-t border-[#EFE6DA] pt-4 text-center">
            <button
              onClick={() => login('kitchen', '123456')}
              className="rounded-xl border border-[#E8DDD0] bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              Đăng nhập nhanh: Bếp / Bar (kitchen)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-20 text-[#231914] lg:pb-0">
      <header className="no-print sticky top-0 z-20 border-b border-[#E8DDD0] bg-[#FAF7F2]/95 px-4 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {session.user.role !== 'KDS' ? (
              <Link
                to={session.user.role === 'ADMIN' ? '/admin' : '/manager'}
                title="Quay lại Điều hành"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#231914] hover:border-[#DC531F]"
              >
                <LayoutDashboard className="h-4 w-4" />
              </Link>
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DC531F] text-white">
                <ChefHat className="h-5 w-5" />
              </div>
            )}
            <div>
              <h1 className="font-display text-xl font-bold text-[#231914]">
                KDS Bếp / Bar &amp;{' '}
                <span className="font-hand text-2xl text-[#DC531F]">Máy in ảo 80mm</span>
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-full border border-[#E8DDD0] bg-[#F3ECE1] p-1 text-xs font-bold">
              {(['ALL', 'KITCHEN', 'BAR'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStationFilter(st)}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    stationFilter === st ? 'bg-[#231914] text-white shadow' : 'text-[#5E4E45]'
                  }`}
                >
                  {st === 'ALL' ? 'Tất cả' : st === 'KITCHEN' ? 'Bếp nóng' : 'Quầy Bar'}
                </button>
              ))}
            </div>

            <button
              onClick={() => setSoundOn((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E8DDD0] bg-white px-3.5 py-2 text-xs font-semibold text-[#231914]"
            >
              {soundOn ? (
                <Volume2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#8A796E]" />
              )}
              Âm báo
            </button>

            <button
              onClick={triggerTestPrint}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#B94114]"
            >
              <Printer className="h-4 w-4" /> In thử 80mm
            </button>

            <NotificationBellButton
              count={
                serverNotifications.filter((n) => !n.isRead).length +
                items.filter((i) => i.status === 'SENT_TO_KITCHEN').length
              }
              onClick={() => setNotifOpen(true)}
            />

            <button
              onClick={loadAll}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#5E4E45]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <Link
              to="/profile"
              title="Hồ sơ cá nhân"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#5E4E45] hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              <User className="h-4 w-4" />
            </Link>

            <button
              onClick={logout}
              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" /> Thoát
            </button>
          </div>
        </div>
      </header>

      {/* Tab chuyển đổi cho Mobile & iPad dọc (< lg) */}
      <div className="no-print border-b border-[#E8DDD0] bg-[#FAF7F2] px-4 py-2.5 lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-1.5 rounded-2xl border border-[#E8DDD0] bg-[#F3ECE1] p-1 text-xs font-bold">
          <button
            onClick={() => setMobilePane('kds')}
            className={`rounded-xl py-2 transition ${
              mobilePane === 'kds' ? 'bg-[#231914] text-white shadow' : 'text-[#5E4E45]'
            }`}
          >
            Hàng đợi Bếp/Bar ({items.length})
          </button>
          <button
            onClick={() => setMobilePane('printer')}
            className={`rounded-xl py-2 transition ${
              mobilePane === 'printer' ? 'bg-[#DC531F] text-white shadow' : 'text-[#5E4E45]'
            }`}
          >
            Máy in ảo 80mm ({printJobs.length})
          </button>
        </div>
      </div>

      {/* Dashboard Tiến độ Bếp / Bar Realtime */}
      {(() => {
        const queuedCount = items.filter((i) => i.status === 'SENT_TO_KITCHEN').length;
        const prepCount = items.filter((i) => i.status === 'PREPARING').length;
        const readyCount = items.filter((i) => i.status === 'READY').length;
        const kitchenCount = items.filter((i) => i.stationSnapshot === 'KITCHEN').length;
        const barCount = items.filter((i) => i.stationSnapshot === 'BAR').length;
        const totalQueue = items.length;
        const kitchenPct = totalQueue > 0 ? Math.round((kitchenCount / totalQueue) * 100) : 50;
        const barPct = totalQueue > 0 ? 100 - kitchenPct : 50;

        return (
          <div className="no-print mx-auto max-w-7xl px-4 pt-4 sm:px-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="text-[11px] font-semibold text-[#8A796E]">Chờ làm</div>
                <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-[#231914]">
                  {queuedCount}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="text-[11px] font-semibold text-[#8A796E]">Đang chế biến</div>
                <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-[#DC531F]">
                  {prepCount}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="text-[11px] font-semibold text-[#8A796E]">Sẵn sàng ra bàn</div>
                <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-emerald-700">
                  {readyCount}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
                <div className="text-[11px] font-semibold text-[#8A796E]">Phiếu in 80mm</div>
                <div className="mt-1 text-right font-display text-2xl font-extrabold tabular-nums text-[#231914]">
                  {printJobs.length}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm sm:col-span-2 lg:col-span-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#8A796E]">
                  <span>Tải Bếp / Bar</span>
                  <span className="tabular-nums font-bold text-[#231914]">
                    {kitchenCount} / {barCount}
                  </span>
                </div>
                <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#F3ECE1]">
                  <div className="h-full bg-[#DC531F] transition-all" style={{ width: `${kitchenPct}%` }} />
                  <div className="h-full bg-sky-500 transition-all" style={{ width: `${barPct}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[10px] font-semibold text-[#746358]">
                  <span>Bếp nóng {kitchenPct}%</span>
                  <span>Quầy Bar {barPct}%</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <div className="mx-auto grid max-w-7xl gap-6 p-4 sm:p-5 lg:grid-cols-12">
        <section
          className={`no-print lg:col-span-7 ${mobilePane === 'kds' ? 'block' : 'hidden lg:block'}`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#231914]">
              <ChefHat className="h-5 w-5 text-[#DC531F]" />
              Hàng đợi chế biến Realtime ({items.length} món)
            </h2>
          </div>

          {items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white/70 py-16 text-center text-sm text-[#8A796E]">
              <Bell className="mx-auto mb-2 h-8 w-8 text-[#D4C5B4]" />
              Chưa có món đang chờ chế biến.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {items.map((item) => {
                const isKitchen = item.stationSnapshot === 'KITCHEN';
                const btnText =
                  item.status === 'SENT_TO_KITCHEN'
                    ? 'Bắt đầu làm →'
                    : item.status === 'PREPARING'
                    ? 'Đánh dấu Sẵn sàng ✓'
                    : 'Đã ra bàn (Xong)';
                const btnColor =
                  item.status === 'SENT_TO_KITCHEN'
                    ? 'bg-[#231914] text-white hover:bg-black'
                    : item.status === 'PREPARING'
                    ? 'bg-[#DC531F] text-white hover:bg-[#B94114]'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700';

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between rounded-3xl border p-5 shadow-sm ${
                      item.priorityFlag
                        ? 'border-2 border-[#DC531F] bg-[#FCECE4]'
                        : 'border-[#E8DDD0] bg-white'
                    }`}
                  >
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[#231914] px-3 py-1 text-xs font-bold text-white">
                          {item.batch.order.session.table.name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            isKitchen
                              ? 'bg-[#FCECE4] text-[#DC531F]'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {isKitchen ? <Flame className="h-3 w-3" /> : <Wine className="h-3 w-3" />}
                          {isKitchen ? 'Bếp nóng' : 'Quầy Bar'}
                        </span>
                      </div>

                      {item.priorityFlag && (
                        <div className="mb-2.5 rounded-xl bg-[#DC531F] px-3 py-1.5 text-center text-xs font-extrabold text-white">
                          [ƯU TIÊN — ĐỔI MÓN] LÀM NGAY
                        </div>
                      )}

                      <div className="font-display text-xl font-bold text-[#231914]">
                        {item.qty}x {item.itemNameSnapshot}
                      </div>
                      {item.note && (
                        <p className="mt-1.5 rounded-xl bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#DC531F]">
                          Ghi chú: {item.note}
                        </p>
                      )}
                      <div className="mt-2.5 text-[11px] text-[#8A796E]">
                        Đợt #{item.batch.batchNo} •{' '}
                        {new Date(item.createdAt).toLocaleTimeString('vi-VN')} • {item.batch.source}
                      </div>
                    </div>

                    <button
                      onClick={() => advanceStatus(item)}
                      className={`mt-4 w-full rounded-xl py-3 text-sm font-bold transition ${btnColor}`}
                    >
                      {btnText}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          className={`lg:col-span-5 ${mobilePane === 'printer' ? 'block' : 'hidden lg:block'}`}
        >
          <div className="no-print mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#231914]">
              <Printer className="h-5 w-5 text-[#DC531F]" />
              Phiếu nhiệt ảo 80mm ({printJobs.length})
            </h2>
            {selectedJob && (
              <button
                onClick={() => window.print()}
                className="rounded-full border border-[#DFD4C5] bg-white px-3.5 py-1.5 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
              >
                In / Lưu PDF 80mm
              </button>
            )}
          </div>

          <div className="mb-4 flex justify-center rounded-3xl border border-[#E8DDD0] bg-[#EFE7DB] p-5">
            {selectedJob ? (
              <div className="thermal-paper w-full max-w-[302px] rounded-lg bg-white p-4 font-mono text-xs text-black shadow-xl">
                <div className="border-b border-dashed border-black pb-2 text-center">
                  <div className="text-sm font-black uppercase">
                    {selectedJob.payloadJson?.branchName || 'FOODBEER GARDEN'}
                  </div>
                  {selectedJob.payloadJson?.branchAddress && (
                    <div className="text-[10px]">{selectedJob.payloadJson.branchAddress}</div>
                  )}
                  <div className="mt-2 bg-black py-1 text-xs font-bold text-white">
                    {selectedJob.title}
                  </div>
                </div>

                <div className="my-2 space-y-0.5 border-b border-dashed border-black pb-2 text-[11px]">
                  <div className="flex justify-between">
                    <span>Bàn:</span>
                    <span className="font-bold">{selectedJob.payloadJson?.tableName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Mã đơn:</span>
                    <span className="font-bold">{selectedJob.payloadJson?.orderNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Giờ in:</span>
                    <span>{new Date(selectedJob.createdAt).toLocaleString('vi-VN')}</span>
                  </div>
                </div>

                <div className="space-y-1.5 border-b border-dashed border-black pb-2">
                  {(selectedJob.payloadJson?.items || []).map((it: any, idx: number) => (
                    <div key={idx}>
                      <div className="flex justify-between font-bold">
                        <span>
                          {it.qty}x {it.name}
                        </span>
                        {typeof it.lineTotal === 'number' && (
                          <span>{formatVnd(it.lineTotal)}</span>
                        )}
                      </div>
                      {it.priorityFlag && (
                        <div className="text-[10px] font-black">*** [ƯU TIÊN - ĐỔI MÓN] ***</div>
                      )}
                      {it.note && <div className="text-[10px]">Ghi chú: {it.note}</div>}
                    </div>
                  ))}
                </div>

                {typeof selectedJob.payloadJson?.total === 'number' && (
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>Tạm tính:</span>
                      <span>{formatVnd(selectedJob.payloadJson.subtotal)}</span>
                    </div>
                    {selectedJob.payloadJson.discount > 0 && (
                      <div className="flex justify-between text-[11px]">
                        <span>Giảm giá:</span>
                        <span>-{formatVnd(selectedJob.payloadJson.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-black pt-1 text-sm font-black">
                      <span>TỔNG CỘNG:</span>
                      <span>{formatVnd(selectedJob.payloadJson.total)}</span>
                    </div>
                  </div>
                )}

                {selectedJob.payloadJson?.vietQrUrl && (
                  <div className="mt-3 text-center">
                    <img
                      src={selectedJob.payloadJson.vietQrUrl}
                      alt="VietQR Bill"
                      className="mx-auto w-40"
                    />
                    <div className="mt-1 text-[10px]">Quét mã VietQR để thanh toán</div>
                  </div>
                )}

                <div className="mt-3 border-t border-dashed border-black pt-2 text-center text-[10px]">
                  Cảm ơn quý khách • Virtual ESC/POS 80mm
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-[#746358]">
                Bấm &ldquo;In thử 80mm&rdquo; hoặc đặt món để xem phiếu nhiệt 80mm xuất hiện tại đây.
              </div>
            )}
          </div>

          {printJobs.length > 0 && (
            <div className="no-print max-h-64 space-y-1.5 overflow-y-auto rounded-2xl border border-[#E8DDD0] bg-white p-3">
              {printJobs.map((job) => (
                <button
                  key={job.id}
                  onClick={() => setSelectedJob(job)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition ${
                    selectedJob?.id === job.id
                      ? 'bg-[#FCECE4] text-[#DC531F]'
                      : 'bg-[#FAF7F2] text-[#231914] hover:bg-[#F3ECE1]'
                  }`}
                >
                  <div>
                    <div className="font-bold">{job.title}</div>
                    <div className="text-[10px] text-[#8A796E]">
                      {job.station} • {new Date(job.createdAt).toLocaleTimeString('vi-VN')}
                    </div>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5E4E45]">
                    {job.type}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Navigation Bar đồng bộ Mobile cho KDS (< lg) */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[#E8DDD0] bg-white/95 px-2 py-1.5 backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => {
              setStationFilter('KITCHEN');
              setMobilePane('kds');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
              mobilePane === 'kds' && stationFilter === 'KITCHEN'
                ? 'text-[#DC531F]'
                : 'text-[#6B5A4E]'
            }`}
          >
            <span
              className={`rounded-full px-3 py-1 ${
                mobilePane === 'kds' && stationFilter === 'KITCHEN' ? 'bg-[#FCECE4]' : ''
              }`}
            >
              <Flame className="h-4 w-4" />
            </span>
            <span>Bếp nóng</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStationFilter('BAR');
              setMobilePane('kds');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
              mobilePane === 'kds' && stationFilter === 'BAR'
                ? 'text-[#DC531F]'
                : 'text-[#6B5A4E]'
            }`}
          >
            <span
              className={`rounded-full px-3 py-1 ${
                mobilePane === 'kds' && stationFilter === 'BAR' ? 'bg-[#FCECE4]' : ''
              }`}
            >
              <Wine className="h-4 w-4" />
            </span>
            <span>Quầy Bar</span>
          </button>

          <button
            type="button"
            onClick={() => setMobilePane('printer')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
              mobilePane === 'printer' ? 'text-[#DC531F]' : 'text-[#6B5A4E]'
            }`}
          >
            <span
              className={`rounded-full px-3 py-1 ${
                mobilePane === 'printer' ? 'bg-[#FCECE4]' : ''
              }`}
            >
              <Printer className="h-4 w-4" />
            </span>
            <span>In 80mm</span>
          </button>

          <Link
            to="/profile"
            className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold text-[#6B5A4E] transition hover:text-[#DC531F]"
          >
            <span className="rounded-full px-3 py-1">
              <User className="h-4 w-4" />
            </span>
            <span>Hồ sơ</span>
          </Link>
        </div>
      </nav>
      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        roleLabel="KDS BẾP/BAR"
        items={[
          ...serverNotifications.map(
            (n): WebNotificationItem => ({
              id: `srv-${n.id}`,
              title: n.title || 'Thông báo lịch trực',
              message: n.body || '',
              category: 'schedule',
              timeLabel: n.createdAt
                ? new Date(n.createdAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Mới',
              actionLabel: 'Đã xem',
              onAction: () => {
                apiFetch(`/notifications/${n.id}/read`, {
                  method: 'PATCH',
                  token: session.token,
                }).catch(() => {});
                loadAll();
              },
            }),
          ),
          ...items
            .filter((i) => i.status === 'SENT_TO_KITCHEN')
            .slice(0, 6)
            .map(
              (item): WebNotificationItem => ({
                id: `kds-${item.id}`,
                title: `Món mới: ${item.qty}x ${item.itemNameSnapshot}`,
                message: `${item.batch.order.session.table.name} • ${
                  item.stationSnapshot === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'
                }${item.note ? ` • Note: ${item.note}` : ''}`,
                category: 'urgent',
                timeLabel: 'Chờ làm',
                actionLabel: 'Xem hàng đợi',
                onAction: () => {
                  setStationFilter(item.stationSnapshot);
                  setMobilePane('kds');
                },
              }),
            ),
          ...printJobs.slice(0, 3).map(
            (job): WebNotificationItem => ({
              id: `prt-${job.id}`,
              title: job.title,
              message: `Trạm ${job.station} • ${job.type}`,
              category: 'system',
              timeLabel: 'Phiếu 80mm',
              actionLabel: 'Xem phiếu',
              onAction: () => {
                setSelectedJob(job);
                setMobilePane('printer');
              },
            }),
          ),
        ]}
      />
    </div>
  );
}
