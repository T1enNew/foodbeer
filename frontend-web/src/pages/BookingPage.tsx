import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowLeft, Clock, MapPin, Phone } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import ReservationSection, {
  PublicMenuItem,
  PublicZoneSpace,
} from '@/components/ReservationSection';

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
    window.scrollTo(0, 0);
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
    <div className="min-h-screen bg-[#FAF7F2] pb-24 text-[#1C1613] lg:pb-16">
      {/* Topbar tối giản, tinh tế */}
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

          <Link
            to="/menu"
            className="rounded-lg border border-[#E2D8CA] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1613] transition-colors hover:border-[#1C1613]"
          >
            Thực đơn
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        {/* Header trang gọn gàng 1 nhịp nhìn — không lặp tiêu đề */}
        <div className="mb-6 flex flex-col justify-between gap-3 border-b border-[#EAE2D7] pb-5 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#DC531F]">
              Đặt bàn trực tuyến
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-[-0.025em] text-[#1C1613] sm:text-[28px]">
              Giữ chỗ tại FoodBeer Garden
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#6B5B51]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#9A897D]" /> 6A Số 494, P. Tăng Nhơn Phú, TP.HCM
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#9A897D]" /> 10:00 – 23:30
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1613]">
              <Phone className="h-3.5 w-3.5 text-[#DC531F]" /> 0989 022 785
            </span>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-4 rounded-xl border border-[#EAE2D7] bg-white p-6">
              <div className="h-10 w-72 animate-pulse rounded-lg bg-[#F3ECE1]" />
              <div className="grid grid-cols-3 gap-3">
                <div className="h-28 animate-pulse rounded-lg bg-[#F3ECE1]" />
                <div className="h-28 animate-pulse rounded-lg bg-[#F3ECE1]" />
                <div className="h-28 animate-pulse rounded-lg bg-[#F3ECE1]" />
              </div>
              <div className="h-24 animate-pulse rounded-lg bg-[#F3ECE1]" />
            </div>
            <div className="hidden h-80 animate-pulse rounded-xl border border-[#EAE2D7] bg-white lg:block" />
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
