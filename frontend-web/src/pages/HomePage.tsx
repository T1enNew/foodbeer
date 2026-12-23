import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Flame,
  Heart,
  MapPin,
  Menu,
  Phone,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { API_URL, apiFetch, formatVnd } from '@/lib/api';
import { PublicZoneSpace } from '@/components/ReservationSection';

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

  const featuredMenu = useMemo(() => {
    const picks = menu.filter((m) => m.requireConfirm);
    return (picks.length >= 3 ? picks : menu).slice(0, 3);
  }, [menu]);

  // Trang chủ chỉ hiển thị 4 món tiêu biểu; xem đủ toàn bộ tại /menu
  const previewMenu = useMemo(() => menu.slice(0, 4), [menu]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#231914]">
      {/* TOP NAVIGATION — 100% Khách hàng (không chứa mục nội bộ) */}
      <header className="sticky top-0 z-40 border-b border-[#E8DDD0]/80 bg-[#FAF7F2]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Link to="/" className="flex flex-col leading-none">
            <span className="font-hand text-3xl font-bold tracking-tight text-[#231914]">
              FoodBeer<span className="text-[#DC531F]">.</span>
            </span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8A796E]">
              Craft Beer &amp; Kitchen
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-[#5E4E45] md:flex">
            <a href="#featured" className="transition hover:text-[#DC531F]">
              Món đặc sắc
            </a>
            <Link to="/menu" className="transition hover:text-[#DC531F]">
              Thực đơn
            </Link>
            <a href="#space" className="transition hover:text-[#DC531F]">
              Không gian
            </a>
            <Link to="/booking" className="transition hover:text-[#DC531F]">
              Đặt bàn
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/scan"
              className="hidden items-center gap-1.5 rounded-full border border-[#E8DDD0] bg-white px-3.5 py-2 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F] sm:inline-flex"
            >
              Quét QR
            </Link>
            <Link
              to="/booking"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm shadow-[#DC531F]/25 transition hover:bg-[#B94114] sm:px-5 sm:py-2.5"
            >
              Đặt bàn ngay <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              aria-label="Mở menu điều hướng"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#231914] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile / iPad Portrait Dropdown Nav */}
        {mobileMenuOpen && (
          <div className="border-t border-[#E8DDD0] bg-[#FAF7F2] px-5 py-4 md:hidden">
            <nav className="flex flex-col gap-3 text-sm font-semibold text-[#231914]">
              <a
                href="#featured"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 hover:bg-white"
              >
                Món đặc sắc
              </a>
              <Link
                to="/menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 hover:bg-white"
              >
                Thực đơn đầy đủ
              </Link>
              <a
                href="#space"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 hover:bg-white"
              >
                Không gian
              </a>
              <Link
                to="/booking"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 hover:bg-white"
              >
                Đặt bàn trực tuyến
              </Link>
              <Link
                to="/scan"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl bg-[#FCECE4] px-3 py-2 font-bold text-[#DC531F]"
              >
                Quét mã QR gọi món tại bàn
              </Link>
            </nav>
          </div>
        )}
      </header>

      {/* HERO SECTION — Thuần thương hiệu quán ăn & bia thủ công */}
      <section className="mx-auto max-w-6xl px-5 pb-14 pt-6">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#E8DDD0] bg-gradient-to-br from-[#FDFBF7] via-[#F7F1E7] to-[#EFE5D6] shadow-[0_24px_70px_-32px_rgba(35,25,20,0.22)]">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="relative z-10 p-8 sm:p-12 lg:col-span-6 lg:pr-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#DC531F]">
                CRAFT BEER • GRILL • MOMENTS.
              </p>

              <h1 className="mt-4 font-display text-4xl font-bold leading-[1.15] tracking-tight text-[#231914] sm:text-5xl">
                Chiều tan tầm,
                <span className="my-1 block font-hand text-5xl font-bold text-[#DC531F] sm:text-6xl">
                  bia lạnh rót đầy,
                </span>
                món ngon tròn vị.
              </h1>

              <p className="mt-5 max-w-md text-sm leading-relaxed text-[#5E4E45] sm:text-base">
                FoodBeer là không gian gặp gỡ ấm cúng giữa lòng Sài Gòn — nơi hội tụ bia tươi ướp
                lạnh 2°C, sườn nướng than hoa và những nồi lẩu hải sản đậm vị cho mọi buổi tụ họp.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/scan"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#DC531F] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#DC531F]/25 transition hover:bg-[#B94114]"
                >
                  Quét QR gọi món <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/menu"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#D8CBB9] bg-white/85 px-5 py-3.5 text-sm font-semibold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
                >
                  Khám phá Thực đơn
                </Link>
                <Link
                  to="/booking"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#D8CBB9] bg-white/85 px-5 py-3.5 text-sm font-semibold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
                >
                  <MapPin className="h-4 w-4 text-[#DC531F]" /> Đặt bàn
                </Link>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-2.5 border-t border-[#E6DACB] pt-5 sm:gap-4 sm:pt-6">
                <div className="flex flex-col items-start gap-1">
                  <Flame className="h-5 w-5 text-[#DC531F]" strokeWidth={1.7} />
                  <span className="text-[11px] font-semibold leading-snug text-[#231914] sm:text-xs">
                    Nướng than hoa
                    <br />
                    <span className="font-normal text-[#8A796E]">Tươi mỗi ngày</span>
                  </span>
                </div>
                <div className="flex flex-col items-start gap-1 border-l border-[#E6DACB] pl-2.5 sm:pl-4">
                  <Sparkles className="h-5 w-5 text-[#DC531F]" strokeWidth={1.7} />
                  <span className="text-[11px] font-semibold leading-snug text-[#231914] sm:text-xs">
                    Bia lạnh 2°C
                    <br />
                    <span className="font-normal text-[#8A796E]">Rót tại quầy</span>
                  </span>
                </div>
                <div className="flex flex-col items-start gap-1 border-l border-[#E6DACB] pl-2.5 sm:pl-4">
                  <Heart className="h-5 w-5 text-[#DC531F]" strokeWidth={1.7} />
                  <span className="text-[11px] font-semibold leading-snug text-[#231914] sm:text-xs">
                    Gọi tại bàn
                    <br />
                    <span className="font-normal text-[#8A796E]">Nhanh, rõ bill</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="relative h-full min-h-[340px] lg:col-span-6 lg:min-h-[520px]">
              <img
                src="https://images.unsplash.com/photo-1544025162-d76694265947?w=1200&q=85"
                alt="FoodBeer Signature Grill"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#F7F1E7] via-transparent to-transparent lg:w-28" />

              <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between gap-3 rounded-2xl border border-white/60 bg-[#FAF7F2]/95 p-3.5 shadow-xl backdrop-blur-md sm:left-auto sm:w-72">
                <img
                  src="https://images.unsplash.com/photo-1575037614876-c38a4d44f5b8?w=200&q=80"
                  alt="Craft Beer"
                  className="h-14 w-14 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#DC531F]">
                    Signature Draft
                  </span>
                  <div className="truncate font-display text-sm font-bold text-[#231914]">
                    Tháp Bia Tươi 3 Lít
                  </div>
                  <div className="text-xs font-semibold text-[#5E4E45]">285.000đ • Ướp lạnh 2°C</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: MOST WANTED THIS MONTH */}
      <section id="featured" className="mx-auto max-w-6xl px-5 py-12">
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#DC531F]">
              <Flame className="h-3.5 w-3.5" /> GỢI Ý TỪ BẾP TRƯỞNG
            </p>
            <h2 className="mt-2 font-display text-4xl font-bold leading-tight text-[#231914]">
              Món Được Yêu Thích
              <span className="block font-hand text-5xl font-bold text-[#DC531F]">
                Tháng này.
              </span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5E4E45]">
              Tuyển chọn những món nướng than hoa, lẩu hải sản tươi sống và tháp bia mát lạnh được
              thực khách gọi nhiều nhất mỗi tối tại FoodBeer.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                to="/menu"
                className="inline-flex items-center gap-2 rounded-xl bg-[#DC531F] px-5 py-3 text-xs font-bold text-white transition hover:bg-[#B94114]"
              >
                Xem toàn bộ thực đơn <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href="#booking"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-xs font-semibold text-[#231914] hover:border-[#DC531F]"
              >
                Đặt bàn trước
              </a>
            </div>

            <div className="mt-6 flex items-center gap-3 rounded-2xl border border-[#E8DDD0] bg-[#F3ECE1]/80 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DC531F] text-white">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
              <div className="text-xs leading-relaxed text-[#5E4E45]">
                <div className="font-bold text-[#231914]">Nguyên liệu tươi chọn mỗi sáng</div>
                Hải sản &amp; thịt bò Úc nhập mới trong ngày, chế biến ngay khi bạn gọi món.
              </div>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-3 lg:col-span-8">
            {featuredMenu.map((item) => (
              <button
                key={item.id}
                onClick={() => setPreviewItem(item)}
                className="group flex flex-col overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white text-left shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-[#231914]/10"
              >
                <div className="relative aspect-[4/4.2] w-full overflow-hidden bg-[#F3ECE1]">
                  <img
                    src={item.imageUrl || 'https://placehold.co/400x400/F3ECE1/231914?text=FoodBeer'}
                    alt={item.name}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#DC531F] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                    <Star className="h-3 w-3 fill-white" /> Best Pick
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A796E]">
                      {item.category}
                    </div>
                    <h3 className="mt-1 font-display text-base font-bold leading-snug text-[#231914] group-hover:text-[#DC531F]">
                      {item.name}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#746358]">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#F0E7DB] pt-3">
                    <span className="text-sm font-extrabold text-[#DC531F]">
                      {formatVnd(item.price)}
                    </span>
                    <span className="text-[11px] font-semibold text-[#8A796E] group-hover:text-[#231914]">
                      Xem chi tiết →
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 3: MỘT SỐ MÓN TIÊU BIỂU (CHỈ HIỆN 4 MÓN + ĐƯỜNG DẪN XEM TẤT CẢ TẠI /menu) */}
      <section id="menu" className="mx-auto max-w-6xl px-5 py-12">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E8DDD0] pb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#DC531F]">
              THỰC ĐƠN TIÊU BIỂU
            </p>
            <h2 className="mt-1 font-display text-3xl font-bold text-[#231914]">
              Món Ngon &amp; Bia Lạnh
            </h2>
          </div>

          <Link
            to="/menu"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DC531F] bg-[#FCECE4] px-4 py-2 text-xs font-bold text-[#DC531F] transition hover:bg-[#DC531F] hover:text-white"
          >
            Xem tất cả món ({menu.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-[#8A796E]">Đang tải thực đơn...</div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {previewMenu.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setPreviewItem(item)}
                  className="group rounded-2xl border border-[#ECE2D5] bg-white p-2.5 text-left transition hover:border-[#DC531F]/50 hover:shadow-md"
                >
                  <div className="aspect-square overflow-hidden rounded-xl bg-[#F3ECE1]">
                    <img
                      src={item.imageUrl || 'https://placehold.co/400x400/F3ECE1/231914?text=Food'}
                      alt={item.name}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-3 px-1 pb-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#8A796E]">
                      {item.station === 'BAR' ? 'ĐỒ UỐNG' : 'BẾP NÓNG'}
                    </div>
                    <div className="mt-0.5 truncate text-sm font-bold text-[#231914] group-hover:text-[#DC531F]">
                      {item.name}
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#DC531F]">
                        {formatVnd(item.price)}
                      </span>
                      <span className="text-[10px] text-[#8A796E]">/ {item.unit}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-7 text-center">
              <Link
                to="/menu"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#231914] px-7 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#DC531F]"
              >
                Xem toàn bộ {menu.length} món trong Thực đơn <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        )}

        {/* 2 Đánh giá thực khách */}
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#ECE2D5] bg-[#F5EFE6] p-6 text-center">
            <span className="font-display text-3xl leading-none text-[#DC531F]">&ldquo;</span>
            <p className="mt-1 text-sm italic leading-relaxed text-[#4A3B33]">
              &ldquo;Sườn nướng mềm mọng, bia rót lạnh sâu đúng gu. Ngồi bàn quét mã QR gọi thêm đá
              và bia lên cực nhanh, bill hiển thị rõ ràng từng món.&rdquo;
            </p>
            <div className="mt-3 text-xs font-semibold text-[#8A796E]">
              ♡ Minh Quân — Khách quen Sân vườn
            </div>
          </div>
          <div className="rounded-2xl border border-[#ECE2D5] bg-[#F5EFE6] p-6 text-center">
            <span className="font-display text-3xl leading-none text-[#DC531F]">&ldquo;</span>
            <p className="mt-1 text-sm italic leading-relaxed text-[#4A3B33]">
              &ldquo;Không gian ấm cúng, không quá ồn ào như quán nhậu truyền thống. Phòng VIP đặt
              tiệc sinh nhật công ty rất thoải mái và chu đáo.&rdquo;
            </p>
            <div className="mt-3 text-xs font-semibold text-[#8A796E]">
              ♡ Thảo Vy — Nhóm đặt tiệc cuối tuần
            </div>
          </div>
        </div>
      </section>

      {/* DARK EDITORIAL BAND — Không gian & Câu chuyện quán (thuần Khách hàng) */}
      <section id="space" className="my-8 bg-[#1C1512] py-14 text-[#FAF7F2]">
        <div className="mx-auto max-w-6xl px-5">
          <div className="mb-6 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#D7B8A5]">
              KHÔNG GIAN &amp; TRẢI NGHIỆM TẠI FOODBEER
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <div className="group relative overflow-hidden rounded-2xl border border-white/10">
              <img
                src="https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=700&q=80"
                alt="Không gian Sân vườn"
                className="h-56 w-full object-cover opacity-80 transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/30 to-transparent p-5">
                <div className="font-hand text-3xl text-white">Sân Vườn Thoáng Mát</div>
                <div className="mt-1 text-xs font-semibold text-[#F4B99B]">
                  Ánh đèn vàng ấm &amp; gió trời
                </div>
                <p className="mt-0.5 text-[11px] text-white/75">
                  Lý tưởng cho buổi hẹn sau giờ làm cùng đồng nghiệp và bạn bè thân.
                </p>
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-2xl border border-white/10">
              <img
                src="https://images.unsplash.com/photo-1556910103-1c02745aae4d?w=700&q=80"
                alt="Bếp Than Hoa"
                className="h-56 w-full object-cover opacity-80 transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/30 to-transparent p-5">
                <div className="font-hand text-3xl text-white">Bếp Nướng Lửa Lớn</div>
                <div className="mt-1 text-xs font-semibold text-[#F4B99B]">
                  Đỏ lửa liên tục mỗi tối
                </div>
                <p className="mt-0.5 text-[11px] text-white/75">
                  Món nướng &amp; xào giữ trọn độ nóng giòn ngay khi bưng ra bàn.
                </p>
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-2xl border border-white/10">
              <img
                src="https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=700&q=80"
                alt="Phòng lạnh và VIP"
                className="h-56 w-full object-cover opacity-80 transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/30 to-transparent p-5">
                <div className="font-hand text-3xl text-white">Phòng Lạnh &amp; VIP</div>
                <div className="mt-1 text-xs font-semibold text-[#F4B99B]">
                  Riêng tư cho nhóm 6 – 12 khách
                </div>
                <p className="mt-0.5 text-[11px] text-white/75">
                  Phù hợp tiếp đối tác, liên hoan nhóm nhỏ hoặc tiệc sinh nhật.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: ĐẶT BÀN TRƯỚC & GHÉ QUÁN (Dual Warm Cards — Thuần Khách hàng) */}
      <section id="booking" className="mx-auto max-w-6xl px-5 py-12">
        <div className="mb-10 text-center">
          <h2 className="font-display text-3xl font-bold text-[#231914] sm:text-4xl">
            Hẹn Nhau Tối Nay tại
            <span className="ml-2 font-hand text-5xl font-bold text-[#DC531F]">FoodBeer</span>
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#746358] sm:text-sm">
            Đặt bàn trước để quán chuẩn bị khu vực đẹp nhất cho nhóm bạn, hoặc ghé trực tiếp dùng
            bữa tại trung tâm Quận 1.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Card Left: Lời mời Đặt bàn gọn gàng — bấm vào mở trang riêng /booking */}
          <div className="flex flex-col justify-between rounded-[1.75rem] border border-[#E8DDD0] bg-[#F3ECE1] p-6 sm:p-8">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DC531F] text-white shadow">
                  <UtensilsCrossed className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-[#231914]">
                    Đặt Bàn Trước,{' '}
                    <span className="font-hand text-3xl text-[#DC531F]">Giữ Chỗ Đẹp</span>
                  </h3>
                  <p className="text-xs text-[#746358]">
                    Xem trước ảnh không gian Sân vườn, Phòng lạnh &amp; Phòng VIP
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2.5">
                {(zones.length > 0
                  ? zones.slice(0, 3)
                  : [
                      {
                        name: 'Sân vườn',
                        capacityText: '4 – 8 khách',
                        imageUrl:
                          'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=500&q=80',
                      },
                      {
                        name: 'Phòng lạnh',
                        capacityText: '4 – 10 khách',
                        imageUrl:
                          'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=500&q=80',
                      },
                      {
                        name: 'Phòng VIP',
                        capacityText: '10 – 16 khách',
                        imageUrl:
                          'https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=500&q=80',
                      },
                    ]
                ).map((z) => {
                  const img = z.imageUrl
                    ? z.imageUrl.startsWith('http')
                      ? z.imageUrl
                      : `${API_URL}${z.imageUrl}`
                    : '';
                  return (
                    <Link
                      key={z.name}
                      to={`/booking?zone=${encodeURIComponent(z.name)}`}
                      className="group overflow-hidden rounded-2xl border border-[#E4D8C8] bg-white transition hover:border-[#DC531F]"
                    >
                      <div className="h-24 overflow-hidden bg-[#FAF7F2]">
                        {img && (
                          <img
                            src={img}
                            alt={z.name}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        )}
                      </div>
                      <div className="p-2 text-center">
                        <div className="text-xs font-extrabold text-[#231914]">{z.name}</div>
                        <div className="text-[10.5px] text-[#746358]">{z.capacityText}</div>
                      </div>
                    </Link>
                  );
                })}
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[#5E4E45]">
                Hỗ trợ <strong>Đặt bàn thường (0đ cọc)</strong> hoặc{' '}
                <strong>Đặt bàn + Chọn món trước (cọc VietQR 30%)</strong> để vào quán là có món
                nóng thưởng thức ngay.
              </p>
            </div>

            <div className="mt-6 space-y-2.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Link
                  to="/booking?mode=STANDARD"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#231914] px-4 py-3 text-xs font-bold text-white transition hover:bg-black"
                >
                  Đặt bàn thường (0đ cọc)
                </Link>
                <Link
                  to="/booking?mode=PRE_ORDER"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] px-4 py-3 text-xs font-bold text-white shadow-md shadow-[#DC531F]/20 transition hover:bg-[#B94114]"
                >
                  Đặt bàn + Chọn món <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <Link
                to="/booking?mode=LOOKUP"
                className="block text-center text-xs font-bold text-[#746358] underline-offset-4 hover:text-[#DC531F] hover:underline"
              >
                Đã đặt bàn? Tra cứu hoặc hủy lịch đặt bàn tại đây →
              </Link>
            </div>
          </div>

          {/* Card Right: Visit Our Store */}
          <div className="flex flex-col justify-between rounded-[1.75rem] border border-[#E8DDD0] bg-[#F3ECE1] p-6 sm:p-8">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#231914] text-white shadow">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-[#231914]">
                    Ghé Quán Hôm Nay,{' '}
                    <span className="font-hand text-3xl text-[#DC531F]">Trọn Trải Nghiệm</span>
                  </h3>
                  <p className="text-xs text-[#746358]">
                    Không gian sân vườn rộng rãi, có chỗ gửi xe ô tô &amp; xe máy
                  </p>
                </div>
              </div>

              <div className="mt-5 overflow-hidden rounded-2xl border border-[#E4D8C8]">
                <img
                  src="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=900&q=80"
                  alt="Không gian FoodBeer Garden"
                  className="h-44 w-full object-cover"
                />
              </div>

              <div className="mt-5 space-y-2.5 text-sm text-[#4A3B33]">
                <div className="flex items-center gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-[#DC531F]" />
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
                <div className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 shrink-0 text-[#DC531F]" />
                  <span>Nhận đặt tiệc nhóm 10 – 60 khách • Bãi giữ xe miễn phí</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Modal xem chi tiết món trên Trang chủ */}
      {previewItem && (
        <div
          onClick={() => setPreviewItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-3xl border border-[#E8DDD0] bg-[#FAF7F2] shadow-2xl"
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
                {previewItem.category}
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
                <a
                  href="#booking"
                  onClick={() => setPreviewItem(null)}
                  className="rounded-xl bg-[#DC531F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#B94114]"
                >
                  Đặt bàn thưởng thức
                </a>
              </div>
              <p className="mt-3 text-[11px] text-[#8A796E]">
                * Khi đến quán, bạn chỉ cần quét mã QR trên bàn để gọi món trực tiếp không cần tải app.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* WARM TERRACOTTA FOOTER — Cổng nội bộ đặt kín đáo cho nhân sự quán */}
      <footer className="mt-10 bg-[#DC531F] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-hand text-2xl font-bold">FoodBeer.</span>
            <span className="text-white/85">• 128 Nguyễn Huệ, Quận 1 • Hotline: 0909 888 666</span>
          </div>
          <div className="flex items-center gap-5 font-medium text-white/90">
            <Link to="/menu" className="hover:underline">
              Thực đơn
            </Link>
            <a href="#space" className="hover:underline">
              Không gian
            </a>
            <a href="#booking" className="hover:underline">
              Đặt bàn
            </a>
            <Link to="/login" className="text-white/70 hover:text-white hover:underline">
              Đăng nhập nhân sự
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
