import { useMemo, useState } from 'react';
import {
  Flame,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
  Wine,
  X,
} from 'lucide-react';
import { API_URL, apiFetch, formatVnd } from '@/lib/api';

export interface OrderableMenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  unit?: string;
  station?: 'KITCHEN' | 'BAR';
  imageUrl?: string;
  isAvailable?: boolean;
}

interface StaffOrderModalProps {
  token: string;
  table: {
    id: string;
    name: string;
    zone: string;
  };
  menuItems: OrderableMenuItem[];
  onClose: () => void;
  onOrdered: (msg: string) => void;
}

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

export default function StaffOrderModal({
  token,
  table,
  menuItems,
  onClose,
  onOrdered,
}: StaffOrderModalProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('ALL');
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableMenu = useMemo(
    () => menuItems.filter((m) => m.isAvailable !== false),
    [menuItems],
  );

  const categories = useMemo(
    () => Array.from(new Set(availableMenu.map((m) => m.category).filter(Boolean))),
    [availableMenu],
  );

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availableMenu.filter((m) => {
      if (category !== 'ALL' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
      );
    });
  }, [availableMenu, category, search]);

  const cartItems = useMemo(() => {
    return Object.entries(qtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const item = menuItems.find((m) => m.id === id);
        return item ? { item, qty, note: noteMap[id] || '' } : null;
      })
      .filter(Boolean) as Array<{ item: OrderableMenuItem; qty: number; note: string }>;
  }, [qtyMap, noteMap, menuItems]);

  const totalQty = cartItems.reduce((s, x) => s + x.qty, 0);
  const totalAmount = cartItems.reduce((s, x) => s + x.item.price * x.qty, 0);

  const adjustQty = (id: string, delta: number) => {
    setQtyMap((prev) => {
      const next = Math.max(0, (prev[id] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const handleSubmit = async () => {
    if (cartItems.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/orders/staff', {
        method: 'POST',
        token,
        body: JSON.stringify({
          tableId: table.id,
          items: cartItems.map((c) => ({
            menuItemId: c.item.id,
            qty: c.qty,
            ...(c.note.trim() ? { note: c.note.trim() } : {}),
          })),
        }),
      });
      onOrdered(`Đã gọi ${totalQty} món cho ${table.name} & chuyển thẳng bếp!`);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Không gửi được đơn gọi món.');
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
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[2rem] border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914] shadow-2xl sm:h-[84vh] sm:rounded-[2rem]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E8DDD0] bg-white px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FCECE4] text-[#DC531F]">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-extrabold text-[#231914]">
                Gọi món hộ • {table.name}
              </h2>
              <p className="text-xs font-semibold text-[#746358]">
                {table.zone} • Chuyển thẳng Bếp / Bar ngay sau khi xác nhận
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA] hover:text-[#231914]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body 2 cột POS */}
        <div className="grid min-h-0 flex-1 lg:grid-cols-12">
          {/* Cột trái (7/12): Danh mục + Tìm kiếm + Lưới món */}
          <div className="flex min-h-0 flex-col border-b border-[#E8DDD0] lg:col-span-7 lg:border-b-0 lg:border-r">
            <div className="space-y-2.5 border-b border-[#EFE7DC] bg-white/80 px-5 py-3.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A796E]" />
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm nhanh tên món ăn, bia, nước uống..."
                  className="w-full rounded-xl border border-[#E5DACB] bg-[#FAF7F2] py-2 pl-9 pr-8 text-xs font-medium outline-none focus:border-[#DC531F] focus:bg-white"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A796E] hover:text-[#231914]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setCategory('ALL')}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    category === 'ALL'
                      ? 'bg-[#231914] text-white'
                      : 'border border-[#E6DDD0] bg-white text-[#5E4E45] hover:border-[#231914]/40'
                  }`}
                >
                  Tất cả ({availableMenu.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      category === cat
                        ? 'bg-[#DC531F] text-white'
                        : 'border border-[#E6DDD0] bg-white text-[#5E4E45] hover:border-[#DC531F]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {filteredMenu.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#DFD4C5] bg-white py-12 text-center text-xs font-semibold text-[#746358]">
                  Không tìm thấy món nào khớp từ khóa.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {filteredMenu.map((m) => {
                    const qty = qtyMap[m.id] || 0;
                    const img = resolveImg(m.imageUrl);
                    return (
                      <div
                        key={m.id}
                        className={`flex items-center gap-3 rounded-2xl border p-2.5 transition ${
                          qty > 0
                            ? 'border-[#DC531F] bg-[#FFF8F3] ring-1 ring-[#DC531F]/25'
                            : 'border-[#E6DDD0] bg-white hover:border-[#CBBAA6]'
                        }`}
                      >
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#F2EAE0]">
                          {img ? (
                            <img
                              src={img}
                              alt={m.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#9A897D]">
                              {m.station === 'BAR' ? (
                                <Wine className="h-5 w-5" />
                              ) : (
                                <Flame className="h-5 w-5" />
                              )}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 text-xs font-extrabold leading-snug text-[#231914]">
                            {m.name}
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold tabular-nums text-[#DC531F]">
                              {formatVnd(m.price)}
                            </span>

                            {qty === 0 ? (
                              <button
                                type="button"
                                onClick={() => adjustQty(m.id, 1)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#231914] px-2.5 text-[11px] font-bold text-white transition hover:bg-[#DC531F]"
                              >
                                <Plus className="h-3 w-3" /> Chọn
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1 rounded-lg border border-[#DC531F]/30 bg-white p-0.5">
                                <button
                                  type="button"
                                  onClick={() => adjustQty(m.id, -1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-md bg-[#FAF7F2] text-[#231914] hover:bg-[#EFE6DA]"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="min-w-[20px] text-center text-xs font-extrabold tabular-nums text-[#DC531F]">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => adjustQty(m.id, 1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-md bg-[#DC531F] text-white hover:bg-[#B94114]"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Cột phải (5/12): Giỏ món đang chọn & Gửi bếp */}
          <div className="flex min-h-0 flex-col bg-white lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[#EFE7DC] px-5 py-3.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#231914]">
                <ShoppingBag className="h-4 w-4 text-[#DC531F]" />
                <span>Món đang chọn ({totalQty})</span>
              </div>
              {totalQty > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQtyMap({});
                    setNoteMap({});
                  }}
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  Xóa hết
                </button>
              )}
            </div>

            {error && (
              <div className="mx-5 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {error}
              </div>
            )}

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {cartItems.length === 0 ? (
                <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#E6DDD0] bg-[#FAF7F2] px-4 text-center">
                  <ShoppingBag className="h-7 w-7 text-[#CBBAA6]" />
                  <p className="mt-2 text-xs font-bold text-[#5E4E45]">Chưa chọn món nào</p>
                  <p className="mt-0.5 text-[11px] text-[#8A796E]">
                    Bấm "+ Chọn" ở danh sách bên trái để thêm món cho {table.name}.
                  </p>
                </div>
              ) : (
                cartItems.map(({ item, qty, note }) => (
                  <div
                    key={item.id}
                    className="space-y-2 rounded-2xl border border-[#EFE7DC] bg-[#FAF7F2] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-extrabold text-[#231914]">
                          {item.name}
                        </div>
                        <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-[#746358]">
                          {formatVnd(item.price)} × {qty} ={' '}
                          <span className="font-extrabold text-[#DC531F]">
                            {formatVnd(item.price * qty)}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded-md border border-[#E6DDD0] bg-white text-[#231914]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[20px] text-center text-xs font-extrabold tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, 1)}
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-[#231914] text-white"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, -qty)}
                          className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <input
                      value={note}
                      onChange={(e) =>
                        setNoteMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Ghi chú bếp (ít cay, không hành, nhiều đá...)"
                      className="w-full rounded-lg border border-[#E8DDD0] bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-[#DC531F]"
                    />
                  </div>
                ))
              )}
            </div>

            {/* Footer thanh toán & gửi bếp */}
            <div className="border-t border-[#E8DDD0] bg-[#FAF7F2] p-4 sm:p-5">
              <div className="mb-3 flex items-baseline justify-between">
                <span className="text-xs font-bold text-[#5E4E45]">
                  Tạm tính lượt gọi ({totalQty} món)
                </span>
                <span className="font-display text-xl font-extrabold tabular-nums text-[#DC531F]">
                  {formatVnd(totalAmount)}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-3 text-xs font-bold text-[#5E4E45] hover:bg-[#FAF7F2]"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={cartItems.length === 0 || submitting}
                  onClick={handleSubmit}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#DC531F] py-3 text-sm font-extrabold text-white shadow-md shadow-[#DC531F]/25 transition hover:bg-[#B94114] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>{submitting ? 'Đang gửi bếp...' : 'Xác nhận gọi món'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
