import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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
  /** Danh sách nhiều ảnh riêng của món (nếu có); chỉ hiện nút ← / → khi chính món đó có > 1 ảnh */
  images?: string[] | null;
  isAvailable?: boolean;
}

interface MenuImageLightboxProps {
  item: PreviewMenuItem;
  onClose: () => void;
  action?: React.ReactNode;
}

export default function MenuImageLightbox({
  item,
  onClose,
  action,
}: MenuImageLightboxProps) {
  const gallery = useMemo(() => {
    const list = (item.images || []).filter(Boolean);
    if (list.length > 0) return list;
    return [item.imageUrl || 'https://placehold.co/900x700/F3ECE1/231914?text=FoodBeer'];
  }, [item.images, item.imageUrl]);

  const [imgIdx, setImgIdx] = useState(0);
  const hasMultipleImages = gallery.length > 1;

  useEffect(() => {
    setImgIdx(0);
  }, [item.id]);

  // Chỉ bật phím ← / → khi bản thân món đó có nhiều ảnh
  useEffect(() => {
    if (!hasMultipleImages) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setImgIdx((prev) => (prev + 1) % gallery.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setImgIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasMultipleImages, gallery.length]);

  const activeSrc = gallery[imgIdx] || gallery[0];

  const modalNode = (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#18120E]/55 p-4 backdrop-blur-md sm:p-6"
    >
      {/* Modal Editorial tối giản: ảnh tràn viền sang trọng + cột thông tin sạch tinh tế */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative grid w-full max-w-[780px] overflow-hidden rounded-xl bg-white text-[#1C1613] shadow-[0_24px_70px_-16px_rgba(24,18,14,0.38)] ring-1 ring-black/[0.06] md:min-h-[430px] md:grid-cols-[1.15fr_1fr]"
      >
        {/* Nút đóng tinh giản góc trên phải */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-[#5E4E45] shadow-sm ring-1 ring-black/[0.06] backdrop-blur-md transition hover:bg-white hover:text-[#1C1613] md:bg-[#FAF7F2] md:shadow-none md:ring-0 md:hover:bg-[#EFE7DC]"
        >
          <X className="h-4 w-4 stroke-[2]" />
        </button>

        {/* Trái (hoặc Trên trên Mobile): Ảnh tràn viền sạch sẽ, không khung đệm thừa */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F4EEE6] md:aspect-auto md:h-full">
          <img
            src={activeSrc}
            alt={item.name}
            className="h-full w-full object-cover"
          />

          {/* Nút chuyển ảnh chỉ hiện khi chính món đó có nhiều hơn 1 ảnh */}
          {hasMultipleImages && (
            <>
              <button
                type="button"
                onClick={() =>
                  setImgIdx((prev) => (prev - 1 + gallery.length) % gallery.length)
                }
                aria-label="Ảnh trước"
                className="absolute left-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#1C1613] shadow-sm backdrop-blur transition hover:bg-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setImgIdx((prev) => (prev + 1) % gallery.length)}
                aria-label="Ảnh tiếp theo"
                className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#1C1613] shadow-sm backdrop-blur transition hover:bg-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 backdrop-blur-sm">
                {gallery.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all ${
                      i === imgIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Phải: Typography gọn gàng, phân cấp rõ ràng, không nhồi pill thừa */}
        <div className="flex flex-col justify-between p-6 sm:p-8">
          <div>
            {/* Kicker danh mục + chấm trạng thái tinh tế */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pr-8 text-[11px] font-medium">
              <span className="uppercase tracking-[0.12em] text-[#9A897D]">
                {item.category}
              </span>
              {item.isAvailable !== undefined && (
                <>
                  <span className="text-[#D8CEC2]">•</span>
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      item.isAvailable ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        item.isAvailable ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    {item.isAvailable ? 'Đang phục vụ' : 'Tạm hết món'}
                  </span>
                </>
              )}
            </div>

            {/* Tên món: Plus Jakarta Sans Semibold/Bold tinh tế, không nặng nề */}
            <h3 className="mt-3 font-display text-[22px] font-semibold leading-[1.28] tracking-[-0.02em] text-[#1C1613] sm:text-[24px]">
              {item.name}
            </h3>

            {/* Giá hiển thị ngay dưới tên món theo chuẩn editorial */}
            <div className="mt-3 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[20px] font-semibold tracking-[-0.02em] text-[#C84314]">
                {formatVnd(item.price)}
              </span>
              <span className="text-[13px] font-normal text-[#8A796E]">
                / {item.unit || 'Phần'}
              </span>
            </div>

            <div className="my-5 h-px w-full bg-[#EFE9E1]" />

            {/* Mô tả món ăn nhẹ nhàng, dễ đọc */}
            <p className="text-[14px] leading-[1.65] text-[#5C4F46]">
              {item.description?.trim() ||
                'Chế biến tươi mới theo từng lượt gọi từ nguyên liệu tuyển chọn tại FoodBeer Garden.'}
            </p>
          </div>

          {action && <div className="mt-7 pt-1">{action}</div>}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
}
