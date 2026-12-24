import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  apiFetch,
  clearStoredSession,
  getStoredSession,
  saveStoredSession,
  StoredSession,
} from '@/lib/api';

type ProfileTab = 'general' | 'security' | 'schedule' | 'permissions';

const ROLE_META: Record<string, { label: string; workspaceLabel: string; perms: string[] }> = {
  ADMIN: {
    label: 'Chủ quán (Admin)',
    workspaceLabel: 'Trang Quản trị',
    perms: [
      'Xem Dashboard Doanh thu, Giá vốn (COGS) & Biên lợi nhuận',
      'Quản lý tài khoản nhân sự, tạo và phân quyền truy cập',
      'Thêm, sửa, xóa món ăn và cài đặt giá vốn COGS',
      'Quản lý bàn, cấu hình ngân hàng VietQR & Nhật ký kiểm toán (Audit Log)',
    ],
  },
  MANAGER: {
    label: 'Quản lý ca',
    workspaceLabel: 'Không gian Quản lý',
    perms: [
      'Điều hành Sơ đồ bàn trực quan (Thêm, sửa, vô hiệu hóa, đổi QR, xóa bàn)',
      'Duyệt ngoại lệ Hủy / Giảm giá từ xa & xem lịch sử đơn hàng',
      'Quản lý thực đơn: Thêm/sửa món, đổi giá bán Realtime, báo hết món',
      'Quản lý nhân sự, phân ca làm việc & xuất bảng công CSV',
    ],
  },
  STAFF: {
    label: 'Nhân viên phục vụ',
    workspaceLabel: 'Không gian Phục vụ',
    perms: [
      'Theo dõi lịch làm việc cá nhân & chấm công Vào ca / Kết ca',
      'Nhận báo món Bếp đã xong, xử lý khách gọi tại bàn & xác nhận món giá cao',
      'Mở / chuyển / đóng bàn, order hộ khách, in tạm tính 80mm & thanh toán (tiền mặt / VietQR)',
      'Tra cứu thực đơn, giá bán & tình trạng còn / hết món theo thời gian thực',
    ],
  },
  KDS: {
    label: 'Nhân viên Bếp (KDS)',
    workspaceLabel: 'Màn hình Khu Bếp',
    perms: [
      'Theo dõi hàng đợi chế biến Khu Bếp Realtime',
      'Cập nhật tiến độ món (Đang làm → Sẵn sàng → Đã lên bàn)',
      'Báo hết món nhanh, xem lịch sử làm món & in phiếu nhiệt 80mm',
    ],
  },
};

function getInitials(fullName: string, username: string) {
  const cleaned = (fullName || username || 'U')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-zA-ZÀ-ỹ0-9\s]/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length >= 2
    ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
    : (words[0] || username || 'U').slice(0, 2).toUpperCase();
}

const PROFILE_TABS: readonly ProfileTab[] = ['general', 'security', 'schedule', 'permissions'];

