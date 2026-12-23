import { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Banknote,
  Calendar,
  ChevronDown,
  Clock,
  Download,
  FileText,
  Flame,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  TrendingUp,
  UtensilsCrossed,
  Wine,
} from 'lucide-react';
import { apiFetch, formatVnd } from '@/lib/api';

interface OrderedItemRow {
  name: string;
  station: 'KITCHEN' | 'BAR' | string;
  unitPrice: number;
  totalQty: number;
  paidQty: number;
  servingQty: number;
  revenue: number;
  revenueSharePct: number;
  cogs?: number;
  profit?: number;
  marginPct?: number;
}

interface TransactionRow {
  id: string;
  paidAt: string;
  amount: number;
  method: 'CASH' | 'VIETQR' | 'CARD' | 'WALLET' | string;
  providerRef: string | null;
  isDeposit: boolean;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  orderTotal: number;
  tableName: string;
  zone: string;
  guestCount: number;
  items: Array<{
    name: string;
    qty: number;
    unitPrice: number;
    amount: number;
    status: string;
  }>;
}

interface InvoiceRow {
  id: string;
  orderNumber: string;
  status: 'OPEN' | 'WAITING_PAYMENT' | 'PAID' | 'CANCELLED' | string;
  tableName: string;
  zone: string;
  guestCount: number;
  openedAt: string;
  closedAt: string | null;
  createdAt: string;
  subtotal: number;
  discount: number;
  total: number;
  paidAmount: number;
  remainingDue: number;
  totalItemCount: number;
  payments: Array<{
    id: string;
    method: string;
    amount: number;
    paidAt: string;
    isDeposit: boolean;
    providerRef: string | null;
  }>;
  batches: Array<{
    id: string;
    batchNo: number;
    source: string;
    createdAt: string;
    items: Array<{
      id: string;
      name: string;
      station: string;
      qty: number;
      unitPrice: number;
      discountAmount: number;
      amount: number;
      status: string;
      note: string | null;
    }>;
  }>;
}

interface DailyReportResponse {
  range: 'today' | '7d' | '30d' | 'all';
  dateLabel: string;
  summary: {
    paidRevenue: number;
    cashRevenue: number;
    vietQrRevenue: number;
    otherRevenue: number;
    provisionalRevenue: number;
    paidOrdersCount: number;
    openOrdersCount: number;
    totalGuests: number;
    totalItemsQty: number;
    avgOrderValue: number;
    totalCogs?: number;
    grossProfit?: number;
    marginPercent?: number;
  };
  orderedItems: OrderedItemRow[];
  hourlyRevenue: Array<{ hour: string; revenue: number; count: number }>;
  transactions: TransactionRow[];
  invoices?: InvoiceRow[];
}

interface Props {
  token: string;
  isAdmin: boolean;
  refreshSignal?: number;
  onFlash?: (msg: string) => void;
}

