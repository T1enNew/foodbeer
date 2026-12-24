import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Crown,
  Flame,
  Lock,
  MapPin,
  Pause,
  Phone,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { StoredCustomerSession } from '@/lib/api';

export type TierKey = 'MEMBER' | 'SILVER' | 'GOLD' | 'VIP';

interface TierDefinition {
  key: TierKey;
  label: string;
  shortLabel: string;
  minPoints: number;
  bonusLabel: string;
  multiplierText: string;
  tagline: string;
  cardGradient: string;
  borderClass: string;
  glowPrimary: string;
  glowSecondary: string;
  sheenColor: string;
  accentText: string;
  accentSoftBg: string;
  progressGradient: string;
  pingColor: string;
  particleColor: string;
  icon: typeof Crown;
  perks: string[];
}

export const TIER_DEFINITIONS: TierDefinition[] = [
  {
    key: 'MEMBER',
    label: 'Thành viên',
    shortLabel: 'Thành viên',
    minPoints: 0,
    bonusLabel: '10.000đ = 1 điểm',
    multiplierText: 'x1.0 điểm',
    tagline: 'Khởi đầu hành trình thưởng thức bia thủ công & bếp nướng than hoa.',
    cardGradient: 'from-[#221712] via-[#3B261C] to-[#7C3419]',
    borderClass: 'border-[#9E4C28]/60',
    glowPrimary: 'bg-[#F97316]/30',
    glowSecondary: 'bg-[#F59E0B]/20',
    sheenColor: 'from-transparent via-[#FDBA74]/22 to-transparent',
    accentText: 'text-[#FCD34D]',
    accentSoftBg: 'bg-[#F97316]/20 border-[#FDBA74]/30 text-[#FDE68A]',
    progressGradient: 'from-[#F97316] via-[#FB923C] to-[#FCD34D]',
    pingColor: 'bg-[#FDBA74]',
    particleColor: 'bg-[#FDBA74]',
    icon: Flame,
    perks: [
      'Tích điểm tự động 10.000đ = 1 điểm mọi hóa đơn',
      'Đổi điểm nhận Voucher giảm giá trực tiếp từ 30.000đ',
      'Lưu thông tin đặt bàn nhanh & quản lý lịch sử giao dịch',
    ],
  },
  {
    key: 'SILVER',
    label: 'Hạng Bạc',
    shortLabel: 'Bạc',
    minPoints: 100,
    bonusLabel: '+10% điểm thưởng',
    multiplierText: 'x1.1 điểm',
    tagline: 'Đặc quyền khách quen với tốc độ tích điểm nhanh hơn & ưu tiên chọn bàn.',
    cardGradient: 'from-[#232830] via-[#464F5C] to-[#758091]',
    borderClass: 'border-[#CBD5E1]/55',
    glowPrimary: 'bg-[#E2E8F0]/28',
    glowSecondary: 'bg-[#94A3B8]/25',
    sheenColor: 'from-transparent via-white/30 to-transparent',
    accentText: 'text-[#F1F5F9]',
    accentSoftBg: 'bg-white/15 border-white/30 text-[#F8FAFC]',
    progressGradient: 'from-[#94A3B8] via-[#E2E8F0] to-[#FFFFFF]',
    pingColor: 'bg-[#E2E8F0]',
    particleColor: 'bg-[#E2E8F0]',
    icon: ShieldCheck,
    perks: [
      'Thưởng thêm +10% điểm tích lũy trên mỗi hóa đơn',
      'Ưu tiên sắp xếp bàn Sân vườn & Phòng lạnh giờ cao điểm',
      'Quà tặng đồ uống chào mừng vào tháng sinh nhật',
    ],
  },
  {
    key: 'GOLD',
    label: 'Hạng Vàng',
    shortLabel: 'Vàng',
    minPoints: 300,
    bonusLabel: '+20% điểm thưởng',
    multiplierText: 'x1.2 điểm',
    tagline: 'Trải nghiệm nâng tầm với điểm thưởng vượt trội & ưu đãi tiệc nhóm riêng.',
    cardGradient: 'from-[#4B2C08] via-[#8E5810] to-[#C88E26]',
    borderClass: 'border-[#FDE047]/55',
    glowPrimary: 'bg-[#FACC15]/32',
    glowSecondary: 'bg-[#F59E0B]/25',
    sheenColor: 'from-transparent via-[#FEF08A]/35 to-transparent',
    accentText: 'text-[#FEF08A]',
    accentSoftBg: 'bg-[#FACC15]/20 border-[#FEF08A]/40 text-[#FEF9C3]',
    progressGradient: 'from-[#F59E0B] via-[#FDE047] to-[#FEF9C3]',
    pingColor: 'bg-[#FDE047]',
    particleColor: 'bg-[#FEF08A]',
    icon: Award,
    perks: [
      'Thưởng thêm +20% điểm tích lũy trên mỗi hóa đơn',
      'Ưu tiên giữ bàn vị trí đẹp & hỗ trợ setup tiệc nhóm',
      'Ưu đãi đặc biệt dịp sinh nhật & sự kiện FoodBeer',
    ],
  },
  {
    key: 'VIP',
    label: 'Hạng VIP',
    shortLabel: 'VIP',
    minPoints: 700,
    bonusLabel: '+30% điểm thưởng',
    multiplierText: 'x1.3 điểm',
    tagline: 'Đỉnh cao FoodBeer Club — đặc quyền tối đa, phục vụ riêng & phòng VIP ưu tiên.',
    cardGradient: 'from-[#0F0C0A] via-[#261B11] to-[#5C3D15]',
    borderClass: 'border-[#D4A243]/75',
    glowPrimary: 'bg-[#EAB308]/35',
    glowSecondary: 'bg-[#D97706]/25',
    sheenColor: 'from-transparent via-[#FDE68A]/38 to-transparent',
    accentText: 'text-[#FDE68A]',
    accentSoftBg: 'bg-[#D4A243]/22 border-[#FDE68A]/45 text-[#FEF3C7]',
    progressGradient: 'from-[#B45309] via-[#F59E0B] to-[#FEF08A]',
    pingColor: 'bg-[#FDE68A]',
    particleColor: 'bg-[#FDE68A]',
    icon: Crown,
    perks: [
      'Thưởng tối đa +30% điểm tích lũy trên toàn bộ hóa đơn',
      'Ưu tiên giữ Phòng VIP & hỗ trợ điều phối bàn riêng',
      'Đặc quyền tham gia sự kiện thử bia thủ công giới hạn',
    ],
  },
];

