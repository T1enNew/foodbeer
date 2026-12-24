import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Check,
  Clock,
  MapPin,
  Phone,
  QrCode,
  Sparkles,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { API_URL, apiFetch } from '@/lib/api';
import { PublicZoneSpace } from '@/components/ReservationSection';
import SiteFooter from '@/components/SiteFooter';

interface SpaceShowcaseItem {
  id: string;
  name: string;
  tag: string;
  capacityText: string;
  description: string;
  imageUrl: string;
  highlights: string[];
}

const FALLBACK_SPACES: SpaceShowcaseItem[] = [
  {
    id: 'fallback-garden',
    name: 'Sân vườn',
    tag: 'Ngoài trời • Gió mát',
    capacityText: '4 – 8 chỗ',
    description:
      'Không gian mở thoáng đãng dưới ánh đèn vàng ấm, lý tưởng cho buổi tụ họp bạn bè, đồng nghiệp sau giờ làm cùng những ly bia tươi ướp lạnh 2°C.',
    imageUrl:
      'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1200&q=85',
    highlights: ['Thoáng mát, ánh đèn vàng ấm', 'Phù hợp nhóm bạn 4–8 khách', 'Gần quầy rót bia thủ công'],
  },
  {
    id: 'fallback-indoor',
    name: 'Phòng lạnh',
    tag: 'Trong nhà • Điều hòa',
    capacityText: '4 – 10 chỗ',
    description:
      'Không gian máy lạnh mát mẻ, nội thất gỗ ấm cúng và khoảng cách bàn rộng rãi, phù hợp dùng bữa gia đình hoặc hẹn đối tác buổi trưa & tối.',
    imageUrl:
      'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1200&q=85',
    highlights: ['Điều hòa mát sâu, yên tĩnh', 'Bàn gỗ rộng cho nhóm 4–10 khách', 'Ánh sáng đẹp, phục vụ tận bàn'],
  },
  {
    id: 'fallback-vip',
    name: 'Phòng VIP',
    tag: 'Riêng tư • Tiệc nhóm',
    capacityText: '10 – 16 chỗ',
    description:
      'Phòng khép kín sang trọng, cách âm tốt dành riêng cho tiếp khách quan trọng, tiệc sinh nhật, liên hoan công ty với đội ngũ phục vụ riêng.',
    imageUrl:
      'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=1200&q=85',
    highlights: ['Không gian khép kín riêng tư', 'Hỗ trợ set-up tiệc 10–16 khách', 'Nhân viên hỗ trợ riêng suốt tiệc'],
  },
];

