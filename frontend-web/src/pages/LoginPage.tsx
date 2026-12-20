import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { ArrowLeft, ChefHat, Crown, Shield, UserCheck } from 'lucide-react';
import { apiFetch, saveStoredSession, StoredSession } from '@/lib/api';

export function routeForRole(role: StoredSession['user']['role']) {
  if (role === 'ADMIN') return '/admin';
  if (role === 'KDS') return '/kds';
  return '/manager';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('manager');
  const [password, setPassword] = useState('123456');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (u = username, p = password) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: u, password: p }),
      });
      const session: StoredSession = { token: res.accessToken, user: res.user };
      saveStoredSession(session);
      navigate(routeForRole(res.user.role), { replace: true });
    } catch (e: any) {
      setError(e.message || 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-5 text-[#231914]">
      <div className="w-full max-w-lg rounded-[2rem] border border-[#E8DDD0] bg-white p-8 shadow-xl shadow-[#231914]/10 sm:p-10">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A796E] hover:text-[#DC531F]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Về trang chủ quán
        </Link>

        <div className="font-hand text-4xl font-bold text-[#DC531F]">FoodBeer.</div>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#231914]">
          Đăng nhập Cổng Nội bộ
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[#746358]">
          Hệ thống tự động đưa bạn vào đúng không gian làm việc theo vai trò: <b>Admin</b> (Tài
          chính &amp; Hệ thống), <b>Quản lý</b> (Vận hành &amp; Nhân sự), <b>Bếp/Bar</b> (KDS).
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLogin();
          }}
          className="mt-5 space-y-3.5"
        >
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
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#DC531F] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#DC531F]/25 transition hover:bg-[#B94114] disabled:opacity-60"
          >
            {loading ? 'Đang xác thực...' : 'Đăng nhập'}
          </button>
        </form>

        <div className="mt-6 border-t border-[#EFE6DA] pt-5">
          <div className="mb-3 text-center text-xs font-medium text-[#8A796E]">
            Chọn nhanh Vai trò Demo (Mật khẩu: 123456)
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => handleLogin('manager', '123456')}
              className="flex items-center gap-2.5 rounded-2xl border border-[#E8DDD0] bg-[#FAF7F2] p-3 text-left transition hover:border-[#DC531F]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FCECE4] text-[#DC531F]">
                <Shield className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#231914]">Quản lý (Manager)</div>
                <div className="text-[10px] text-[#8A796E]">Bàn, Nhân sự, Lịch ca</div>
              </div>
            </button>

            <button
              onClick={() => handleLogin('admin', '123456')}
              className="flex items-center gap-2.5 rounded-2xl border border-[#E8DDD0] bg-[#FAF7F2] p-3 text-left transition hover:border-[#231914]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#231914] text-white">
                <Crown className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#231914]">Chủ quán (Admin)</div>
                <div className="text-[10px] text-[#8A796E]">Doanh thu, COGS, RBAC</div>
              </div>
            </button>

            <button
              onClick={() => handleLogin('staff1', '123456')}
              className="flex items-center gap-2.5 rounded-2xl border border-[#E8DDD0] bg-[#FAF7F2] p-3 text-left transition hover:border-emerald-500"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <UserCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#231914]">Nhân viên</div>
                <div className="text-[10px] text-[#8A796E]">Sơ đồ bàn &amp; Thu ngân</div>
              </div>
            </button>

            <button
              onClick={() => handleLogin('kitchen', '123456')}
              className="flex items-center gap-2.5 rounded-2xl border border-[#E8DDD0] bg-[#FAF7F2] p-3 text-left transition hover:border-sky-500"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <ChefHat className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#231914]">Bếp / Bar (KDS)</div>
                <div className="text-[10px] text-[#8A796E]">Màn hình KDS &amp; In 80mm</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
