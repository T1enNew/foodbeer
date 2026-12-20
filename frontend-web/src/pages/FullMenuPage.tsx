import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Flame,
  Search,
  Sparkles,
  Star,
  Wine,
  X,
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
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tất cả');
  const [stationFilter, setStationFilter] = useState<'ALL' | 'KITCHEN' | 'BAR'>('ALL');
  const [sortBy, setSortBy] = useState<'default' | 'price-asc' | 'price-desc'>('default');
  const [previewItem, setPreviewItem] = useState<MenuItem | null>(null);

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

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = menu.filter((m) => {
      if (selectedCategory !== 'Tất cả' && m.category !== selectedCategory) return false;
      if (stationFilter !== 'ALL' && m.station !== stationFilter) return false;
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
  }, [menu, search, selectedCategory, stationFilter, sortBy]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#231914]">
      {/* Header đồng bộ thương hiệu */}
      <header className="sticky top-0 z-40 border-b border-[#E8DDD0]/80 bg-[#FAF7F2]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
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
                Thực đơn đầy đủ
              </span>
            </Link>
          </div>

          <Link
            to="/#booking"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#B94114] sm:px-5 sm:py-2.5"
          >
            Đặt bàn ngay <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Banner tiêu đề Thực đơn */}
      <section className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-5">
        <div className="rounded-[2rem] border border-[#E8DDD0] bg-gradient-to-br from-white via-[#FAF4EA] to-[#F2E8D8] p-6 sm:p-10">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#DC531F]">
            <Sparkles className="h-3.5 w-3.5" /> FULL MENU • {menu.length} MÓN
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#231914] sm:text-5xl">
            Thực Đơn{' '}
            <span className="font-hand text-4xl font-bold text-[#DC531F] sm:text-6xl">
              FoodBeer
            </span>
          </h1>
          <p className="mt-2.5 max-w-xl text-xs leading-relaxed text-[#5E4E45] sm:text-sm">
            Khám phá trọn bộ món nướng than hoa, lẩu hải sản tươi sống, mồi nhắm và các dòng bia
            ướp lạnh 2°C. Khi đến quán, bạn chỉ cần quét mã QR trên bàn để gọi món tức thì.
          </p>

          {/* Thanh tìm kiếm & lọc Responsive */}
          <div className="mt-6 grid gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A796E]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm món ăn, bia, hải sản..."
                className="w-full rounded-xl border border-[#DFD4C5] bg-white py-2.5 pl-10 pr-4 text-sm text-[#231914] outline-none focus:border-[#DC531F]"
              />
            </div>

            <div className="flex gap-1.5 rounded-xl border border-[#DFD4C5] bg-white p-1 text-xs font-bold sm:col-span-3">
              {([
                { id: 'ALL', label: 'Tất cả' },
                { id: 'KITCHEN', label: 'Bếp' },
                { id: 'BAR', label: 'Bar' },
              ] as const).map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStationFilter(st.id)}
                  className={`flex-1 rounded-lg py-1.5 transition ${
                    stationFilter === st.id
                      ? 'bg-[#231914] text-white'
                      : 'text-[#5E4E45] hover:bg-[#FAF7F2]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="rounded-xl border border-[#DFD4C5] bg-white px-3.5 py-2.5 text-xs font-bold text-[#231914] outline-none sm:col-span-3"
            >
              <option value="default">Sắp xếp: Mặc định</option>
              <option value="price-asc">Giá: Thấp đến Cao</option>
              <option value="price-desc">Giá: Cao đến Thấp</option>
            </select>
          </div>
        </div>
      </section>

      {/* Bộ lọc Danh mục + Lưới toàn bộ món */}
      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-5">
        <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                selectedCategory === cat
                  ? 'bg-[#DC531F] text-white shadow-sm'
                  : 'border border-[#E8DDD0] bg-white text-[#5E4E45] hover:border-[#DC531F]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-[#8A796E]">Đang tải thực đơn đầy đủ...</div>
        ) : filteredMenu.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-16 text-center text-sm text-[#8A796E]">
            Không tìm thấy món phù hợp với từ khóa &ldquo;{search}&rdquo;.
          </div>
        ) : (
          <>
            <div className="mb-4 text-xs font-semibold text-[#8A796E]">
              Hiển thị <b className="text-[#231914]">{filteredMenu.length}</b> / {menu.length} món
            </div>

            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
              {filteredMenu.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setPreviewItem(item)}
                  className={`group flex flex-col overflow-hidden rounded-2xl border border-[#ECE2D5] bg-white p-2.5 text-left transition hover:-translate-y-0.5 hover:border-[#DC531F]/60 hover:shadow-lg ${
                    !item.isAvailable ? 'opacity-60' : ''
                  }`}
                >
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#F3ECE1]">
                    <img
                      src={item.imageUrl || 'https://placehold.co/400x400/F3ECE1/231914?text=Food'}
                      alt={item.name}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {item.requireConfirm && (
                      <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-[#DC531F] px-2 py-0.5 text-[9px] font-bold uppercase text-white shadow">
                        <Star className="h-2.5 w-2.5 fill-white" /> Hot
                      </span>
                    )}
                    {!item.isAvailable && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-xs font-extrabold uppercase tracking-wider text-white">
                        Tạm hết món
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-1 flex-col justify-between px-1 pb-1">
                    <div>
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#8A796E]">
                        {item.station === 'BAR' ? (
                          <Wine className="h-3 w-3 text-[#DC531F]" />
                        ) : (
                          <Flame className="h-3 w-3 text-[#DC531F]" />
                        )}
                        {item.category}
                      </div>
                      <h2 className="mt-0.5 line-clamp-2 font-display text-sm font-bold leading-snug text-[#231914] group-hover:text-[#DC531F]">
                        {item.name}
                      </h2>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#746358]">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline justify-between border-t border-[#F4EDE2] pt-2">
                      <span className="text-sm font-extrabold text-[#DC531F]">
                        {formatVnd(item.price)}
                      </span>
                      <span className="text-[10px] text-[#8A796E]">/ {item.unit}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </main>

      {/* Modal chi tiết món */}
      {previewItem && (
        <div
          onClick={() => setPreviewItem(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-t-3xl border border-[#E8DDD0] bg-[#FAF7F2] shadow-2xl sm:rounded-3xl"
          >
            <div className="relative h-56 w-full bg-[#F3ECE1]">
              <img
                src={previewItem.imageUrl || 'https://placehold.co/600x400/F3ECE1/231914?text=Food'}
                alt={previewItem.name}
                className="h-full w-full object-cover"
              />
              <button
                onClick={() => setPreviewItem(null)}
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#231914] shadow"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#DC531F]">
                {previewItem.category} • {previewItem.station === 'BAR' ? 'Quầy Bar' : 'Bếp nóng'}
              </div>
              <h3 className="mt-1 font-display text-2xl font-bold text-[#231914]">
                {previewItem.name}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5E4E45]">
                {previewItem.description}
              </p>
              <div className="mt-5 flex items-center justify-between border-t border-[#E8DDD0] pt-4">
                <div>
                  <span className="text-xl font-extrabold text-[#DC531F]">
                    {formatVnd(previewItem.price)}
                  </span>
                  <span className="ml-1 text-xs text-[#8A796E]">/ {previewItem.unit}</span>
                </div>
                <Link
                  to="/#booking"
                  onClick={() => setPreviewItem(null)}
                  className="rounded-xl bg-[#DC531F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#B94114]"
                >
                  Đặt bàn thưởng thức
                </Link>
              </div>
              <p className="mt-3 text-[11px] text-[#8A796E]">
                * Khi ngồi tại quán, bạn chỉ cần quét mã QR trên bàn để đặt món trực tiếp không cần tải app.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