export default function DailySalesReportModule({
  token,
  isAdmin,
  refreshSignal = 0,
  onFlash,
}: Props) {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'all'>('today');
  const [pickedDate, setPickedDate] = useState<string>('');
  const [data, setData] = useState<DailyReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [sectionTab, setSectionTab] = useState<'invoices' | 'items' | 'transactions'>('invoices');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'ALL' | 'PAID' | 'ACTIVE'>('ALL');
  const [stationFilter, setStationFilter] = useState<'ALL' | 'KITCHEN' | 'BAR'>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | 'CASH' | 'VIETQR' | 'DEPOSIT'>('ALL');
  const [search, setSearch] = useState('');
  const [expandedTxIds, setExpandedTxIds] = useState<Record<string, boolean>>({});
  const [expandedInvIds, setExpandedInvIds] = useState<Record<string, boolean>>({});

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (pickedDate) {
        params.set('date', pickedDate);
      } else {
        params.set('range', range);
      }
      const res = await apiFetch<DailyReportResponse>(
        `/admin/daily-report?${params.toString()}`,
        { token },
      );
      setData(res);
    } catch (e: any) {
      onFlash?.(`Lỗi tải báo cáo: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [token, range, pickedDate, onFlash]);

  useEffect(() => {
    void loadReport();
  }, [loadReport, refreshSignal]);

  const filteredItems = useMemo(() => {
    const list = data?.orderedItems || [];
    return list.filter((it) => {
      if (stationFilter !== 'ALL' && it.station !== stationFilter) return false;
      if (search.trim()) {
        if (!it.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [data, stationFilter, search]);

  const filteredInvoices = useMemo(() => {
    const list = data?.invoices || [];
    return list.filter((inv) => {
      if (invoiceStatusFilter === 'PAID' && inv.status !== 'PAID') return false;
      if (
        invoiceStatusFilter === 'ACTIVE' &&
        inv.status !== 'OPEN' &&
        inv.status !== 'WAITING_PAYMENT'
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hitDish = inv.batches.some((b) =>
          b.items.some((it) => it.name.toLowerCase().includes(q)),
        );
        const hit =
          inv.orderNumber.toLowerCase().includes(q) ||
          inv.tableName.toLowerCase().includes(q) ||
          inv.zone.toLowerCase().includes(q) ||
          hitDish;
        if (!hit) return false;
      }
      return true;
    });
  }, [data, invoiceStatusFilter, search]);

  const filteredTransactions = useMemo(() => {
    const list = data?.transactions || [];
    return list.filter((tx) => {
      if (methodFilter === 'CASH' && tx.method !== 'CASH') return false;
      if (methodFilter === 'VIETQR' && tx.method !== 'VIETQR') return false;
      if (methodFilter === 'DEPOSIT' && !tx.isDeposit) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          tx.orderNumber.toLowerCase().includes(q) ||
          tx.tableName.toLowerCase().includes(q) ||
          tx.zone.toLowerCase().includes(q) ||
          (tx.providerRef || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data, methodFilter, search]);

  const exportExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();

    const itemsSheetRows = data.orderedItems.map((it, idx) => ({
      STT: idx + 1,
      'Tên món': it.name,
      'Trạm': it.station === 'BAR' ? 'Quầy Bar' : 'Bếp nóng',
      'Đơn giá': it.unitPrice,
      'SL đã thu': it.paidQty,
      'SL đang phục vụ': it.servingQty,
      'Tổng SL': it.totalQty,
      'Doanh thu': it.revenue,
      'Tỷ trọng (%)': it.revenueSharePct,
      ...(isAdmin
        ? {
            'Giá vốn (COGS)': it.cogs ?? 0,
            'Lãi gộp': it.profit ?? 0,
            'Biên lãi (%)': it.marginPct ?? 0,
          }
        : {}),
    }));

    const txSheetRows = data.transactions.map((tx, idx) => ({
      STT: idx + 1,
      'Thời gian': new Date(tx.paidAt).toLocaleString('vi-VN'),
      'Mã hóa đơn': tx.orderNumber,
      'Bàn': tx.tableName,
      'Khu vực': tx.zone,
      'Loại': tx.isDeposit ? 'Cọc đặt bàn' : 'Thanh toán bàn',
      'Phương thức': tx.method === 'CASH' ? 'Tiền mặt' : tx.method,
      'Số tiền': tx.amount,
      'Mã tham chiếu': tx.providerRef || '',
    }));

    const invoiceSheetRows = (data.invoices || []).map((inv, idx) => ({
      STT: idx + 1,
      'Mã hóa đơn': inv.orderNumber,
      'Bàn': inv.tableName,
      'Khu vực': inv.zone,
      'Giờ mở': new Date(inv.openedAt).toLocaleString('vi-VN'),
      'Giờ đóng': inv.closedAt ? new Date(inv.closedAt).toLocaleString('vi-VN') : 'Đang mở',
      'Trạng thái':
        inv.status === 'PAID'
          ? 'Đã thanh toán'
          : inv.status === 'WAITING_PAYMENT'
          ? 'Chờ thu tiền'
          : 'Đang phục vụ',
      'Số món': inv.totalItemCount,
      'Tạm tính': inv.subtotal,
      'Giảm giá': inv.discount,
      'Tổng cộng': inv.total,
      'Đã thu': inv.paidAmount,
    }));

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        invoiceSheetRows.length > 0 ? invoiceSheetRows : [{ 'Thông báo': 'Chưa có hóa đơn' }],
      ),
      'Lich_Su_Hoa_Don',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        itemsSheetRows.length > 0 ? itemsSheetRows : [{ 'Thông báo': 'Chưa có món nào được gọi' }],
      ),
      'Mon_An_Da_Goi',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        txSheetRows.length > 0 ? txSheetRows : [{ 'Thông báo': 'Chưa có giao dịch thanh toán' }],
      ),
      'Lich_Su_Giao_Dich',
    );

    const fileTag = pickedDate || range;
    XLSX.writeFile(wb, `FoodBeer-BaoCao-${fileTag}.xlsx`);
    onFlash?.(`Đã xuất file Excel báo cáo (${data.dateLabel})!`);
  };

  const summary = data?.summary;
  const maxHourRev = Math.max(1, ...(data?.hourlyRevenue.map((h) => h.revenue) || [1]));

  return (
    <div className="space-y-5">
      {/* Thanh chọn ngày / khoảng thời gian + Xuất Excel */}
      <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FCECE4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#DC531F]">
              <TrendingUp className="h-3.5 w-3.5" /> Báo cáo Bán hàng • {data?.dateLabel || 'Hôm nay'}
            </div>
            <h2 className="mt-1.5 font-display text-lg font-extrabold text-[#231914]">
              Thống kê Doanh thu, Món khách gọi &amp; Lịch sử giao dịch
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadReport()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Làm mới
            </button>
            <button
              type="button"
              disabled={!data}
              onClick={exportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#231914] px-3.5 py-2 text-xs font-bold text-white hover:bg-black disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> Xuất Excel
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F0E6DA] pt-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['today', 'Hôm nay'],
                ['7d', '7 ngày qua'],
                ['30d', '30 ngày'],
                ['all', 'Tất cả'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setPickedDate('');
                  setRange(k);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  !pickedDate && range === k
                    ? 'bg-[#DC531F] text-white'
                    : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#8A796E]" />
            <input
              type="date"
              value={pickedDate}
              onChange={(e) => setPickedDate(e.target.value)}
              className="rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#231914] outline-none focus:border-[#DC531F] focus:bg-white"
            />
            {pickedDate && (
              <button
                type="button"
                onClick={() => setPickedDate('')}
                className="text-xs font-bold text-[#DC531F] hover:underline"
              >
                Về hôm nay
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4 Thẻ KPI Doanh thu & Món */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5">
          <div className="text-xs font-bold text-emerald-800">Thực thu ({data?.dateLabel || 'Hôm nay'})</div>
          <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-emerald-700 sm:text-3xl">
            {formatVnd(summary?.paidRevenue || 0)}
          </div>
          <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] font-semibold text-emerald-900/80 tabular-nums">
            <span>TM: {formatVnd(summary?.cashRevenue || 0)}</span>
            <span>•</span>
            <span>QR: {formatVnd(summary?.vietQrRevenue || 0)}</span>
          </div>
        </div>

        <div className="rounded-3xl border border-[#F2CEB8] bg-[#FFF8F3] p-5">
          <div className="text-xs font-bold text-[#DC531F]">Đang phục vụ (Tạm tính)</div>
          <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-[#DC531F] sm:text-3xl">
            {formatVnd(summary?.provisionalRevenue || 0)}
          </div>
          <div className="mt-1.5 text-right text-[11px] font-semibold text-[#746358] tabular-nums">
            {summary?.openOrdersCount || 0} bàn đang mở • Chưa thu
          </div>
        </div>

        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
          <div className="text-xs font-semibold text-[#746358]">Số món khách đã gọi</div>
          <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-[#231914] sm:text-3xl">
            {(summary?.totalItemsQty || 0).toLocaleString('vi-VN')}
          </div>
          <div className="mt-1.5 text-right text-[11px] font-semibold text-[#746358] tabular-nums">
            {summary?.paidOrdersCount || 0} đơn chốt • TB {formatVnd(summary?.avgOrderValue || 0)}/đơn
          </div>
        </div>

        {isAdmin ? (
          <div className="rounded-3xl border border-[#231914] bg-[#231914] p-5 text-white">
            <div className="text-xs font-semibold text-[#D6C7BC]">Lợi nhuận gộp (Admin)</div>
            <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
              {formatVnd(summary?.grossProfit || 0)}
            </div>
            <div className="mt-1.5 text-right text-[11px] font-semibold text-[#FFA577] tabular-nums">
              COGS: {formatVnd(summary?.totalCogs || 0)} • Biên {summary?.marginPercent || 0}%
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
            <div className="text-xs font-semibold text-[#746358]">Lượt giao dịch &amp; Khách</div>
            <div className="mt-2 text-right font-display text-2xl font-extrabold tabular-nums text-[#231914] sm:text-3xl">
              {(data?.transactions.length || 0).toLocaleString('vi-VN')}
            </div>
            <div className="mt-1.5 text-right text-[11px] font-semibold text-[#746358] tabular-nums">
              Tổng {summary?.totalGuests || 0} lượt khách phục vụ
            </div>
          </div>
        )}
      </div>

      {/* Biểu đồ doanh thu theo khung giờ (nếu có giao dịch) */}
      {data && data.hourlyRevenue.length > 0 && (
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#746358]">
              Doanh thu theo khung giờ
            </div>
            <div className="text-xs font-semibold text-[#8A796E] tabular-nums">
              {data.transactions.length} giao dịch thành công
            </div>
          </div>
          <div className="flex items-end gap-2 overflow-x-auto pb-1">
            {data.hourlyRevenue.map((h) => {
              const pct = Math.max(12, Math.round((h.revenue / maxHourRev) * 100));
              return (
                <div key={h.hour} className="flex min-w-[52px] flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] font-bold tabular-nums text-[#5E4E45]">
                    {h.revenue >= 1000000
                      ? `${(h.revenue / 1000000).toFixed(1)}tr`
                      : `${Math.round(h.revenue / 1000)}k`}
                  </span>
                  <div className="flex h-20 w-full items-end justify-center rounded-xl bg-[#FAF7F2] px-2 pt-2">
                    <div
                      style={{ height: `${pct}%` }}
                      className="w-full max-w-[34px] rounded-t-lg bg-[#DC531F]"
                    />
                  </div>
                  <span className="text-[11px] font-bold text-[#746358]">{h.hour}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Chuyển 2 bảng chi tiết: Món ăn khách đã gọi | Lịch sử giao dịch */}
      <div className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE6DA] px-5 py-4">
          <div className="flex gap-1.5 rounded-2xl bg-[#FAF7F2] p-1">
            <button
              type="button"
              onClick={() => {
                setSectionTab('invoices');
                setSearch('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                sectionTab === 'invoices'
                  ? 'bg-[#231914] text-white shadow-sm'
                  : 'text-[#5E4E45] hover:text-[#231914]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Lịch sử hóa đơn ({data?.invoices?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => {
                setSectionTab('items');
                setSearch('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                sectionTab === 'items'
                  ? 'bg-[#231914] text-white shadow-sm'
                  : 'text-[#5E4E45] hover:text-[#231914]'
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Món khách đã gọi ({data?.orderedItems.length || 0})
            </button>
            <button
              type="button"
              onClick={() => {
                setSectionTab('transactions');
                setSearch('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                sectionTab === 'transactions'
                  ? 'bg-[#231914] text-white shadow-sm'
                  : 'text-[#5E4E45] hover:text-[#231914]'
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              Giao dịch thu tiền ({data?.transactions.length || 0})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sectionTab === 'invoices' ? (
              <div className="flex gap-1">
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['PAID', 'Đã thanh toán'],
                    ['ACTIVE', 'Đang phục vụ'],
                  ] as const
                ).map(([st, lb]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setInvoiceStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-bold transition ${
                      invoiceStatusFilter === st
                        ? 'bg-[#DC531F] text-white'
                        : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                    }`}
                  >
                    {lb}
                  </button>
                ))}
              </div>
            ) : sectionTab === 'items' ? (
              <div className="flex gap-1">
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['KITCHEN', 'Bếp nóng'],
                    ['BAR', 'Quầy Bar'],
                  ] as const
                ).map(([st, lb]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStationFilter(st)}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-bold transition ${
                      stationFilter === st
                        ? 'bg-[#DC531F] text-white'
                        : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                    }`}
                  >
                    {lb}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex gap-1">
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['CASH', 'Tiền mặt'],
                    ['VIETQR', 'VietQR'],
                    ['DEPOSIT', 'Cọc bàn'],
                  ] as const
                ).map(([md, lb]) => (
                  <button
                    key={md}
                    type="button"
                    onClick={() => setMethodFilter(md)}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-bold transition ${
                      methodFilter === md
                        ? 'bg-[#DC531F] text-white'
                        : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                    }`}
                  >
                    {lb}
                  </button>
                ))}
              </div>
            )}

            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A897D]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  sectionTab === 'items'
                    ? 'Tìm tên món...'
                    : sectionTab === 'invoices'
                    ? 'Tìm mã hóa đơn, bàn, món...'
                    : 'Tìm mã đơn, bàn...'
                }
                className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* BẢNG 0: LỊCH SỬ HÓA ĐƠN ĐÃ ĂN */}
        {sectionTab === 'invoices' ? (
          filteredInvoices.length === 0 ? (
            <div className="py-14 text-center text-sm text-[#746358]">
              Chưa có hóa đơn nào trong {data?.dateLabel || 'khoảng này'}.
            </div>
          ) : (
            <div className="divide-y divide-[#F0E6DA]">
              {filteredInvoices.map((inv) => {
                const expanded = Boolean(expandedInvIds[inv.id]);
                const isPaid = inv.status === 'PAID';
                const isWaiting = inv.status === 'WAITING_PAYMENT';
                return (
                  <div key={inv.id}>
                    <div
                      onClick={() =>
                        setExpandedInvIds((prev) => ({ ...prev, [inv.id]: !prev[inv.id] }))
                      }
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) =>
                        e.key === 'Enter' &&
                        setExpandedInvIds((prev) => ({ ...prev, [inv.id]: !prev[inv.id] }))
                      }
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-[#FAF7F2]/70"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="font-mono text-xs font-extrabold text-[#231914]">
                          {inv.orderNumber}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                            isPaid
                              ? 'bg-emerald-100 text-emerald-800'
                              : isWaiting
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {isPaid
                            ? 'Đã thanh toán'
                            : isWaiting
                            ? 'Chờ thu tiền'
                            : 'Đang phục vụ'}
                        </span>
                        <span className="text-xs font-extrabold text-[#231914]">
                          {inv.tableName}
                          {inv.zone ? (
                            <span className="font-medium text-[#746358]"> • {inv.zone}</span>
                          ) : null}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-[#746358]">
                          <Clock className="h-3 w-3" />
                          {new Date(inv.openedAt).toLocaleString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            day: '2-digit',
                            month: '2-digit',
                          })}
                          {inv.closedAt
                            ? ` → ${new Date(inv.closedAt).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''}
                        </span>
                        <span className="rounded-full bg-[#FAF7F2] px-2 py-0.5 text-[10.5px] font-bold text-[#5E4E45] ring-1 ring-[#E8DDD0]">
                          {inv.batches.length} đợt • {inv.totalItemCount} phần
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div
                            className={`text-sm font-extrabold tabular-nums ${
                              isPaid ? 'text-emerald-700' : 'text-[#DC531F]'
                            }`}
                          >
                            {formatVnd(inv.total)}
                          </div>
                          {inv.discount > 0 ? (
                            <div className="text-[10.5px] text-rose-600">
                              Đã giảm -{formatVnd(inv.discount)}
                            </div>
                          ) : inv.payments.length > 0 ? (
                            <div className="text-[10.5px] text-[#8A796E]">
                              {inv.payments
                                .map((p) => (p.method === 'CASH' ? 'Tiền mặt' : p.method))
                                .join(' + ')}
                            </div>
                          ) : (
                            <div className="text-[10.5px] text-[#8A796E]">Chưa thu</div>
                          )}
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 text-[#746358] transition-transform ${
                            expanded ? 'rotate-180 text-[#DC531F]' : ''
                          }`}
                        />
                      </div>
                    </div>

                    {expanded && (
                      <div className="border-t border-[#F3ECE1] bg-[#FAF7F2]/60 px-5 py-4">
                        <div className="space-y-3">
                          {inv.batches.length === 0 ? (
                            <div className="text-xs text-[#8A796E]">
                              Hóa đơn này chưa có món ăn nào.
                            </div>
                          ) : (
                            inv.batches.map((b) => (
                              <div
                                key={b.id}
                                className="overflow-hidden rounded-2xl border border-[#E8DDD0] bg-white"
                              >
                                <div className="flex items-center justify-between border-b border-[#F3ECE1] bg-[#FAF7F2]/70 px-3.5 py-2 text-[11px]">
                                  <span className="font-extrabold text-[#231914]">
                                    Đợt #{b.batchNo} •{' '}
                                    <span className="font-semibold text-[#746358]">
                                      {b.source === 'CUSTOMER_QR' ? 'Khách quét QR' : 'Nhân viên gọi'}
                                    </span>
                                  </span>
                                  <span className="font-mono text-[#8A796E]">
                                    {new Date(b.createdAt).toLocaleTimeString('vi-VN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                                <div className="divide-y divide-[#F5EFE6] px-3.5 text-xs">
                                  {b.items.map((it) => {
                                    const isVoid = it.status === 'VOIDED';
                                    return (
                                      <div
                                        key={it.id}
                                        className={`flex items-center justify-between gap-2 py-2 ${
                                          isVoid ? 'text-[#9A897D] line-through' : ''
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <span className="font-bold text-[#231914]">
                                            {it.qty}x {it.name}
                                          </span>
                                          {it.note && (
                                            <span className="ml-2 text-[11px] text-amber-700">
                                              ({it.note})
                                            </span>
                                          )}
                                          {isVoid && (
                                            <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 no-underline">
                                              Đã hủy
                                            </span>
                                          )}
                                        </div>
                                        <span className="shrink-0 font-bold tabular-nums text-[#5E4E45]">
                                          {isVoid ? '0đ' : formatVnd(it.amount)}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))
                          )}

                          {/* Tổng kết tiền & thanh toán của hóa đơn */}
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-[#746358]">Thanh toán:</span>
                              {inv.payments.length === 0 ? (
                                <span className="text-[#8A796E]">Chưa ghi nhận thanh toán</span>
                              ) : (
                                inv.payments.map((p) => (
                                  <span
                                    key={p.id}
                                    className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-800 ring-1 ring-emerald-200"
                                  >
                                    {p.isDeposit ? 'Cọc ' : ''}
                                    {p.method === 'CASH' ? 'Tiền mặt' : p.method}:{' '}
                                    {formatVnd(p.amount)}
                                  </span>
                                ))
                              )}
                            </div>
                            <div className="flex items-center gap-4 tabular-nums">
                              <span className="text-[#746358]">
                                Tạm tính: <b className="text-[#231914]">{formatVnd(inv.subtotal)}</b>
                              </span>
                              {inv.discount > 0 && (
                                <span className="text-rose-600">
                                  Giảm: <b>-{formatVnd(inv.discount)}</b>
                                </span>
                              )}
                              <span className="text-sm font-extrabold text-[#DC531F]">
                                Tổng: {formatVnd(inv.total)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : /* BẢNG 1: THỐNG KÊ MÓN ĂN KHÁCH ĐÃ GỌI */
        sectionTab === 'items' ? (
          filteredItems.length === 0 ? (
            <div className="py-14 text-center text-sm text-[#746358]">
              Chưa có món ăn nào được khách gọi trong {data?.dateLabel || 'khoảng này'}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFE6DA] bg-[#FAF7F2] text-[11px] font-extrabold uppercase tracking-wider text-[#746358]">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Món ăn / Đồ uống</th>
                    <th className="px-4 py-3">Trạm</th>
                    <th className="px-4 py-3 text-right">Đơn giá</th>
                    <th className="px-4 py-3 text-right">Đã thu</th>
                    <th className="px-4 py-3 text-right">Đang ăn</th>
                    <th className="px-4 py-3 text-right">Tổng SL</th>
                    <th className="px-4 py-3 text-right">Doanh thu</th>
                    {isAdmin && (
                      <>
                        <th className="px-4 py-3 text-right">COGS</th>
                        <th className="px-4 py-3 text-right">Lãi gộp</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3ECE1]">
                  {filteredItems.map((it, idx) => (
                    <tr key={`${it.name}-${it.station}`} className="hover:bg-[#FAF7F2]/60">
                      <td className="px-4 py-3 font-bold text-[#8A796E] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#231914]">{it.name}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#F3ECE1]">
                            <div
                              style={{ width: `${Math.min(100, Math.max(4, it.revenueSharePct))}%` }}
                              className="h-full rounded-full bg-[#DC531F]"
                            />
                          </div>
                          <span className="text-[10.5px] font-semibold text-[#8A796E] tabular-nums">
                            {it.revenueSharePct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                            it.station === 'BAR'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#FCECE4] text-[#DC531F]'
                          }`}
                        >
                          {it.station === 'BAR' ? (
                            <Wine className="h-3 w-3" />
                          ) : (
                            <Flame className="h-3 w-3" />
                          )}
                          {it.station === 'BAR' ? 'Bar' : 'Bếp'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#5E4E45]">
                        {formatVnd(it.unitPrice)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-700">
                        {it.paidQty}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#DC531F]">
                        {it.servingQty}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-extrabold tabular-nums text-[#231914]">
                        {it.totalQty}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-extrabold tabular-nums text-[#231914]">
                        {formatVnd(it.revenue)}
                      </td>
                      {isAdmin && (
                        <>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#746358]">
                            {formatVnd(it.cogs || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold tabular-nums text-emerald-700">
                            {formatVnd(it.profit || 0)}
                            <span className="ml-1 text-[10px] font-bold text-[#8A796E]">
                              ({it.marginPct || 0}%)
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : /* BẢNG 2: LỊCH SỬ GIAO DỊCH */
        filteredTransactions.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#746358]">
            Chưa có giao dịch thanh toán nào trong {data?.dateLabel || 'khoảng này'}.
          </div>
        ) : (
          <div className="divide-y divide-[#F0E6DA]">
            {filteredTransactions.map((tx) => {
              const expanded = Boolean(expandedTxIds[tx.id]);
              const isCash = tx.method === 'CASH';
              return (
                <div key={tx.id}>
                  <div
                    onClick={() =>
                      setExpandedTxIds((prev) => ({ ...prev, [tx.id]: !prev[tx.id] }))
                    }
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) =>
                      e.key === 'Enter' &&
                      setExpandedTxIds((prev) => ({ ...prev, [tx.id]: !prev[tx.id] }))
                    }
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-[#FAF7F2]/70"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-xs font-extrabold text-[#231914]">
                        {tx.orderNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isCash
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {isCash ? (
                          <Banknote className="h-3 w-3" />
                        ) : (
                          <QrCode className="h-3 w-3" />
                        )}
                        {isCash ? 'Tiền mặt' : tx.method}
                      </span>
                      {tx.isDeposit && (
                        <span className="rounded-full bg-[#FCECE4] px-2 py-0.5 text-[10.5px] font-extrabold text-[#DC531F]">
                          Cọc đặt bàn
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#231914]">
                        {tx.tableName}
                        {tx.zone ? ` • ${tx.zone}` : ''}
                      </span>
                      <span className="text-xs text-[#746358]">
                        {new Date(tx.paidAt).toLocaleString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </span>
                      {tx.providerRef && (
                        <span className="font-mono text-[10.5px] text-[#8A796E]">
                          Ref: {tx.providerRef}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-sm font-extrabold tabular-nums text-emerald-700">
                          +{formatVnd(tx.amount)}
                        </div>
                        <div className="text-[10.5px] text-[#8A796E]">
                          {tx.items.length} món
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 text-[#746358] transition-transform ${
                          expanded ? 'rotate-180 text-[#DC531F]' : ''
                        }`}
                      />
                    </div>
                  </div>

                  {expanded && (
                    <div className="border-t border-[#F3ECE1] bg-[#FAF7F2]/60 px-5 py-3.5">
                      <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#746358]">
                        Chi tiết hóa đơn {tx.orderNumber} ({tx.tableName})
                      </div>
                      {tx.items.length === 0 ? (
                        <div className="text-xs text-[#8A796E]">Không có chi tiết món.</div>
                      ) : (
                        <div className="divide-y divide-[#EFE6DA] rounded-2xl border border-[#E8DDD0] bg-white px-3.5 text-xs">
                          {tx.items.map((it, i) => (
                            <div
                              key={`${tx.id}-${i}`}
                              className="flex items-center justify-between py-2"
                            >
                              <span className="font-semibold text-[#231914]">
                                {it.qty}x {it.name}
                              </span>
                              <span className="font-bold tabular-nums text-[#5E4E45]">
                                {formatVnd(it.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
