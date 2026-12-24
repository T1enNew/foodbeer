import { Link } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  Heart,
  MapPin,
  Menu,
  Navigation,
  Phone,
  QrCode,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { API_URL, apiFetch, formatVnd } from '@/lib/api';
import { PublicZoneSpace } from '@/components/ReservationSection';
import MenuImageLightbox from '@/components/MenuImageLightbox';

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

const REVIEWS = [
  {
    name: 'Minh Quân',
    initial: 'Q',
    tag: 'Khách quen • Sân vườn',
    quote:
      'Sườn nướng mềm mọng, bia rót lạnh sâu đúng gu. Ngồi bàn quét mã QR gọi thêm đá và bia lên cực nhanh, bill hiển thị rõ ràng từng món.',
  },
  {
    name: 'Thảo Vy',
    initial: 'V',
    tag: 'Đặt tiệc • Phòng VIP',
    quote:
      'Không gian ấm cúng, không quá ồn ào như quán nhậu truyền thống. Phòng VIP đặt tiệc sinh nhật công ty rất thoải mái và chu đáo.',
  },
  {
    name: 'Hoàng Nam',
    initial: 'N',
    tag: 'Nhóm bạn cuối tuần',
    quote:
      'Đặt bàn chọn sẵn món trước nên vừa tới quán là có lẩu hải sản và tháp bia 3 lít sẵn sàng. Rất tiện cho nhóm đông người.',
  },
];

const FALLBACK_SPACES = [
  {
    id: 'space-garden',
    name: 'Sân vườn',
    tag: 'Ánh đèn vàng ấm & gió trời',
    capacityText: '4 – 8 chỗ',
    shortDesc: 'Lý tưởng cho buổi hẹn sau giờ làm cùng đồng nghiệp và bạn bè thân.',
    imageUrl:
      'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'space-indoor',
    name: 'Phòng lạnh',
    tag: 'Mát mẻ & ấm cúng',
    capacityText: '4 – 10 chỗ',
    shortDesc: 'Không gian điều hòa dễ chịu, bàn gỗ rộng cho bữa tối gia đình & đối tác.',
    imageUrl:
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'space-vip',
    name: 'Phòng VIP',
    tag: 'Riêng tư cho tiệc nhóm',
    capacityText: '10 – 16 chỗ',
    shortDesc: 'Phòng khép kín lịch sự, phù hợp tiếp khách, liên hoan hoặc sinh nhật.',
    imageUrl:
      'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=900&q=80',
  },
];

function resolveImg(url?: string | null) {
  if (!url) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('http://10.0.2.2:4000/uploads/') ||
    trimmed.startsWith('http://127.0.0.1:4000/uploads/') ||
    trimmed.startsWith('http://localhost:4000/uploads/')
  ) {
    const idx = trimmed.indexOf('/uploads/');
    return `${API_URL}${trimmed.slice(idx)}`;
  }
  return trimmed.startsWith('http') ? trimmed : `${API_URL}${trimmed}`;
}

/** Hook đồng bộ chỉ số slide đang xem cho mobile horizontal snap-carousel */
function useSnapCarousel(itemCount: number) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const onScroll = useCallback(() => {
    const el = railRef.current;
    if (!el || itemCount <= 1) return;
    const firstChild = el.firstElementChild as HTMLElement | null;
    if (!firstChild) return;
    const step = firstChild.offsetWidth + 14;
    if (step <= 0) return;
    const idx = Math.round(el.scrollLeft / step);
    setActiveIdx(Math.max(0, Math.min(idx, itemCount - 1)));
  }, [itemCount]);

  const scrollToIdx = useCallback((idx: number) => {
    const el = railRef.current;
    if (!el) return;
    const target = el.children[idx] as HTMLElement | undefined;
    if (target) {
      el.scrollTo({
        left: Math.max(0, target.offsetLeft - 16),
        behavior: 'smooth',
      });
    }
  }, []);

  return { railRef, activeIdx, onScroll, scrollToIdx };
}