export default function ProfilePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [session, setSession] = useState<StoredSession | null>(() => getStoredSession());
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const rawTab = searchParams.get('tab') as ProfileTab | null;
  const activeTab: ProfileTab =
    rawTab && PROFILE_TABS.includes(rawTab) ? rawTab : 'general';
  const setActiveTab = useCallback(
    (next: ProfileTab) => {
      if (next === activeTab) return;
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'general') params.delete('tab');
        else params.set('tab', next);
        return params;
      });
    },
    [activeTab, setSearchParams],
  );

  // Form tên hiển thị
  const [fullName, setFullName] = useState('');
  const [savingName, setSavingName] = useState(false);

  // Form đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadProfile = useCallback(async () => {
    if (!session) return;
    try {
      const data = await apiFetch<any>('/auth/me', { token: session.token });
      setProfile(data);
      setFullName(data.fullName || '');
    } catch (e: any) {
      flash('err', e.message || 'Không tải được hồ sơ người dùng');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const backRoute =
    session.user.role === 'ADMIN'
      ? '/admin'
      : session.user.role === 'KDS'
      ? '/kds'
      : session.user.role === 'STAFF'
      ? '/staff'
      : '/manager';

  const roleMeta = ROLE_META[session.user.role] || {
    label: session.user.role,
    workspaceLabel: 'Không gian làm việc',
    perms: [],
  };

  const currentDisplayName = profile?.fullName || session.user.fullName;
  const isNameChanged = fullName.trim().length > 0 && fullName.trim() !== currentDisplayName;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isNameChanged) return;
    setSavingName(true);
    try {
      const updated = await apiFetch<any>('/auth/profile', {
        method: 'PATCH',
        token: session.token,
        body: JSON.stringify({ fullName: fullName.trim() }),
      });
      const nextSession: StoredSession = {
        ...session,
        user: { ...session.user, fullName: updated.fullName },
      };
      saveStoredSession(nextSession);
      setSession(nextSession);
      flash('ok', 'Đã lưu tên hiển thị mới.');
      loadProfile();
    } catch (e: any) {
      flash('err', e.message || 'Không cập nhật được hồ sơ');
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      flash('err', 'Mật khẩu mới cần tối thiểu 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      flash('err', 'Mật khẩu xác nhận chưa khớp.');
      return;
    }

    setSavingPass(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        token: session.token,
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      flash('ok', 'Đã đổi mật khẩu thành công.');
    } catch (e: any) {
      flash('err', e.message || 'Đổi mật khẩu thất bại');
    } finally {
      setSavingPass(false);
    }
  };

  const handleLogout = () => {
    clearStoredSession();
    navigate('/login', { replace: true });
  };

  const initials = getInitials(currentDisplayName, session.user.username);
  const scheduleCount = profile?.schedules?.length || 0;

  const tabs: { id: ProfileTab; label: string; icon: any; badge?: number }[] = [
    { id: 'general', label: 'Hồ sơ cá nhân', icon: User },
    { id: 'security', label: 'Mật khẩu & Bảo mật', icon: KeyRound },
    { id: 'schedule', label: 'Lịch làm việc', icon: CalendarClock, badge: scheduleCount || undefined },
    { id: 'permissions', label: 'Phân quyền', icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-16 text-[#231914]">
      {/* Top Bar tối giản */}
      <header className="sticky top-0 z-20 border-b border-[#EFE7DC] bg-[#FAF7F2]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link
            to={backRoute}
            className="group inline-flex items-center gap-2 text-sm font-semibold text-[#5E4E45] transition hover:text-[#231914]"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
            <span>Quay lại {roleMeta.workspaceLabel}</span>
          </Link>

          <span className="font-hand text-2xl font-bold text-[#DC531F] select-none">
            FoodBeer.
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-6 sm:pt-10">
        {/* Toast thông báo gọn gàng */}
        {notice && (
          <div
            className={`mb-6 flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
                : 'border-rose-200 bg-rose-50/90 text-rose-800'
            }`}
          >
            {notice.type === 'ok' && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
          {/* CỘT TRÁI: Thông tin nhận diện + Menu tối giản */}
          <aside className="w-full shrink-0 lg:sticky lg:top-24 lg:w-64">
            {/* Avatar + Tên gọn nhẹ không bọc khung nặng nề */}
            <div className="flex items-center gap-3.5 px-1">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EB6B38] to-[#DC531F] text-lg font-extrabold text-white shadow-md shadow-[#DC531F]/20">
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold text-[#231914]">
                  {currentDisplayName}
                </h1>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="truncate font-mono text-xs text-[#8A796E]">
                    @{session.user.username}
                  </span>
                  <span className="rounded-full bg-[#FCECE4] px-2 py-0.5 text-[11px] font-bold text-[#DC531F]">
                    {session.user.role}
                  </span>
                </div>
              </div>
            </div>

            {/* Menu điều hướng: ngang trượt trên Mobile, dọc gọn trên Desktop */}
            <nav className="mt-6 flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'bg-white text-[#231914] shadow-[0_1px_8px_rgba(35,25,20,0.06)] ring-1 ring-[#EAE1D5]'
                        : 'text-[#6E5E53] hover:bg-[#F3ECE2]/80 hover:text-[#231914]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${active ? 'text-[#DC531F]' : 'text-[#9A897D]'}`}
                      />
                      <span>{tab.label}</span>
                    </span>
                    {tab.badge ? (
                      <span className="rounded-full bg-[#FAF2E8] px-2 py-0.5 text-xs font-bold text-[#DC531F]">
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            {/* Nút đăng xuất nhẹ nhàng ở cuối sidebar */}
            <div className="mt-6 hidden border-t border-[#EAE1D5] pt-4 lg:block">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#8A796E] transition hover:bg-rose-50 hover:text-rose-600"
              >
                <LogOut className="h-4 w-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </aside>

          {/* CỘT PHẢI: Nội dung sạch, thoáng, tập trung từng mục */}
          <section className="min-w-0 flex-1 rounded-3xl border border-[#ECE4D9] bg-white shadow-[0_2px_20px_rgba(35,25,20,0.03)]">
            {/* TAB 1: HỒ SƠ CÁ NHÂN */}
            {activeTab === 'general' && (
              <form onSubmit={handleSaveName} className="divide-y divide-[#F2ECE3]">
                <div className="px-6 py-6 sm:px-8">
                  <h2 className="text-lg font-bold text-[#231914]">Hồ sơ cá nhân</h2>
                  <p className="mt-1 text-sm text-[#8A796E]">
                    Cập nhật tên hiển thị và xem thông tin chi nhánh của tài khoản.
                  </p>
                </div>

                {/* Chỉnh sửa họ tên */}
                <div className="px-6 py-6 sm:px-8">
                  <label className="block text-sm font-semibold text-[#3F312A]">
                    Họ và tên hiển thị
                  </label>
                  <p className="mt-0.5 text-xs text-[#8A796E]">
                    Tên này được hiển thị trên hệ thống nội bộ và hóa đơn ca trực.
                  </p>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nhập họ tên của bạn"
                      className="w-full max-w-md rounded-xl border border-[#E2D8CA] bg-white px-4 py-2.5 text-sm font-medium text-[#231914] outline-none transition focus:border-[#DC531F] focus:ring-4 focus:ring-[#DC531F]/10"
                    />
                    <button
                      type="submit"
                      disabled={savingName || !isNameChanged}
                      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#231914] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#DC531F] disabled:cursor-not-allowed disabled:bg-[#E8E0D5] disabled:text-[#9A897D]"
                    >
                      {savingName ? 'Đang lưu...' : 'Lưu thay đổi'}
                    </button>
                  </div>
                </div>

                {/* Thông tin tài khoản & Chi nhánh dạng danh sách phẳng tối giản */}
                <div className="px-6 py-6 sm:px-8">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#9A897D]">
                    Thông tin tài khoản
                  </h3>
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl bg-[#FAF7F2] px-4 py-3.5">
                      <dt className="text-xs font-medium text-[#8A796E]">Tên đăng nhập</dt>
                      <dd className="mt-1 font-mono text-sm font-semibold text-[#231914]">
                        @{session.user.username}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-[#FAF7F2] px-4 py-3.5">
                      <dt className="text-xs font-medium text-[#8A796E]">Vai trò hệ thống</dt>
                      <dd className="mt-1 text-sm font-semibold text-[#DC531F]">
                        {roleMeta.label}
                      </dd>
                    </div>
                  </dl>

                  {profile?.branch && (
                    <div className="mt-4 rounded-2xl bg-[#FAF7F2] px-4 py-4">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#231914]">
                        <Building2 className="h-4 w-4 text-[#DC531F]" />
                        <span>{profile.branch.name}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#6E5E53]">
                        {profile.branch.address && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-[#9A897D]" />
                            {profile.branch.address}
                          </span>
                        )}
                        {profile.branch.phone && (
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5 text-[#9A897D]" />
                            {profile.branch.phone}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </form>
            )}

            {/* TAB 2: ĐỔI MẬT KHẨU */}
            {activeTab === 'security' && (
              <form onSubmit={handleChangePassword} className="divide-y divide-[#F2ECE3]">
                <div className="px-6 py-6 sm:px-8">
                  <h2 className="text-lg font-bold text-[#231914]">Mật khẩu &amp; Bảo mật</h2>
                  <p className="mt-1 text-sm text-[#8A796E]">
                    Sử dụng mật khẩu tối thiểu 6 ký tự để bảo vệ tài khoản nội bộ.
                  </p>
                </div>

                <div className="space-y-5 px-6 py-6 sm:px-8">
                  <div className="max-w-md">
                    <label className="block text-sm font-semibold text-[#3F312A]">
                      Mật khẩu hiện tại
                    </label>
                    <div className="relative mt-2">
                      <input
                        required
                        type={showCurrentPw ? 'text' : 'password'}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Nhập mật khẩu đang dùng"
                        className="w-full rounded-xl border border-[#E2D8CA] bg-white py-2.5 pl-4 pr-11 text-sm text-[#231914] outline-none transition focus:border-[#DC531F] focus:ring-4 focus:ring-[#DC531F]/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A897D] hover:text-[#231914]"
                      >
                        {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="max-w-md">
                    <label className="block text-sm font-semibold text-[#3F312A]">
                      Mật khẩu mới
                    </label>
                    <div className="relative mt-2">
                      <input
                        required
                        type={showNewPw ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Tối thiểu 6 ký tự"
                        className="w-full rounded-xl border border-[#E2D8CA] bg-white py-2.5 pl-4 pr-11 text-sm text-[#231914] outline-none transition focus:border-[#DC531F] focus:ring-4 focus:ring-[#DC531F]/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A897D] hover:text-[#231914]"
                      >
                        {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="max-w-md">
                    <label className="block text-sm font-semibold text-[#3F312A]">
                      Xác nhận mật khẩu mới
                    </label>
                    <input
                      required
                      type={showNewPw ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="mt-2 w-full rounded-xl border border-[#E2D8CA] bg-white px-4 py-2.5 text-sm text-[#231914] outline-none transition focus:border-[#DC531F] focus:ring-4 focus:ring-[#DC531F]/10"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end px-6 py-4 sm:px-8">
                  <button
                    type="submit"
                    disabled={savingPass || !currentPassword || !newPassword || !confirmPassword}
                    className="inline-flex items-center justify-center rounded-xl bg-[#DC531F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B94114] disabled:cursor-not-allowed disabled:bg-[#E8E0D5] disabled:text-[#9A897D]"
                  >
                    {savingPass ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 3: LỊCH LÀM VIỆC */}
            {activeTab === 'schedule' && (
              <div className="divide-y divide-[#F2ECE3]">
                <div className="px-6 py-6 sm:px-8">
                  <h2 className="text-lg font-bold text-[#231914]">Lịch làm việc</h2>
                  <p className="mt-1 text-sm text-[#8A796E]">
                    Các ca trực được phân công cho tài khoản của bạn.
                  </p>
                </div>

                <div className="px-6 py-6 sm:px-8">
                  {loading ? (
                    <p className="py-6 text-center text-sm text-[#8A796E]">Đang tải lịch ca...</p>
                  ) : !profile?.schedules || profile.schedules.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#E6DDD1] bg-[#FAF7F2]/60 px-6 py-10 text-center">
                      <CalendarClock className="mx-auto h-7 w-7 text-[#C4B5A5]" />
                      <p className="mt-2 text-sm font-semibold text-[#5E4E45]">
                        Chưa có lịch ca được phân công
                      </p>
                      <p className="mt-1 text-xs text-[#8A796E]">
                        Khi quản lý xếp lịch, các ca trực của bạn sẽ xuất hiện tại đây.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F2ECE3] overflow-hidden rounded-2xl border border-[#EFE7DC]">
                      {profile.schedules.map((s: any) => (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3.5 transition hover:bg-[#FAF7F2]/60"
                        >
                          <div>
                            <div className="text-sm font-bold text-[#231914]">
                              {s.shiftName}
                              <span className="ml-2 font-mono text-xs font-medium text-[#8A796E]">
                                {s.workDate}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-[#DC531F]">
                              {s.startTime} – {s.endTime}
                              {s.note ? (
                                <span className="ml-2 font-normal text-[#746358]">• {s.note}</span>
                              ) : null}
                            </div>
                          </div>
                          <span className="rounded-full bg-[#FAF2E8] px-3 py-1 text-xs font-semibold text-[#5E4E45]">
                            {s.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: PHÂN QUYỀN */}
            {activeTab === 'permissions' && (
              <div className="divide-y divide-[#F2ECE3]">
                <div className="px-6 py-6 sm:px-8">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-[#231914]">Phạm vi phân quyền</h2>
                      <p className="mt-1 text-sm text-[#8A796E]">
                        Quyền truy cập tương ứng với vai trò hiện tại trên hệ thống.
                      </p>
                    </div>
                    <span className="rounded-full bg-[#FCECE4] px-3 py-1 text-xs font-bold text-[#DC531F]">
                      {roleMeta.label}
                    </span>
                  </div>
                </div>

                <ul className="divide-y divide-[#F4EFE7] px-6 py-2 sm:px-8">
                  {roleMeta.perms.map((p) => (
                    <li key={p} className="flex items-start gap-3 py-4 text-sm text-[#3F312A]">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* Nút đăng xuất dành riêng cho Mobile (dưới cùng) */}
        <div className="mt-6 lg:hidden">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#EAE1D5] bg-white py-3 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" />
            <span>Đăng xuất khỏi tài khoản</span>
          </button>
        </div>
      </main>
    </div>
  );
}
