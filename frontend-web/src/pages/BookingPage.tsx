import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowLeft, Calendar, MapPin, Phone, Clock } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ReservationSection, { PublicMenuItem, PublicZoneSpace } from '@/components/ReservationSection';

export default function BookingPage() {
  const [searchParams] = useSearchParams();
  const [menu, setMenu] = useState<PublicMenuItem[]>([]);
  const [zones, setZones] = useState<PublicZoneSpace[]>([]);
  const [loading, setLoading] = useState(true);

  const initialModeParam = searchParams.get('mode');
  const initialZoneParam = searchParams.get('zone');
  const initialMode: 'STANDARD' | 'PRE_ORDER' | 'LOOKUP' =
    initialModeParam === 'PRE_ORDER'
      ? 'PRE_ORDER'
      : initialModeParam === 'LOOKUP'
      ? 'LOOKUP'
      : 'STANDARD';

  useEffect(() => {
    Promise.all([
      apiFetch<PublicMenuItem[]>('/menu/public').catch(() => []),
      apiFetch<PublicZoneSpace[]>('/zones/public').catch(() => []),
    ])
      .then(([m, z]) => {
        setMenu(m);
        setZones(z);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-16 text-[#231914]">
      {/* Header tối giản đồng bộ Web */}
      <header className="sticky top-0 z-30 border-b border-[#E8DDD0] bg-[#FAF7F2]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link
            to="/"
            className="group inline-flex items-center gap-2 text-sm font-semibold text-[#5E4E45] transition hover:text-[#231914]"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
            <span>Về trang chủ</span>
          </Link>

          <Link to="/" className="font-hand text-3xl font-bold leading-none text-[#231914]">
            FoodBeer<span className="text-[#DC531F]">.</span>
          </Link>

          <Link
            to="/menu"
            className="rounded-full border border-[#DFD4C5] bg-white px-3.5 py-1.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
          >
            Xem thực đơn
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-6">
        {/* Tiêu đề màn hình Đặt bàn riêng thoáng rộng */}
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FCECE4] px-3 py-1 text-xs font-bold text-[#DC531F]">
              <Calendar className="h-3.5 w-3.5" /> Đặt bàn trực tuyến FoodBeer
            </div>
            <h1 className="mt-2 font-display text-3xl font-extrabold text-[#231914] sm:text-4xl">
              Giữ chỗ đẹp &amp;{' '}
              <span className="font-hand text-4xl text-[#DC531F] sm:text-5xl">
                Trọn vị tiệc vui
              </span>
            </h1>
            <p className="mt-1.5 text-sm text-[#746358]">
              Chọn không gian yêu thích (Sân vườn, Phòng lạnh, Phòng VIP), đặt bàn miễn phí hoặc
              chọn món trước kèm cọc VietQR 30%.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-[#6E5E53]">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#DC531F]" /> 128 Nguyễn Huệ, Q.1
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#DC531F]" /> 10:00 – 23:30
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3.5 w-3.5 text-[#DC531F]" /> 0909 888 666
            </span>
          </div>
        </div>

        {loading ? (
          <div className="rounded-3xl border border-[#E8DDD0] bg-white p-12 text-center text-sm text-[#8A796E]">
            Đang tải thực đơn &amp; không gian bàn...
          </div>
        ) : (
          <ReservationSection
            menu={menu}
            zones={zones}
            initialMode={initialMode}
            initialZone={initialZoneParam || undefined}
          />
        )}
      </main>
    </div>
  );
}
