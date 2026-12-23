import { useRef, useState } from 'react';
import {
  ChevronDown,
  ImagePlus,
  Images,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { API_URL, apiFetch, uploadImageFile } from '@/lib/api';

export interface ZoneSpaceItem {
  id: string;
  name: string;
  tag: string;
  capacityText: string;
  shortDesc?: string;
  description?: string;
  imageUrl?: string;
  sortOrder: number;
  isActive: boolean;
}

interface StripProps {
  token: string;
  zones: ZoneSpaceItem[];
  tableCounts: Record<string, number>;
  selectedZoneFilter?: string | null;
  onSelectZoneFilter?: (zoneName: string | null) => void;
  onChanged: (msg: string) => void;
  compact?: boolean;
  rightAction?: React.ReactNode;
}

const CAPACITY_PRESETS = [
  '2 – 4 chỗ',
  '4 – 6 chỗ',
  '6 – 8 chỗ',
  '8 – 12 chỗ',
  '12 – 20 chỗ',
];

function resolveImg(url?: string) {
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

/**
 * Dải quản lý Khu vực tối giản hiển thị trực tiếp trên giao diện Sơ đồ Bàn (Web):
 * - Xem ngay từng Khu vực kèm ảnh + số bàn
 * - Tạo khu vực mới → tải ảnh từ máy trực tiếp (chỉ 3 trường gọn gàng)
 * - Sửa / đổi ảnh / xóa khu vực ngay tại chỗ
 */
export default function ZoneSpaceStrip({
  token,
  zones,
  tableCounts,
  selectedZoneFilter,
  onSelectZoneFilter,
  onChanged,
  compact = false,
  rightAction,
}: StripProps) {
  const [galleryOpen, setGalleryOpen] = useState(!compact);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ZoneSpaceItem | null>(null);

  // Chỉ 3 trường cốt lõi tối giản
  const [name, setName] = useState('');
  const [capacityText, setCapacityText] = useState('4 – 8 chỗ');
  const [shortDesc, setShortDesc] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCapacityText('4 – 8 chỗ');
    setShortDesc('');
    setImageUrl('');
    setErr(null);
    setModalOpen(true);
  };

  const openEdit = (z: ZoneSpaceItem) => {
    setEditing(z);
    setName(z.name);
    setCapacityText((z.capacityText || '4 – 8 chỗ').replace(/khách/gi, 'chỗ'));
    setShortDesc(z.shortDesc || z.description || '');
    setImageUrl(z.imageUrl || '');
    setErr(null);
    setModalOpen(true);
  };

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      const up = await uploadImageFile(file, token);
      setImageUrl(up.path || up.url);
    } catch (e: any) {
      setErr(e.message || 'Tải ảnh thất bại.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('Vui lòng nhập tên khu vực.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const payload = {
        name: name.trim(),
        capacityText: capacityText.trim() || '4 – 8 khách',
        shortDesc: shortDesc.trim(),
        description: shortDesc.trim(),
        imageUrl: imageUrl.trim(),
        isActive: true,
      };
      if (editing) {
        await apiFetch(`/zones/${editing.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
        if (selectedZoneFilter === editing.name && payload.name !== editing.name) {
          onSelectZoneFilter?.(payload.name);
        }
        onChanged(`Đã cập nhật khu vực "${payload.name}"!`);
      } else {
        await apiFetch('/zones', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
        onChanged(`Đã tạo khu vực "${payload.name}"!`);
      }
      setModalOpen(false);
    } catch (e: any) {
      setErr(e.message || 'Không lưu được khu vực.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (z: ZoneSpaceItem) => {
    const count = tableCounts[z.name] || 0;
    const msg =
      count > 0
        ? `Khu vực "${z.name}" hiện có ${count} bàn. Bạn vẫn muốn xóa khu vực này khỏi danh sách không gian?`
        : `Xóa khu vực "${z.name}"?`;
    if (!window.confirm(msg)) return;
    try {
      await apiFetch(`/zones/${z.id}`, { method: 'DELETE', token });
      if (selectedZoneFilter === z.name) onSelectZoneFilter?.(null);
      onChanged(`Đã xóa khu vực "${z.name}".`);
    } catch (e: any) {
      onChanged(`Lỗi xóa khu vực: ${e.message}`);
    }
  };

  const totalTables = Object.values(tableCounts).reduce((s, n) => s + n, 0);

  return (
    <>
      {compact ? (
        <div className="space-y-3">
          {/* Thanh điều hướng Khu vực dạng Tab phẳng hiện đại + nút hành động rõ ràng bên phải */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE7DC] px-4 pt-2 sm:px-5">
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => onSelectZoneFilter?.(null)}
                className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-3 text-xs font-bold outline-none transition ${
                  !selectedZoneFilter
                    ? 'text-[#231914]'
                    : 'text-[#746358] hover:text-[#231914]'
                }`}
              >
                <span>Tất cả khu</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold tabular-nums ${
                    !selectedZoneFilter
                      ? 'bg-[#231914] text-white'
                      : 'bg-[#F3ECE1] text-[#6B5A4E]'
                  }`}
                >
                  {totalTables}
                </span>
                {!selectedZoneFilter && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-[#DC531F]" />
                )}
              </button>

              {zones.map((z) => {
                const active = selectedZoneFilter === z.name;
                const count = tableCounts[z.name] || 0;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => onSelectZoneFilter?.(active ? null : z.name)}
                    className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-3 text-xs font-bold outline-none transition ${
                      active
                        ? 'text-[#DC531F]'
                        : 'text-[#746358] hover:text-[#231914]'
                    }`}
                  >
                    <span>{z.name}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold tabular-nums ${
                        active
                          ? 'bg-[#FCECE4] text-[#DC531F]'
                          : 'bg-[#F3ECE1] text-[#6B5A4E]'
                      }`}
                    >
                      {count}
                    </span>
                    {active && (
                      <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-[#DC531F]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-2 pb-2">
              <button
                type="button"
                onClick={() => setGalleryOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold outline-none transition ${
                  galleryOpen
                    ? 'border-[#231914] bg-[#231914] text-white'
                    : 'border-[#E5DACB] bg-[#FAF7F2] text-[#231914] hover:border-[#231914]/40 hover:bg-white'
                }`}
              >
                <Images className="h-3.5 w-3.5" />
                <span>Khu vực &amp; Ảnh</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${galleryOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {rightAction}
            </div>
          </div>

          {/* Khay quản lý Ảnh & Khu vực chỉ bung ra khi Manager bấm vào */}
          {galleryOpen && (
            <div className="border-b border-[#EFE7DC] bg-[#FCF9F4] px-4 py-4 sm:px-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-[#231914]">
                  Quản lý Không gian &amp; Ảnh khu vực ({zones.length})
                </div>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#231914] px-3 py-1.5 text-xs font-bold text-white hover:bg-black"
                >
                  <Plus className="h-3.5 w-3.5" /> Tạo khu vực
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {zones.map((z) => {
                  const img = resolveImg(z.imageUrl);
                  const count = tableCounts[z.name] || 0;
                  return (
                    <div
                      key={z.id}
                      className="group overflow-hidden rounded-xl border border-[#EAE0D3] bg-white"
                    >
                      <div className="relative h-24 w-full overflow-hidden bg-[#F2EAE0]">
                        {img ? (
                          <img
                            src={img}
                            alt={z.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#9A897D]">
                            <ImagePlus className="h-4 w-4" />
                            Chưa có ảnh
                          </div>
                        )}
                        <div className="absolute right-1.5 top-1.5 flex gap-1">
                          <button
                            type="button"
                            title={`Đổi ảnh / Sửa ${z.name}`}
                            onClick={() => openEdit(z)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/95 text-[#231914] shadow hover:bg-[#DC531F] hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title={`Xóa ${z.name}`}
                            onClick={() => handleDelete(z)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/95 text-rose-600 shadow hover:bg-rose-600 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="px-3 py-2">
                        <div className="truncate text-xs font-extrabold text-[#231914]">{z.name}</div>
                        <div className="truncate text-[11px] text-[#746358]">
                          {count} bàn • {(z.capacityText || '').replace(/khách/gi, 'chỗ')}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-lg font-extrabold text-[#231914]">
                Danh sách Khu vực &amp; Hình ảnh ({zones.length})
              </h3>
              {selectedZoneFilter && (
                <button
                  type="button"
                  onClick={() => onSelectZoneFilter?.(null)}
                  className="rounded-full bg-[#FCECE4] px-2.5 py-0.5 text-xs font-bold text-[#DC531F]"
                >
                  Đang lọc: {selectedZoneFilter} ×
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC531F] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm shadow-[#DC531F]/20 transition hover:bg-[#B94114]"
            >
              <Plus className="h-4 w-4" /> Tạo khu vực mới
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {zones.map((z) => {
              const img = resolveImg(z.imageUrl);
              const active = selectedZoneFilter === z.name;
              const count = tableCounts[z.name] || 0;
              const capLabel = (z.capacityText || '').replace(/khách/gi, 'chỗ');
              const desc = z.shortDesc || z.description || '';

              return (
                <div
                  key={z.id}
                  className={`group overflow-hidden rounded-2xl border bg-white shadow-sm transition ${
                    active
                      ? 'border-[#DC531F] ring-2 ring-[#DC531F]/20'
                      : 'border-[#E6DDD0] hover:border-[#CBBAA6] hover:shadow-md'
                  }`}
                >
                  <div className="relative h-44 w-full overflow-hidden bg-[#F2EAE0]">
                    {img ? (
                      <img
                        src={img}
                        alt={z.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[#9A897D]">
                        <ImagePlus className="h-6 w-6" />
                        Chưa có ảnh không gian
                      </div>
                    )}

                    <div className="absolute right-2.5 top-2.5 flex gap-1.5">
                      <button
                        type="button"
                        title={`Đổi ảnh / Sửa ${z.name}`}
                        onClick={() => openEdit(z)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-[#231914] shadow-sm transition hover:bg-[#DC531F] hover:text-white"
                      >
                        <Pencil className="h-3 w-3" /> Sửa
                      </button>
                      <button
                        type="button"
                        title={`Xóa ${z.name}`}
                        onClick={() => handleDelete(z)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/95 text-rose-600 shadow-sm transition hover:bg-rose-600 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-display text-base font-extrabold text-[#231914]">
                          {z.name}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-[#DC531F]">
                          {count} bàn{capLabel ? ` • ${capLabel}` : ''}
                        </div>
                      </div>
                      {onSelectZoneFilter && (
                        <button
                          type="button"
                          onClick={() => onSelectZoneFilter(z.name)}
                          className="shrink-0 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                        >
                          Xem bàn →
                        </button>
                      )}
                    </div>
                    {desc && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[#746358]">{desc}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal rộng rãi Tạo / Sửa thông tin & Upload ảnh khu vực */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
          >
            <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-4">
              <h3 className="font-display text-xl font-bold text-[#231914]">
                {editing ? `Sửa khu vực "${editing.name}"` : 'Tạo khu vực mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] hover:bg-[#EFE6DA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[82vh] space-y-5 overflow-y-auto p-6">
              {err && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {err}
                </div>
              )}

              {/* 1. Upload / Đổi ảnh khu vực (Click hoặc Kéo thả) */}
              <div>
                <label className="text-xs font-bold text-[#231914]">Ảnh không gian khu vực</label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <div
                  onClick={() => !uploading && fileRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFile(file);
                  }}
                  className={`relative mt-1.5 flex h-52 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 transition ${
                    dragging
                      ? 'border-[#DC531F] bg-[#FCECE4]/60'
                      : imageUrl
                      ? 'border-[#E8DDD0] bg-white'
                      : 'border-dashed border-[#DFD4C5] bg-white hover:border-[#DC531F]'
                  }`}
                >
                  {imageUrl ? (
                    <>
                      <img
                        src={resolveImg(imageUrl)}
                        alt={name || 'Ảnh khu vực'}
                        className="h-full w-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15" />
                      {!uploading && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setImageUrl('');
                            }}
                            className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm transition hover:bg-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Xóa ảnh
                          </button>
                          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#231914] shadow-md">
                            <Upload className="h-3.5 w-3.5 text-[#DC531F]" /> Đổi ảnh từ máy
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="px-4 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FCECE4] text-[#DC531F]">
                        <ImagePlus className="h-6 w-6" />
                      </div>
                      <p className="mt-2.5 text-sm font-extrabold text-[#231914]">
                        Bấm để chọn ảnh hoặc kéo thả vào đây
                      </p>
                      <p className="mt-0.5 text-xs text-[#746358]">
                        Hỗ trợ JPG, PNG, WebP • Tối đa 5MB
                      </p>
                    </div>
                  )}

                  {uploading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 text-xs font-bold text-white backdrop-blur-[1px]">
                      <Loader2 className="h-6 w-6 animate-spin" />
                      Đang tải ảnh lên...
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Tên khu vực */}
              <div>
                <label className="text-xs font-bold text-[#5E4E45]">Tên khu vực *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Sân vườn, Phòng lạnh, Phòng VIP..."
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-base font-bold outline-none focus:border-[#DC531F]"
                />
              </div>

              {/* 3. Sức chứa tiêu chuẩn — đồng bộ đơn vị "chỗ" với form Bàn */}
              <div>
                <label className="text-xs font-bold text-[#5E4E45]">
                  Sức chứa tiêu chuẩn mỗi bàn (chỗ)
                </label>
                <input
                  value={capacityText}
                  onChange={(e) => setCapacityText(e.target.value)}
                  placeholder="VD: 4 – 8 chỗ"
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-sm font-semibold outline-none focus:border-[#DC531F]"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CAPACITY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCapacityText(preset)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold outline-none transition ${
                        capacityText.trim() === preset
                          ? 'bg-[#231914] text-white'
                          : 'border border-[#E5DACB] bg-white text-[#5E4E45] hover:border-[#DC531F]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Mô tả không gian (rộng rãi 2 dòng) */}
              <div>
                <label className="text-xs font-bold text-[#5E4E45]">Mô tả không gian</label>
                <textarea
                  rows={2}
                  value={shortDesc}
                  onChange={(e) => setShortDesc(e.target.value)}
                  placeholder="VD: Không gian mở thoáng mát, gần quầy bar, phù hợp nhóm bạn & tiệc bia..."
                  className="mt-1.5 w-full resize-none rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#DC531F]"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#DFD4C5] bg-white px-5 py-3 text-sm font-bold text-[#5E4E45] hover:bg-[#FAF7F2]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="flex-1 rounded-xl bg-[#DC531F] py-3 text-sm font-extrabold text-white shadow-md shadow-[#DC531F]/20 hover:bg-[#B94114] disabled:opacity-60"
                >
                  {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo khu vực'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
