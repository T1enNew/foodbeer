import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, LogOut } from 'lucide-react';
import { StoredSession } from '@/lib/api';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: any;
  badge?: number;
}

export interface SidebarNavGroup {
  id: string;
  label: string;
  icon: any;
  /** Nếu đặt directItemId: bấm chọn thẳng module này (không cần menu con) */
  directItemId?: string;
  badge?: number;
  items?: SidebarNavItem[];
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
  items?: SidebarNavItem[];
  groups?: SidebarNavGroup[];
  activeId: string;
  onSelect: (id: string) => void;
  extraLinks?: SidebarExtraLink[];
  onLogout: () => void;
}

export default function SoftIconSidebar({
  variant = 'light',
  session,
  items = [],
  groups,
  activeId,
  onSelect,
  extraLinks = [],
  onLogout,
}: SoftIconSidebarProps) {
  const isDark = variant === 'dark';
  const [hovered, setHovered] = useState(false);
  const leaveTimerRef = useRef<number | null>(null);

  const normalizedGroups: SidebarNavGroup[] =
    groups && groups.length > 0
      ? groups
      : items.map((it) => ({
          id: it.id,
          label: it.label,
          icon: it.icon,
          directItemId: it.id,
          badge: it.badge,
        }));

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const g of normalizedGroups) {
      if (g.items && g.items.length > 0) {
        init[g.id] = true;
      }
    }
    return init;
  });

  useEffect(() => {
    for (const g of normalizedGroups) {
      if (g.items?.some((it) => it.id === activeId)) {
        setOpenGroups((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: true }));
      }
    }
  }, [activeId]);

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setHovered(true);
  };

  const handleMouseLeave = () => {
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 90);
  };

  const toggleGroup = (gid: string) => {
    setOpenGroups((prev) => ({ ...prev, [gid]: !prev[gid] }));
  };

  const cleanedName = (session.user.fullName || session.user.username || 'U')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-zA-ZÀ-ỹ0-9\s]/g, ' ')
    .trim();
  const words = cleanedName.split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
      : (words[0] || session.user.username || 'U').slice(0, 2).toUpperCase();

  const surfaceCls = isDark
    ? hovered
      ? 'bg-[#211915]/98 border-[#3D2F28] text-[#FAF7F2] shadow-[16px_16px_44px_-8px_rgba(0,0,0,0.65)]'
      : 'bg-[#211915] border-[#342822] text-[#FAF7F2] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.55)]'
    : hovered
    ? 'bg-[#FBF7F0]/98 border-[#E6DDD0] text-[#231914] shadow-[16px_14px_40px_-8px_rgba(35,25,20,0.16)]'
    : 'bg-[#F8F3EB] border-white/80 text-[#231914] shadow-[8px_8px_22px_rgba(35,25,20,0.07),-6px_-6px_16px_rgba(255,255,255,0.9)]';

  const idleIconBoxCls = isDark
    ? 'bg-[#2A201B] text-[#C8B8AC] group-hover/row:bg-[#362922] group-hover/row:text-white'
    : 'bg-[#FAF7F2] text-[#6B5A4E] shadow-[2px_2px_6px_rgba(35,25,20,0.06),-2px_-2px_6px_rgba(255,255,255,0.95)] group-hover/row:text-[#DC531F]';

  const activeIconBoxCls =
    'bg-gradient-to-br from-[#EA6633] to-[#DC531F] text-white shadow-[0_6px_14px_-4px_rgba(220,83,31,0.55)]';

  const firstItemId =
    normalizedGroups[0]?.directItemId || normalizedGroups[0]?.items?.[0]?.id || activeId;

  const springTiming = 'duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]';

  return (
    /* Cố định khoảng chiếm chỗ 92px để khi Sidebar mở rộng khi rê chuột, nội dung bên phải KHÔNG bị giật/xô lệch */
    <aside className="sticky top-0 z-40 hidden h-screen w-[92px] shrink-0 lg:block">
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`absolute inset-y-3 left-3 flex flex-col justify-between overflow-hidden rounded-[1.75rem] border py-3.5 backdrop-blur-md transition-[width,box-shadow,background-color,border-color] ${springTiming} ${
          hovered ? 'w-[300px] px-3' : 'w-[68px] px-2'
        } ${surfaceCls}`}
      >
        {/* PHẦN TRÊN: Brand + Nhóm chức năng */}
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Logo Brand */}
          <button
            type="button"
            onClick={() => onSelect(firstItemId)}
            title="Về Dashboard"
            className="flex items-center gap-3 px-1 text-left outline-none"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EA6633] to-[#C84314] text-white shadow-[0_8px_18px_-5px_rgba(220,83,31,0.55)] transition-transform duration-200 hover:scale-105">
              <span className="font-hand text-xl font-bold leading-none tracking-tight">FB.</span>
            </span>
            <div
              className={`min-w-0 overflow-hidden whitespace-nowrap leading-tight transition-all ${springTiming} ${
                hovered ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
              }`}
            >
              <div className="font-display text-[15px] font-extrabold tracking-tight">
                FoodBeer
              </div>
              <div
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-[#F38C63]' : 'text-[#DC531F]'
                }`}
              >
                {session.user.role}
              </div>
            </div>
          </button>

          <div
            className={`my-3 h-px w-full shrink-0 ${isDark ? 'bg-white/10' : 'bg-[#E5DACB]'}`}
          />

          {/* NAVIGATION — Nhóm chức năng (Mục tổng) */}
          <nav className="no-scrollbar flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden pr-0.5">
            {normalizedGroups.map((group) => {
              const GroupIcon = group.icon;
              const children = group.items || [];
              const isDirect = Boolean(group.directItemId) && children.length === 0;
              const isGroupActive = isDirect
                ? activeId === group.directItemId
                : children.some((c) => c.id === activeId);
              const totalBadge = isDirect
                ? group.badge || 0
                : children.reduce((sum, c) => sum + (c.badge || 0), 0);
              const isOpen = hovered && (openGroups[group.id] ?? true);

              if (isDirect) {
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => onSelect(group.directItemId!)}
                    className={`group/row flex w-full items-center gap-3 rounded-2xl p-1 text-left transition-colors duration-200 ${
                      hovered
                        ? isGroupActive
                          ? isDark
                            ? 'bg-white/10'
                            : 'bg-white shadow-sm'
                          : isDark
                          ? 'hover:bg-white/5'
                          : 'hover:bg-white/75'
                        : ''
                    }`}
                  >
                    <span
                      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-200 ${
                        isGroupActive ? activeIconBoxCls : idleIconBoxCls
                      }`}
                    >
                      <GroupIcon className="h-[18px] w-[18px]" />
                      {totalBadge > 0 && !hovered && (
                        <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white shadow">
                          {totalBadge}
                        </span>
                      )}
                    </span>

                    <span
                      className={`flex min-w-0 flex-1 items-center justify-between gap-2 overflow-hidden whitespace-nowrap pr-2 transition-all ${springTiming} ${
                        hovered ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
                      }`}
                    >
                      <span
                        className={`truncate text-xs font-extrabold ${
                          isGroupActive
                            ? isDark
                              ? 'text-[#F38C63]'
                              : 'text-[#DC531F]'
                            : isDark
                            ? 'text-[#E6DAD0]'
                            : 'text-[#231914]'
                        }`}
                      >
                        {group.label}
                      </span>
                      {totalBadge > 0 && (
                        <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums text-white">
                          {totalBadge}
                        </span>
                      )}
                    </span>
                  </button>
                );
              }

              return (
                <div
                  key={group.id}
                  className={`rounded-2xl transition-colors duration-200 ${
                    hovered && isGroupActive
                      ? isDark
                        ? 'bg-white/[0.04]'
                        : 'bg-white/70'
                      : ''
                  }`}
                >
                  {/* Hàng Mục tổng */}
                  <button
                    type="button"
                    onClick={() => {
                      if (!hovered && children[0]) {
                        onSelect(children[0].id);
                      } else {
                        toggleGroup(group.id);
                      }
                    }}
                    className={`group/row flex w-full items-center gap-3 rounded-2xl p-1 text-left transition-colors duration-200 ${
                      hovered
                        ? isDark
                          ? 'hover:bg-white/5'
                          : 'hover:bg-white/80'
                        : ''
                    }`}
                  >
                    <span
                      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-200 ${
                        isGroupActive ? activeIconBoxCls : idleIconBoxCls
                      }`}
                    >
                      <GroupIcon className="h-[18px] w-[18px]" />
                      {totalBadge > 0 && (!hovered || !isOpen) && (
                        <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white shadow">
                          {totalBadge}
                        </span>
                      )}
                    </span>

                    <span
                      className={`flex min-w-0 flex-1 items-center justify-between gap-1.5 overflow-hidden whitespace-nowrap pr-2 transition-all ${springTiming} ${
                        hovered ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
                      }`}
                    >
                      <span
                        className={`truncate text-xs font-extrabold ${
                          isGroupActive
                            ? isDark
                              ? 'text-[#F38C63]'
                              : 'text-[#DC531F]'
                            : isDark
                            ? 'text-[#D6C8BE]'
                            : 'text-[#4A3B33]'
                        }`}
                      >
                        {group.label}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {/* Menu con xổ mượt bằng CSS Grid Rows */}
                  <div
                    className={`grid transition-[grid-template-rows,opacity] ${springTiming} ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div
                        className={`ml-[23px] mt-1 mb-1.5 space-y-0.5 border-l pl-3 pr-1 ${
                          isDark ? 'border-white/10' : 'border-[#E5DACB]'
                        }`}
                      >
                        {children.map((child) => {
                          const ChildIcon = child.icon;
                          const childActive = activeId === child.id;
                          return (
                            <button
                              key={child.id}
                              type="button"
                              onClick={() => onSelect(child.id)}
                              className={`flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-all duration-150 ${
                                childActive
                                  ? activeIconBoxCls
                                  : isDark
                                  ? 'text-[#D6C8BE] hover:bg-white/8 hover:text-white'
                                  : 'text-[#5E4E45] hover:bg-white hover:text-[#231914]'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <ChildIcon className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{child.label}</span>
                              </span>
                              {child.badge ? (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                                    childActive
                                      ? 'bg-white/25 text-white'
                                      : 'bg-rose-500 text-white'
                                  }`}
                                >
                                  {child.badge}
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* PHẦN ĐÁY: Tiện ích + Hồ sơ + Đăng xuất */}
        <div
          className={`mt-2 flex flex-col gap-1.5 border-t pt-3 ${
            isDark ? 'border-white/10' : 'border-[#E5DACB]'
          }`}
        >
          {extraLinks.map((lnk) => {
            const Icon = lnk.icon;
            const rowCls = `group/row flex w-full items-center gap-3 rounded-2xl p-1 text-left transition-colors duration-150 ${
              hovered
                ? isDark
                  ? 'hover:bg-white/8'
                  : 'hover:bg-white'
                : ''
            }`;
            const content = (
              <>
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${idleIconBoxCls}`}
                >
                  <Icon className="h-[17px] w-[17px]" />
                </span>
                <span
                  className={`truncate whitespace-nowrap pr-2 text-xs font-semibold transition-all ${springTiming} ${
                    hovered ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
                  } ${isDark ? 'text-[#C8B8AC]' : 'text-[#5E4E45]'}`}
                >
                  {lnk.label}
                </span>
              </>
            );

            return lnk.to ? (
              <Link key={lnk.label} to={lnk.to} className={rowCls}>
                {content}
              </Link>
            ) : (
              <a
                key={lnk.label}
                href={lnk.href}
                target="_blank"
                rel="noreferrer"
                className={rowCls}
              >
                {content}
              </a>
            );
          })}

          {/* Hồ sơ người dùng */}
          <Link
            to="/profile"
            className={`flex w-full items-center gap-3 rounded-2xl p-1 transition-colors duration-150 ${
              hovered
                ? isDark
                  ? 'bg-[#2B211C] hover:bg-[#352822]'
                  : 'bg-white shadow-sm hover:ring-1 hover:ring-[#DC531F]/40'
                : ''
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition ${
                isDark
                  ? 'bg-[#3A2B24] text-[#F38C63] ring-2 ring-[#F38C63]/30'
                  : 'bg-[#FCECE4] text-[#DC531F] ring-2 ring-white'
              }`}
            >
              {initials}
            </span>
            <div
              className={`min-w-0 overflow-hidden whitespace-nowrap pr-2 leading-tight transition-all ${springTiming} ${
                hovered ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
              }`}
            >
              <div className="truncate text-xs font-extrabold">{session.user.fullName}</div>
              <div
                className={`truncate text-[10px] font-semibold ${
                  isDark ? 'text-[#A8988C]' : 'text-[#8A796E]'
                }`}
              >
                Xem hồ sơ
              </div>
            </div>
          </Link>

          {/* Đăng xuất */}
          <button
            type="button"
            onClick={onLogout}
            className={`group/row flex w-full items-center gap-3 rounded-2xl p-1 text-left transition-colors duration-150 ${
              hovered
                ? isDark
                  ? 'hover:bg-rose-500/15'
                  : 'hover:bg-rose-50'
                : ''
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                isDark
                  ? 'bg-rose-500/15 text-rose-300 group-hover/row:bg-rose-500 group-hover/row:text-white'
                  : 'bg-rose-50 text-rose-600 group-hover/row:bg-rose-500 group-hover/row:text-white'
              }`}
            >
              <LogOut className="h-[17px] w-[17px]" />
            </span>
            <span
              className={`truncate whitespace-nowrap pr-2 text-xs font-bold text-rose-600 transition-all ${springTiming} ${
                hovered ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
              } ${isDark ? 'text-rose-300' : ''}`}
            >
              Đăng xuất
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
}