const SPARKLE_SPOTS = [
  { top: '16%', left: '12%', delay: '0s', size: 'h-1.5 w-1.5' },
  { top: '28%', left: '78%', delay: '0.9s', size: 'h-2 w-2' },
  { top: '62%', left: '22%', delay: '1.6s', size: 'h-1 w-1' },
  { top: '20%', left: '54%', delay: '2.2s', size: 'h-1.5 w-1.5' },
  { top: '54%', left: '88%', delay: '1.1s', size: 'h-1.5 w-1.5' },
  { top: '72%', left: '66%', delay: '2.7s', size: 'h-1 w-1' },
];

function normalizeTierKey(raw?: string): TierKey {
  if (raw === 'SILVER' || raw === 'GOLD' || raw === 'VIP') return raw;
  return 'MEMBER';
}

/**
 * Tính vị trí chính xác (0..100%) trên trục hành trình 4 mốc đều nhau:
 * Mốc 0 (0%): 0đ | Mốc 1 (33.33%): 100đ | Mốc 2 (66.67%): 300đ | Mốc 3 (100%): 700đ
 */
function computeRoadmapPosition(lifetimePoints: number): number {
  const pts = Math.max(0, lifetimePoints);
  if (pts >= 700) return 100;
  if (pts >= 300) {
    return 66.666 + ((pts - 300) / 400) * 33.334;
  }
  if (pts >= 100) {
    return 33.333 + ((pts - 100) / 200) * 33.333;
  }
  return (pts / 100) * 33.333;
}

interface MemberRankShowcaseProps {
  customer: StoredCustomerSession['customer'];
}

