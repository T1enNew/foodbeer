import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ModernCarouselProps<T> {
  items: T[];
  keyExtractor: (item: T, index: number) => string;
  renderSlide: (item: T, index: number, isActive: boolean) => React.ReactNode;
  autoPlayMs?: number;
  variant?: 'light' | 'dark';
  desktopGridClass?: string;
}

/**
 * Carousel hiện đại cho Mobile (md:hidden) + tự chuyển sang Grid trên Desktop (md:grid):
 * - Chuyển cảnh GPU-accelerated (`translate3d` + `scale` + `opacity`) với đường cong spring mượt mà
 * - Vuốt cảm ứng theo tay 1:1 (không chặn cuộn dọc của trang)
 * - Tự động chuyển slide kèm thanh tiến trình mượt trên chấm active, tạm dừng khi chạm
 */
export default function ModernCarousel<T>({
  items,
  keyExtractor,
  renderSlide,
  autoPlayMs = 5200,
  variant = 'light',
  desktopGridClass = 'md:grid md:grid-cols-3 md:gap-5',
}: ModernCarouselProps<T>) {
  const count = items.length;
  const [active, setActive] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [paused, setPaused] = useState(false);

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const lockAxis = useRef<'x' | 'y' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Giữ chỉ số hợp lệ khi danh sách items thay đổi
  useEffect(() => {
    if (active >= count && count > 0) {
      setActive(0);
    }
  }, [active, count]);

  const goTo = useCallback(
    (nextIdx: number) => {
      if (count <= 1) return;
      const wrapped = ((nextIdx % count) + count) % count;
      setActive(wrapped);
    },
    [count],
  );

  // Auto-play thông minh (chỉ chạy trên viewport mobile & khi không chạm)
  useEffect(() => {
    if (!autoPlayMs || count <= 1 || paused || isDragging) return;
    const timer = window.setInterval(() => {
      if (window.innerWidth < 768) {
        setActive((prev) => (prev + 1) % count);
      }
    }, autoPlayMs);
    return () => window.clearInterval(timer);
  }, [autoPlayMs, count, paused, isDragging]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (count <= 1) return;
    const touch = e.touches[0];
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
    lockAxis.current = null;
    setPaused(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (count <= 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartX.current;
    const dy = touch.clientY - touchStartY.current;

    if (lockAxis.current === null) {
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        lockAxis.current = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
    }

    if (lockAxis.current === 'x') {
      setIsDragging(true);
      // Giảm lực kéo nhẹ ở 2 đầu biên cho cảm giác đàn hồi tự nhiên
      const atEdge = (active === 0 && dx > 0) || (active === count - 1 && dx < 0);
      setDragX(atEdge ? dx * 0.32 : dx);
    }
  };

  const handleTouchEnd = () => {
    if (lockAxis.current === 'x') {
      const width = containerRef.current?.offsetWidth || 320;
      const threshold = Math.min(56, width * 0.16);
      if (dragX < -threshold) {
        goTo(active + 1);
      } else if (dragX > threshold) {
        goTo(active - 1);
      }
    }
    setDragX(0);
    setIsDragging(false);
    lockAxis.current = null;
    // Khởi động lại auto-play sau khi người dùng thả tay
    window.setTimeout(() => setPaused(false), 350);
  };

  if (count === 0) return null;

  const isDark = variant === 'dark';

  return (
    <>
      {/* MOBILE: Modern Spring-Animated Carousel */}
      <div className="min-w-0 md:hidden">
        <div
          ref={containerRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="overflow-hidden"
        >
          <div
            style={{
              transform: `translate3d(calc(-${active * 100}% + ${dragX}px), 0, 0)`,
              transition: isDragging
                ? 'none'
                : 'transform 480ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="flex will-change-transform"
          >
            {items.map((item, idx) => {
              const isActive = idx === active;
              return (
                <div
                  key={keyExtractor(item, idx)}
                  className="w-full shrink-0 px-0.5"
                >
                  <div
                    className={`transition-all duration-500 ease-out ${
                      isActive ? 'scale-100 opacity-100' : 'scale-[0.95] opacity-45'
                    }`}
                  >
                    {renderSlide(item, idx, isActive)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Thanh điều khiển tối giản hiện đại: Số trang + Progress Pill + Nút chuyển */}
        {count > 1 && (
          <div className="mt-3.5 flex items-center justify-between gap-3 px-0.5">
            <span
              className={`text-[11px] font-semibold tabular-nums tracking-wider ${
                isDark ? 'text-white/55' : 'text-[#8A796E]'
              }`}
            >
              <strong className={isDark ? 'text-white' : 'text-[#1C1613]'}>
                {String(active + 1).padStart(2, '0')}
              </strong>{' '}
              / {String(count).padStart(2, '0')}
            </span>

            <div className="flex items-center gap-1.5">
              {items.map((item, idx) => {
                const isAct = idx === active;
                return (
                  <button
                    key={keyExtractor(item, idx)}
                    type="button"
                    aria-label={`Chuyển đến mục ${idx + 1}`}
                    onClick={() => goTo(idx)}
                    className={`relative h-1.5 overflow-hidden rounded-full transition-all duration-300 ${
                      isAct
                        ? `w-8 ${isDark ? 'bg-white/20' : 'bg-[#E5DBD0]'}`
                        : `w-1.5 ${isDark ? 'bg-white/25 hover:bg-white/45' : 'bg-[#D6C8B8] hover:bg-[#B5A596]'}`
                    }`}
                  >
                    {isAct && (
                      <span
                        key={`${active}-${paused ? 'p' : 'r'}`}
                        style={{
                          animationDuration: `${autoPlayMs}ms`,
                          animationPlayState: paused || isDragging ? 'paused' : 'running',
                        }}
                        className={`animate-carousel-progress absolute inset-0 rounded-full ${
                          isDark ? 'bg-[#DC531F]' : 'bg-[#1C1613]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Mục trước"
                onClick={() => goTo(active - 1)}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition active:scale-95 ${
                  isDark
                    ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                    : 'border-[#E2D8CA] bg-white text-[#1C1613] hover:border-[#1C1613]'
                }`}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Mục tiếp theo"
                onClick={() => goTo(active + 1)}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition active:scale-95 ${
                  isDark
                    ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                    : 'border-[#E2D8CA] bg-white text-[#1C1613] hover:border-[#1C1613]'
                }`}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* DESKTOP: Clean Editorial Grid */}
      <div className={`hidden ${desktopGridClass}`}>
        {items.map((item, idx) => (
          <div key={keyExtractor(item, idx)} className="min-w-0">
            {renderSlide(item, idx, true)}
          </div>
        ))}
      </div>
    </>
  );
}
