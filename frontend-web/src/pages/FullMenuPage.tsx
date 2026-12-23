import { Link, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Star,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, formatVnd } from '@/lib/api';

interface MenuItem {
  id: string;
  category: string;
  name: string;
  description?: string;
  imageUrl?: string;
  unit: string;
  price: number;
  station: 'KITCHEN' | 'BAR';
  isAvailable: boolean;
  requireConfirm: boolean;
}

export default function FullMenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc'>('default');
  const [catOpen, setCatOpen] = useState(true);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const selectedCategory = searchParams.get('cat') || 'Tất cả';
  const setSelectedCategory = useCallback(
    (cat: string) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (cat === 'Tất cả') p.delete('cat');
          else p.set('cat', cat);
          return p;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    window.scrollTo(0, 0);
    apiFetch<MenuItem[]>('/menu/public')
      .then((data) => setMenu(data))
      .catch(() => setMenu([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(
    () => ['Tất cả', ...Array.from(new Set(menu.map((m) => m.category)))],
    [menu],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { 'Tất cả': menu.length };
    for (const m of menu) {
      counts[m.category] = (counts[m.category] || 0) + 1;
    }
    return counts;
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = menu.filter((m) => {
      if (selectedCategory !== 'Tất cả' && m.category !== selectedCategory) return false;
      if (q) {
        const hay = `${m.name} ${m.description || ''} ${m.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [menu, search, selectedCategory, sortBy]);

  const previewIndex = useMemo(
    () => (previewId ? filteredMenu.findIndex((m) => m.id === previewId) : -1),
    [filteredMenu, previewId],
  );
  const previewItem = previewIndex >= 0 ? filteredMenu[previewIndex] : null;

  const goPrev = useCallback(() => {
    if (filteredMenu.length <= 1 || previewIndex < 0) return;
    const prevIdx = (previewIndex - 1 + filteredMenu.length) % filteredMenu.length;
    setPreviewId(filteredMenu[prevIdx].id);
  }, [filteredMenu, previewIndex]);

  const goNext = useCallback(() => {
    if (filteredMenu.length <= 1 || previewIndex < 0) return;
    const nextIdx = (previewIndex + 1) % filteredMenu.length;
    setPreviewId(filteredMenu[nextIdx].id);
  }, [filteredMenu, previewIndex]);

  // Hỗ trợ phím mũi tên & Esc khi đang phóng to ảnh món
  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewId(null);
      } else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewItem, goPrev, goNext]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#231914]">
      {/* Header thương hiệu FoodBeer */}
      <header className="sticky top-0 z-40 border-b border-[#E8DDD0]/80 bg-[#FAF7F2]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
              title="Quay lại Trang chủ"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <Link to="/" className="flex flex-col leading-none">
              <span className="font-hand text-2xl font-bold text-[#231914] sm:text-3xl">
                FoodBeer<span className="text-[#DC531F]">.</span>
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#8A796E]">
                Thực đơn nhà hàng
              </span>
            </Link>
          </div>

          <Link
            to="/booking"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#B94114] sm:px-5 sm:py-2.5"
          >
            Đặt bàn ngay <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Breadcrumb nhẹ */}
      <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#8A796E]">
          <Link to="/" className="hover:text-[#DC531F]">
            Trang chủ
          </Link>
          <span>›</span>
          <button
            type="button"
            onClick={() => setSelectedCategory('Tất cả')}
            className="hover:text-[#DC531F]"
          >
            Thực đơn
          </button>
          {selectedCategory !== 'Tất cả' && (
            <>
              <span>›</span>
              <span className="font-bold text-[#231914]">{selectedCategory}</span>
            </>
          )}
        </nav>
      </div>

      {/* Bộ lọc gọn cho Mobile (< lg) */}
      <div className="mx-auto max-w-6xl px-4 pt-4 lg:hidden">
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A796E]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm món ăn, bia, hải sản..."
            className="h-10 w-full rounded-xl border border-[#E6DACD] bg-white pl-10 pr-9 text-xs font-medium text-[#231914] outline-none focus:border-[#DC531F]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A796E]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                selectedCategory === cat
                  ? 'bg-[#DC531F] text-white shadow-sm'
                  : 'border border-[#E8DDD0] bg-white text-[#5E4E45]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Bố cục 2 cột: Trái là bộ lọc danh mục dọc | Phải là lưới hình món ăn */}
      <main className="mx-auto max-w-6xl px-4 pb-20 pt-5 sm:px-6 lg:grid lg:grid-cols-[236px_minmax(0,1fr)] lg:items-start lg:gap-10 lg:pt-7">
        {/* CỘT TRÁI — Bộ lọc danh mục dọc cố định (Desktop) */}
        <aside className="hidden lg:sticky lg:top-24 lg:block">
          {/* Nhóm Danh mục kiểu thanh dọc tối giản */}
          <div>
            <button
              type="button"
              onClick={() => setCatOpen((v) => !v)}
              className="flex w-full items-center justify-between border-b-2 border-[#DC531F] pb-2.5 text-left"
            >
              <span className="font-display text-[15px] font-extrabold text-[#DC531F]">
                Thực đơn
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#DC531F] transition-transform ${
                  catOpen ? 'rotate-0' : '-rotate-90'
                }`}
              />
            </button>

            {catOpen && (
              <ul className="mt-3 space-y-1">
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <li key={cat}>
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-[13.5px] transition ${
                          active
                            ? 'bg-[#FCECE4]/70 font-extrabold text-[#DC531F]'
                            : 'font-semibold text-[#231914] hover:bg-white/80 hover:text-[#DC531F]'
                        }`}
                      >
                        <span className="truncate">{cat}</span>
                        <span
                          className={`ml-2 text-[11px] tabular-nums ${
                            active ? 'text-[#DC531F]' : 'text-[#9A897D]'
                          }`}
                        >
                          {categoryCounts[cat] ?? 0}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Tìm kiếm & Lọc phụ gọn gàng bên dưới */}
          <div className="mt-6 space-y-3 border-t border-[#E8DDD0] pt-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm nhanh món..."
                className="h-9 w-full rounded-xl border border-[#E6DACD] bg-white pl-8 pr-7 text-xs font-medium text-[#231914] outline-none transition focus:border-[#DC531F]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A796E] hover:text-[#231914]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-9 w-full rounded-xl border border-[#E6DACD] bg-white px-3 text-xs font-semibold text-[#231914] outline-none focus:border-[#DC531F]"
            >
              <option value="default">Sắp xếp: Mặc định</option>
              <option value="price-asc">Giá: Thấp → Cao</option>
              <option value="price-desc">Giá: Cao → Thấp</option>
            </select>
          </div>
        </aside>

        {/* CỘT PHẢI — Lưới hình ảnh món ăn 3 cột sạch sẽ, bấm ảnh để phóng to */}
        <section className="min-w-0">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#231914]">
                {selectedCategory === 'Tất cả' ? 'Tất cả thực đơn' : selectedCategory}
              </h1>
              <p className="mt-0.5 text-xs text-[#8A796E]">
                Chạm vào hình món ăn để phóng to xem chi tiết •{' '}
                <b className="text-[#231914]">{filteredMenu.length}</b> món
              </p>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 sm:gap-7">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="animate-pulse">
                  <div className="aspect-[4/3] w-full rounded-2xl bg-[#EFE6DA]" />
                  <div className="mx-auto mt-3 h-4 w-3/4 rounded bg-[#EFE6DA]" />
                  <div className="mx-auto mt-2 h-3.5 w-1/3 rounded bg-[#EFE6DA]" />
                </div>
              ))}
            </div>
          ) : filteredMenu.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-16 text-center text-sm text-[#746358]">
              Không tìm thấy món phù hợp.
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('Tất cả');
                }}
                className="ml-2 font-bold text-[#DC531F] underline"
              >
                Xem tất cả
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-8">
              {filteredMenu.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPreviewId(item.id)}
                  className={`group flex flex-col text-center focus:outline-none ${
                    !item.isAvailable ? 'opacity-60' : ''
                  }`}
                >
                  {/* Khung ảnh món ăn lớn, sạch, bấm phóng to */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#EAE0D5] bg-[#231914]/5 shadow-sm transition duration-300 group-hover:border-[#DC531F]/40 group-hover:shadow-md">
                    <img
                      src={item.imageUrl || 'https://placehold.co/600x450/F3ECE1/231914?text=FoodBeer'}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />

                    {/* Gợi ý phóng to khi hover */}
                    <span className="pointer-events-none absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-sm transition duration-200 group-hover:opacity-100">
                      <ZoomIn className="h-4 w-4" />
                    </span>

                    {item.requireConfirm && (
                      <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-full bg-[#DC531F] px-2 py-0.5 text-[9.5px] font-bold uppercase text-white shadow">
                        <Star className="h-2.5 w-2.5 fill-white" /> Hot
                      </span>
                    )}

                    {!item.isAvailable && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs font-extrabold uppercase tracking-wider text-white">
                        Tạm hết món
                      </span>
                    )}
                  </div>

                  {/* Tên món & Giá căn giữa tinh gọn */}
                  <h2 className="mt-3 line-clamp-2 px-1 font-display text-[14.5px] font-bold leading-snug text-[#231914] transition group-hover:text-[#DC531F]">
                    {item.name}
                  </h2>
                  <p className="mt-1 text-[13.5px] font-semibold tabular-nums text-[#746358]">
                    {formatVnd(item.price)}
                    <span className="text-[11px] font-normal text-[#9A897D]"> / {item.unit}</span>
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Lightbox Phóng to hình ảnh món ăn + Chuyển qua lại (← / →) */}
      {previewItem && (
        <div
          onClick={() => setPreviewId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          {/* Nút lùi ảnh */}
          {filteredMenu.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Món trước"
              className="fixed left-3 top-1/2 z-50 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/30 sm:left-6"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          {/* Nút tiến ảnh */}
          {filteredMenu.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Món tiếp theo"
              className="fixed right-3 top-1/2 z-50 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/30 sm:right-6"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-[#1C1512] text-white shadow-2xl"
          >
            {/* Nút đóng */}
            <button
              type="button"
              onClick={() => setPreviewId(null)}
              aria-label="Đóng"
              className="absolute right-3.5 top-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Ảnh phóng to tối đa */}
            <div className="flex items-center justify-center bg-black/40">
              <img
                src={
                  previewItem.imageUrl ||
                  'https://placehold.co/900x675/231914/FAF7F2?text=FoodBeer'
                }
                alt={previewItem.name}
                className="max-h-[66vh] w-full object-contain"
              />
            </div>

            {/* Thanh thông tin gọn bên dưới ảnh */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 bg-[#231914] px-6 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#F58F66]">
                  <span>{previewItem.category}</span>
                  <span className="text-white/30">•</span>
                  <span className="text-white/60">
                    {previewIndex + 1} / {filteredMenu.length}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-lg font-extrabold text-white sm:text-xl">
                  {previewItem.name}
                </h3>
                {previewItem.description && (
                  <p className="mt-1 text-xs leading-relaxed text-[#CBB8A6]">
                    {previewItem.description}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <div className="text-right">
                  <div className="font-display text-xl font-extrabold tabular-nums text-[#F58F66]">
                    {formatVnd(previewItem.price)}
                  </div>
                  <div className="text-[11px] text-[#B9A79B]">/ {previewItem.unit}</div>
                </div>
                <Link
                  to="/booking"
                  onClick={() => setPreviewId(null)}
                  className="rounded-xl bg-[#DC531F] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#B94114]"
                >
                  Đặt bàn
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