export default function MemberRankShowcase({ customer }: MemberRankShowcaseProps) {
  const actualTierKey = normalizeTierKey(customer.tier);
  const actualIdx = TIER_DEFINITIONS.findIndex((t) => t.key === actualTierKey);
  const lifetimePoints = customer.lifetimePoints ?? 0;

  const [selectedTier, setSelectedTier] = useState<TierKey>(actualTierKey);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [transitionKey, setTransitionKey] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Sync khi dữ liệu khách hàng thay đổi (ví dụ vừa thăng hạng)
  useEffect(() => {
    setSelectedTier(actualTierKey);
  }, [actualTierKey]);

  // Chế độ chạy trình diễn mượt qua 4 hạng
  useEffect(() => {
    if (!autoPlaying) return;
    const timer = window.setInterval(() => {
      setSelectedTier((prev) => {
        const idx = TIER_DEFINITIONS.findIndex((t) => t.key === prev);
        const nextIdx = (idx + 1) % TIER_DEFINITIONS.length;
        return TIER_DEFINITIONS[nextIdx].key;
      });
      setTransitionKey((k) => k + 1);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [autoPlaying]);

  const displayedTier = useMemo(
    () => TIER_DEFINITIONS.find((t) => t.key === selectedTier) || TIER_DEFINITIONS[0],
    [selectedTier],
  );
  const actualTier = TIER_DEFINITIONS[actualIdx] || TIER_DEFINITIONS[0];

  const isPreviewing = selectedTier !== actualTierKey;
  const displayedIdx = TIER_DEFINITIONS.findIndex((t) => t.key === selectedTier);
  const roadmapPosPct = computeRoadmapPosition(lifetimePoints);
  const DisplayIcon = displayedTier.icon;

  const pointsNeededForSelected = Math.max(0, displayedTier.minPoints - lifetimePoints);
  const isSelectedUnlocked = lifetimePoints >= displayedTier.minPoints;

  const selectRank = (key: TierKey) => {
    setAutoPlaying(false);
    setSelectedTier(key);
    setTransitionKey((k) => k + 1);
  };

  const toggleAutoPreview = () => {
    if (!autoPlaying) {
      // Bắt đầu chuyển ngay sang hạng kế tiếp để thấy hoạt ảnh tức thì
      const nextIdx = (displayedIdx + 1) % TIER_DEFINITIONS.length;
      setSelectedTier(TIER_DEFINITIONS[nextIdx].key);
      setTransitionKey((k) => k + 1);
      setAutoPlaying(true);
    } else {
      setAutoPlaying(false);
    }
  };

  const resetToMyRank = () => {
    setAutoPlaying(false);
    setSelectedTier(actualTierKey);
    setTransitionKey((k) => k + 1);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - y) * 5,
      ry: (x - 0.5) * 6,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div className="space-y-3.5">
      {/* Thanh điều khiển xem trước hạng */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {TIER_DEFINITIONS.map((tier) => {
            const Icon = tier.icon;
            const active = selectedTier === tier.key;
            const isMine = actualTierKey === tier.key;
            return (
              <button
                key={tier.key}
                type="button"
                onClick={() => selectRank(tier.key)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                  active
                    ? 'border-[#1C1613] bg-[#1C1613] text-white shadow-sm'
                    : 'border-[#E2D8CA] bg-white text-[#5C4F46] hover:border-[#1C1613]/40 hover:text-[#1C1613]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-amber-300' : 'text-[#8A796E]'}`} />
                <span>{tier.label}</span>
                {isMine && (
                  <span className="relative flex h-2 w-2">
                    <span className="fb-radar-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {isPreviewing && (
            <button
              type="button"
              onClick={resetToMyRank}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2D8CA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Hạng của tôi</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleAutoPreview}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
              autoPlaying
                ? 'border-[#DC531F] bg-[#DC531F] text-white shadow-sm'
                : 'border-[#E2D8CA] bg-white text-[#1C1613] hover:border-[#DC531F] hover:text-[#DC531F]'
            }`}
          >
            {autoPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Dừng xem trước</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Xem trước các hạng</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* THẺ THÀNH VIÊN CÓ HOẠT ẢNH TƯƠNG THÍCH TỪNG HẠNG */}
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-5 text-white shadow-xl transition-colors duration-500 sm:p-7 ${displayedTier.cardGradient} ${displayedTier.borderClass}`}
      >
        {/* Lớp ánh sáng môi trường chuyển động chậm theo hạng */}
        <div
          aria-hidden="true"
          className={`fb-orb-float pointer-events-none absolute -right-14 -top-14 h-56 w-56 rounded-full blur-3xl transition-colors duration-700 ${displayedTier.glowPrimary}`}
        />
        <div
          aria-hidden="true"
          className={`fb-orb-float pointer-events-none absolute -bottom-20 left-1/4 h-48 w-48 rounded-full blur-3xl transition-colors duration-700 ${displayedTier.glowSecondary}`}
          style={{ animationDelay: '2.1s' }}
        />

        {/* Dải ánh kim quét mượt ngang mặt thẻ */}
        <div
          key={`sheen-${displayedTier.key}-${transitionKey}`}
          aria-hidden="true"
          className={`fb-card-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r ${displayedTier.sheenColor}`}
        />

        {/* Hạt ánh sáng lấp lánh (nổi bật hơn ở Hạng Bạc / Vàng / VIP) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {SPARKLE_SPOTS.slice(0, displayedIdx === 0 ? 3 : displayedIdx === 1 ? 4 : 6).map(
            (spot, idx) => (
              <span
                key={`${displayedTier.key}-spark-${idx}`}
                style={{
                  top: spot.top,
                  left: spot.left,
                  animationDelay: spot.delay,
                }}
                className={`fb-sparkle-drift absolute rounded-full ${spot.size} ${displayedTier.particleColor} shadow-[0_0_8px_rgba(255,255,255,0.65)]`}
              />
            ),
          )}
        </div>

        {/* Thanh tiến độ auto-preview siêu mảnh ở cạnh trên khi đang bật trình diễn */}
        {autoPlaying && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-white/10">
            <div
              key={`auto-${selectedTier}-${transitionKey}`}
              style={{ animationDuration: '2800ms' }}
              className={`animate-carousel-progress h-full w-full bg-gradient-to-r ${displayedTier.progressGradient}`}
            />
          </div>
        )}

        {/* Nội dung chính của thẻ */}
        <div className="relative z-10">
          {/* Hàng trên: Badge hạng + Trạng thái xem trước / Đang ở hạng này */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              key={`badge-${displayedTier.key}`}
              className={`animate-panel-in inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold backdrop-blur-md ${displayedTier.accentSoftBg}`}
            >
              <span className="fb-emblem-hover inline-flex">
                <DisplayIcon className="h-3.5 w-3.5" />
              </span>
              <span>{displayedTier.label}</span>
              <span className="opacity-70">•</span>
              <span className="opacity-95">{displayedTier.bonusLabel}</span>
            </div>

            {isPreviewing ? (
              <div className="animate-panel-in inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-black/35 px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-md">
                <Sparkles className="h-3 w-3 text-amber-300" />
                <span>
                  Đang xem trước •{' '}
                  {isSelectedUnlocked
                    ? 'Đã đạt điều kiện'
                    : `Cần thêm ${pointsNeededForSelected} điểm`}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 backdrop-blur-md">
                <span className="relative flex h-2 w-2">
                  <span className="fb-radar-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span>Hạng hiện tại của bạn</span>
              </div>
            )}
          </div>

          {/* Hàng giữa: Tên + SĐT + Ô điểm khả dụng */}
          <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {customer.fullName}
              </h1>
              <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/75 tabular-nums">
                <Phone className="h-3.5 w-3.5" />
                <span>{customer.phone} • Đọc SĐT cho thu ngân để tích điểm</span>
              </div>
              <p
                key={`tagline-${displayedTier.key}`}
                className="animate-panel-in mt-2 max-w-xl text-xs leading-relaxed text-white/75"
              >
                {displayedTier.tagline}
              </p>
            </div>

            <div className="shrink-0 rounded-xl border border-white/15 bg-black/25 px-5 py-3.5 backdrop-blur-md sm:text-right">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-white/70">
                Điểm khả dụng
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 sm:justify-end">
                <span
                  className={`font-display text-3xl font-bold tabular-nums transition-colors duration-500 ${displayedTier.accentText}`}
                >
                  {customer.points}
                </span>
                <span className="text-xs font-semibold text-white/80">điểm</span>
              </div>
            </div>
          </div>

          {/* BẢN ĐỒ HÀNH TRÌNH 4 HẠNG & VỊ TRÍ HIỆN TẠI SỐNG ĐỘNG */}
          <div className="mt-6 border-t border-white/15 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/85">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className={`h-3.5 w-3.5 ${displayedTier.accentText}`} />
                <span>
                  Vị trí của bạn:{' '}
                  <strong className="text-white">{actualTier.label}</strong> (
                  <strong className="tabular-nums text-white">{lifetimePoints} điểm</strong> tích lũy)
                </span>
              </span>
              <span className="text-white/80">
                {customer.tierInfo?.nextTierLabel
                  ? `Còn ${customer.tierInfo.pointsToNext} điểm lên ${customer.tierInfo.nextTierLabel}`
                  : 'Bạn đã chạm mốc cao nhất (Hạng VIP)!'}
              </span>
            </div>

            {/* Trục tiến trình 4 mốc tương tác trực tiếp */}
            <div className="relative mt-7 pb-1">
              {/* Nhãn nổi "Bạn đang ở đây" neo đúng vị trí thật trên thanh tiến độ */}
              <div
                style={{
                  left: `${Math.min(92, Math.max(8, roadmapPosPct))}%`,
                }}
                className="pointer-events-none absolute -top-6 z-20 -translate-x-1/2 transition-all duration-700 ease-out"
              >
                <div className="flex items-center gap-1 whitespace-nowrap rounded-md border border-white/25 bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white shadow-md backdrop-blur-md">
                  <span className={`h-1.5 w-1.5 rounded-full ${actualTier.pingColor}`} />
                  <span>Bạn ở đây • {lifetimePoints}đ</span>
                </div>
              </div>

              {/* Thanh nền & Thanh tiến trình có luồng sáng chảy */}
              <div className="relative mx-3 h-2 rounded-full bg-white/15">
                <div
                  style={{ width: `${roadmapPosPct}%` }}
                  className={`relative h-full overflow-hidden rounded-full bg-gradient-to-r transition-all duration-700 ease-out ${displayedTier.progressGradient}`}
                >
                  <div className="fb-bar-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
                </div>

                {/* Chấm radar phát sáng di chuyển đúng tại tọa độ điểm hiện tại */}
                <div
                  style={{ left: `${roadmapPosPct}%` }}
                  className="pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-out"
                >
                  <span
                    className={`fb-radar-ping absolute -inset-2 rounded-full ${actualTier.pingColor}`}
                  />
                  <span className="relative block h-3.5 w-3.5 rounded-full border-2 border-[#1C1613] bg-white shadow-[0_0_12px_rgba(255,255,255,0.95)]" />
                </div>
              </div>

              {/* 4 mốc hạng có thể bấm trực tiếp để xem trước */}
              <div className="mt-3.5 grid grid-cols-4 gap-1.5">
                {TIER_DEFINITIONS.map((tier, idx) => {
                  const Icon = tier.icon;
                  const unlocked = lifetimePoints >= tier.minPoints;
                  const isMine = idx === actualIdx;
                  const isSelected = tier.key === selectedTier;
                  return (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() => selectRank(tier.key)}
                      className={`group flex flex-col items-center rounded-xl border px-2 py-2 text-center transition-all duration-200 ${
                        isSelected
                          ? 'border-white/45 bg-white/18 shadow-sm'
                          : 'border-white/10 bg-black/15 hover:border-white/30 hover:bg-white/10'
                      }`}
                    >
                      <div className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-black/25">
                        {isMine && (
                          <span
                            className={`fb-radar-ping absolute inset-0 rounded-lg ${tier.pingColor} opacity-45`}
                          />
                        )}
                        <Icon
                          className={`relative h-3.5 w-3.5 ${
                            isSelected || isMine
                              ? displayedTier.accentText
                              : unlocked
                              ? 'text-white'
                              : 'text-white/50'
                          }`}
                        />
                        {unlocked && (
                          <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white shadow">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="mt-1.5 text-[11.5px] font-semibold text-white">
                        {tier.shortLabel}
                      </span>
                      <span className="text-[10px] text-white/65 tabular-nums">
                        {tier.minPoints}đ • {tier.multiplierText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BẢNG QUYỀN LỢI TƯƠNG ỨNG HẠNG ĐANG CHỌN / XEM TRƯỚC */}
      <div
        key={`perks-${displayedTier.key}`}
        className="animate-panel-in rounded-xl border border-[#EAE2D7] bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2EAE0] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAF7F2] text-[#DC531F]">
              <DisplayIcon className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-bold text-[#1C1613]">
                Đặc quyền {displayedTier.label} ({displayedTier.bonusLabel})
              </div>
              <div className="text-[11px] text-[#7A6A5F]">
                Mốc tích lũy từ {displayedTier.minPoints} điểm trở lên
              </div>
            </div>
          </div>

          {isSelectedUnlocked ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              {selectedTier === actualTierKey ? 'Hạng hiện tại' : 'Đã mở khóa'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 tabular-nums">
              <Lock className="h-3 w-3" />
              Cần thêm {pointsNeededForSelected} điểm
            </span>
          )}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {displayedTier.perks.map((perk) => (
            <div
              key={perk}
              className="flex items-start gap-2 rounded-lg bg-[#FAF7F2] px-3 py-2 text-xs text-[#4A3E36]"
            >
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC531F]" />
              <span className="leading-snug">{perk}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
