import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ImagePlus, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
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
  station?: 'KITCHEN' | 'BAR';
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

const QUICK_UNITS = ['Đĩa', 'Phần', 'Ly', 'Lon', 'Chai', 'Nồi', 'Mẹt', 'Tháp'];

const SAMPLE_IMAGES = [
  { label: 'Nướng', url: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&q=80' },
  { label: 'Hải sản', url: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=600&q=80' },
  { label: 'Lẩu', url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600&q=80' },
  { label: 'Bia', url: 'https://images.unsplash.com/photo-1535958636474-b021ee887b13?w=600&q=80' },
  { label: 'Mồi', url: 'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=600&q=80' },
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

  const [catOpen, setCatOpen] = useState(false);
  const [catTyping, setCatTyping] = useState(false);
  const [catActiveIdx, setCatActiveIdx] = useState(-1);
  const [unitOpen, setUnitOpen] = useState(false);
  const [unitTyping, setUnitTyping] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const catBoxRef = useRef<HTMLDivElement | null>(null);
  const catInputRef = useRef<HTMLInputElement | null>(null);
  const unitBoxRef = useRef<HTMLDivElement | null>(null);
  const unitInputRef = useRef<HTMLInputElement | null>(null);
  const sampleBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (catBoxRef.current && !catBoxRef.current.contains(target)) {
        setCatOpen(false);
        setCatTyping(false);
        setCatActiveIdx(-1);
      }
      if (unitBoxRef.current && !unitBoxRef.current.contains(target)) {
        setUnitOpen(false);
        setUnitTyping(false);
      }
      if (sampleBoxRef.current && !sampleBoxRef.current.contains(target)) {
        setSampleOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (catOpen || unitOpen || sampleOpen) {
          setCatOpen(false);
          setUnitOpen(false);
          setSampleOpen(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [catOpen, unitOpen, sampleOpen, onClose]);

  const handleFileUpload = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tập tin hình ảnh (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ảnh vượt quá 5MB, vui lòng chọn ảnh nhỏ hơn.');
      return;
    }

    setUploadingImg(true);
    setError('');
    try {
      const res = await uploadImageFile(file, token);
      setImageUrl(res.url);
    } catch (err: any) {
      setError(err.message || 'Không tải được ảnh lên máy chủ.');
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const categorySuggestions = useMemo(
    () => Array.from(new Set([...DEFAULT_CATEGORIES, ...existingCategories.filter(Boolean)])),
    [existingCategories],
  );

  const filteredCategories = useMemo(() => {
    const q = category.trim().toLowerCase();
    if (!catTyping || !q) return categorySuggestions;
    return categorySuggestions.filter((c) => c.toLowerCase().includes(q));
  }, [category, catTyping, categorySuggestions]);

  const exactCategoryMatch = categorySuggestions.some(
    (c) => c.toLowerCase() === category.trim().toLowerCase(),
  );

  const selectCategory = (val: string) => {
    setCategory(val);
    setCatOpen(false);
    setCatTyping(false);
    setCatActiveIdx(-1);
  };

  const filteredUnits = useMemo(() => {
    const q = unit.trim().toLowerCase();
    if (!unitTyping || !q) return QUICK_UNITS;
    return QUICK_UNITS.filter((u) => u.toLowerCase().includes(q));
  }, [unit, unitTyping]);

  const activeSampleLabel =
    SAMPLE_IMAGES.find((img) => img.url === imageUrl)?.label || '';

  const priceNum = Math.max(0, price || 0);
  const cogsNum = Math.max(0, costCogs || 0);
  const profit = priceNum - cogsNum;
  const margin = priceNum > 0 ? Math.round((profit / priceNum) * 100) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !category.trim()) {
      setError('Vui lòng nhập tên món và danh mục.');
      return;
    }
    if (priceNum <= 0) {
      setError('Vui lòng nhập giá bán lớn hơn 0đ.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        category: category.trim(),
        unit: unit.trim() || 'Phần',
        station: 'KITCHEN',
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
        onSaved(`Đã cập nhật món "${name.trim()}"!`);
      } else {
        await apiFetch('/menu', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
        onSaved(`Đã thêm món "${name.trim()}" vào thực đơn!`);
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không lưu được món ăn.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalNode = (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[#18120E]/55 backdrop-blur-md sm:items-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-panel-in flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#EAE2D7] bg-white text-[#1C1613] shadow-2xl sm:rounded-xl"
      >
        {/* Header tối giản sắc nét */}
        <div className="flex items-center justify-between border-b border-[#EFE8DF] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-[#1C1613]">
              {isEdit ? 'Chỉnh sửa món' : 'Thêm món mới'}
            </h2>
            <p className="mt-0.5 text-xs text-[#8A796E]">
              {showCogs
                ? 'Thiết lập đầy đủ thông tin, giá bán và giá vốn (COGS).'
                : 'Cập nhật nhanh tên món, ảnh, danh mục và trạng thái phục vụ.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#5C4F46] transition hover:bg-[#EFE7DC] hover:text-[#1C1613]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body 2 cột thoáng sạch */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-sm">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="grid gap-6 sm:grid-cols-12">
            {/* CỘT TRÁI (4/12): Khung ảnh kéo thả / tải từ máy */}
            <div className="space-y-2.5 sm:col-span-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />

              <label className="block text-xs font-medium text-[#6B5B51]">Hình ảnh món ăn</label>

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
                className={`group relative aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-xl border border-dashed transition sm:aspect-square ${
                  dragOver
                    ? 'border-[#DC531F] bg-[#FCECE4]/50'
                    : 'border-[#D9CEBF] bg-[#FAF7F2] hover:border-[#1C1613]'
                }`}
              >
                {uploadingImg ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-[#DC531F]">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span className="text-xs font-semibold">Đang tải ảnh lên...</span>
                  </div>
                ) : imageUrl ? (
                  <>
                    <img src={imageUrl} alt="Preview" className="h-full w-full object-cover" />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 opacity-0 transition group-hover:opacity-100">
                      <Upload className="h-5 w-5 text-white" />
                      <span className="text-xs font-semibold text-white">Bấm để đổi ảnh</span>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-[#5C4F46] shadow-sm ring-1 ring-black/[0.04]">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                    <div className="text-xs font-semibold text-[#1C1613]">Tải ảnh từ máy</div>
                    <div className="text-[11px] leading-snug text-[#8A796E]">
                      Chọn ảnh hoặc kéo thả (≤ 5MB)
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2D8CA] bg-white text-xs font-semibold text-[#1C1613] transition hover:border-[#1C1613] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {imageUrl ? 'Đổi ảnh' : 'Chọn ảnh'}
                </button>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    title="Xóa ảnh"
                    className="inline-flex h-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-rose-600 transition hover:bg-rose-600 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Dropdown chọn ảnh mẫu nhanh gọn gàng */}
              <div ref={sampleBoxRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setCatOpen(false);
                    setUnitOpen(false);
                    setSampleOpen((v) => !v);
                  }}
                  className={`flex h-9 w-full items-center justify-between rounded-lg border px-3 text-xs font-medium transition ${
                    sampleOpen
                      ? 'border-[#1C1613] bg-white text-[#1C1613] ring-2 ring-[#1C1613]/10'
                      : 'border-[#E2D8CA] bg-[#FAF7F2] text-[#5C4F46] hover:border-[#C7B9A8] hover:bg-white'
                  }`}
                >
                  <span className="truncate">
                    {activeSampleLabel ? `Ảnh mẫu: ${activeSampleLabel}` : 'Chọn ảnh mẫu nhanh...'}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-[#7A6A5F] transition-transform duration-200 ${
                      sampleOpen ? 'rotate-180 text-[#1C1613]' : ''
                    }`}
                  />
                </button>

                <div
                  className={`absolute left-0 right-0 top-full z-30 mt-1 origin-top overflow-hidden rounded-xl border border-[#E5DBD0] bg-white shadow-lg shadow-[#18120E]/10 transition-all duration-150 ease-out ${
                    sampleOpen
                      ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                      : 'pointer-events-none -translate-y-1 scale-[0.98] opacity-0'
                  }`}
                >
                  <div className="p-1">
                    {SAMPLE_IMAGES.map((img) => {
                      const selected = imageUrl === img.url;
                      return (
                        <button
                          key={img.label}
                          type="button"
                          onClick={() => {
                            setImageUrl(img.url);
                            setSampleOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            selected
                              ? 'bg-[#FCECE4] font-semibold text-[#DC531F]'
                              : 'font-medium text-[#3A2E28] hover:bg-[#FAF7F2]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <img
                              src={img.url}
                              alt={img.label}
                              className="h-6 w-6 rounded object-cover"
                            />
                            <span>{img.label}</span>
                          </span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#DC531F]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* CỘT PHẢI (8/12): Thông tin món có phân cấp gọn gàng */}
            <div className="space-y-4 sm:col-span-8">
              {/* Tên món */}
              <div>
                <label className="text-xs font-medium text-[#6B5B51]">
                  Tên món ăn / đồ uống *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Bạch Tuộc Nướng Sa Tế, Bia Thủ Công IPA..."
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 text-sm font-medium text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                />
              </div>

              {/* Danh mục (Custom Combobox mượt) + Đơn vị */}
              <div className="grid grid-cols-12 gap-3">
                <div ref={catBoxRef} className="relative col-span-7 sm:col-span-8">
                  <label className="text-xs font-medium text-[#6B5B51]">Danh mục *</label>
                  <div className="relative mt-1.5">
                    <input
                      ref={catInputRef}
                      required
                      value={category}
                      onFocus={() => {
                        setUnitOpen(false);
                        setSampleOpen(false);
                        setCatOpen(true);
                        setCatActiveIdx(-1);
                      }}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        setCatTyping(true);
                        setCatOpen(true);
                        setCatActiveIdx(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && catOpen) {
                          e.preventDefault();
                          e.stopPropagation();
                          setCatOpen(false);
                          setCatTyping(false);
                          return;
                        }
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (!catOpen) {
                            setCatOpen(true);
                            setCatActiveIdx(0);
                          } else {
                            setCatActiveIdx((prev) =>
                              filteredCategories.length === 0
                                ? -1
                                : (prev + 1) % filteredCategories.length,
                            );
                          }
                        } else if (e.key === 'ArrowUp' && catOpen) {
                          e.preventDefault();
                          setCatActiveIdx((prev) =>
                            filteredCategories.length === 0
                              ? -1
                              : (prev - 1 + filteredCategories.length) %
                                filteredCategories.length,
                          );
                        } else if (e.key === 'Enter' && catOpen && catActiveIdx >= 0) {
                          const picked = filteredCategories[catActiveIdx];
                          if (picked) {
                            e.preventDefault();
                            selectCategory(picked);
                          }
                        }
                      }}
                      placeholder="Chọn hoặc gõ danh mục..."
                      autoComplete="off"
                      className={`h-10 w-full rounded-lg border pl-3.5 pr-9 text-sm text-[#1C1613] outline-none transition-all duration-150 ${
                        catOpen
                          ? 'border-[#1C1613] bg-white ring-2 ring-[#1C1613]/10'
                          : 'border-[#E2D8CA] bg-[#FAF7F2] hover:border-[#C7B9A8] focus:border-[#1C1613] focus:bg-white'
                      }`}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Mở danh sách danh mục"
                      onClick={() => {
                        setUnitOpen(false);
                        setSampleOpen(false);
                        setCatTyping(false);
                        setCatOpen((v) => !v);
                        catInputRef.current?.focus();
                      }}
                      className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#7A6A5F] transition hover:bg-[#EFE7DC] hover:text-[#1C1613]"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          catOpen ? 'rotate-180 text-[#1C1613]' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {/* Dropdown mượt mà */}
                  <div
                    className={`absolute left-0 right-0 top-full z-30 mt-1 origin-top overflow-hidden rounded-xl border border-[#E5DBD0] bg-white shadow-lg shadow-[#18120E]/10 transition-all duration-150 ease-out ${
                      catOpen
                        ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                        : 'pointer-events-none -translate-y-1 scale-[0.98] opacity-0'
                    }`}
                  >
                    <div className="max-h-52 overflow-y-auto p-1">
                      {filteredCategories.map((c, idx) => {
                        const selected = c.toLowerCase() === category.trim().toLowerCase();
                        const highlighted = idx === catActiveIdx;
                        return (
                          <button
                            key={c}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectCategory(c);
                            }}
                            onMouseEnter={() => setCatActiveIdx(idx)}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                              selected
                                ? 'bg-[#FCECE4] font-semibold text-[#DC531F]'
                                : highlighted
                                ? 'bg-[#FAF7F2] font-medium text-[#1C1613]'
                                : 'font-medium text-[#3A2E28] hover:bg-[#FAF7F2]'
                            }`}
                          >
                            <span className="truncate">{c}</span>
                            {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#DC531F]" />}
                          </button>
                        );
                      })}

                      {category.trim() && !exactCategoryMatch && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectCategory(category.trim());
                          }}
                          className="mt-1 flex w-full items-center gap-1.5 rounded-lg border border-dashed border-[#DC531F]/40 bg-[#FFF8F3] px-3 py-2 text-left text-xs font-semibold text-[#DC531F] transition hover:bg-[#FCECE4]"
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            Tạo danh mục mới &ldquo;{category.trim()}&rdquo;
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div ref={unitBoxRef} className="relative col-span-5 sm:col-span-4">
                  <label className="text-xs font-medium text-[#6B5B51]">Đơn vị</label>
                  <div className="relative mt-1.5">
                    <input
                      ref={unitInputRef}
                      value={unit}
                      onFocus={() => {
                        setCatOpen(false);
                        setSampleOpen(false);
                        setUnitOpen(true);
                      }}
                      onChange={(e) => {
                        setUnit(e.target.value);
                        setUnitTyping(true);
                        setUnitOpen(true);
                      }}
                      placeholder="Đĩa, Ly..."
                      autoComplete="off"
                      className={`h-10 w-full rounded-lg border pl-3 pr-8 text-sm text-[#1C1613] outline-none transition-all duration-150 ${
                        unitOpen
                          ? 'border-[#1C1613] bg-white ring-2 ring-[#1C1613]/10'
                          : 'border-[#E2D8CA] bg-[#FAF7F2] hover:border-[#C7B9A8] focus:border-[#1C1613] focus:bg-white'
                      }`}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Mở danh sách đơn vị"
                      onClick={() => {
                        setCatOpen(false);
                        setSampleOpen(false);
                        setUnitTyping(false);
                        setUnitOpen((v) => !v);
                        unitInputRef.current?.focus();
                      }}
                      className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#7A6A5F] transition hover:bg-[#EFE7DC] hover:text-[#1C1613]"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          unitOpen ? 'rotate-180 text-[#1C1613]' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {/* Dropdown đơn vị mượt */}
                  <div
                    className={`absolute left-0 right-0 top-full z-30 mt-1 origin-top overflow-hidden rounded-xl border border-[#E5DBD0] bg-white shadow-lg shadow-[#18120E]/10 transition-all duration-150 ease-out ${
                      unitOpen
                        ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                        : 'pointer-events-none -translate-y-1 scale-[0.98] opacity-0'
                    }`}
                  >
                    <div className="max-h-48 overflow-y-auto p-1">
                      {filteredUnits.map((u) => {
                        const selected = u.toLowerCase() === unit.trim().toLowerCase();
                        return (
                          <button
                            key={u}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setUnit(u);
                              setUnitOpen(false);
                              setUnitTyping(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                              selected
                                ? 'bg-[#FCECE4] font-semibold text-[#DC531F]'
                                : 'font-medium text-[#3A2E28] hover:bg-[#FAF7F2]'
                            }`}
                          >
                            <span>{u}</span>
                            {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#DC531F]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Giá bán (+ Giá vốn COGS & Biên lãi % nếu là Admin) */}
              {!showCogs ? (
                <div>
                  <label className="text-xs font-medium text-[#6B5B51]">Giá bán *</label>
                  <div className="mt-1.5">
                    <MoneyInput
                      required
                      value={price}
                      onChange={setPrice}
                      suffix="đ"
                      className="h-10 rounded-lg border-[#E2D8CA] bg-[#FAF7F2] text-sm text-[#C84314] focus:border-[#1C1613] focus:bg-white"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-12 items-end gap-3">
                  <div className="col-span-6 sm:col-span-4">
                    <label className="text-xs font-medium text-[#6B5B51]">Giá bán *</label>
                    <div className="mt-1.5">
                      <MoneyInput
                        required
                        value={price}
                        onChange={setPrice}
                        suffix="đ"
                        className="h-10 rounded-lg border-[#E2D8CA] bg-[#FAF7F2] text-sm text-[#C84314] focus:border-[#1C1613] focus:bg-white"
                      />
                    </div>
                  </div>
                  <div className="col-span-6 sm:col-span-4">
                    <label className="text-xs font-medium text-[#6B5B51]">Giá vốn (COGS)</label>
                    <div className="mt-1.5">
                      <MoneyInput
                        value={costCogs}
                        onChange={setCostCogs}
                        suffix="đ"
                        className="h-10 rounded-lg border-[#E2D8CA] bg-[#FAF7F2] text-sm text-[#1C1613] focus:border-[#1C1613] focus:bg-white"
                      />
                    </div>
                  </div>
                  <div className="col-span-12 flex h-10 items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 text-xs tabular-nums sm:col-span-4 sm:flex-col sm:items-end sm:justify-center">
                    <span className="font-semibold text-emerald-800">
                      Lãi {formatVnd(profit)}
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">Biên {margin}%</span>
                  </div>
                </div>
              )}

              {/* Mô tả ngắn */}
              <div>
                <label className="text-xs font-medium text-[#6B5B51]">
                  Mô tả ngắn <span className="text-[#9A897D]">(tùy chọn)</span>
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="VD: Chai 330ml ướp lạnh sâu, phục vụ kèm ly đá..."
                  className="mt-1.5 w-full resize-none rounded-lg border border-[#E2D8CA] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1C1613] outline-none transition focus:border-[#1C1613] focus:bg-white"
                />
              </div>

              {/* 2 Công tắc iOS hiện đại thay checkbox thô */}
              <div className="divide-y divide-[#F0E8DF] overflow-hidden rounded-xl border border-[#EAE2D7] bg-[#FAF7F2]/60">
                <button
                  type="button"
                  onClick={() => setIsAvailable((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-white/60"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#1C1613]">Mở bán ngay</div>
                    <div className="text-[11px] text-[#8A796E]">
                      Hiển thị ngay trên thực đơn Web, App và QR tại bàn.
                    </div>
                  </div>
                  <span
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
                      isAvailable ? 'bg-emerald-500' : 'bg-[#D6CCC0]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        isAvailable ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setRequireConfirm((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-white/60"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#1C1613]">
                      Bật Lọc ngầm (Xác nhận 1 chạm)
                    </div>
                    <div className="text-[11px] text-[#8A796E]">
                      Khuyên dùng cho món giá cao — nhân viên duyệt trước khi chuyển bếp.
                    </div>
                  </div>
                  <span
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
                      requireConfirm ? 'bg-[#DC531F]' : 'bg-[#D6CCC0]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        requireConfirm ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer gọn sắc */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#EFE8DF] bg-[#FDFBF8] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[#E2D8CA] bg-white px-4 text-xs font-semibold text-[#5C4F46] transition hover:border-[#1C1613] hover:text-[#1C1613]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting || uploadingImg}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1C1613] px-5 text-xs font-semibold text-white transition hover:bg-[#DC531F] disabled:opacity-60"
          >
            {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Thêm vào thực đơn'}
          </button>
        </div>
      </form>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
}