const EXPERIENCE_PERKS = [
  {
    icon: Car,
    title: 'Bãi giữ xe rộng & miễn phí',
    desc: 'Hỗ trợ cả ô tô và xe máy ngay mặt tiền, nhân viên trông giữ an toàn.',
  },
  {
    icon: Users,
    title: 'Nhận tiệc nhóm 10 – 60 khách',
    desc: 'Hỗ trợ ghép bàn sân vườn hoặc phòng VIP riêng, có thể đặt món trước.',
  },
  {
    icon: QrCode,
    title: 'Gọi món QR trực tiếp tại bàn',
    desc: 'Thêm bia, đá, món mới tức thì không cần chờ đợi, hóa đơn minh bạch.',
  },
  {
    icon: Sparkles,
    title: 'Bia tươi 2°C & Bếp lửa hồng',
    desc: 'Món nướng than hoa và lẩu hải sản luôn ra nóng hổi đồng nhịp với bàn tiệc.',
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

function defaultHighlightsFor(name: string): string[] {
  const lower = name.toLowerCase();
  if (lower.includes('vip')) {
    return [
      'Không gian khép kín riêng tư',
      'Phù hợp tiếp khách & tiệc sinh nhật',
      'Hỗ trợ đặt món trước theo yêu cầu',
    ];
  }
  if (lower.includes('sân') || lower.includes('vườn') || lower.includes('ngoài')) {
    return [
      'Không gian mở thoáng gió & đèn vàng ấm',
      'Lý tưởng cho nhóm bạn tụ họp buổi tối',
      'Phục vụ bia tươi ướp lạnh tận bàn',
    ];
  }
  return [
    'Không gian sạch đẹp, bố trí bàn rộng rãi',
    'Phù hợp nhóm bạn, gia đình & đồng nghiệp',
    'Gọi món QR nhanh chóng ngay tại bàn',
  ];
}

export default function SpacePage() {
  const [zones, setZones] = useState<PublicZoneSpace[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedName, setSelectedName] = useState<string>('Tất cả');
  const [lightboxSpace, setLightboxSpace] = useState<SpaceShowcaseItem | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    apiFetch<PublicZoneSpace[]>('/zones/public')
      .then((data) => setZones(data))
      .catch(() => setZones([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!lightboxSpace) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSpace(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightboxSpace]);

  const spaces = useMemo<SpaceShowcaseItem[]>(() => {
    if (zones.length === 0) return FALLBACK_SPACES;
    return zones.map((z, idx) => {
      const fallback = FALLBACK_SPACES[idx % FALLBACK_SPACES.length];
      const img = resolveImg(z.imageUrl) || fallback.imageUrl;
      const cap = (z.capacityText || fallback.capacityText).replace(/khách/gi, 'chỗ');
      return {
        id: z.id || `zone-${idx}`,
        name: z.name,
        tag: z.tag || 'Khu vực FoodBeer',
        capacityText: cap,
        description: z.description || z.shortDesc || fallback.description,
        imageUrl: img,
        highlights: defaultHighlightsFor(z.name),
      };
    });
  }, [zones]);

  const visibleSpaces = useMemo(() => {
    if (selectedName === 'Tất cả') return spaces;
    return spaces.filter((s) => s.name === selectedName);
  }, [spaces, selectedName]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1613]">
      {/* Sticky Topbar đồng bộ với /menu và /booking */}
      <header className="sticky top-0 z-30 border-b border-[#EAE2D7] bg-[#FAF7F2]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="group inline-flex items-center gap-1.5 text-sm font-medium text-[#5C4F46] transition-colors hover:text-[#1C1613]"
          >
            <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
            <span className="hidden sm:inline">Trang chủ</span>
          </Link>

          <Link
            to="/"
            className="font-display text-lg font-bold tracking-[-0.03em] text-[#1C1613]"
          >
            FoodBeer<span className="text-[#DC531F]">.</span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/menu"
              className="hidden rounded-lg border border-[#E2D8CA] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] sm:inline-flex"
            >
              Thực đơn
            </Link>
            <Link
              to="/booking"
              className="inline-flex items-center gap-1 rounded-lg bg-[#DC531F] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B94114]"
            >
              Đặt bàn <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-9">
        {/* Hero Header trang Không gian */}
        <section className="flex flex-col justify-between gap-4 border-b border-[#EAE2D7] pb-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DC531F]">
              Không gian &amp; Trải nghiệm
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-[-0.025em] text-[#1C1613] sm:text-4xl">
              Chọn góc ngồi đẹp nhất cho buổi hẹn tối nay
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#6B5B51]">
              Từ sân vườn thoáng gió dưới ánh đèn vàng đến phòng lạnh hiện đại và phòng VIP riêng tư
              — mọi khu vực tại FoodBeer đều được thiết kế để bạn ăn ngon, trò chuyện thoải mái.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-[#6B5B51]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#DC531F]" />
              6A Số 494, P. Tăng Nhơn Phú, TP.HCM
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#DC531F]" />
              10:00 – 23:30
            </span>
            <a
              href="tel:0989022785"
              className="inline-flex items-center gap-1.5 text-[#1C1613] hover:text-[#DC531F]"
            >
              <Phone className="h-3.5 w-3.5 text-[#DC531F]" />
              0989 022 785
            </a>
          </div>
        </section>

        {/* Thanh lọc khu vực 1 hàng ngang gọn gàng */}
        <div className="no-scrollbar mt-5 flex items-center gap-2 overflow-x-auto pb-1">
          {['Tất cả', ...spaces.map((s) => s.name)].map((tab) => {
            const active = selectedName === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setSelectedName(tab)}
                className={`shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-[#1C1613] bg-[#1C1613] text-white shadow-sm'
                    : 'border-[#E2D8CA] bg-white text-[#5C4F46] hover:border-[#1C1613] hover:text-[#1C1613]'
                }`}
              >
                {tab}
                {tab === 'Tất cả' && (
                  <span
                    className={`ml-1.5 rounded px-1.5 py-0.5 text-[10.5px] tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-[#F3ECE1] text-[#7A6A5F]'
                    }`}
                  >
                    {spaces.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Danh sách các khu vực không gian */}
        {loading ? (
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-xl border border-[#EAE2D7] bg-white"
              />
            ))}
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            {visibleSpaces.map((space, idx) => (
              <article
                key={space.id}
                className="group overflow-hidden rounded-xl border border-[#EAE2D7] bg-white shadow-sm transition hover:border-[#D3C5B4] hover:shadow-md"
              >
                <div className="grid md:grid-cols-12">
                  {/* Ảnh không gian — bấm phóng to xem chi tiết */}
                  <div
                    className={`relative aspect-[16/10] w-full overflow-hidden bg-[#F2EAE0] md:col-span-6 md:aspect-auto md:min-h-[300px] ${
                      idx % 2 === 1 ? 'md:order-2' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxSpace(space)}
                      className="block h-full w-full cursor-zoom-in text-left"
                      aria-label={`Phóng to ảnh ${space.name}`}
                    >
                      <img
                        src={space.imageUrl}
                        alt={space.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-[#18120E]/70 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm transition group-hover:bg-[#18120E]/90">
                        <ZoomIn className="h-3.5 w-3.5" /> Xem ảnh lớn
                      </span>
                    </button>
                    <span className="pointer-events-none absolute left-3 top-3 rounded-lg bg-white/92 px-2.5 py-1 text-[11px] font-semibold text-[#1C1613] shadow-sm backdrop-blur-sm">
                      {space.capacityText}
                    </span>
                  </div>

                  {/* Thông tin khu vực + Nút đặt bàn trực tiếp khu này */}
                  <div className="flex flex-col justify-between p-5 sm:p-7 md:col-span-6">
                    <div>
                      <div className="inline-flex items-center gap-1.5 rounded-md bg-[#FCECE4] px-2.5 py-1 text-[11px] font-semibold text-[#DC531F]">
                        {space.tag}
                      </div>

                      <h2 className="mt-3 font-display text-xl font-semibold tracking-[-0.02em] text-[#1C1613] sm:text-2xl">
                        {space.name}
                      </h2>

                      <p className="mt-2.5 text-sm leading-relaxed text-[#5C4F46]">
                        {space.description}
                      </p>

                      <ul className="mt-4 space-y-2 border-t border-[#F0E8DF] pt-4">
                        {space.highlights.map((hl) => (
                          <li
                            key={hl}
                            className="flex items-center gap-2 text-xs font-medium text-[#4A3B33]"
                          >
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                            <span>{hl}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-2.5 pt-2">
                      <Link
                        to={`/booking?zone=${encodeURIComponent(space.name)}`}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1C1613] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#DC531F] sm:flex-none sm:px-5"
                      >
                        Đặt bàn khu {space.name} <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        to={`/booking?mode=PRE_ORDER&zone=${encodeURIComponent(space.name)}`}
                        className="inline-flex flex-1 items-center justify-center rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-4 py-2.5 text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] hover:bg-white sm:flex-none"
                      >
                        Đặt kèm chọn món
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Tiện ích & Trải nghiệm đi kèm */}
        <section className="mt-12">
          <div className="mb-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#DC531F]">
              Tiện ích tại quán
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold tracking-[-0.02em] text-[#1C1613] sm:text-2xl">
              Mọi chi tiết đều sẵn sàng cho buổi tiệc trọn vẹn
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {EXPERIENCE_PERKS.map((perk) => {
              const Icon = perk.icon;
              return (
                <div
                  key={perk.title}
                  className="rounded-xl border border-[#EAE2D7] bg-white p-4 shadow-sm"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FCECE4] text-[#DC531F]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-[#1C1613]">{perk.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B5B51]">{perk.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* CTA Banner cuối trang */}
        <section className="mt-10 overflow-hidden rounded-xl border border-[#2C231E] bg-[#18120E] p-6 text-white sm:p-8">
          <div className="flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4A07B]">
                Đặt tiệc &amp; Giữ bàn đẹp
              </p>
              <h2 className="mt-1 font-display text-xl font-semibold sm:text-2xl">
                Cần tư vấn xếp bàn cho nhóm đông hoặc đặt phòng VIP?
              </h2>
              <p className="mt-1.5 text-xs text-white/70 sm:text-sm">
                Đặt trực tuyến trong 30 giây hoặc gọi trực tiếp hotline để đội ngũ FoodBeer giữ vị
                trí đẹp nhất.
              </p>
            </div>

            <div className="flex w-full flex-wrap gap-2.5 md:w-auto">
              <Link
                to="/booking"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#DC531F] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#B94114] md:flex-none"
              >
                Đặt bàn ngay <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href="tel:0989022785"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20 md:flex-none"
              >
                <Phone className="h-3.5 w-3.5" /> 0989 022 785
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />

      {/* Lightbox phóng to ảnh không gian */}
      {lightboxSpace &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLightboxSpace(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#18120E]/70 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-3xl overflow-hidden rounded-xl bg-white shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setLightboxSpace(null)}
                aria-label="Đóng"
                className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#1C1613] shadow transition hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="aspect-[16/10] w-full bg-[#F2EAE0]">
                <img
                  src={lightboxSpace.imageUrl}
                  alt={lightboxSpace.name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#DC531F]">
                    {lightboxSpace.capacityText}
                  </div>
                  <h3 className="mt-0.5 font-display text-lg font-semibold text-[#1C1613]">
                    {lightboxSpace.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#6B5B51]">{lightboxSpace.description}</p>
                </div>
                <Link
                  to={`/booking?zone=${encodeURIComponent(lightboxSpace.name)}`}
                  onClick={() => setLightboxSpace(null)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1C1613] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
                >
                  Đặt khu này <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
