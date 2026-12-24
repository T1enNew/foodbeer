import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  Copy,
  Crown,
  Gift,
  History,
  LogOut,
  Phone,
  Sparkles,
  Ticket,
} from 'lucide-react';
import {
  apiFetch,
  clearCustomerSession,
  formatVnd,
  getCustomerSession,
  StoredCustomerSession,
} from '@/lib/api';

interface RewardOption {
  id: string;
  title: string;
  subtitle: string;
  discountAmount: number;
  minOrderAmount: number;
  pointsCost: number;
  badge: string;
}

interface VoucherItem {
  id: string;
  code: string;
  title: string;
  discountAmount: number;
  minOrderAmount: number;
  pointsCost: number;
  status: 'ACTIVE' | 'USED' | 'EXPIRED';
  expiresAt: string;
  usedAt?: string | null;
}

interface PointTx {
  id: string;
  type: 'EARN' | 'REDEEM' | 'ADJUST';
  points: number;
  orderNumber?: string | null;
  note: string;
  createdAt: string;
}

interface CustomerReservation {
  id: string;
  code: string;
  status: string;
  type: 'STANDARD' | 'PRE_ORDER';
  zone: string;
  guestCount: number;
  reservedAt: string;
  depositAmount: number;
  assignedTable?: { name: string; zone: string } | null;
}

interface MemberDashboard {
  customer: StoredCustomerSession['customer'];
  rewardCatalog: RewardOption[];
  vouchers: VoucherItem[];
  pointTransactions: PointTx[];
  reservations: CustomerReservation[];
}

function tierCardStyle(tier?: string) {
  switch (tier) {
    case 'VIP':
      return 'from-[#18120E] via-[#2C1F14] to-[#573A18] text-white border-[#8C6226]';
    case 'GOLD':
      return 'from-[#5A360D] via-[#8F5A12] to-[#C28624] text-white border-[#D6A23D]';
    case 'SILVER':
      return 'from-[#363B42] via-[#535A64] to-[#747C87] text-white border-[#8E96A0]';
    default:
      return 'from-[#231914] via-[#3A2820] to-[#7C3419] text-white border-[#4F352A]';
  }
}

