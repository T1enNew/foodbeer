import { useState } from 'react';
import { Check, Crown, Lock, MapPin, Minus, Plus, SlidersHorizontal, Users, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export interface EditableTable {
  id?: string;
  code: string;
  name: string;
  zone: string;
  capacity: number;
}

interface TableFormModalProps {
  token: string;
  existingZones: string[];
  initialTable?: EditableTable | null;
  lockedZone?: string | null;
  defaultCapacity?: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const DEFAULT_ZONES = ['Sân vườn', 'Phòng lạnh', 'Phòng VIP'];
const CAPACITY_PRESETS = [2, 4, 6, 8, 10, 12, 16, 20];

function autoTableCode(name: string): string {
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase();
  return ascii.slice(0, 16);
}

/** Xem trước trực tiếp mặt bàn & ghế theo tên, khu vực và số chỗ đang chọn */
function LiveTablePreview({
  name,
  zone,
  capacity,
  code,
}: {
  name: string;
  zone: string;
  capacity: number;
  code: string;
}) {
  const isVip =
    name.toUpperCase().includes('VIP') || zone.toUpperCase().includes('VIP');
  const displayTitle = name.trim()
    ? name.trim().replace(/^Bàn\s*/i, '')
    : isVip
    ? 'VIP 08'
    : '07';

  const topSeats = capacity <= 2 ? 1 : capacity <= 4 ? 2 : capacity <= 8 ? 3 : 4;
  const sideSeats = capacity >= 12 ? 2 : capacity >= 6 ? 1 : 0;

  const tabletopWidth =
    topSeats >= 4
      ? 'w-[164px]'
      : topSeats === 3
      ? 'w-[138px]'
      : topSeats === 2
      ? 'w-[114px]'
      : 'w-[92px]';

  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#EAE0D3] bg-gradient-to-b from-[#FFFDF9] to-[#F7F0E6] px-4 py-5">
      <div className="absolute left-3.5 top-3 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#5E4E45] shadow-sm ring-1 ring-[#EAE0D3]">
        <MapPin className="h-3 w-3 text-[#DC531F]" />
        <span>{zone || 'Chưa chọn khu'}</span>
      </div>
      <div className="absolute right-3.5 top-3 rounded-full bg-white/90 px-2.5 py-1 font-mono text-[10.5px] font-bold text-[#746358] shadow-sm ring-1 ring-[#EAE0D3]">
        {code || 'TỰ SINH'}
      </div>

      <div className="mt-5 flex flex-col items-center">
        {/* Ghế trên */}
        <div className="mb-1.5 flex items-center justify-center gap-2">
          {Array.from({ length: topSeats }).map((_, idx) => (
            <span
              key={`pt-${idx}`}
              className={`h-2 w-5 rounded-t-full transition-all duration-200 ${
                isVip ? 'bg-amber-500/80' : 'bg-[#DC531F]/75'
              }`}
            />
          ))}
        </div>

        {/* Ghế 2 bên + mặt bàn */}
        <div className="flex items-center gap-1.5">
          {sideSeats > 0 && (
            <div className="flex flex-col gap-1.5">
              {Array.from({ length: sideSeats }).map((_, idx) => (
                <span
                  key={`pl-${idx}`}
                  className={`h-5 w-2 rounded-l-full transition-all duration-200 ${
                    isVip ? 'bg-amber-500/80' : 'bg-[#DC531F]/75'
                  }`}
                />
              ))}
            </div>
          )}

          <div
            className={`relative flex flex-col items-center justify-center rounded-2xl border-2 bg-white px-3 text-center shadow-sm transition-all duration-200 ${
              isVip ? 'h-[78px] pt-2.5' : 'h-[68px]'
            } ${tabletopWidth} ${
              isVip
                ? 'border-amber-400 shadow-amber-500/10'
                : 'border-[#DC531F]/65 shadow-[#DC531F]/10'
            }`}
          >
            {isVip && (
              <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-amber-500 px-2.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white shadow-sm">
                <Crown className="h-2.5 w-2.5" /> VIP
              </span>
            )}
            <span className="max-w-full truncate font-display text-lg font-extrabold leading-tight text-[#231914]">
              {displayTitle}
            </span>
            <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-bold tabular-nums text-[#746358]">
              <Users className="h-2.5 w-2.5 text-[#DC531F]" />
              {capacity} chỗ
            </span>
          </div>

          {sideSeats > 0 && (
            <div className="flex flex-col gap-1.5">
              {Array.from({ length: sideSeats }).map((_, idx) => (
                <span
                  key={`pr-${idx}`}
                  className={`h-5 w-2 rounded-r-full transition-all duration-200 ${
                    isVip ? 'bg-amber-500/80' : 'bg-[#DC531F]/75'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Ghế dưới */}
        <div className="mt-1.5 flex items-center justify-center gap-2">
          {Array.from({ length: topSeats }).map((_, idx) => (
            <span
              key={`pb-${idx}`}
              className={`h-2 w-5 rounded-b-full transition-all duration-200 ${
                isVip ? 'bg-amber-500/80' : 'bg-[#DC531F]/75'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function TableFormModal({
  token,
  existingZones,
  initialTable,
  lockedZone,
  defaultCapacity,
  onClose,
  onSaved,
}: TableFormModalProps) {
  const isEdit = Boolean(initialTable?.id);
  const effectiveLockedZone = !isEdit && lockedZone?.trim() ? lockedZone.trim() : null;

  const [name, setName] = useState(initialTable?.name || '');
  const [code, setCode] = useState(initialTable?.code || '');
  const [codeTouched, setCodeTouched] = useState(Boolean(initialTable?.code));
  const [showCustomCode, setShowCustomCode] = useState(Boolean(initialTable?.code));
  const [zone, setZone] = useState(
    initialTable?.zone || effectiveLockedZone || existingZones[0] || 'Sân vườn',
  );
  const [capacity, setCapacity] = useState<number>(
    initialTable?.capacity || defaultCapacity || 4,
  );
  const [capacityTouched, setCapacityTouched] = useState(Boolean(initialTable?.capacity));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const zones =
    existingZones.length > 0
      ? Array.from(new Set([...existingZones, ...(zone ? [zone] : [])]))
      : DEFAULT_ZONES;

  const displayCode = (code.trim() || autoTableCode(name)).toUpperCase();

  const handleSelectZone = (z: string) => {
    setZone(z);
    if (!isEdit && !capacityTouched) {
      if (z.toUpperCase().includes('VIP')) {
        setCapacity(12);
      } else if (capacity === 12) {
        setCapacity(4);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalZone = effectiveLockedZone || zone.trim();
    const finalCode = (code.trim() || autoTableCode(name)).toUpperCase();
    const safeCapacity = Math.max(1, Math.min(50, Number(capacity) || 4));
    if (!name.trim() || !finalZone) {
      setError('Vui lòng nhập đầy đủ Tên bàn và chọn Khu vực');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        code: finalCode || undefined,
        zone: finalZone,
        capacity: safeCapacity,
      };

      if (isEdit && initialTable?.id) {
        await apiFetch(`/tables/${initialTable.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
        onSaved(`Đã cập nhật thông tin "${payload.name}"!`);
      } else {
        await apiFetch('/tables', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
        onSaved(`Đã thêm "${payload.name}" vào ${finalZone}!`);
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không lưu được thông tin bàn');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-4">
          <h2 className="font-display text-lg font-extrabold text-[#231914]">
            {isEdit
              ? `Chỉnh sửa ${initialTable?.name || 'bàn'}`
              : effectiveLockedZone
              ? `Thêm bàn • ${effectiveLockedZone}`
              : 'Thêm bàn mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2] text-[#5E4E45] transition hover:bg-[#EFE6DA] hover:text-[#231914]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[85vh] space-y-5 overflow-y-auto p-6 text-sm">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {/* Xem trước bàn trực tiếp */}
          <LiveTablePreview
            name={name}
            zone={effectiveLockedZone || zone}
            capacity={capacity}
            code={displayCode}
          />

          {/* Tên bàn + Bộ tăng/giảm số chỗ gọn đẹp */}
          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-7">
              <label className="text-xs font-bold text-[#5E4E45]">Tên bàn *</label>
              <input
                required
                autoFocus
                value={name}
                onChange={(e) => {
                  const next = e.target.value;
                  setName(next);
                  if (!codeTouched && !isEdit) {
                    setCode(autoTableCode(next));
                  }
                }}
                placeholder={
                  (effectiveLockedZone || zone).toUpperCase().includes('VIP')
                    ? 'VD: VIP 08'
                    : 'VD: Bàn 07'
                }
                className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-3.5 py-2.5 text-base font-bold outline-none transition focus:border-[#DC531F]"
              />
            </div>

            <div className="col-span-5">
              <label className="text-xs font-bold text-[#5E4E45]">Số chỗ *</label>
              <div className="mt-1.5 flex items-center justify-between rounded-xl border border-[#DFD4C5] bg-white p-1">
                <button
                  type="button"
                  onClick={() => {
                    setCapacityTouched(true);
                    setCapacity((c) => Math.max(1, c - 1));
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FAF7F2] text-[#231914] transition hover:bg-[#EFE6DA]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <div className="flex items-baseline gap-1 px-1">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={capacity}
                    onChange={(e) => {
                      setCapacityTouched(true);
                      setCapacity(Math.max(1, Math.min(50, Number(e.target.value) || 1)));
                    }}
                    className="w-10 bg-transparent text-center font-display text-base font-extrabold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <span className="text-[11px] font-semibold text-[#8A796E]">chỗ</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCapacityTouched(true);
                    setCapacity((c) => Math.min(50, c + 1));
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FAF7F2] text-[#231914] transition hover:bg-[#EFE6DA]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Chọn nhanh sức chứa: lưới 4 cột cân đối hoàn toàn */}
          <div>
            <div className="mb-1.5 text-[11px] font-bold text-[#746358]">Chọn nhanh số chỗ</div>
            <div className="grid grid-cols-4 gap-2">
              {CAPACITY_PRESETS.map((n) => {
                const active = capacity === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setCapacityTouched(true);
                      setCapacity(n);
                    }}
                    className={`rounded-xl py-2 text-xs font-extrabold tabular-nums outline-none transition ${
                      active
                        ? 'bg-[#231914] text-white shadow-sm'
                        : 'border border-[#E6DDD0] bg-white text-[#4A3B33] hover:border-[#DC531F] hover:text-[#DC531F]'
                    }`}
                  >
                    {n} chỗ
                  </button>
                );
              })}
            </div>
          </div>

          {/* Khu vực: Khóa cố định nếu mở trong khu, hoặc chọn thẻ khu trực quan (bỏ ô nhập trùng lặp) */}
          {effectiveLockedZone ? (
            <div className="flex items-center justify-between rounded-xl border border-[#DC531F]/25 bg-[#FCECE4] px-4 py-3">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#DC531F]" />
                <span className="text-xs font-semibold text-[#746358]">Khu vực:</span>
                <span className="text-sm font-extrabold text-[#DC531F]">
                  {effectiveLockedZone}
                </span>
              </div>
              <Lock className="h-4 w-4 text-[#DC531F]" />
            </div>
          ) : (
            <div>
              <label className="text-xs font-bold text-[#5E4E45]">Khu vực *</label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {zones.map((z) => {
                  const active = zone === z;
                  return (
                    <button
                      key={z}
                      type="button"
                      onClick={() => handleSelectZone(z)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold outline-none transition ${
                        active
                          ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F] shadow-sm'
                          : 'border-[#E6DDD0] bg-white text-[#4A3B33] hover:border-[#231914]/40'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.8]" />}
                      <span className="truncate">{z}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tùy chọn mở rộng: Chỉnh tay mã bàn nếu cần */}
          <div className="border-t border-[#EFE7DC] pt-3">
            {!showCustomCode ? (
              <button
                type="button"
                onClick={() => setShowCustomCode(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#746358] transition hover:text-[#DC531F]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>
                  Tùy chỉnh mã bàn{' '}
                  {displayCode ? `(mặc định: ${displayCode})` : '(tự động sinh)'}
                </span>
              </button>
            ) : (
              <div>
                <label className="text-xs font-bold text-[#5E4E45]">Mã bàn (tùy chọn)</label>
                <input
                  value={code}
                  onChange={(e) => {
                    setCodeTouched(true);
                    setCode(e.target.value);
                  }}
                  placeholder={displayCode || 'VD: T07, VIP08'}
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-3.5 py-2 font-mono text-sm font-bold uppercase outline-none focus:border-[#DC531F]"
                />
              </div>
            )}
          </div>

          {/* Hành động */}
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DFD4C5] bg-white px-5 py-3 text-sm font-bold text-[#5E4E45] transition hover:bg-[#FAF7F2]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-[#DC531F] py-3 text-sm font-extrabold text-white shadow-md shadow-[#DC531F]/25 transition hover:bg-[#B94114] disabled:opacity-60"
            >
              {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo bàn mới'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
