import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Award, Crown, Shield, UserPlus } from 'lucide-react';
import {
  apiFetch,
  consumeKickedNotice,
  saveCustomerSession,
  saveStoredSession,
  StoredCustomerSession,
  StoredSession,
} from '@/lib/api';

export function routeForRole(role: StoredSession['user']['role']) {
  if (role === 'ADMIN') return '/admin';
  if (role === 'KDS') return '/kds';
  return '/manager';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>(
    searchParams.get('mode') === 'register' ? 'REGISTER' : 'LOGIN',
  );

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [kickedNotice, setKickedNotice] = useState<string | null>(null);

  useEffect(() => {
    const notice = consumeKickedNotice('INTERNAL') || consumeKickedNotice('CUSTOMER');
    if (notice) setKickedNotice(notice);
  }, []);

  const handleUnifiedLogin = async (idVal = identifier, passVal = password) => {
    setLoading(true);
    setError('');
    setKickedNotice(null);
    try {
      const res = await apiFetch<any>('/auth/unified-login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: idVal.trim(),
          password: passVal,
          platform: 'WEB',
        }),
      });

      if (res.accountType === 'CUSTOMER') {
        const custSession: StoredCustomerSession = {
          token: res.accessToken,
          sessionId: res.sessionId,
          customer: res.customer,
        };
        saveCustomerSession(custSession);
        navigate('/member', { replace: true });
      } else {
        const staffSession: StoredSession = {
          token: res.accessToken,
          sessionId: res.sessionId,
          user: res.user,
        };
        saveStoredSession(staffSession);
        navigate(routeForRole(res.user.role), { replace: true });
      }
    } catch (e: any) {
      setError(e.message || 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setKickedNotice(null);
    try {
      const res = await apiFetch<any>('/customers/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: identifier.trim(),
          password,
          platform: 'WEB',
        }),
      });
      const custSession: StoredCustomerSession = {
        token: res.accessToken,
        sessionId: res.sessionId,
        customer: res.customer,
      };
      saveCustomerSession(custSession);
      navigate('/member', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Không thể đăng ký thành viên.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-4 text-[#1C1613] sm:p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#EAE2D7] bg-white p-6 shadow-xl shadow-[#18120E]/8 sm:p-8">
        <Link
          to="/"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A796E] transition hover:text-[#DC531F]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Về trang chủ quán
        </Link>

        <div className="font-hand text-4xl font-bold leading-none text-[#DC531F]">FoodBeer.</div>
        <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#1C1613]">
          {mode === 'LOGIN' ? 'Đăng nhập FoodBeer' : 'Đăng ký Thành viên'}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[#6B5B51]">
          {mode === 'LOGIN'
            ? 'Dùng chung cho cả Hội viên tích điểm (nhập SĐT) và Nhân sự quán (nhập tài khoản). Hệ thống tự đưa bạn vào đúng giao diện.'
            : 'Tạo thẻ Hội viên miễn phí bằng SĐT để nhận ngay +10 điểm chào mừng, tích điểm hóa đơn & đổi Voucher.'}
        </p>

        {/* Thanh chuyển Đăng nhập / Đăng ký Hội viên */}
        <div className="relative mt-5 grid grid-cols-2 rounded-lg bg-[#F3ECE1] p-1">
          <div
            style={{
              transform: `translate3d(${mode === 'REGISTER' ? '100%' : '0%'}, 0, 0)`,
              transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-md bg-white shadow-sm"
          />
          <button
            type="button"
            onClick={() => {
              setMode('LOGIN');
              setError('');
            }}
            className={`relative z-10 py-2 text-xs font-semibold transition ${
              mode === 'LOGIN' ? 'text-[#1C1613]' : 'text-[#6B5B51]'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('REGISTER');
              setError('');
            }}
            className={`relative z-10 inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold transition ${
              mode === 'REGISTER' ? 'text-[#1C1613]' : 'text-[#6B5B51]'
            }`}
          >
            <Award className="h-3.5 w-3.5 text-[#DC531F]" />
            Đăng ký (+10đ)
          </button>
        </div>

        {kickedNotice && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{kickedNotice}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {mode === 'LOGIN' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleUnifiedLogin();
            }}
            className="mt-5 space-y-3.5"
          >
            <div>
              <label className="text-xs font-medium text-[#5C4F46]">
                Số điện thoại hoặc Tài khoản
              </label>
              <input
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="VD: 0909888666 hoặc manager"
                className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#5C4F46]">Mật khẩu</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu..."
                className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-xl bg-[#1C1613] text-sm font-semibold text-white transition hover:bg-[#DC531F] disabled:opacity-60"
            >
              {loading ? 'Đang xác thực...' : 'Đăng nhập'}
            </button>

            <p className="text-center text-[11px] text-[#8A796E]">
              Giới hạn tối đa <b>1 tab Web</b> + <b>1 App</b> cho mỗi tài khoản.
            </p>
          </form>
        ) : (
          <form onSubmit={handleRegisterMember} className="mt-5 space-y-3.5">
            <div>
              <label className="text-xs font-medium text-[#5C4F46]">Họ và tên *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Minh Quân"
                className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#5C4F46]">Số điện thoại *</label>
              <input
                required
                type="tel"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="0909 xxx xxx"
                className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm tabular-nums text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#5C4F46]">Mật khẩu *</label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                className="mt-1 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#DC531F] text-sm font-semibold text-white shadow-sm shadow-[#DC531F]/20 transition hover:bg-[#B94114] disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              {loading ? 'Đang tạo thẻ...' : 'Tạo thẻ Thành viên (+10 điểm)'}
            </button>
          </form>
        )}

        {mode === 'LOGIN' && (
          <div className="mt-6 border-t border-[#EFE8DF] pt-4">
            <div className="mb-2.5 text-center text-[11px] font-medium text-[#8A796E]">
              Truy cập nhanh tài khoản Demo nội bộ (MK: 123456)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleUnifiedLogin('manager', '123456')}
                className="flex items-center gap-2 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-2.5 text-left transition hover:border-[#DC531F]"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FCECE4] text-[#DC531F]">
                  <Shield className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#1C1613]">Quản lý</div>
                  <div className="truncate text-[10px] text-[#8A796E]">manager</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleUnifiedLogin('admin', '123456')}
                className="flex items-center gap-2 rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] p-2.5 text-left transition hover:border-[#1C1613]"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1C1613] text-white">
                  <Crown className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#1C1613]">Chủ quán</div>
                  <div className="truncate text-[10px] text-[#8A796E]">admin</div>
                </div>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