function formatDateVi(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function reservationStatusLabel(status: string) {
  switch (status) {
    case 'CONFIRMED':
      return { text: 'Đã xác nhận', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'PENDING_DEPOSIT':
      return { text: 'Chờ cọc VietQR', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'CHECKED_IN':
      return { text: 'Đã nhận bàn', cls: 'bg-sky-50 text-sky-700 border-sky-200' };
    case 'CANCELLED':
      return { text: 'Đã hủy', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    default:
      return { text: status, cls: 'bg-[#F3ECE1] text-[#6B5B51] border-[#E2D8CA]' };
  }
}

export default function MemberPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<StoredCustomerSession | null>(() => getCustomerSession());
  const [activeTab, setActiveTab] = useState<'REWARDS' | 'HISTORY' | 'BOOKINGS'>('REWARDS');

  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');

  const [data, setData] = useState<MemberDashboard | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    const onChange = () => {
      const next = getCustomerSession();
      setSession(next);
      if (!next) {
        setData(null);
      }
    };
    window.addEventListener('foodbeer:customer-changed', onChange);
    return () => window.removeEventListener('foodbeer:customer-changed', onChange);
  }, []);

  const loadDashboard = useCallback(async (token: string) => {
    setLoadingDash(true);
    try {
      const res = await apiFetch<MemberDashboard>('/customers/me', { token });
      setData(res);
      const cur = getCustomerSession();
      if (cur && cur.token === token) {
        sessionStorage.setItem(
          'foodbeer_customer_session',
          JSON.stringify({ ...cur, customer: res.customer }),
        );
      }
    } catch (e: any) {
      setError(e.message || 'Không tải được dữ liệu thành viên.');
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (session?.token) {
      loadDashboard(session.token);
    }
  }, [session?.token, loadDashboard]);

  const handleRedeem = async (reward: RewardOption) => {
    if (!session?.token || redeemingId) return;
    setRedeemingId(reward.id);
    setError('');
    setFlash('');
    try {
      const res = await apiFetch<any>('/customers/redeem', {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({ rewardId: reward.id }),
      });
      setFlash(res.message || 'Đổi ưu đãi thành công!');
      await loadDashboard(session.token);
    } catch (e: any) {
      setError(e.message || 'Không thể đổi ưu đãi.');
    } finally {
      setRedeemingId(null);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    clearCustomerSession(true);
    setSession(null);
    setData(null);
    setFlash('');
    navigate('/', { replace: true });
  };

  // Chưa đăng nhập -> chuyển thẳng về cổng Đăng nhập chung /login
  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const customer = data?.customer || session.customer;
  const activeVouchers = (data?.vouchers || []).filter((v) => v.status === 'ACTIVE');
  const pastVouchers = (data?.vouchers || []).filter((v) => v.status !== 'ACTIVE');

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-16 text-[#1C1613]">
      {/* Topbar gọn gàng đồng bộ /menu, /space, /booking */}
      <header className="sticky top-0 z-30 border-b border-[#EAE2D7] bg-[#FAF7F2]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="group inline-flex items-center gap-1.5 text-sm font-medium text-[#5C4F46] transition-colors hover:text-[#1C1613]"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
            <span className="hidden sm:inline">Trang chủ</span>
          </Link>

          <Link
            to="/"
            className="font-display text-lg font-bold tracking-[-0.03em] text-[#1C1613]"
          >
            FoodBeer<span className="text-[#DC531F]">.</span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/booking"
              className="rounded-lg bg-[#DC531F] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B94114]"
            >
              Đặt bàn
            </Link>
            {session && (
              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất thành viên"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2D8CA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5C4F46] transition hover:border-rose-300 hover:text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="space-y-6">
            {flash && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                <span>{flash}</span>
                <button
                  type="button"
                  onClick={() => setFlash('')}
                  className="text-emerald-700 hover:underline"
                >
                  Đóng
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            {/* THẺ THÀNH VIÊN FOODBEER */}
            {customer && (
              <section
                className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-5 shadow-lg sm:p-7 ${tierCardStyle(
                  customer.tier,
                )}`}
              >
                <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm">
                      <Crown className="h-3.5 w-3.5 text-amber-300" />
                      {customer.tierInfo?.label || customer.tier}
                      <span className="opacity-75">
                        • {customer.tierInfo?.bonusLabel || '10.000đ = 1 điểm'}
                      </span>
                    </div>

                    <h1 className="mt-3 font-display text-2xl font-semibold sm:text-3xl">
                      {customer.fullName}
                    </h1>
                    <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/75 tabular-nums">
                      <Phone className="h-3.5 w-3.5" />
                      {customer.phone} • Đọc SĐT này cho thu ngân để tích điểm
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/15 bg-black/25 px-5 py-3.5 backdrop-blur-sm sm:text-right">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                      Điểm khả dụng
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1.5 sm:justify-end">
                      <span className="font-display text-3xl font-bold tabular-nums text-amber-300">
                        {customer.points}
                      </span>
                      <span className="text-xs font-semibold text-white/80">điểm</span>
                    </div>
                  </div>
                </div>

                {/* Thanh tiến trình thăng hạng */}
                {customer.tierInfo && (
                  <div className="mt-5 border-t border-white/15 pt-4">
                    <div className="flex items-center justify-between text-xs text-white/80">
                      <span>
                        Tổng tích lũy:{' '}
                        <strong className="tabular-nums text-white">
                          {customer.lifetimePoints} điểm
                        </strong>
                      </span>
                      <span>
                        {customer.tierInfo.nextTierLabel
                          ? `Còn ${customer.tierInfo.pointsToNext} điểm lên ${customer.tierInfo.nextTierLabel}`
                          : 'Bạn đang ở hạng cao nhất (VIP)!'}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                      <div
                        style={{ width: `${customer.tierInfo.progressPct}%` }}
                        className="h-full rounded-full bg-amber-300 transition-all duration-500"
                      />
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* THANH TAB CHỨC NĂNG */}
            <div className="flex gap-2 overflow-x-auto border-b border-[#EAE2D7] pb-3">
              {(
                [
                  { id: 'REWARDS', label: 'Đổi ưu đãi & Voucher', icon: Gift, count: activeVouchers.length },
                  { id: 'HISTORY', label: 'Lịch sử tích điểm', icon: History, count: data?.pointTransactions.length || 0 },
                  { id: 'BOOKINGS', label: 'Đặt bàn của tôi', icon: CalendarCheck, count: data?.reservations.length || 0 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-[#1C1613] bg-[#1C1613] text-white'
                        : 'border-[#E2D8CA] bg-white text-[#5C4F46] hover:border-[#1C1613] hover:text-[#1C1613]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10.5px] tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-[#F3ECE1] text-[#6B5B51]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {loadingDash && !data ? (
              <div className="py-12 text-center text-sm text-[#8A796E]">
                Đang tải dữ liệu hội viên...
              </div>
            ) : activeTab === 'REWARDS' ? (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Cột trái: Đổi điểm lấy Voucher */}
                <div className="space-y-3 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#1C1613]">
                      Đổi điểm nhận Voucher
                    </h2>
                    <span className="text-xs text-[#7A6A5F]">Hạn dùng 30 ngày kể từ lúc đổi</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {(data?.rewardCatalog || []).map((r) => {
                      const canRedeem = (customer?.points || 0) >= r.pointsCost;
                      return (
                        <div
                          key={r.id}
                          className="flex flex-col justify-between rounded-xl border border-[#EAE2D7] bg-white p-4 shadow-sm"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-md bg-[#FCECE4] px-2 py-0.5 text-[10.5px] font-semibold text-[#DC531F]">
                                {r.badge}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums text-[#1C1613]">
                                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                {r.pointsCost} điểm
                              </span>
                            </div>
                            <h3 className="mt-2.5 text-sm font-semibold text-[#1C1613]">
                              {r.title}
                            </h3>
                            <p className="mt-1 text-xs text-[#6B5B51]">{r.subtitle}</p>
                          </div>

                          <button
                            type="button"
                            disabled={!canRedeem || redeemingId === r.id}
                            onClick={() => handleRedeem(r)}
                            className={`mt-4 h-9 w-full rounded-lg text-xs font-semibold transition ${
                              canRedeem
                                ? 'bg-[#1C1613] text-white hover:bg-[#DC531F]'
                                : 'cursor-not-allowed border border-[#EAE2D7] bg-[#FAF7F2] text-[#9A897D]'
                            }`}
                          >
                            {redeemingId === r.id
                              ? 'Đang đổi...'
                              : canRedeem
                              ? 'Đổi ngay'
                              : `Thiếu ${r.pointsCost - (customer?.points || 0)} điểm`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Cột phải: Ví Voucher của tôi */}
                <div className="space-y-3 lg:col-span-5">
                  <h2 className="font-display text-base font-semibold text-[#1C1613]">
                    Ví Voucher của bạn ({activeVouchers.length} sẵn sàng)
                  </h2>

                  {activeVouchers.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#DDD2C2] bg-white p-6 text-center text-xs text-[#8A796E]">
                      <Ticket className="mx-auto mb-2 h-6 w-6 text-[#C4B5A5]" />
                      Chưa có voucher nào. Đổi điểm bên cạnh để nhận mã giảm giá khi thanh toán!
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeVouchers.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-[#DC531F]/30 bg-white p-3.5 shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-[#1C1613]">{v.title}</div>
                              <div className="mt-0.5 text-[11px] text-[#6B5B51]">
                                Đơn tối thiểu {formatVnd(v.minOrderAmount)} • HSD:{' '}
                                {new Date(v.expiresAt).toLocaleDateString('vi-VN')}
                              </div>
                            </div>
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                              Sẵn sàng
                            </span>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[#FAF7F2] px-3 py-2">
                            <code className="text-xs font-bold tracking-wider text-[#DC531F]">
                              {v.code}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopy(v.code)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1C1613] hover:text-[#DC531F]"
                            >
                              {copiedCode === v.code ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Đã copy
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" /> Copy mã
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {pastVouchers.length > 0 && (
                    <div className="pt-2">
                      <div className="mb-2 text-xs font-semibold text-[#8A796E]">
                        Đã sử dụng / Hết hạn ({pastVouchers.length})
                      </div>
                      <div className="space-y-1.5">
                        {pastVouchers.slice(0, 5).map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between rounded-lg border border-[#EFE8DF] bg-[#FAF7F2]/80 px-3 py-2 text-xs text-[#8A796E]"
                          >
                            <span>
                              {v.title} ({v.code})
                            </span>
                            <span>{v.status === 'USED' ? 'Đã dùng' : 'Hết hạn'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : activeTab === 'HISTORY' ? (
              <div className="overflow-hidden rounded-xl border border-[#EAE2D7] bg-white shadow-sm">
                {(data?.pointTransactions || []).length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#8A796E]">
                    Chưa có giao dịch điểm nào.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F2EAE0]">
                    {(data?.pointTransactions || []).map((tx) => {
                      const positive = tx.points >= 0;
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#1C1613]">{tx.note}</div>
                            <div className="mt-0.5 text-[11.5px] text-[#8A796E]">
                              {formatDateVi(tx.createdAt)}
                              {tx.orderNumber ? ` • Đơn ${tx.orderNumber}` : ''}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 text-sm font-bold tabular-nums ${
                              positive ? 'text-emerald-600' : 'text-[#DC531F]'
                            }`}
                          >
                            {positive ? `+${tx.points}` : tx.points}đ
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-[#1C1613]">
                    Lịch sử đặt bàn của bạn
                  </h2>
                  <Link
                    to="/booking"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1C1613] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
                  >
                    Đặt bàn mới <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {(data?.reservations || []).length === 0 ? (
                  <div className="rounded-xl border border-[#EAE2D7] bg-white p-8 text-center text-xs text-[#8A796E]">
                    Bạn chưa có lịch đặt bàn nào với SĐT {customer?.phone}.
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(data?.reservations || []).map((res) => {
                      const st = reservationStatusLabel(res.status);
                      return (
                        <div
                          key={res.id}
                          className="rounded-xl border border-[#EAE2D7] bg-white p-4 shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <code className="text-xs font-bold text-[#1C1613]">{res.code}</code>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}
                            >
                              {st.text}
                            </span>
                          </div>
                          <div className="mt-2.5 text-sm font-semibold text-[#1C1613]">
                            {res.zone} • {res.guestCount} khách
                            {res.assignedTable ? ` (${res.assignedTable.name})` : ''}
                          </div>
                          <div className="mt-1 text-xs text-[#6B5B51]">
                            Giờ hẹn: {formatDateVi(res.reservedAt)}
                          </div>
                          {res.depositAmount > 0 && (
                            <div className="mt-1 text-xs font-medium text-[#DC531F] tabular-nums">
                              Tiền cọc đặt món: {formatVnd(res.depositAmount)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
      </main>
    </div>
  );
}
