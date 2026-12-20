import { Link } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { StoredSession } from '@/lib/api';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: any;
  badge?: number;
}

export interface SidebarExtraLink {
  label: string;
  icon: any;
  to?: string;
  href?: string;
}

interface SoftIconSidebarProps {
  variant?: 'light' | 'dark';
  session: StoredSession;
  items: SidebarNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  extraLinks?: SidebarExtraLink[];
  onLogout: () => void;
}

export default function SoftIconSidebar({
  variant = 'light',
  session,
  items,
  activeId,
  onSelect,
  extraLinks = [],
  onLogout,
}: SoftIconSidebarProps) {
  const isDark = variant === 'dark';

  const cleanedName = (session.user.fullName || session.user.username || 'U')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-zA-ZÀ-ỹ0-9\s]/g, ' ')
    .trim();
  const words = cleanedName.split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
      : (words[0] || session.user.username || 'U').slice(0, 2).toUpperCase();

  const railCls = isDark
    ? 'bg-[#211915] border-[#342822] text-[#FAF7F2] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.55)]'
    : 'bg-[#F8F3EB] border-white/80 text-[#231914] shadow-[8px_8px_22px_rgba(35,25,20,0.07),-6px_-6px_16px_rgba(255,255,255,0.9)]';

  const idleBtnCls = isDark
    ? 'bg-[#2A201B] text-[#C8B8AC] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_10px_rgba(0,0,0,0.3)] hover:bg-[#342721] hover:text-white'
    : 'bg-[#FAF7F2] text-[#6B5A4E] shadow-[4px_4px_10px_rgba(35,25,20,0.07),-4px_-4px_10px_rgba(255,255,255,0.95)] hover:text-[#DC531F]';

  const activeBtnCls =
    'bg-gradient-to-br from-[#EA6633] to-[#DC531F] text-white shadow-[0_10px_20px_-6px_rgba(220,83,31,0.55)]';

  const tooltipCls = isDark
    ? 'bg-[#FAF7F2] text-[#231914] shadow-lg'
    : 'bg-[#231914] text-white shadow-lg';

  return (
    <aside className="sticky top-0 z-40 hidden h-screen shrink-0 p-3 lg:flex">
      <div
        className={`flex h-full w-[72px] flex-col items-center justify-between rounded-[1.75rem] border py-4 ${railCls}`}
      >
        {/* Logo chữ viết tay FB. Soft UI — bấm quay về Dashboard của chính role hiện tại (không dẫn ra trang chủ khách) */}
        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => items[0] && onSelect(items[0].id)}
            title="Về Dashboard"
            className="group relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EA6633] to-[#C84314] text-white shadow-[0_8px_18px_-5px_rgba(220,83,31,0.55)] transition hover:scale-105"
          >
            <span className="font-hand text-xl font-bold leading-none tracking-tight">FB.</span>
            <span
              className={`pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold opacity-0 transition group-hover:opacity-100 ${tooltipCls}`}
            >
              Dashboard {session.user.role}
            </span>
          </button>

          <div className={`h-px w-8 ${isDark ? 'bg-white/10' : 'bg-[#E5DACB]'}`} />

          {/* Các Icon Module chính */}
          <nav className="flex flex-col items-center gap-2.5">
            {items.map((item) => {
              const Icon = item.icon;
              const active = activeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-label={item.label}
                  className={`group relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-200 ${
                    active ? activeBtnCls : idleBtnCls
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" />
                  {item.badge ? (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white shadow">
                      {item.badge}
                    </span>
                  ) : null}
                  <span
                    className={`pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold opacity-0 transition group-hover:opacity-100 ${tooltipCls}`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Cụm đáy luôn ghim cố định: Tiện ích + Trang Hồ sơ (/profile) + Đăng xuất */}
        <div className="flex flex-col items-center gap-2.5">
          {extraLinks.map((lnk) => {
            const Icon = lnk.icon;
            const inner = (
              <>
                <Icon className="h-[18px] w-[18px]" />
                <span
                  className={`pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold opacity-0 transition group-hover:opacity-100 ${tooltipCls}`}
                >
                  {lnk.label}
                </span>
              </>
            );

            return lnk.to ? (
              <Link
                key={lnk.label}
                to={lnk.to}
                aria-label={lnk.label}
                className={`group relative flex h-10 w-10 items-center justify-center rounded-2xl transition ${idleBtnCls}`}
              >
                {inner}
              </Link>
            ) : (
              <a
                key={lnk.label}
                href={lnk.href}
                target="_blank"
                rel="noreferrer"
                aria-label={lnk.label}
                className={`group relative flex h-10 w-10 items-center justify-center rounded-2xl transition ${idleBtnCls}`}
              >
                {inner}
              </a>
            );
          })}

          <div className={`my-0.5 h-px w-8 ${isDark ? 'bg-white/10' : 'bg-[#E5DACB]'}`} />

          {/* Nút Avatar dẫn thẳng sang trang Hồ sơ riêng (/profile) */}
          <Link
            to="/profile"
            aria-label="Hồ sơ người dùng"
            className={`group relative flex h-11 w-11 items-center justify-center rounded-full text-xs font-extrabold transition ${
              isDark
                ? 'bg-[#352822] text-[#F38C63] ring-2 ring-[#F38C63]/40 hover:ring-[#F38C63]'
                : 'bg-[#FCECE4] text-[#DC531F] shadow-[3px_3px_8px_rgba(35,25,20,0.08),-3px_-3px_8px_rgba(255,255,255,0.95)] ring-2 ring-white hover:ring-[#DC531F]/40'
            }`}
          >
            {initials}
            <span
              className={`pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold opacity-0 transition group-hover:opacity-100 ${tooltipCls}`}
            >
              Hồ sơ: {session.user.fullName}
            </span>
          </Link>

          {/* Nút Đăng xuất */}
          <button
            type="button"
            onClick={onLogout}
            aria-label="Đăng xuất"
            className={`group relative flex h-10 w-10 items-center justify-center rounded-2xl transition ${
              isDark
                ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500 hover:text-white'
                : 'bg-rose-50 text-rose-600 shadow-[3px_3px_8px_rgba(35,25,20,0.06),-3px_-3px_8px_rgba(255,255,255,0.95)] hover:bg-rose-500 hover:text-white'
            }`}
          >
            <LogOut className="h-[18px] w-[18px]" />
            <span
              className={`pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold opacity-0 transition group-hover:opacity-100 ${tooltipCls}`}
            >
              Đăng xuất / Đổi tài khoản
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
}
