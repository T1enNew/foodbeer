import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  ChefHat,
  Lock,
  Pencil,
  Search,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface ManagerStaffModuleProps {
  token: string;
  actorRole: string;
  staffList: any[];
  onRefresh: () => void;
  onFlash: (msg: string) => void;
}

function getInitials(fullName: string, username: string) {
  const cleaned = (fullName || username || 'NV')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-zA-ZÀ-ỹ0-9\s]/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length >= 2
    ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
    : (words[0] || username || 'NV').slice(0, 2).toUpperCase();
}

/**
 * Module RIÊNG BIỆT: Quản lý Nhân sự dưới quyền (1 module = 1 mục tiêu)
 * - Xem danh sách nhân sự dưới quyền (STAFF / KDS; riêng Admin xem thêm MANAGER)
 * - Tìm kiếm & lọc bộ phận (chịu tải tốt 50-100+ nhân sự)
 * - Thêm tài khoản nhân viên mới
 */
export default function ManagerStaffModule({
  token,
  actorRole,
  staffList,
  onRefresh,
  onFlash,
}: ManagerStaffModuleProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STAFF' | 'KDS' | 'MANAGER'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('123456');
  const [role, setRole] = useState<'STAFF' | 'KDS' | 'MANAGER'>('STAFF');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const subordinateStaff = useMemo(
    () =>
      staffList.filter((u) => {
        if (actorRole === 'ADMIN') return u.role !== 'ADMIN';
        return u.role === 'STAFF' || u.role === 'KDS';
      }),
    [staffList, actorRole],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subordinateStaff.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
      );
    });
  }, [subordinateStaff, roleFilter, search]);

  const staffCount = subordinateStaff.filter((u) => u.role === 'STAFF').length;
  const kdsCount = subordinateStaff.filter((u) => u.role === 'KDS').length;
  const activeCount = subordinateStaff.filter((u) => u.isActive !== false).length;

  const openCreateModal = () => {
    setEditingUser(null);
    setFullName('');
    setUsername('');
    setPassword('123456');
    setRole('STAFF');
    setErr(null);
    setModalOpen(true);
  };

  const openEditModal = (u: any) => {
    setEditingUser(u);
    setFullName(u.fullName || '');
    setUsername(u.username || '');
    setPassword('');
    setRole((u.role === 'KDS' || u.role === 'MANAGER' ? u.role : 'STAFF') as any);
    setErr(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !username.trim()) {
      setErr('Vui lòng nhập đầy đủ Họ tên và Tên đăng nhập.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      if (editingUser) {
        const payload: any = {
          fullName: fullName.trim(),
          username: username.trim(),
          role,
        };
        if (password.trim()) {
          payload.password = password.trim();
        }
        await apiFetch(`/admin/users/${editingUser.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
        onFlash(`Đã cập nhật nhân sự "${fullName.trim()}"!`);
      } else {
        await apiFetch('/admin/users', {
          method: 'POST',
          token,
          body: JSON.stringify({
            fullName: fullName.trim(),
            username: username.trim(),
            password: password || '123456',
            role,
          }),
        });
        onFlash(`Đã thêm nhân sự "${fullName.trim()}" thành công!`);
      }
      setModalOpen(false);
      setEditingUser(null);
      onRefresh();
    } catch (e: any) {
      setErr(e.message || 'Không lưu được thông tin tài khoản.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: any) => {
    setBusyId(u.id);
    try {
      await apiFetch(`/admin/users/${u.id}/toggle`, { method: 'PATCH', token });
      onFlash(
        u.isActive !== false
          ? `Đã khóa tài khoản "${u.fullName}"`
          : `Đã mở khóa tài khoản "${u.fullName}"`,
      );
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (u: any) => {
    if (
      !window.confirm(
        `Xóa vĩnh viễn tài khoản "${u.fullName}" (@${u.username})? Hành động này không thể hoàn tác.`,
      )
    ) {
      return;
    }
    setBusyId(u.id);
    try {
      await apiFetch(`/admin/users/${u.id}`, { method: 'DELETE', token });
      onFlash(`Đã xóa tài khoản "${u.fullName}"!`);
      onRefresh();
    } catch (e: any) {
      onFlash(e.message || 'Không thể xóa tài khoản.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* 3 KPI Nhân sự dưới quyền */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
            <span>Tổng nhân sự dưới quyền</span>
            <Users className="h-4 w-4 text-[#DC531F]" />
          </div>
          <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#231914]">
            {subordinateStaff.length}
          </div>
          <div className="mt-1 text-right text-xs font-semibold text-emerald-700 tabular-nums">
            {activeCount} đang hoạt động
          </div>
        </div>

        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
            <span>Phục vụ &amp; Thu ngân (STAFF)</span>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-emerald-700">
            {staffCount}
          </div>
          <div className="mt-1 text-right text-xs text-[#8A796E]">Phụ trách bàn &amp; thu ngân</div>
        </div>

        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-[#746358]">
            <span>Bếp &amp; Quầy Bar (KDS)</span>
            <ChefHat className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-right font-display text-3xl font-extrabold tabular-nums text-[#DC531F]">
            {kdsCount}
          </div>
          <div className="mt-1 text-right text-xs text-[#8A796E]">Màn hình KDS &amp; in phiếu 80mm</div>
        </div>
      </div>

      {/* Thanh tìm kiếm + lọc bộ phận + Nút Thêm nhân sự */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Tìm trong ${subordinateStaff.length} nhân viên...`}
              className="w-full rounded-full border border-[#DFD4C5] bg-[#FAF7F2] py-1.5 pl-9 pr-3 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: `Tất cả (${subordinateStaff.length})` },
              { id: 'STAFF', label: `Phục vụ (${staffCount})` },
              { id: 'KDS', label: `Bếp/Bar (${kdsCount})` },
              ...(actorRole === 'ADMIN'
                ? [
                    {
                      id: 'MANAGER',
                      label: `Quản lý (${subordinateStaff.filter((u) => u.role === 'MANAGER').length})`,
                    },
                  ]
                : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id as any)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  roleFilter === tab.id
                    ? 'bg-[#231914] text-white'
                    : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#B94114]"
        >
          <UserPlus className="h-4 w-4" /> Thêm nhân sự
        </button>
      </div>

      {/* Danh sách nhân sự dạng List gọn gàng */}
      <div className="overflow-hidden rounded-2xl border border-[#E8DDD0] bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#8A796E]">
            Không tìm thấy nhân sự nào khớp bộ lọc.
          </div>
        ) : (
          <>
            {/* Tiêu đề cột (Desktop) */}
            <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_168px] items-center gap-4 border-b border-[#EFE6DA] bg-[#FAF7F2] px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-[#8A796E] sm:grid">
              <span>Nhân sự</span>
              <span>Bộ phận</span>
              <span>Trạng thái</span>
              <span className="text-right">Thao tác</span>
            </div>

            <div className="divide-y divide-[#F3ECE1]">
              {filtered.map((u) => {
                const active = u.isActive !== false;
                const isKds = u.role === 'KDS';
                const isMgr = u.role === 'MANAGER';
                const isBusy = busyId === u.id;
                return (
                  <div
                    key={u.id}
                    className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-[#FAF7F2]/60 sm:grid sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_168px] sm:items-center sm:gap-4 sm:px-5"
                  >
                    {/* Cột 1: Avatar + Tên + Username */}
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                          isKds
                            ? 'bg-amber-100 text-amber-800'
                            : isMgr
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-[#FCECE4] text-[#DC531F]'
                        }`}
                      >
                        {getInitials(u.fullName, u.username)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-extrabold text-[#231914]">
                          {u.fullName}
                        </div>
                        <div className="truncate font-mono text-xs text-[#746358]">
                          @{u.username}
                        </div>
                      </div>
                    </div>

                    {/* Cột 2: Bộ phận */}
                    <div className="flex items-center">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          isKds
                            ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80'
                            : isMgr
                            ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200/80'
                            : 'bg-[#FAF7F2] text-[#5E4E45] ring-1 ring-[#E8DDD0]'
                        }`}
                      >
                        {isKds
                          ? 'Bếp & Bar (KDS)'
                          : isMgr
                          ? 'Quản lý ca'
                          : 'Phục vụ / Thu ngân'}
                      </span>
                    </div>

                    {/* Cột 3: Trạng thái */}
                    <div className="flex items-center">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                            : 'bg-zinc-100 text-zinc-600 ring-1 ring-zinc-200'
                        }`}
                      >
                        <BadgeCheck className="h-3.5 w-3.5" />
                        {active ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </div>

                    {/* Cột 4: Thao tác */}
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(u)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6DACD] bg-white px-2.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F] disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Sửa
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(u)}
                        title={active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6DACD] bg-white px-2.5 text-xs font-semibold text-[#5E4E45] transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                      >
                        {active ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        {active ? 'Khóa' : 'Mở'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(u)}
                        title="Xóa tài khoản"
                        aria-label={`Xóa ${u.fullName}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E6DACD] bg-white text-[#8A796E] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Modal Thêm / Sửa nhân viên — rộng rãi, thoáng mắt */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#F2EAE0] px-6 py-5">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#231914]">
                  {editingUser ? 'Chỉnh sửa thông tin nhân sự' : 'Thêm tài khoản nhân sự mới'}
                </h3>
                <p className="mt-0.5 text-xs text-[#746358]">
                  {editingUser
                    ? 'Cập nhật họ tên, tài khoản, bộ phận làm việc hoặc đặt lại mật khẩu.'
                    : 'Tạo tài khoản mới cho nhân sự dưới quyền truy cập hệ thống.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#EAE0D5] bg-[#FAF7F2] text-[#5E4E45] transition hover:bg-[#EFE6DA] hover:text-[#231914]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="space-y-4 px-6 py-5">
              {err && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {err}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#5E4E45]">Họ và tên *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Minh Khang"
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 text-sm font-medium text-[#231914] outline-none transition focus:border-[#DC531F] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#5E4E45]">Tên đăng nhập *</label>
                  <input
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="VD: bep02"
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 font-mono text-sm text-[#231914] outline-none transition focus:border-[#DC531F] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#5E4E45]">
                    {editingUser ? 'Mật khẩu mới (tùy chọn)' : 'Mật khẩu khởi tạo *'}
                  </label>
                  <input
                    required={!editingUser}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editingUser ? 'Để trống nếu giữ nguyên' : '123456'}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-4 text-sm text-[#231914] outline-none transition focus:border-[#DC531F] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#5E4E45]">Bộ phận làm việc</label>
                <div
                  className={`mt-2 grid gap-2.5 ${
                    actorRole === 'ADMIN' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  }`}
                >
                  {[
                    {
                      id: 'STAFF' as const,
                      title: 'Phục vụ / Thu ngân',
                      desc: 'Mở bàn, gọi món, thanh toán',
                    },
                    {
                      id: 'KDS' as const,
                      title: 'Bếp & Quầy Bar',
                      desc: 'Màn hình KDS, in phiếu 80mm',
                    },
                    ...(actorRole === 'ADMIN'
                      ? [
                          {
                            id: 'MANAGER' as const,
                            title: 'Quản lý ca',
                            desc: 'Điều hành bàn, nhân sự, báo cáo',
                          },
                        ]
                      : []),
                  ].map((opt) => {
                    const selected = role === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRole(opt.id)}
                        className={`rounded-2xl border p-3.5 text-left transition ${
                          selected
                            ? 'border-[#DC531F] bg-[#FCECE4]/60 ring-2 ring-[#DC531F]/15'
                            : 'border-[#E6DACD] bg-[#FAF7F2]/60 hover:border-[#CBBCA9] hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-extrabold ${
                              selected ? 'text-[#DC531F]' : 'text-[#231914]'
                            }`}
                          >
                            {opt.title}
                          </span>
                          <span
                            className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                              selected
                                ? 'border-[#DC531F] bg-[#DC531F] shadow-[inset_0_0_0_2.5px_#fff]'
                                : 'border-[#CFC1B1] bg-white'
                            }`}
                          />
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-[#746358]">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-[#F2EAE0] bg-[#FAF7F2]/70 px-6 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 rounded-xl border border-[#DFD4C5] bg-white px-5 text-xs font-bold text-[#231914] transition hover:bg-[#F3ECE1]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-xl bg-[#DC531F] px-6 text-xs font-extrabold text-white shadow-sm shadow-[#DC531F]/25 transition hover:bg-[#B94114] disabled:opacity-50"
              >
                {saving ? 'Đang lưu...' : editingUser ? 'Lưu thay đổi' : 'Tạo nhân sự'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