export default function HomePage() {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [zones, setZones] = useState<PublicZoneSpace[]>([]);
  const [previewItem, setPreviewItem] = useState<MenuItem | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<MenuItem[]>('/menu/public').catch(() => []),
      apiFetch<PublicZoneSpace[]>('/zones/public').catch(() => []),
    ])
      .then(([m, z]) => {
        setMenu(m);
        setZones(z);
      })
      .finally(() => setLoading(false));
  }, []);

  // 3 món được yêu thích nhất
  const featuredMenu = useMemo(() => {
    const picks = menu.filter((m) => m.requireConfirm);
    return (picks.length >= 3 ? picks : menu).slice(0, 3);
  }, [menu]);

  // 6 món tiêu biểu phân bổ đều nhiều danh mục (không chỉ hiển thị toàn bia)
  const previewMenu = useMemo(() => {
    if (menu.length <= 6) return menu;
    const byCat = new Map<string, MenuItem[]>();
    for (const item of menu) {
      const cat = item.category || 'Khác';
      const arr = byCat.get(cat) || [];
      arr.push(item);
      byCat.set(cat, arr);
    }
    const balanced: MenuItem[] = [];
    let round = 0;
    while (balanced.length < 6) {
      let added = false;
      for (const list of byCat.values()) {
        if (list[round] && balanced.length < 6) {
          balanced.push(list[round]);
          added = true;
        }
      }
      if (!added) break;
      round++;
    }
    return balanced;
  }, [menu]);

  // Danh sách không gian thực tế từ API (hoặc fallback mặc định)
  const displaySpaces = useMemo(() => {
    if (zones.length === 0) return FALLBACK_SPACES;
    return zones.slice(0, 6).map((z, idx) => {
      const fb = FALLBACK_SPACES[idx % FALLBACK_SPACES.length];
      return {
        id: z.id || `zone-${idx}`,
        name: z.name,
        tag: z.tag || fb.tag,
        capacityText: (z.capacityText || fb.capacityText).replace(/khách/gi, 'chỗ'),
        shortDesc: z.shortDesc || z.description || fb.shortDesc,
        imageUrl: resolveImg(z.imageUrl) || fb.imageUrl,
      };
    });
  }, [zones]);

  const featuredCarousel = useSnapCarousel(featuredMenu.length);
  const reviewCarousel = useSnapCarousel(REVIEWS.length);
  const spaceCarousel = useSnapCarousel(displaySpaces.length);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1613]">
      {/* TOP NAVIGATION — Gọn sắc trên cả Desktop & Mobile */}
      <header className="sticky top-0 z-40 border-b border-[#EAE2D7]/90 bg-[#FAF7F2]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-5 sm:py-3.5">
          <Link to="/" className="flex flex-col leading-none">
            <span className="font-hand text-[28px] font-bold tracking-tight text-[#1C1613] sm:text-3xl">
              FoodBeer<span className="text-[#DC531F]">.</span>
            </span>
            <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#8A796E]">
              Craft Beer &amp; Kitchen
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-[13.5px] font-medium text-[#5C4F46] md:flex">
            <a href="#featured" className="transition hover:text-[#DC531F]">
              Món đặc sắc
            </a>
            <Link to="/menu" className="transition hover:text-[#DC531F]">
              Thực đơn
            </Link>
            <Link to="/space" className="transition hover:text-[#DC531F]">
              Không gian
            </Link>
            <Link to="/booking" className="transition hover:text-[#DC531F]">
              Đặt bàn
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/scan"
              className="hidden items-center gap-1.5 rounded-lg border border-[#E2D8CA] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] sm:inline-flex"
            >
              <QrCode className="h-3.5 w-3.5 text-[#DC531F]" /> Quét QR
            </Link>
            <Link
              to="/booking"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC531F] px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-[#DC531F]/20 transition hover:bg-[#B94114] sm:px-4"
            >
              Đặt bàn ngay <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              aria-label="Mở menu điều hướng"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#1C1613] transition hover:border-[#1C1613] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Nav gọn đẹp có icon & phân tách rõ */}
        {mobileMenuOpen && (
          <div className="border-t border-[#EAE2D7] bg-white px-4 py-3 shadow-lg md:hidden">
            <nav className="divide-y divide-[#F3ECE2] text-[13.5px] font-semibold text-[#1C1613]">
              <a
                href="#featured"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between py-3 transition hover:text-[#DC531F]"
              >
                <span className="flex items-center gap-2.5">
                  <Flame className="h-4 w-4 text-[#DC531F]" />
                  Món đặc sắc
                </span>
                <ChevronRight className="h-4 w-4 text-[#B6A79B]" />
              </a>
              <Link
                to="/menu"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between py-3 transition hover:text-[#DC531F]"
              >
                <span className="flex items-center gap-2.5">
                  <UtensilsCrossed className="h-4 w-4 text-[#DC531F]" />
                  Thực đơn đầy đủ
                </span>
                <ChevronRight className="h-4 w-4 text-[#B6A79B]" />
              </Link>
              <Link
                to="/space"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between py-3 transition hover:text-[#DC531F]"
              >
                <span className="flex items-center gap-2.5">
                  <Compass className="h-4 w-4 text-[#DC531F]" />
                  Không gian quán
                </span>
                <ChevronRight className="h-4 w-4 text-[#B6A79B]" />
              </Link>
              <Link
                to="/booking"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between py-3 transition hover:text-[#DC531F]"
              >
                <span className="flex items-center gap-2.5">
                  <CalendarCheck className="h-4 w-4 text-[#DC531F]" />
                  Đặt bàn trực tuyến
                </span>
                <ChevronRight className="h-4 w-4 text-[#B6A79B]" />
              </Link>
            </nav>

            <div className="mt-2 pt-2">
              <Link
                to="/scan"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1C1613] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
              >
                <QrCode className="h-4 w-4" />
                Quét mã QR gọi món tại bàn
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* SECTION 1: HERO — Ảnh sắc nét 100% trên Mobile (hết lỗi mờ góc ảnh) */}
      <section className="mx-auto max-w-6xl px-4 pb-10 pt-4 sm:px-5 sm:pb-14 sm:pt-6">
        <div className="relative overflow-hidden rounded-2xl border border-[#EAE2D7] bg-gradient-to-br from-[#FDFBF7] via-[#F7F1E7] to-[#EFE5D6] shadow-[0_20px_50px_-28px_rgba(28,22,19,0.2)] sm:rounded-[28px]">
          <div className="grid items-center lg:grid-cols-12">
            {/* Nội dung bên trái (trên Mobile nằm gọn phía trên ảnh) */}
            <div className="relative z-10 p-5 sm:p-10 lg:col-span-6 lg:p-12 lg:pr-6">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#DC531F]">
                Craft Beer • Grill • Moments
              </p>

              <h1 className="mt-3 font-display text-[30px] font-bold leading-[1.14] tracking-[-0.025em] text-[#1C1613] sm:text-5xl">
                Chiều tan tầm,
                <span className="my-0.5 block font-hand text-[40px] font-bold leading-[1.12] text-[#DC531F] sm:my-1 sm:text-6xl">
                  bia lạnh rót đầy,
                </span>
                món ngon tròn vị.
              </h1>

              <p className="mt-3.5 max-w-md text-[13.5px] leading-relaxed text-[#5C4F46] sm:mt-4 sm:text-[15px]">
                Không gian gặp gỡ ấm cúng giữa lòng Sài Gòn — hội tụ bia tươi ướp lạnh 2°C, sườn
                nướng than hoa và lẩu hải sản đậm vị cho mọi buổi tụ họp.
              </p>

              {/* CTA tối ưu cho Mobile (nút chính full-width + 2 nút phụ cân đối) & Desktop */}
              <div className="mt-5 flex flex-col gap-2.5 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  to="/scan"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#DC531F] px-5 text-sm font-semibold text-white shadow-md shadow-[#DC531F]/20 transition hover:bg-[#B94114] sm:px-6"
                >
                  <QrCode className="h-4 w-4" />
                  Quét QR gọi món
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <div className="grid grid-cols-2 gap-2.5 sm:flex sm:gap-2.5">
                  <Link
                    to="/menu"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#DCD0C0] bg-white/90 px-4 text-[13px] font-semibold text-[#1C1613] transition hover:border-[#1C1613] hover:bg-white sm:px-5"
                  >
                    Thực đơn
                  </Link>
                  <Link
                    to="/booking"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#DCD0C0] bg-white/90 px-4 text-[13px] font-semibold text-[#1C1613] transition hover:border-[#1C1613] hover:bg-white sm:px-5"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#DC531F]" /> Đặt bàn
                  </Link>
                </div>
              </div>

              {/* 3 Điểm nổi bật gọn gàng */}
              <div className="mt-6 grid grid-cols-3 gap-2 border-t border-[#E6DACB] pt-4 sm:mt-8 sm:gap-4 sm:pt-5">
                <div className="flex flex-col gap-1">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FCECE4] text-[#DC531F]">
                    <Flame className="h-3.5 w-3.5" />
                  </div>
                  <div className="text-[11.5px] font-semibold leading-tight text-[#1C1613] sm:text-xs">
                    Nướng than hoa
                  </div>
                  <div className="text-[10.5px] text-[#8A796E]">Tươi mỗi ngày</div>
                </div>

                <div className="flex flex-col gap-1 border-l border-[#E6DACB] pl-2.5 sm:pl-4">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FCECE4] text-[#DC531F]">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <div className="text-[11.5px] font-semibold leading-tight text-[#1C1613] sm:text-xs">
                    Bia lạnh 2°C
                  </div>
                  <div className="text-[10.5px] text-[#8A796E]">Rót tại quầy</div>
                </div>

                <div className="flex flex-col gap-1 border-l border-[#E6DACB] pl-2.5 sm:pl-4">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FCECE4] text-[#DC531F]">
                    <Heart className="h-3.5 w-3.5" />
                  </div>
                  <div className="text-[11.5px] font-semibold leading-tight text-[#1C1613] sm:text-xs">
                    Gọi tại bàn
                  </div>
                  <div className="text-[10.5px] text-[#8A796E]">Nhanh, rõ bill</div>
                </div>
              </div>
            </div>

            {/* Khung ảnh Hero: Sắc nét tuyệt đối trên Mobile (chỉ dùng gradient chuyển tiếp trên lg desktop) */}
            <div className="relative aspect-[4/3] w-full overflow-hidden sm:aspect-[16/10] lg:col-span-6 lg:aspect-auto lg:h-full lg:min-h-[510px]">
              <img
                src="https://images.unsplash.com/photo-1544025162-d76694265947?w=1200&q=85"
                alt="FoodBeer Signature Grill"
                className="h-full w-full object-cover"
              />
              {/* Desktop: chuyển sắc mềm ở mép trái tiếp giáp cột chữ */}
              <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-24 bg-gradient-to-r from-[#F4ECE0] via-[#F4ECE0]/40 to-transparent lg:block" />
              {/* Mobile: chỉ phủ tối rất nhẹ ở đáy để thẻ nổi rõ chữ, tuyệt đối không làm mờ góc ảnh */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent lg:hidden" />

              {/* Thẻ Signature Draft gọn tinh tế */}
              <div className="absolute bottom-3 left-3 right-3 flex items-center gap-3 rounded-xl border border-white/70 bg-white/95 p-2.5 shadow-lg backdrop-blur-md sm:bottom-5 sm:left-auto sm:right-5 sm:w-72 sm:p-3">
                <img
                  src="https://images.unsplash.com/photo-1575037614876-c38a4d44f5b8?w=200&q=80"
                  alt="Craft Beer"
                  className="h-12 w-12 shrink-0 rounded-lg object-cover sm:h-13 sm:w-13"
                />
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#DC531F]">
                    Signature Draft
                  </span>
                  <div className="truncate text-[13.5px] font-semibold text-[#1C1613]">
                    Tháp Bia Tươi 3 Lít
                  </div>
                  <div className="text-xs font-medium tabular-nums text-[#6B5B51]">
                    285.000đ • Ướp lạnh 2°C
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: MÓN ĐƯỢC YÊU THÍCH — Mobile Carousel vuốt mượt + Desktop 3 cột */}
      <section id="featured" className="mx-auto max-w-6xl px-4 py-8 sm:px-5 sm:py-12">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-lg">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DC531F]">
              <Flame className="h-3.5 w-3.5" /> Gợi ý từ bếp trưởng
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-[-0.025em] text-[#1C1613] sm:text-3xl">
              Món Được Yêu Thích Tháng Này
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#6B5B51]">
              Tuyển chọn món nướng than hoa, lẩu hải sản và tháp bia được gọi nhiều nhất mỗi tối —
              nguyên liệu tươi nhập mới trong ngày.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 md:justify-end">
            <Link
              to="/menu"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2D8CA] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613]"
            >
              Xem thực đơn <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {/* Nút điều hướng Carousel nhanh trên Mobile */}
            {featuredMenu.length > 1 && (
              <div className="flex items-center gap-1.5 md:hidden">
                <button
                  type="button"
                  aria-label="Món trước"
                  disabled={featuredCarousel.activeIdx === 0}
                  onClick={() => featuredCarousel.scrollToIdx(featuredCarousel.activeIdx - 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#1C1613] disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Món tiếp theo"
                  disabled={featuredCarousel.activeIdx >= featuredMenu.length - 1}
                  onClick={() => featuredCarousel.scrollToIdx(featuredCarousel.activeIdx + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D8CA] bg-white text-[#1C1613] disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Mobile: Snap Carousel vuốt ngang mượt (hé thẻ tiếp theo) | Desktop: 3 cột */}
        <div
          ref={featuredCarousel.railRef}
          onScroll={featuredCarousel.onScroll}
          className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-smooth px-4 pb-2 md:mx-0 md:mt-6 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 md:pb-0"
        >
          {featuredMenu.map((item) => {
            const img = resolveImg(item.imageUrl);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreviewItem(item)}
                className="group flex w-[80%] max-w-[320px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-[#EAE2D7] bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#D3C5B4] hover:shadow-md md:w-auto md:max-w-none"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F3ECE1]">
                  <img
                    src={img || 'https://placehold.co/500x380/F3ECE1/231914?text=FoodBeer'}
                    alt={item.name}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md bg-[#DC531F] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white shadow-sm">
                    <Star className="h-2.5 w-2.5 fill-white" /> Best Pick
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="text-[10.5px] font-medium uppercase tracking-wider text-[#8A796E]">
                      {item.category}
                    </div>
                    <h3 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-[#1C1613] group-hover:text-[#DC531F]">
                      {item.name}
                    </h3>
                    {item.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#6B5B51]">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-3.5 flex items-baseline justify-between border-t border-[#F0E8DF] pt-3">
                    <div className="tabular-nums">
                      <span className="text-[15px] font-bold text-[#C84314]">
                        {formatVnd(item.price)}
                      </span>
                      <span className="ml-1 text-[11px] text-[#9A897D]">/ {item.unit}</span>
                    </div>
                    <span className="text-[11.5px] font-semibold text-[#7A6A5F] group-hover:text-[#1C1613]">
                      Chi tiết →
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Chỉ báo trang Carousel cho Mobile */}
        {featuredMenu.length > 1 && (
          <div className="mt-3 flex items-center justify-center gap-1.5 md:hidden">
            {featuredMenu.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Chuyển đến món ${idx + 1}`}
                onClick={() => featuredCarousel.scrollToIdx(idx)}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  featuredCarousel.activeIdx === idx
                    ? 'w-5 bg-[#DC531F]'
                    : 'w-1.5 bg-[#D8CBB9]'
                }`}
              />
            ))}
          </div>
        )}
      </section>

      {/* SECTION 3: THỰC ĐƠN TIÊU BIỂU — Cân đối đa danh mục, hiển thị chuẩn danh mục */}
      <section id="menu" className="mx-auto max-w-6xl px-4 py-8 sm:px-5 sm:py-12">
        <div className="mb-5 flex items-end justify-between gap-3 border-b border-[#EAE2D7] pb-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DC531F]">
              Thực đơn tiêu biểu
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.025em] text-[#1C1613] sm:text-3xl">
              Món Ngon &amp; Bia Lạnh
            </h2>
          </div>

          <Link
            to="/menu"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#DC531F] transition hover:text-[#B94114] sm:rounded-lg sm:border sm:border-[#DC531F]/30 sm:bg-[#FCECE4]/60 sm:px-3.5 sm:py-2 sm:hover:bg-[#DC531F] sm:hover:text-white"
          >
            Tất cả ({menu.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-xl border border-[#EAE2D7] bg-white"
              />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
              {previewMenu.map((item) => {
                const img = resolveImg(item.imageUrl);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-[#EAE2D7] bg-white text-left transition hover:border-[#D3C5B4] hover:shadow-md"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#F3ECE1]">
                      <img
                        src={img || 'https://placehold.co/400x300/F3ECE1/231914?text=FoodBeer'}
                        alt={item.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-3 sm:p-3.5">
                      <div>
                        <div className="truncate text-[10px] font-medium uppercase tracking-wider text-[#8A796E]">
                          {item.category}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-[#1C1613] group-hover:text-[#DC531F] sm:text-[14px]">
                          {item.name}
                        </div>
                      </div>
                      <div className="mt-2.5 flex items-baseline justify-between gap-1 tabular-nums">
                        <span className="text-[13px] font-bold text-[#C84314] sm:text-sm">
                          {formatVnd(item.price)}
                        </span>
                        <span className="text-[10.5px] text-[#9A897D]">/{item.unit}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 text-center sm:mt-6">
              <Link
                to="/menu"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1613] px-6 py-3 text-xs font-semibold text-white transition hover:bg-[#DC531F] sm:w-auto sm:text-sm"
              >
                Khám phá toàn bộ {menu.length} món <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        )}

        {/* SECTION 3B: ĐÁNH GIÁ THỰC KHÁCH — Mobile Carousel gọn đẹp + Desktop 3 cột */}
        <div className="mt-10 sm:mt-12">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 text-amber-500">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <span className="text-xs font-semibold text-[#1C1613]">4.9 / 5</span>
              <span className="text-xs text-[#8A796E]">• Cảm nhận từ thực khách</span>
            </div>
          </div>

          <div
            ref={reviewCarousel.railRef}
            onScroll={reviewCarousel.onScroll}
            className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-smooth px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0"
          >
            {REVIEWS.map((r) => (
              <div
                key={r.name}
                className="flex w-[84%] max-w-[330px] shrink-0 snap-start flex-col justify-between rounded-xl border border-[#EAE2D7] bg-white p-4 shadow-sm md:w-auto md:max-w-none sm:p-5"
              >
                <div>
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} className="h-3 w-3 fill-amber-400" />
                    ))}
                  </div>
                  <p className="mt-2.5 text-[13px] leading-relaxed text-[#4A3B33]">
                    &ldquo;{r.quote}&rdquo;
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-2.5 border-t border-[#F3ECE2] pt-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FCECE4] text-xs font-bold text-[#DC531F]">
                    {r.initial}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[#1C1613]">{r.name}</div>
                    <div className="truncate text-[11px] text-[#8A796E]">{r.tag}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Dots chỉ báo cho Mobile */}
          <div className="mt-3 flex items-center justify-center gap-1.5 md:hidden">
            {REVIEWS.map((r, idx) => (
              <button
                key={r.name}
                type="button"
                aria-label={`Đánh giá ${idx + 1}`}
                onClick={() => reviewCarousel.scrollToIdx(idx)}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  reviewCarousel.activeIdx === idx ? 'w-5 bg-[#1C1613]' : 'w-1.5 bg-[#D8CBB9]'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: KHÔNG GIAN & TRẢI NGHIỆM — Mobile Carousel + Link thẳng sang trang /space */}
      <section className="my-4 bg-[#18120E] py-10 text-[#FAF7F2] sm:my-6 sm:py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F4A07B]">
                Không gian FoodBeer
              </p>
              <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-white sm:text-3xl">
                Sân vườn, Phòng lạnh &amp; Phòng VIP
              </h2>
            </div>

            <Link
              to="/space"
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white hover:text-[#18120E]"
            >
              Khám phá trang Không gian <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div
            ref={spaceCarousel.railRef}
            onScroll={spaceCarousel.onScroll}
            className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-smooth px-4 pb-2 md:mx-0 md:mt-6 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 md:pb-0"
          >
            {displaySpaces.slice(0, 3).map((sp) => (
              <Link
                key={sp.id}
                to="/space"
                className="group relative w-[84%] max-w-[330px] shrink-0 snap-start overflow-hidden rounded-xl border border-white/10 bg-[#231B16] md:w-auto md:max-w-none"
              >
                <div className="aspect-[4/3] w-full overflow-hidden">
                  <img
                    src={sp.imageUrl}
                    alt={sp.name}
                    className="h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/85 via-black/25 to-transparent p-4">
                  <div className="flex justify-end">
                    <span className="rounded-md bg-black/55 px-2.5 py-1 text-[10.5px] font-semibold text-white backdrop-blur-sm">
                      {sp.capacityText}
                    </span>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[#F4B99B]">{sp.tag}</div>
                    <h3 className="mt-0.5 font-display text-lg font-semibold text-white">
                      {sp.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/75">
                      {sp.shortDesc}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {displaySpaces.length > 1 && (
            <div className="mt-3 flex items-center justify-center gap-1.5 md:hidden">
              {displaySpaces.slice(0, 3).map((sp, idx) => (
                <button
                  key={sp.id}
                  type="button"
                  aria-label={`Không gian ${idx + 1}`}
                  onClick={() => spaceCarousel.scrollToIdx(idx)}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    spaceCarousel.activeIdx === idx ? 'w-5 bg-[#DC531F]' : 'w-1.5 bg-white/30'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 5: ĐẶT BÀN TRƯỚC & GHÉ QUÁN HÔM NAY — Gọn đẹp đến cuối trang */}
      <section id="booking" className="mx-auto max-w-6xl px-4 py-10 sm:px-5 sm:py-14">
        <div className="mb-6 text-left sm:mb-8 sm:text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DC531F]">
            Hẹn nhau tối nay
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.025em] text-[#1C1613] sm:text-3xl">
            Đặt bàn nhanh &amp; Ghé FoodBeer Garden
          </h2>
          <p className="mt-1.5 max-w-lg text-[13.5px] leading-relaxed text-[#6B5B51] sm:mx-auto">
            Giữ trước góc ngồi đẹp miễn phí hoặc đặt sẵn món để vào bàn là thưởng thức ngay.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Card Trái: Dẫn vào Đặt bàn + Chọn nhanh khu vực */}
          <div className="flex flex-col justify-between rounded-xl border border-[#EAE2D7] bg-white p-5 shadow-sm sm:p-6">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FCECE4] px-2.5 py-1 text-[11px] font-semibold text-[#DC531F]">
                    <CalendarCheck className="h-3.5 w-3.5" /> Giữ chỗ trực tuyến
                  </span>
                  <h3 className="mt-2.5 font-display text-lg font-semibold text-[#1C1613] sm:text-xl">
                    Đặt Bàn Trước, Giữ Chỗ Đẹp
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B5B51]">
                    Chọn nhanh khu vực bạn thích hoặc bấm vào trang Không gian để xem ảnh chi tiết.
                  </p>
                </div>
                <Link
                  to="/space"
                  className="shrink-0 text-xs font-semibold text-[#DC531F] hover:underline"
                >
                  Xem không gian →
                </Link>
              </div>

              {/* Strip chọn khu vực: cuộn ngang thoáng trên Mobile, 3 cột trên Desktop */}
              <div className="no-scrollbar -mx-1 mt-4 flex gap-2.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
                {displaySpaces.slice(0, 3).map((z) => (
                  <Link
                    key={z.id}
                    to={`/booking?zone=${encodeURIComponent(z.name)}`}
                    className="group w-[148px] shrink-0 overflow-hidden rounded-xl border border-[#EAE2D7] bg-[#FAF7F2] transition hover:border-[#DC531F] sm:w-auto"
                  >
                    <div className="aspect-[16/10] overflow-hidden bg-[#EFE7DC]">
                      <img
                        src={z.imageUrl}
                        alt={z.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-2.5">
                      <div className="truncate text-xs font-semibold text-[#1C1613]">{z.name}</div>
                      <div className="text-[11px] text-[#7A6A5F]">{z.capacityText}</div>
                    </div>
                  </Link>
                ))}
              </div>

              <div className="mt-4 rounded-lg bg-[#FAF7F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#5C4F46]">
                Hỗ trợ <strong className="text-[#1C1613]">Đặt bàn thường (0đ cọc)</strong> hoặc{' '}
                <strong className="text-[#1C1613]">Đặt bàn + Chọn món (cọc VietQR 30%)</strong> để
                bếp chuẩn bị sẵn trước giờ hẹn.
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Link
                  to="/booking?mode=STANDARD"
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-[#1C1613] px-4 text-xs font-semibold text-white transition hover:bg-black"
                >
                  Đặt bàn thường (0đ cọc)
                </Link>
                <Link
                  to="/booking?mode=PRE_ORDER"
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] px-4 text-xs font-semibold text-white shadow-sm shadow-[#DC531F]/20 transition hover:bg-[#B94114]"
                >
                  Đặt bàn + Chọn món <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <Link
                to="/booking?mode=LOOKUP"
                className="block pt-0.5 text-center text-xs font-medium text-[#7A6A5F] transition hover:text-[#DC531F]"
              >
                Đã đặt bàn? Tra cứu hoặc hủy lịch tại đây →
              </Link>
            </div>
          </div>

          {/* Card Phải: Thông tin ghé quán + Gọi nhanh / Chỉ đường */}
          <div className="flex flex-col justify-between rounded-xl border border-[#EAE2D7] bg-white p-5 shadow-sm sm:p-6">
            <div>
              <span className="inline-flex items-center gap-1 rounded-md bg-[#F3ECE1] px-2.5 py-1 text-[11px] font-semibold text-[#1C1613]">
                <MapPin className="h-3.5 w-3.5 text-[#DC531F]" /> Trung tâm Quận 1
              </span>
              <h3 className="mt-2.5 font-display text-lg font-semibold text-[#1C1613] sm:text-xl">
                Ghé Quán Hôm Nay, Trọn Trải Nghiệm
              </h3>

              <div className="mt-4 overflow-hidden rounded-xl border border-[#EAE2D7]">
                <img
                  src="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=900&q=80"
                  alt="Không gian FoodBeer Garden"
                  className="aspect-[16/9] w-full object-cover"
                />
              </div>

              <div className="mt-4 space-y-2.5 text-[13px] text-[#4A3B33]">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#DC531F]" />
                  <span>128 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="h-4 w-4 shrink-0 text-[#DC531F]" />
                  <span>Mở cửa mỗi ngày: 10:00 – 23:30</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 shrink-0 text-[#DC531F]" />
                  <span>Hotline đặt tiệc: 0909 888 666</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#DC531F]" />
                  <span>Nhận đặt tiệc nhóm 10 – 60 khách • Bãi giữ xe ô tô &amp; xe máy miễn phí</span>
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <a
                href="tel:0909888666"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E2D8CA] bg-[#FAF7F2] text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] hover:bg-white"
              >
                <Phone className="h-3.5 w-3.5 text-[#DC531F]" /> Gọi Hotline
              </a>
              <a
                href="https://maps.google.com/?q=128+Nguyen+Hue+Quan+1+Ho+Chi+Minh"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E2D8CA] bg-[#FAF7F2] text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] hover:bg-white"
              >
                <Navigation className="h-3.5 w-3.5 text-[#DC531F]" /> Chỉ đường
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Lightbox Editorial chuẩn sáng hiện đại khi bấm xem chi tiết món */}
      {previewItem && (
        <MenuImageLightbox
          item={previewItem}
          onClose={() => setPreviewItem(null)}
          action={
            <Link
              to="/booking"
              onClick={() => setPreviewItem(null)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1613] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
            >
              Đặt bàn thưởng thức <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
      )}

      {/* FOOTER HIỆN ĐẠI, GỌN ĐẸP TRÊN CẢ MOBILE & DESKTOP */}
      <footer className="mt-6 border-t border-[#2A211C] bg-[#18120E] text-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-5">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <Link to="/" className="inline-block">
                <span className="font-hand text-3xl font-bold text-white">
                  FoodBeer<span className="text-[#DC531F]">.</span>
                </span>
              </Link>
              <p className="mt-2.5 max-w-sm text-xs leading-relaxed text-white/65">
                Không gian bia thủ công &amp; bếp nướng than hoa giữa trung tâm Quận 1 — phục vụ
                tận tâm cho mọi buổi gặp gỡ bạn bè, gia đình và tiệc công ty.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 sm:gap-8 lg:col-span-7">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
                  Khám phá
                </div>
                <ul className="mt-3 space-y-2.5 text-xs font-medium text-white/80">
                  <li>
                    <Link to="/menu" className="transition hover:text-white">
                      Thực đơn đầy đủ
                    </Link>
                  </li>
                  <li>
                    <Link to="/space" className="transition hover:text-white">
                      Không gian quán
                    </Link>
                  </li>
                  <li>
                    <Link to="/booking" className="transition hover:text-white">
                      Đặt bàn trực tuyến
                    </Link>
                  </li>
                  <li>
                    <Link to="/scan" className="transition hover:text-white">
                      Quét QR gọi món
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
                  Liên hệ
                </div>
                <ul className="mt-3 space-y-2.5 text-xs text-white/75">
                  <li>128 Nguyễn Huệ, Quận 1, TP.HCM</li>
                  <li>Mở cửa: 10:00 – 23:30</li>
                  <li>
                    <a href="tel:0909888666" className="font-semibold text-[#F4A07B] hover:underline">
                      Hotline: 0909 888 666
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-5 text-[11.5px] text-white/45 sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} FoodBeer Craft Beer &amp; Kitchen.</span>
            <Link to="/login" className="transition hover:text-white">
              Đăng nhập nhân sự →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
