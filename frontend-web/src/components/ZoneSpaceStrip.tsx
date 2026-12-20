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

function resolveImg(url?: string) {
  if (!url) return '';
  return url.startsWith('http') ? url : `${API_URL}${url}`;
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
  const [capacityText, setCapacityText] = useState('4 – 8 khách');
  const [shortDesc, setShortDesc] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCapacityText('4 – 8 khách');
    setShortDesc('');
    setImageUrl('');
    setErr(null);
    setModalOpen(true);
  };

  const openEdit = (z: ZoneSpaceItem) => {
    setEditing(z);
    setName(z.name);
    setCapacityText(z.capacityText || '4 – 8 khách');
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
      setImageUrl(up.url || up.path);
    } catch (e: any) {
      setErr(e.message || 'Tải ảnh thất bại.');
    } finally {
      setUploading(false);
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
          {/* Thanh lọc Khu vực gọn 1 hàng + nút mở trình quản lý ảnh/khu vực */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectZoneFilter?.(null)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  !selectedZoneFilter
                    ? 'bg-[#231914] text-white shadow-sm'
                    : 'border border-[#E5DACB] bg-white text-[#4A3B33] hover:border-[#231914]/40'
                }`}
              >
                <span>Tất cả</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    !selectedZoneFilter
                      ? 'bg-white/20 text-white'
                      : 'bg-[#F3ECE1] text-[#5E4E45]'
                  }`}
                >
                  {totalTables}
                </span>
              </button>

              {zones.map((z) => {
                const img = resolveImg(z.imageUrl);
                const active = selectedZoneFilter === z.name;
                const count = tableCounts[z.name] || 0;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => onSelectZoneFilter?.(active ? null : z.name)}
                    className={`inline-flex items-center gap-2 rounded-full py-1 pl-1.5 pr-3 text-xs font-bold transition ${
                      active
                        ? 'bg-[#DC531F] text-white shadow-sm shadow-[#DC531F]/25'
                        : 'border border-[#E5DACB] bg-white text-[#231914] hover:border-[#DC531F]/50'
                    }`}
                  >
                    <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full bg-[#EFE6DA]">
                      {img ? (
                        <img src={img} alt={z.name} className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[10px] text-[#8A796E]">
                          •
                        </span>
                      )}
                    </span>
                    <span>{z.name}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-[#F3ECE1] text-[#5E4E45]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGalleryOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition ${
                  galleryOpen
                    ? 'border-[#231914] bg-[#231914] text-white'
                    : 'border-[#DFD4C5] bg-white text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]'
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
            <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-[#231914]">
                  Quản lý Khu vực &amp; Ảnh không gian ({zones.length})
                </div>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#DC531F] ring-1 ring-[#DC531F]/25 hover:bg-[#FCECE4]"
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
                      className="group overflow-hidden rounded-2xl border border-[#EAE0D3] bg-[#FAF7F2]/60"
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
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-[#231914] shadow hover:bg-[#DC531F] hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title={`Xóa ${z.name}`}
                            onClick={() => handleDelete(z)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-rose-600 shadow hover:bg-rose-600 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="px-3 py-2">
                        <div className="truncate text-xs font-extrabold text-[#231914]">{z.name}</div>
                        <div className="truncate text-[11px] text-[#746358]">
                          {count} bàn • {z.capacityText}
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
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold text-[#231914]">
                Khu vực &amp; Hình ảnh ({zones.length})
              </h3>
              {selectedZoneFilter && (
                <button
                  type="button"
                  onClick={() => onSelectZoneFilter?.(null)}
                  className="rounded-full bg-[#FAF7F2] px-2.5 py-0.5 text-[11px] font-bold text-[#DC531F] hover:bg-[#FCECE4]"
                >
                  Đang lọc: {selectedZoneFilter} ×
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-1.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm khu vực
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {zones.map((z) => {
              const img = resolveImg(z.imageUrl);
              const active = selectedZoneFilter === z.name;
              const count = tableCounts[z.name] || 0;

              return (
                <div
                  key={z.id}
                  onClick={() =>
                    onSelectZoneFilter?.(active ? null : z.name)
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      onSelectZoneFilter?.(active ? null : z.name);
                    }
                  }}
                  className={`group cursor-pointer overflow-hidden rounded-2xl border transition ${
                    active
                      ? 'border-[#DC531F] bg-[#FFF9F4] ring-2 ring-[#DC531F]/15'
                      : 'border-[#EAE0D3] bg-[#FAF7F2]/60 hover:border-[#D4C3B0] hover:bg-white'
                  }`}
                >
                  <div className="relative h-24 w-full overflow-hidden bg-[#F2EAE0]">
                    {img ? (
                      <img
                        src={img}
                        alt={z.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#9A897D]">
                        <ImagePlus className="h-5 w-5" />
                        Chưa có ảnh
                      </div>
                    )}

                    <div className="absolute right-2 top-2 flex gap-1">
                      <button
                        type="button"
                        title={`Đổi ảnh / Sửa ${z.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(z);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-[#231914] shadow-sm transition hover:bg-[#DC531F] hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title={`Xóa ${z.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(z);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-rose-600 shadow-sm transition hover:bg-rose-600 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-[#231914]">{z.name}</div>
                      <div className="truncate text-[11px] text-[#746358]">
                        {count} bàn • {z.capacityText}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal tối giản Tạo / Sửa khu vực & Gắn ảnh */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#231914]">
                {editing ? `Sửa khu vực "${editing.name}"` : 'Tạo khu vực mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#231914]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {err && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {err}
              </div>
            )}

            {/* 1. Tên khu vực */}
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Tên khu vực *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Sân vườn, Phòng lạnh, Tầng thượng..."
                className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-[#DC531F] focus:bg-white"
              />
            </div>

            {/* 2. Tải ảnh từ thiết bị */}
            <div>
              <label className="text-xs font-semibold text-[#5E4E45]">Ảnh không gian</label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <div
                onClick={() => fileRef.current?.click()}
                className="mt-1 flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-[#DFD4C5] bg-[#FAF7F2] p-3 transition hover:border-[#DC531F]"
              >
                {uploading ? (
                  <div className="flex items-center gap-2 py-8 text-xs font-bold text-[#DC531F]">
                    <Loader2 className="h-4 w-4 animate-spin" /> Đang tải ảnh...
                  </div>
                ) : imageUrl ? (
                  <div className="relative w-full">
                    <img
                      src={resolveImg(imageUrl)}
                      alt={name || 'Ảnh khu vực'}
                      className="h-40 w-full rounded-xl object-cover"
                    />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1 text-[11px] font-bold text-white">
                      <Upload className="h-3 w-3" /> Đổi ảnh
                    </span>
                  </div>
                ) : (
                  <div className="py-7 text-center">
                    <ImagePlus className="mx-auto h-7 w-7 text-[#DC531F]" />
                    <p className="mt-1.5 text-xs font-bold text-[#231914]">
                      Bấm để chọn ảnh từ thiết bị
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* 3. Sức chứa + Ghi chú gọn */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#5E4E45]">Sức chứa</label>
                <input
                  value={capacityText}
                  onChange={(e) => setCapacityText(e.target.value)}
                  placeholder="4 – 8 khách"
                  className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#5E4E45]">Mô tả ngắn</label>
                <input
                  value={shortDesc}
                  onChange={(e) => setShortDesc(e.target.value)}
                  placeholder="Thoáng mát, riêng tư..."
                  className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-sm outline-none focus:border-[#DC531F] focus:bg-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-xs font-bold text-[#231914]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="rounded-xl bg-[#DC531F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#B94114] disabled:opacity-60"
              >
                {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo khu vực'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
