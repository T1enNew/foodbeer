import { useRef, useState } from 'react';
import { Flame, Loader2, Trash2, Upload, Wine, X } from 'lucide-react';
import { apiFetch, formatVnd, uploadImageFile } from '@/lib/api';
import MoneyInput from './MoneyInput';

export interface EditableMenuItem {
  id?: string;
  name: string;
  category: string;
  description?: string | null;
  imageUrl?: string | null;
  unit: string;
  price: number;
  costCogs?: number;
  station: 'KITCHEN' | 'BAR';
  isAvailable: boolean;
  requireConfirm: boolean;
}

interface MenuItemFormModalProps {
  token: string;
  showCogs: boolean; // true cho ADMIN, false cho MANAGER
  existingCategories: string[];
  initialItem?: EditableMenuItem | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const DEFAULT_CATEGORIES = [
  'Bia & Đồ uống',
  'Mồi nhẹ & Khai vị',
  'Món Nướng & Xào',
  'Lẩu & Hải Sản',
  'Món Đặc Biệt',
];

const SAMPLE_IMAGES = [
  { label: 'Nướng', url: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=500&q=80' },
  { label: 'Hải sản', url: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=500&q=80' },
  { label: 'Lẩu', url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=500&q=80' },
  { label: 'Bia', url: 'https://images.unsplash.com/photo-1535958636474-b021ee887b13?w=500&q=80' },
  { label: 'Mồi', url: 'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=500&q=80' },
];

export default function MenuItemFormModal({
  token,
  showCogs,
  existingCategories,
  initialItem,
  onClose,
  onSaved,
}: MenuItemFormModalProps) {
  const isEdit = Boolean(initialItem?.id);

  const [name, setName] = useState(initialItem?.name || '');
  const [category, setCategory] = useState(initialItem?.category || 'Món Nướng & Xào');
  const [unit, setUnit] = useState(initialItem?.unit || 'Đĩa');
  const [station, setStation] = useState<'KITCHEN' | 'BAR'>(initialItem?.station || 'KITCHEN');
  const [price, setPrice] = useState<number>(initialItem?.price ?? 95000);
  const [costCogs, setCostCogs] = useState<number>(initialItem?.costCogs ?? 40000);
  const [imageUrl, setImageUrl] = useState(initialItem?.imageUrl || '');
  const [description, setDescription] = useState(initialItem?.description || '');
  const [requireConfirm, setRequireConfirm] = useState(initialItem?.requireConfirm ?? false);
  const [isAvailable, setIsAvailable] = useState(initialItem?.isAvailable ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tập tin hình ảnh (JPG, PNG, WebP)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ảnh vượt quá 5MB, vui lòng chọn ảnh nhỏ hơn');
      return;
    }

    setUploadingImg(true);
    setError('');
    try {
      const res = await uploadImageFile(file, token);
      setImageUrl(res.url);
    } catch (err: any) {
      setError(err.message || 'Không tải được ảnh lên máy chủ');
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const categorySuggestions = Array.from(new Set([...DEFAULT_CATEGORIES, ...existingCategories]));

  const priceNum = Math.max(0, price || 0);
  const cogsNum = Math.max(0, costCogs || 0);
  const profit = priceNum - cogsNum;
  const margin = priceNum > 0 ? Math.round((profit / priceNum) * 100) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !category.trim()) {
      setError('Vui lòng nhập tên món và danh mục');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        category: category.trim(),
        unit: unit.trim() || 'Phần',
        station,
        price: priceNum,
        imageUrl: imageUrl.trim() || undefined,
        description: description.trim() || undefined,
        requireConfirm,
        isAvailable,
      };
      if (showCogs) {
        payload.costCogs = cogsNum;
      }

      if (isEdit && initialItem?.id) {
        await apiFetch(`/menu/${initialItem.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
        onSaved(`Đã cập nhật món "${name.trim()}" và đồng bộ Realtime!`);
      } else {
        await apiFetch('/menu', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
        onSaved(`Đã thêm món "${name.trim()}" vào thực đơn quán!`);
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không lưu được món ăn');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
      >
        {/* Header rộng thoáng */}
        <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-bold leading-tight">
              {isEdit ? 'Chỉnh sửa Món ăn / Đồ uống' : 'Thêm Món Mới vào Thực đơn'}
            </h2>
            <p className="mt-0.5 text-xs text-[#746358]">
              {showCogs
                ? 'Quyền Admin • Đầy đủ Giá bán & Giá vốn (COGS)'
                : 'Quyền Quản lý • Giá vốn COGS do Admin bổ sung'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2] hover:border-[#DC531F]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body chia 2 cột chuẩn form: Trái (Ảnh 1:1) — Phải (Thông tin có tỷ lệ hợp lý) */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-sm">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-12">
            {/* CỘT TRÁI (4/12): Upload ảnh trực tiếp từ thiết bị (chọn file / kéo thả) */}
            <div className="space-y-2.5 sm:col-span-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />

              <div
                onClick={() => !uploadingImg && fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFileUpload(e.dataTransfer.files?.[0]);
                }}
                className={`group relative aspect-square w-full cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed transition ${
                  dragOver
                    ? 'border-[#DC531F] bg-[#FCECE4]'
                    : 'border-[#DFD4C5] bg-white hover:border-[#DC531F]'
                }`}
              >
                {uploadingImg ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-[#DC531F]">
                    <Loader2 className="h-7 w-7 animate-spin" />
                    <span className="text-xs font-bold">Đang tải ảnh lên...</span>
                  </div>
                ) : imageUrl ? (
                  <>
                    <img src={imageUrl} alt="Preview" className="h-full w-full object-cover" />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 opacity-0 transition group-hover:opacity-100">
                      <Upload className="h-5 w-5 text-white" />
                      <span className="text-[11px] font-bold text-white">Bấm để đổi ảnh</span>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-[#746358]">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FCECE4] text-[#DC531F]">
                      <Upload className="h-5 w-5" />
                    </div>
                    <div className="text-xs font-bold text-[#231914]">Tải ảnh từ thiết bị</div>
                    <div className="text-[10px] leading-snug text-[#8A796E]">
                      Bấm chọn ảnh / chụp ảnh hoặc kéo thả vào đây (tối đa 5MB)
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DFD4C5] bg-white py-2 text-[11px] font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {imageUrl ? 'Đổi ảnh' : 'Chọn ảnh'}
                </button>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    title="Xóa ảnh"
                    className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div>
                <div className="mb-1 text-[10px] font-medium text-[#8A796E]">Hoặc chọn nhanh mẫu:</div>
                <div className="flex flex-wrap gap-1">
                  {SAMPLE_IMAGES.map((img) => (
                    <button
                      key={img.label}
                      type="button"
                      onClick={() => setImageUrl(img.url)}
                      className="rounded-full border border-[#E8DDD0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5E4E45] hover:border-[#DC531F] hover:text-[#DC531F]"
                    >
                      {img.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* CỘT PHẢI (8/12): Các trường nhập liệu chia đúng tỷ lệ độ dài */}
            <div className="space-y-3.5 sm:col-span-8">
              {/* Hàng 1: Tên món */}
              <div>
                <label className="font-semibold text-[#5E4E45]">Tên món ăn / đồ uống *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Bạch Tuộc Nướng Sa Tế, Bia Thủ Công IPA..."
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-base font-semibold text-[#231914] outline-none focus:border-[#DC531F]"
                />
              </div>

              {/* Hàng 2: Danh mục (8/12) + Đơn vị tính ngắn gọn (4/12) */}
              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-8">
                  <label className="font-semibold text-[#5E4E45]">Danh mục *</label>
                  <input
                    required
                    list="foodbeer-categories"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Chọn / gõ danh mục"
                    className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-base text-[#231914] outline-none focus:border-[#DC531F]"
                  />
                  <datalist id="foodbeer-categories">
                    {categorySuggestions.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div className="col-span-4">
                  <label className="font-semibold text-[#5E4E45]">Đơn vị</label>
                  <input
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="Chai, Đĩa..."
                    className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-base text-[#231914] outline-none focus:border-[#DC531F]"
                  />
                </div>
              </div>

              {/* Hàng 3: Nếu là Manager -> Giá bán (5/12) + Phân khu (7/12) cùng 1 hàng cực cân đối! */}
              {!showCogs ? (
                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-5">
                    <label className="font-semibold text-[#5E4E45]">Giá bán *</label>
                    <div className="mt-1">
                      <MoneyInput
                        required
                        value={price}
                        onChange={setPrice}
                        suffix="đ"
                        className="py-2 text-sm text-[#DC531F]"
                      />
                    </div>
                  </div>

                  <div className="col-span-7">
                    <label className="font-semibold text-[#5E4E45]">Phân khu (KDS / In)</label>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStation('KITCHEN')}
                        className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                          station === 'KITCHEN'
                            ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F]'
                            : 'border-[#DFD4C5] bg-white text-[#5E4E45]'
                        }`}
                      >
                        <Flame className="h-3.5 w-3.5" /> Bếp nóng
                      </button>
                      <button
                        type="button"
                        onClick={() => setStation('BAR')}
                        className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                          station === 'BAR'
                            ? 'border-[#231914] bg-[#231914] text-white'
                            : 'border-[#DFD4C5] bg-white text-[#5E4E45]'
                        }`}
                      >
                        <Wine className="h-3.5 w-3.5" /> Quầy Bar
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Nếu là Admin -> Giá bán (6/12) + Giá vốn COGS (6/12) + Hàng Phân khu & Lãi gộp */
                <>
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-6">
                      <label className="font-semibold text-[#5E4E45]">Giá bán *</label>
                      <div className="mt-1">
                        <MoneyInput
                          required
                          value={price}
                          onChange={setPrice}
                          suffix="đ"
                          className="py-2 text-sm text-[#DC531F]"
                        />
                      </div>
                    </div>
                    <div className="col-span-6">
                      <label className="font-semibold text-[#5E4E45]">Giá vốn (COGS)</label>
                      <div className="mt-1">
                        <MoneyInput
                          value={costCogs}
                          onChange={setCostCogs}
                          suffix="đ"
                          className="py-2 text-sm text-[#231914]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 items-center gap-3">
                    <div className="col-span-7 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStation('KITCHEN')}
                        className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                          station === 'KITCHEN'
                            ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F]'
                            : 'border-[#DFD4C5] bg-white text-[#5E4E45]'
                        }`}
                      >
                        <Flame className="h-3.5 w-3.5" /> Bếp nóng
                      </button>
                      <button
                        type="button"
                        onClick={() => setStation('BAR')}
                        className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                          station === 'BAR'
                            ? 'border-[#231914] bg-[#231914] text-white'
                            : 'border-[#DFD4C5] bg-white text-[#5E4E45]'
                        }`}
                      >
                        <Wine className="h-3.5 w-3.5" /> Quầy Bar
                      </button>
                    </div>
                    <div className="col-span-5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-right tabular-nums">
                      <div className="text-[10px] font-semibold text-emerald-800">
                        Lãi: <b>{formatVnd(profit)}</b>
                      </div>
                      <div className="text-[10px] font-extrabold text-emerald-700">
                        Biên {margin}%
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Mô tả ngắn */}
              <div>
                <label className="font-semibold text-[#5E4E45]">Mô tả ngắn</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="VD: Chai 330ml ướp lạnh sâu, phục vụ kèm ly đá..."
                  className="mt-1.5 w-full resize-none rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-sm text-[#231914] outline-none focus:border-[#DC531F]"
                />
              </div>

              {/* 2 Tùy chọn vận hành nằm gọn 1 dòng */}
              <div className="flex flex-wrap items-center gap-5 rounded-xl border border-[#EFE6DA] bg-white px-4 py-3 text-sm">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#231914]">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Mở bán ngay
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#231914]">
                  <input
                    type="checkbox"
                    checked={requireConfirm}
                    onChange={(e) => setRequireConfirm(e.target.checked)}
                    className="h-4 w-4 accent-[#DC531F]"
                  />
                  Lọc ngầm (NV xác nhận 1 chạm)
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer luôn hiển thị rõ ràng, không bị khuất */}
        <div className="pb-safe flex items-center justify-end gap-3 border-t border-[#E8DDD0] bg-white px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-6 py-3 text-sm font-bold text-[#5E4E45] hover:border-[#231914]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#DC531F] px-7 py-3 text-base font-bold text-white shadow-md shadow-[#DC531F]/20 hover:bg-[#B94114] disabled:opacity-60"
          >
            {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Thêm món mới'}
          </button>
        </div>
      </form>
    </div>
  );
}
