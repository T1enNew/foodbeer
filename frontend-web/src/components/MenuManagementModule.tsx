import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { API_URL, apiFetch, formatVnd } from '@/lib/api';
import MoneyInput from '@/components/MoneyInput';
import MenuItemFormModal, { EditableMenuItem } from '@/components/MenuItemFormModal';
import MenuImageLightbox, { PreviewMenuItem } from '@/components/MenuImageLightbox';

export type MenuRole = 'ADMIN' | 'MANAGER' | 'STAFF';

interface MenuManagementModuleProps {
  token: string;
  role: MenuRole;
  menuItems: any[];
  onRefresh: () => void | Promise<void>;
  onFlash: (msg: string) => void;
}

function resolveImg(url?: string | null) {
  if (!url) return '';
  return url.startsWith('http') ? url : `${API_URL}${url}`;
}

export default function MenuManagementModule({
  token,
  role,
  menuItems,
  onRefresh,
  onFlash,
}: MenuManagementModuleProps) {
  const isAdmin = role === 'ADMIN';
  const canEdit = role === 'ADMIN' || role === 'MANAGER';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'OUT'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('Tất cả');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableCardRef = useRef<HTMLDivElement | null>(null);

  // Inline chỉnh giá (Admin chỉnh cả Giá bán + Giá vốn COGS; Manager chỉnh Giá bán)
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editPriceVal, setEditPriceVal] = useState<number>(0);
  const [editCogsVal, setEditCogsVal] = useState<number>(0);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal Thêm/Sửa & Lightbox xem ảnh lớn
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EditableMenuItem | null>(null);
  const [previewItem, setPreviewItem] = useState<PreviewMenuItem | null>(null);

  // Thanh danh mục 1 hàng ngang có mũi tên trượt khi nhiều danh mục
  const catRailRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateCatArrows = useCallback(() => {
    const el = catRailRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  const categoriesWithCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of menuItems) {
      const c = (m.category || 'Món khác').trim();
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [
      { name: 'Tất cả', count: menuItems.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    ];
  }, [menuItems]);

  useEffect(() => {
    const id = requestAnimationFrame(updateCatArrows);
    window.addEventListener('resize', updateCatArrows);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', updateCatArrows);
    };
  }, [categoriesWithCount.length, updateCatArrows]);

  const stats = useMemo(() => {
    const total = menuItems.length;
    const available = menuItems.filter((m) => m.isAvailable).length;
    const out = total - available;
    const highConfirm = menuItems.filter((m) => m.requireConfirm).length;
    let avgMargin = 0;
    if (isAdmin && total > 0) {
      const valid = menuItems.filter((m) => Number(m.price) > 0);
      if (valid.length > 0) {
        const sumMargin = valid.reduce((acc, m) => {
          const p = Number(m.price) || 0;
          const c = Number(m.costCogs) || 0;
          return acc + ((p - c) / p) * 100;
        }, 0);
        avgMargin = Math.round(sumMargin / valid.length);
      }
    }
    return { total, available, out, highConfirm, avgMargin };
  }, [menuItems, isAdmin]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (categoryFilter !== 'Tất cả' && m.category !== categoryFilter) return false;
      if (statusFilter === 'AVAILABLE' && !m.isAvailable) return false;
      if (statusFilter === 'OUT' && m.isAvailable) return false;
      if (q) {
        const hay = `${m.name} ${m.category} ${m.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, categoryFilter, statusFilter, search]);

  const statusIdx = statusFilter === 'ALL' ? 0 : statusFilter === 'AVAILABLE' ? 1 : 2;

  // Reset về trang 1 khi thay đổi bộ lọc hoặc số món/trang
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, categoryFilter, pageSize]);

  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const paginatedItems = useMemo(
    () => filteredItems.slice(startIdx, endIdx),
    [filteredItems, startIdx, endIdx],
  );

  const pageNumbers = useMemo<(number | 'ellipsis')[]>(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [1];
    if (safePage > 3) pages.push('ellipsis');
    const from = Math.max(2, safePage - 1);
    const to = Math.min(totalPages - 1, safePage + 1);
    for (let p = from; p <= to; p++) pages.push(p);
    if (safePage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [safePage, totalPages]);

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(nextPage, totalPages));
    if (clamped === safePage) return;
    setPage(clamped);
    requestAnimationFrame(() => {
      tableCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const toggleAvailability = async (item: any) => {
    if (!canEdit) return;
    setBusyId(item.id);
    try {
      await apiFetch(`/menu/${item.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      onFlash(
        item.isAvailable
          ? `Đã chuyển "${item.name}" sang Tạm hết.`
          : `Đã mở bán lại "${item.name}".`,
      );
      await onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const toggleRequireConfirm = async (item: any) => {
    if (!canEdit) return;
    setBusyId(item.id);
    try {
      await apiFetch(`/menu/${item.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ requireConfirm: !item.requireConfirm }),
      });
      onFlash(
        item.requireConfirm
          ? `Đã tắt Lọc ngầm cho "${item.name}".`
          : `Đã bật Lọc ngầm (xác nhận 1 chạm) cho "${item.name}".`,
      );
      await onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const saveInlinePrice = async (item: any) => {
    if (!canEdit) return;
    const price = Math.max(0, Number(editPriceVal) || 0);
    if (price <= 0) {
      onFlash('Giá bán phải lớn hơn 0đ.');
      return;
    }
    setBusyId(item.id);
    try {
      const payload: Record<string, unknown> = { price };
      if (isAdmin) {
        payload.costCogs = Math.max(0, Number(editCogsVal) || 0);
      }
      await apiFetch(`/menu/${item.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      });
      setEditingPriceId(null);
      onFlash(
        isAdmin
          ? `Đã cập nhật giá bán & giá vốn cho "${item.name}".`
          : `Đã cập nhật giá bán "${item.name}" thành ${formatVnd(price)}.`,
      );
      await onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteItem = async (item: any) => {
    if (!isAdmin) return;
    if (!window.confirm(`Xóa món "${item.name}" khỏi thực đơn? Hành động này không thể hoàn tác.`)) {
      return;
    }
    setBusyId(item.id);
    try {
      await apiFetch(`/menu/${item.id}`, {
        method: 'DELETE',
        token,
      });
      onFlash(`Đã xóa món "${item.name}" khỏi thực đơn.`);
      await onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const existingCategories = useMemo(
    () => Array.from(new Set(menuItems.map((m) => m.category).filter(Boolean))),
    [menuItems],
  );

  const gridColsClass = isAdmin
    ? 'lg:grid-cols-[minmax(0,2.2fr)_minmax(0,0.95fr)_154px_126px_92px_118px_196px]'
    : canEdit
    ? 'lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_160px_124px_196px]'
    : 'lg:grid-cols-[minmax(0,2.6fr)_minmax(0,1.1fr)_160px_126px]';

  return (
    <div className="animate-panel-in space-y-4">
      {/* 1. DẢI CHỈ SỐ TỔNG QUAN GỌN SẮC */}
      <div className="grid grid-cols-2 divide-y divide-[#EFE8DF] overflow-hidden rounded-xl border border-[#EAE2D7] bg-white shadow-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#8A796E]">Tổng thực đơn</div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="font-display text-xl font-semibold text-[#1C1613]">{stats.total}</span>
            <span className="text-xs text-[#9A897D]">món</span>
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8A796E]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Đang phục vụ
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="font-display text-xl font-semibold text-emerald-700">
              {stats.available}
            </span>
            <span className="text-xs text-[#9A897D]">món</span>
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8A796E]">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            Tạm hết món
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span
              className={`font-display text-xl font-semibold ${
                stats.out > 0 ? 'text-rose-600' : 'text-[#1C1613]'
              }`}
            >
              {stats.out}
            </span>
            <span className="text-xs text-[#9A897D]">món</span>
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#8A796E]">
            {isAdmin ? 'Biên lợi nhuận TB' : 'Món bật Lọc ngầm'}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="font-display text-xl font-semibold text-[#DC531F]">
              {isAdmin ? `${stats.avgMargin}%` : stats.highConfirm}
            </span>
            <span className="text-xs text-[#9A897D]">
              {isAdmin ? 'trên giá bán' : 'món giá cao'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. KHỐI BẢNG THỰC ĐƠN LIỀN MẠCH (TÌM KIẾM + LỌC TRẠNG THÁI TRƯỢT + DANH MỤC 1 HÀNG + DANH SÁCH) */}
      <div
        ref={tableCardRef}
        className="overflow-hidden rounded-xl border border-[#EAE2D7] bg-white shadow-sm"
      >
        {/* Thanh công cụ hàng 1: Tìm kiếm + Sliding Status Filter + Nút Thêm món */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8DF] px-4 py-3.5 sm:px-5">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {/* Ô tìm kiếm */}
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A897D]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Tìm trong ${menuItems.length} món ăn, đồ uống...`}
                className="h-9 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] pl-9 pr-8 text-xs font-medium text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A897D] hover:text-[#1C1613]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Thanh lọc trạng thái trượt mượt 60fps */}
            <div className="relative grid h-9 w-full grid-cols-3 rounded-lg border border-[#E6DDD1] bg-[#F3ECE1]/80 p-0.5 sm:w-[336px]">
              <div
                aria-hidden="true"
                style={{
                  transform: `translate3d(${statusIdx * 100}%, 0, 0)`,
                  transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-md bg-white shadow-sm"
              />
              {(
                [
                  { id: 'ALL', label: 'Tất cả', count: stats.total },
                  { id: 'AVAILABLE', label: 'Đang bán', count: stats.available },
                  { id: 'OUT', label: 'Tạm hết', count: stats.out },
                ] as const
              ).map((st) => {
                const active = statusFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`relative z-10 flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'text-[#1C1613]'
                        : 'text-[#6B5B51] hover:text-[#1C1613]'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span
                      className={`tabular-nums text-[11px] ${
                        active ? 'text-[#8A796E]' : 'text-[#9A897D]'
                      }`}
                    >
                      ({st.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#1C1613] px-4 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
            >
              <Plus className="h-4 w-4" /> Thêm món mới
            </button>
          )}
        </div>

        {/* Thanh danh mục 1 hàng ngang duy nhất có nút trượt trái/phải */}
        <div className="relative border-b border-[#EFE8DF] bg-[#FDFBF8]">
          {canScrollLeft && (
            <div className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 flex items-center bg-gradient-to-r from-[#FDFBF8] via-[#FDFBF8]/95 to-transparent pl-2 pr-5">
              <button
                type="button"
                onClick={() => catRailRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
                aria-label="Cuộn danh mục sang trái"
                className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-[#E5DBD0] bg-white text-[#1C1613] shadow-sm transition hover:border-[#1C1613]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          )}

          <div
            ref={catRailRef}
            onScroll={updateCatArrows}
            className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 py-2.5 sm:px-5"
          >
            {categoriesWithCount.map((cat) => {
              const active = categoryFilter === cat.name;
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => setCategoryFilter(cat.name)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all duration-150 ${
                    active
                      ? 'border-[#DC531F] bg-[#DC531F] text-white'
                      : 'border-[#E8DFD3] bg-white text-[#5C4F46] hover:border-[#CFC1AF] hover:text-[#1C1613]'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-[#FAF7F2] text-[#8A796E]'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </div>

          {canScrollRight && (
            <div className="pointer-events-none absolute bottom-0 right-0 top-0 z-10 flex items-center bg-gradient-to-l from-[#FDFBF8] via-[#FDFBF8]/95 to-transparent pl-5 pr-2">
              <button
                type="button"
                onClick={() => catRailRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
                aria-label="Cuộn danh mục sang phải"
                className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-[#E5DBD0] bg-white text-[#1C1613] shadow-sm transition hover:border-[#1C1613]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Tiêu đề cột trên Desktop */}
        {filteredItems.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-semibold text-[#1C1613]">Không tìm thấy món phù hợp</p>
            <p className="mt-1 text-xs text-[#8A796E]">
              Thử đổi từ khóa tìm kiếm hoặc chọn lại danh mục phía trên.
            </p>
          </div>
        ) : (
          <>
            <div
              className={`hidden items-center gap-4 border-b border-[#EFE8DF] bg-[#FAF7F2]/80 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8A796E] lg:grid ${gridColsClass}`}
            >
              <span>Món ăn / Đồ uống</span>
              <span>Danh mục</span>
              <span className="text-right lg:pr-[50px]">Giá bán</span>
              {isAdmin && <span className="text-right">Giá vốn</span>}
              {isAdmin && <span className="text-right">Biên lãi</span>}
              <span className="text-center">Trạng thái</span>
              {canEdit && <span className="text-right">Thao tác</span>}
            </div>

            <div className="divide-y divide-[#F2EAE0]">
              {paginatedItems.map((m) => {
                const priceNum = Number(m.price) || 0;
                const cogsNum = Number(m.costCogs) || 0;
                const margin =
                  priceNum > 0 ? Math.round(((priceNum - cogsNum) / priceNum) * 100) : 0;
                const isEditingPrice = editingPriceId === m.id;
                const isBusy = busyId === m.id;
                const img = resolveImg(m.imageUrl);

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col gap-3 px-4 py-3.5 transition-colors duration-150 lg:grid lg:items-center lg:gap-4 lg:px-5 ${gridColsClass} ${
                      m.isAvailable
                        ? 'bg-white hover:bg-[#FDFBF8]'
                        : 'bg-rose-50/30 hover:bg-rose-50/50'
                    }`}
                  >
                    {/* Cột 1: Ảnh (bấm xem lớn) + Tên món + Mô tả */}
                    <div className="flex min-w-0 items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(m)}
                        title="Bấm để xem ảnh lớn"
                        className="group relative h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[#EAE2D7] bg-[#F3ECE1] transition hover:border-[#DC531F]"
                      >
                        <img
                          src={img || 'https://placehold.co/100x100/F3ECE1/231914?text=FB'}
                          alt={m.name}
                          className={`h-full w-full object-cover transition duration-200 group-hover:scale-105 ${
                            !m.isAvailable ? 'grayscale opacity-55' : ''
                          }`}
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition group-hover:opacity-100">
                          <ZoomIn className="h-3.5 w-3.5 text-white" />
                        </span>
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13.5px] font-semibold text-[#1C1613]">
                            {m.name}
                          </span>
                          {m.requireConfirm && (
                            <span className="hidden shrink-0 rounded bg-[#FCECE4] px-1.5 py-0.5 text-[10px] font-semibold text-[#DC531F] sm:inline lg:hidden">
                              Lọc ngầm
                            </span>
                          )}
                        </div>
                        {m.description && (
                          <p className="mt-0.5 truncate text-xs text-[#7A6A5F]">{m.description}</p>
                        )}
                      </div>
                    </div>

                    {/* Cột 2: Danh mục */}
                    <div className="flex items-center">
                      <span className="inline-flex rounded-md border border-[#EAE2D7] bg-[#FAF7F2] px-2.5 py-1 text-[11.5px] font-medium text-[#5C4F46]">
                        {m.category}
                      </span>
                    </div>

                    {/* Cột 3: Giá bán (hoặc ô sửa inline) */}
                    <div className="flex items-center justify-between lg:justify-end">
                      <span className="text-xs text-[#8A796E] lg:hidden">Giá bán</span>
                      {isEditingPrice ? (
                        <div className="w-28">
                          <MoneyInput
                            value={editPriceVal}
                            onChange={setEditPriceVal}
                            suffix="đ"
                            className="border-[#DC531F] py-1 text-xs text-[#1C1613]"
                          />
                        </div>
                      ) : (
                        <div className="inline-flex items-baseline justify-end gap-1 tabular-nums">
                          <span className="text-[13.5px] font-semibold text-[#C84314]">
                            {formatVnd(priceNum)}
                          </span>
                          <span className="w-[46px] shrink-0 truncate text-left text-[11px] text-[#9A897D]">
                            /{m.unit || 'Phần'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Cột 3b (Admin only): Giá vốn COGS */}
                    {isAdmin && (
                      <div className="flex items-center justify-between lg:justify-end">
                        <span className="text-xs text-[#8A796E] lg:hidden">Giá vốn (COGS)</span>
                        {isEditingPrice ? (
                          <div className="w-28">
                            <MoneyInput
                              value={editCogsVal}
                              onChange={setEditCogsVal}
                              suffix="đ"
                              className="border-[#1C1613] py-1 text-xs text-[#1C1613]"
                            />
                          </div>
                        ) : (
                          <span className="text-xs font-medium tabular-nums text-[#5C4F46]">
                            {formatVnd(cogsNum)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Cột 3c (Admin only): Biên lãi % */}
                    {isAdmin && (
                      <div className="flex items-center justify-between lg:justify-end">
                        <span className="text-xs text-[#8A796E] lg:hidden">Biên lãi</span>
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            margin >= 45
                              ? 'bg-emerald-50 text-emerald-700'
                              : margin >= 25
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {margin}%
                        </span>
                      </div>
                    )}

                    {/* Cột 4: Công tắc Đang bán / Tạm hết (Admin/Manager) hoặc badge chỉ xem (Staff) */}
                    <div className="flex items-center justify-between lg:justify-center">
                      <span className="text-xs text-[#8A796E] lg:hidden">Trạng thái</span>
                      {canEdit ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => toggleAvailability(m)}
                          className="group inline-flex items-center gap-2 text-xs font-semibold transition disabled:opacity-50"
                        >
                          <span
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
                              m.isAvailable ? 'bg-emerald-500' : 'bg-[#D6CCC0]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                m.isAvailable ? 'translate-x-[18px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </span>
                          <span
                            className={
                              m.isAvailable ? 'text-emerald-700' : 'text-[#8A796E]'
                            }
                          >
                            {m.isAvailable ? 'Đang bán' : 'Tạm hết'}
                          </span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            m.isAvailable ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              m.isAvailable ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {m.isAvailable ? 'Đang phục vụ' : 'Tạm hết'}
                        </span>
                      )}
                    </div>

                    {/* Cột 5: Thao tác nhanh (Admin/Manager) */}
                    {canEdit && (
                      <div className="flex items-center justify-end gap-1.5 border-t border-[#F4ECE2] pt-2.5 lg:border-t-0 lg:pt-0">
                        {isEditingPrice ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => saveInlinePrice(m)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#DC531F] px-3 text-xs font-semibold text-white transition hover:bg-[#B94114] disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" /> Lưu
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPriceId(null)}
                              className="inline-flex h-8 items-center rounded-lg border border-[#E2D8CA] bg-white px-2.5 text-xs font-medium text-[#5C4F46] hover:text-[#1C1613]"
                            >
                              Hủy
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => toggleRequireConfirm(m)}
                              title="Bật/tắt lọc ngầm (Nhân viên xác nhận 1 chạm trước khi thả bếp)"
                              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
                                m.requireConfirm
                                  ? 'border-[#DC531F]/40 bg-[#FCECE4] text-[#DC531F]'
                                  : 'border-[#E6DDD1] bg-white text-[#7A6A5F] hover:border-[#1C1613] hover:text-[#1C1613]'
                              }`}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              <span>{m.requireConfirm ? 'Lọc: Bật' : 'Lọc'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingPriceId(m.id);
                                setEditPriceVal(priceNum);
                                setEditCogsVal(cogsNum);
                              }}
                              title={isAdmin ? 'Sửa nhanh giá bán & giá vốn' : 'Sửa nhanh giá bán'}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6DDD1] bg-white text-[#5C4F46] transition hover:border-[#DC531F] hover:text-[#DC531F]"
                            >
                              <Tag className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingItem(m);
                                setFormOpen(true);
                              }}
                              title="Chỉnh sửa đầy đủ thông tin món"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6DDD1] bg-white px-2.5 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] hover:bg-[#FAF7F2]"
                            >
                              <Pencil className="h-3 w-3" /> Sửa
                            </button>

                            {isAdmin && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => deleteItem(m)}
                                title="Xóa món (Chỉ Admin)"
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Thanh phân trang gọn sắc */}
            <div className="flex flex-col items-center justify-between gap-3 border-t border-[#EFE8DF] bg-[#FDFBF8] px-4 py-3 sm:flex-row sm:px-5">
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#7A6A5F] sm:justify-start">
                <span className="tabular-nums">
                  Hiển thị{' '}
                  <strong className="font-semibold text-[#1C1613]">
                    {startIdx + 1}–{endIdx}
                  </strong>{' '}
                  trên{' '}
                  <strong className="font-semibold text-[#1C1613]">{totalItems}</strong> món
                </span>

                <div className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD1] bg-white p-0.5">
                  {[10, 20, 50].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setPageSize(size)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
                        pageSize === size
                          ? 'bg-[#1C1613] text-white'
                          : 'text-[#6B5B51] hover:text-[#1C1613]'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                  <span className="pr-1.5 text-[11px] text-[#9A897D]">/ trang</span>
                </div>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => goToPage(safePage - 1)}
                    aria-label="Trang trước"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  {pageNumbers.map((p, idx) =>
                    p === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="flex h-8 w-7 items-center justify-center text-xs text-[#9A897D]"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => goToPage(p)}
                        className={`flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-xs font-semibold tabular-nums transition ${
                          p === safePage
                            ? 'bg-[#1C1613] text-white shadow-sm'
                            : 'border border-transparent text-[#5C4F46] hover:border-[#E2D8CA] hover:bg-white hover:text-[#1C1613]'
                        }`}
                      >
                        {p}
                      </button>
                    ),
                  )}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => goToPage(safePage + 1)}
                    aria-label="Trang sau"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Modal Thêm / Sửa món hiện đại */}
      {formOpen && canEdit && (
        <MenuItemFormModal
          token={token}
          showCogs={isAdmin}
          existingCategories={existingCategories}
          initialItem={editingItem}
          onClose={() => setFormOpen(false)}
          onSaved={async (msg) => {
            onFlash(msg);
            await onRefresh();
          }}
        />
      )}

      {/* Lightbox xem ảnh lớn */}
      {previewItem && (
        <MenuImageLightbox item={previewItem} onClose={() => setPreviewItem(null)} />
      )}
    </div>
  );
}
