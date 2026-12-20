 import { useState } from 'react';
import { Users, X } from 'lucide-react';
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
  onClose: () => void;
  onSaved: (message: string) => void;
}

const DEFAULT_ZONES = ['Sân vườn', 'Phòng lạnh', 'Phòng VIP', 'Sân thượng'];
const CAPACITY_PRESETS = [2, 4, 6, 8, 10, 12];

export default function TableFormModal({
  token,
  existingZones,
  initialTable,
  onClose,
  onSaved,
}: TableFormModalProps) {
  const isEdit = Boolean(initialTable?.id);
  const [name, setName] = useState(initialTable?.name || '');
  const [code, setCode] = useState(initialTable?.code || '');
  const [zone, setZone] = useState(initialTable?.zone || 'Sân vườn');
  const [capacity, setCapacity] = useState(initialTable?.capacity || 4);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const zones = Array.from(new Set([...DEFAULT_ZONES, ...existingZones]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || !zone.trim()) {
      setError('Vui lòng nhập đầy đủ Tên bàn, Mã bàn và Khu vực');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        zone: zone.trim(),
        capacity: Number(capacity) || 4,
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
        onSaved(`Đã thêm "${payload.name}" & tự động sinh mã QR mới!`);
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
        className="w-full max-w-xl overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:rounded-[2rem]"
      >
        <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-6 py-5">
          <div>
            <h2 className="font-display text-xl font-bold">
              {isEdit ? 'Chỉnh sửa Thông tin Bàn' : 'Thêm Bàn Mới'}
            </h2>
            <p className="mt-0.5 text-xs text-[#746358]">
              {isEdit
                ? 'Cập nhật tên, khu vực hoặc số ghế của bàn'
                : 'Hệ thống sẽ tự sinh mã QR bảo mật riêng cho bàn mới'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6 text-sm">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-7">
              <label className="font-semibold text-[#5E4E45]">Tên bàn hiển thị *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Bàn 07, Bàn VIP 02"
                className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-base font-semibold outline-none focus:border-[#DC531F]"
              />
            </div>

            <div className="col-span-5">
              <label className="font-semibold text-[#5E4E45]">Mã bàn *</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VD: T07, VIP02"
                className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 font-mono text-base font-bold uppercase outline-none focus:border-[#DC531F]"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-[#5E4E45]">Khu vực *</label>
            <input
              required
              list="foodbeer-zones"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="Chọn hoặc nhập tên khu vực mới"
              className="mt-1.5 w-full rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-base font-medium outline-none focus:border-[#DC531F]"
            />
            <datalist id="foodbeer-zones">
              {zones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {zones.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZone(z)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    zone === z
                      ? 'bg-[#231914] text-white'
                      : 'border border-[#E8DDD0] bg-white text-[#5E4E45] hover:border-[#DC531F]'
                  }`}
                >
                  {z}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1 font-semibold text-[#5E4E45]">
              <Users className="h-3.5 w-3.5 text-[#DC531F]" /> Số ghế / Sức chứa
            </label>
            <div className="mt-2 grid grid-cols-6 gap-2">
              {CAPACITY_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCapacity(n)}
                  className={`rounded-xl border py-2 text-sm font-extrabold transition ${
                    capacity === n
                      ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F]'
                      : 'border-[#E8DDD0] bg-white text-[#231914]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DFD4C5] bg-white px-6 py-3.5 text-sm font-bold text-[#5E4E45]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-[#DC531F] py-3.5 text-base font-bold text-white shadow-md shadow-[#DC531F]/20 hover:bg-[#B94114] disabled:opacity-60"
            >
              {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo bàn & Sinh QR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
