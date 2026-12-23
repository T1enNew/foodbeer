import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatVnd } from '@/lib/api';

export interface PreviewMenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  unit?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  isAvailable?: boolean;
}

interface MenuImageLightboxProps {
  items: PreviewMenuItem[];
  index: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}

export default function MenuImageLightbox({
  items,
  index,
  onChangeIndex,
  onClose,
}: MenuImageLightboxProps) {
  const item = items[index];

  useEffect(() => {
    if (!item || items.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onChangeIndex((index + 1) % items.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onChangeIndex((index - 1 + items.length) % items.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, index, items.length, onChangeIndex]);

  if (!item) return null;

  const imgSrc =
    item.imageUrl || 'https://placehold.co/800x600/F3ECE1/231914?text=FoodBeer';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      {/* Nút đóng góc trên phải */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Đóng xem ảnh"
        className="absolute right-5 top-5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
      >
        <X className="h-5 w-5" />
      </button>

      {/* Nút chuyển ảnh trước / sau */}
      {items.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((index - 1 + items.length) % items.length);
            }}
            aria-label="Món trước"
            className="absolute left-4 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 sm:left-6"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((index + 1) % items.length);
            }}
            aria-label="Món tiếp theo"
            className="absolute right-4 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 sm:right-6"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      {/* Khung ảnh + thông tin món */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#1B1410] shadow-2xl"
      >
        <div className="relative flex items-center justify-center bg-black/50">
          <img
            src={imgSrc}
            alt={item.name}
            className="max-h-[65vh] w-full object-contain"
          />
          {items.length > 1 && (
            <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold tabular-nums text-white/90 backdrop-blur">
              {index + 1} / {items.length}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 bg-[#231914] px-5 py-4 text-white">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-[#F6DEC8]">
                {item.category}
              </span>
              {item.isAvailable !== undefined && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    item.isAvailable
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {item.isAvailable ? 'Đang bán' : 'Tạm hết'}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 font-display text-lg font-extrabold leading-snug text-white">
              {item.name}
            </h3>
            {item.description && (
              <p className="mt-1 text-xs leading-relaxed text-white/70">{item.description}</p>
            )}
          </div>

          <div className="shrink-0 text-right tabular-nums">
            <div className="font-display text-xl font-extrabold text-[#FF7A45]">
              {formatVnd(item.price)}
            </div>
            <div className="text-[11px] font-medium text-white/60">
              / {item.unit || 'Phần'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
