import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { FloorTable } from './VisualFloorPlan';

type PrintLayout = 'mica_a4' | 'sticker_a4' | 'thermal_80';

interface Props {
  token: string;
  tables: FloorTable[];
  isManager: boolean;
  onRefresh: () => void;
  onFlash: (msg: string) => void;
}

export default function ManagerQrPrintModule({
  token,
  tables,
  isManager,
  onRefresh,
  onFlash,
}: Props) {
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<PrintLayout>('mica_a4');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [printingBulk, setPrintingBulk] = useState(false);

  const activeTables = useMemo(
    () => tables.filter((t) => t.status !== 'DISABLED'),
    [tables],
  );

  const zones = useMemo(
    () => Array.from(new Set(activeTables.map((t) => t.zone))),
    [activeTables],
  );

  const filteredTables = useMemo(() => {
    return activeTables.filter((t) => {
      if (zoneFilter !== 'ALL' && t.zone !== zoneFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          t.name.toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q) ||
          t.zone.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [activeTables, zoneFilter, search]);

  const selectedTables = useMemo(
    () => activeTables.filter((t) => selectedIds[t.id]),
    [activeTables, selectedIds],
  );

  const buildTableUrl = (qrToken: string) =>
    `${window.location.origin}/menu/${qrToken}`;

  // Sinh ảnh QR cục bộ siêu nét (không lỗi CORS khi in A4 hoặc tải ảnh PNG)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const t of activeTables) {
        try {
          next[t.id] = await QRCode.toDataURL(buildTableUrl(t.qrToken), {
            width: 420,
            margin: 2,
            color: { dark: '#231914', light: '#FFFFFF' },
          });
        } catch {
          // ignore
        }
      }
      if (!cancelled) setQrMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTables]);

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const selectAllFiltered = () => {
    const next = { ...selectedIds };
    filteredTables.forEach((t) => {
      next[t.id] = true;
    });
    setSelectedIds(next);
  };

  const clearSelection = () => setSelectedIds({});

  const copyLink = async (t: FloorTable) => {
    const url = buildTableUrl(t.qrToken);
    await navigator.clipboard.writeText(url);
    onFlash(`Đã sao chép link QR của ${t.name}: ${url}`);
  };

  const regenerateQr = async (t: FloorTable) => {
    if (
      !window.confirm(
        `Đổi mã QR mới cho ${t.name}? Mã QR cũ đang dán trên bàn sẽ ngừng hoạt động — bạn cần in lại mã mới.`,
      )
    ) {
      return;
    }
    setBusyId(t.id);
    try {
      await apiFetch(`/tables/${t.id}/regenerate-qr`, { method: 'POST', token });
      onFlash(`Đã cấp mã QR mới cho ${t.name}!`);
      onRefresh();
    } catch (e: any) {
      onFlash(`Lỗi đổi mã QR: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const sendToThermalPrinter = async (targetTables: FloorTable[]) => {
    if (targetTables.length === 0) return;
    setPrintingBulk(true);
    try {
      for (const t of targetTables) {
        await apiFetch(`/tables/${t.id}/print-qr`, {
          method: 'POST',
          token,
          body: JSON.stringify({ originUrl: window.location.origin }),
        });
      }
      onFlash(
        targetTables.length === 1
          ? `Đã gửi phiếu mã QR ${targetTables[0].name} sang hàng đợi Máy in nhiệt 80mm!`
          : `Đã gửi ${targetTables.length} phiếu mã QR sang Máy in nhiệt 80mm!`,
      );
    } catch (e: any) {
      onFlash(`Lỗi gửi máy in 80mm: ${e.message}`);
    } finally {
      setPrintingBulk(false);
    }
  };

  // Tải ảnh thẻ QR bàn thương hiệu FoodBeer (.png) siêu sắc nét
  const downloadBrandedPng = async (t: FloorTable) => {
    const qrUrl =
      qrMap[t.id] ||
      (await QRCode.toDataURL(buildTableUrl(t.qrToken), {
        width: 520,
        margin: 2,
        color: { dark: '#231914', light: '#FFFFFF' },
      }));

    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 980;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Nền kem ấm
    ctx.fillStyle = '#FAF7F2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Khung thẻ trắng bo góc
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E6DDD0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(36, 36, 688, 908, 44);
    ctx.fill();
    ctx.stroke();

    // Dải đầu Espresso
    ctx.fillStyle = '#231914';
    ctx.beginPath();
    ctx.roundRect(36, 36, 688, 178, [44, 44, 0, 0]);
    ctx.fill();

    // Logo FoodBeer.
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 900 54px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('FoodBeer.', 380, 114);

    // Khu vực
    ctx.fillStyle = '#FFA577';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${t.zone.toUpperCase()}  •  ${t.capacity} CHỖ`, 380, 168);

    // Tên bàn nổi bật
    ctx.fillStyle = '#231914';
    ctx.font = '900 58px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.name, 380, 294);

    // Khung QR
    ctx.fillStyle = '#FFF8F3';
    ctx.strokeStyle = '#F2CEB8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(140, 330, 480, 480, 32);
    ctx.fill();
    ctx.stroke();

    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('QR load error'));
      img.src = qrUrl;
    });
    ctx.drawImage(img, 168, 358, 424, 424);

    // Hướng dẫn quét
    ctx.fillStyle = '#DC531F';
    ctx.font = '800 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('QUÉT MÃ QR ĐỂ GỌI MÓN TẠI BÀN', 380, 864);

    ctx.fillStyle = '#746358';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${t.code} • ${t.qrToken}`, 380, 906);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `FoodBeer-QR-${t.code || t.name.replace(/\s+/g, '-')}.png`;
    a.click();
    onFlash(`Đã tải ảnh thẻ QR của ${t.name}!`);
  };

  // Mở cửa sổ in sạch A4 / Tem dán / 80mm và gọi hộp thoại In của máy
  const openPrintWindow = async (targetTables: FloorTable[]) => {
    if (targetTables.length === 0) {
      onFlash('Vui lòng chọn ít nhất 1 bàn để in mã QR.');
      return;
    }

    const encodedList = await Promise.all(
      targetTables.map(async (t) => ({
        table: t,
        qrDataUrl:
          qrMap[t.id] ||
          (await QRCode.toDataURL(buildTableUrl(t.qrToken), {
            width: 420,
            margin: 2,
            color: {
              dark: layout === 'thermal_80' ? '#000000' : '#231914',
              light: '#FFFFFF',
            },
          })),
      })),
    );

    const win = window.open('', '_blank', 'width=960,height=780');
    if (!win) {
      onFlash('Trình duyệt đang chặn cửa sổ bật lên (pop-up) — vui lòng cho phép để in.');
      return;
    }

    const isThermal = layout === 'thermal_80';
    const isSticker = layout === 'sticker_a4';

    const cardsHtml = encodedList
      .map(
        ({ table: t, qrDataUrl }) => `
        <div class="card">
          <div class="card-head">
            <div class="brand">FoodBeer<span>.</span></div>
            <div class="zone">${t.zone} • ${t.capacity} chỗ</div>
          </div>
          <div class="card-body">
            <div class="table-name">${t.name}</div>
            <div class="qr-wrap">
              <img src="${qrDataUrl}" alt="QR ${t.name}" />
            </div>
            <div class="cta">Quét mã QR để xem thực đơn &amp; gọi món</div>
            <div class="meta">${t.code} • ${t.qrToken}</div>
          </div>
        </div>
      `,
      )
      .join('');

    win.document.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>In mã QR Bàn — FoodBeer (${targetTables.length} bàn)</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f5f2ed;
      color: #231914;
      padding: ${isThermal ? '8mm' : '12mm'};
    }
    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      max-width: ${isThermal ? '80mm' : '210mm'};
      margin: 0 auto 14px;
      padding: 10px 14px;
      background: #231914;
      color: #fff;
      border-radius: 12px;
      font-size: 13px;
    }
    .toolbar button {
      background: #DC531F;
      color: #fff;
      border: none;
      padding: 8px 16px;
      border-radius: 8px;
      font-weight: 700;
      cursor: pointer;
    }
    .grid {
      display: grid;
      grid-template-columns: ${
        isThermal
          ? '1fr'
          : isSticker
          ? 'repeat(3, 1fr)'
          : 'repeat(2, 1fr)'
      };
      gap: ${isThermal ? '10mm' : isSticker ? '6mm' : '10mm'};
      max-width: ${isThermal ? '76mm' : '190mm'};
      margin: 0 auto;
    }
    .card {
      background: #fff;
      border: 1.5px dashed ${isThermal ? '#000' : '#D4C7B8'};
      border-radius: ${isThermal ? '6px' : '18px'};
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
      text-align: center;
    }
    .card-head {
      background: ${isThermal ? '#fff' : '#231914'};
      color: ${isThermal ? '#000' : '#fff'};
      border-bottom: ${isThermal ? '1px solid #000' : 'none'};
      padding: ${isSticker ? '8px 6px' : '12px 10px'};
    }
    .brand {
      font-size: ${isSticker ? '17px' : '24px'};
      font-weight: 900;
      font-style: italic;
      letter-spacing: -0.4px;
    }
    .brand span { color: ${isThermal ? '#000' : '#DC531F'}; }
    .zone {
      margin-top: 2px;
      font-size: ${isSticker ? '9.5px' : '11px'};
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      opacity: ${isThermal ? '0.85' : '0.8'};
    }
    .card-body {
      padding: ${isSticker ? '10px 8px 12px' : '16px 14px 18px'};
    }
    .table-name {
      font-size: ${isSticker ? '18px' : '26px'};
      font-weight: 900;
      margin-bottom: ${isSticker ? '6px' : '10px'};
    }
    .qr-wrap {
      display: inline-block;
      padding: ${isSticker ? '5px' : '10px'};
      border-radius: 14px;
      border: 1.5px solid ${isThermal ? '#000' : '#F2CEB8'};
      background: ${isThermal ? '#fff' : '#FFF8F3'};
    }
    .qr-wrap img {
      display: block;
      width: ${isThermal ? '48mm' : isSticker ? '34mm' : '56mm'};
      height: ${isThermal ? '48mm' : isSticker ? '34mm' : '56mm'};
    }
    .cta {
      margin-top: ${isSticker ? '6px' : '10px'};
      font-size: ${isSticker ? '10px' : '12.5px'};
      font-weight: 800;
      color: ${isThermal ? '#000' : '#DC531F'};
    }
    .meta {
      margin-top: 4px;
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: ${isSticker ? '8.5px' : '10px'};
      color: #6B5B51;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      @page {
        size: ${isThermal ? '80mm auto' : 'A4 portrait'};
        margin: ${isThermal ? '2mm' : '10mm'};
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Sẵn sàng in ${targetTables.length} mã QR bàn (${
      isThermal ? 'Khổ nhiệt 80mm' : isSticker ? 'A4 — 9 tem/trang' : 'A4 — 4 thẻ mica/trang'
    })</span>
    <button onclick="window.print()">In ngay</button>
  </div>
  <div class="grid">${cardsHtml}</div>
  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 250); };
  </script>
</body>
</html>`);
    win.document.close();
  };

  const tablesToPrint = selectedTables.length > 0 ? selectedTables : filteredTables;

  return (
    <div className="space-y-5">
      {/* Thanh điều khiển in ấn & chọn mẫu khổ giấy */}
      <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FCECE4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#DC531F]">
              <QrCode className="h-3.5 w-3.5" /> Trạm in mã QR Bàn
            </div>
            <h2 className="mt-1.5 font-display text-lg font-extrabold text-[#231914]">
              In hàng loạt thẻ QR để bàn &amp; phiếu máy in 80mm
            </h2>
            <p className="mt-0.5 text-xs text-[#746358]">
              Mỗi bàn có một mã QR cố định. Chọn mẫu khổ in bên dưới rồi in trực tiếp A4/PDF, tải
              ảnh PNG hoặc gửi sang máy in nhiệt 80mm.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={printingBulk || tablesToPrint.length === 0}
              onClick={() => void sendToThermalPrinter(tablesToPrint)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#DC531F]" />
              Gửi máy in 80mm ({tablesToPrint.length})
            </button>
            <button
              type="button"
              disabled={tablesToPrint.length === 0}
              onClick={() => void openPrintWindow(tablesToPrint)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC531F] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm shadow-[#DC531F]/25 transition hover:bg-[#B94114] disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              {selectedTables.length > 0
                ? `In ${selectedTables.length} bàn đã chọn`
                : `In tất cả (${filteredTables.length} bàn)`}
            </button>
          </div>
        </div>

        {/* Chọn mẫu khổ in + bộ lọc khu vực */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F0E6DA] pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['mica_a4', 'Thẻ mica A4 (4 thẻ/trang)'],
                ['sticker_a4', 'Tem dán nhỏ A4 (9 tem/trang)'],
                ['thermal_80', 'Phiếu in nhiệt 80mm'],
              ] as [PrintLayout, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLayout(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  layout === key
                    ? 'bg-[#231914] text-white'
                    : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
            >
              Chọn tất cả ({filteredTables.length})
            </button>
            {selectedTables.length > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11.5px] font-bold text-rose-700 hover:bg-rose-100"
              >
                Bỏ chọn ({selectedTables.length})
              </button>
            )}
          </div>
        </div>

        {/* Lọc khu vực & tìm kiếm */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setZoneFilter('ALL')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                zoneFilter === 'ALL'
                  ? 'bg-[#DC531F] text-white'
                  : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
              }`}
            >
              Tất cả khu ({activeTables.length})
            </button>
            {zones.map((z) => {
              const count = activeTables.filter((t) => t.zone === z).length;
              return (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoneFilter(z)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    zoneFilter === z
                      ? 'bg-[#DC531F] text-white'
                      : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                  }`}
                >
                  {z} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A897D]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên bàn, mã bàn..."
              className="w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] py-2 pl-9 pr-3 text-xs font-medium outline-none focus:border-[#DC531F] focus:bg-white"
            />
          </div>
        </div>
      </div>

      {/* Lưới thẻ QR từng bàn */}
      {filteredTables.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-14 text-center text-sm text-[#746358]">
          Không tìm thấy bàn nào khớp bộ lọc.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTables.map((t) => {
            const checked = Boolean(selectedIds[t.id]);
            const isBusy = busyId === t.id;
            return (
              <div
                key={t.id}
                className={`flex flex-col justify-between overflow-hidden rounded-3xl border bg-white transition ${
                  checked
                    ? 'border-[#DC531F] ring-2 ring-[#DC531F]/20'
                    : 'border-[#E8DDD0] hover:border-[#CBBCA9]'
                }`}
              >
                {/* Header chọn bàn */}
                <div
                  onClick={() => toggleSelect(t.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && toggleSelect(t.id)}
                  className="flex cursor-pointer items-center justify-between border-b border-[#F3ECE1] bg-[#FAF7F2]/70 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-display text-base font-extrabold text-[#231914]">
                      {t.name}
                    </div>
                    <div className="text-[11px] font-semibold text-[#746358]">
                      {t.zone} • {t.capacity} chỗ
                    </div>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                      checked
                        ? 'border-[#DC531F] bg-[#DC531F] text-white'
                        : 'border-[#D5C8B8] bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </div>

                {/* Khung QR */}
                <div className="flex flex-col items-center p-4">
                  <div className="rounded-2xl border border-[#F0E2D4] bg-[#FFF8F3] p-2.5">
                    {qrMap[t.id] ? (
                      <img
                        src={qrMap[t.id]}
                        alt={`QR ${t.name}`}
                        className="h-36 w-36 rounded-lg bg-white"
                      />
                    ) : (
                      <div className="flex h-36 w-36 items-center justify-center text-xs text-[#9A897D]">
                        Đang tạo QR...
                      </div>
                    )}
                  </div>
                  <div className="mt-2 max-w-full truncate font-mono text-[10.5px] font-semibold text-[#8A796E]">
                    {t.qrToken}
                  </div>
                </div>

                {/* Thanh nút thao tác nhanh */}
                <div className="grid grid-cols-2 gap-1.5 border-t border-[#F3ECE1] bg-[#FAF7F2]/50 p-3">
                  <button
                    type="button"
                    onClick={() => void openPrintWindow([t])}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#231914] py-2 text-[11.5px] font-bold text-white hover:bg-black"
                  >
                    <Printer className="h-3.5 w-3.5" /> In thẻ
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadBrandedPng(t)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#DFD4C5] bg-white py-2 text-[11.5px] font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                  >
                    <Download className="h-3.5 w-3.5" /> Tải PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyLink(t)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E6DDD0] bg-white py-1.5 text-[11px] font-semibold text-[#5E4E45] hover:bg-[#FAF7F2]"
                  >
                    <Copy className="h-3 w-3" /> Copy link
                  </button>
                  {isManager ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void regenerateQr(t)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} /> Đổi QR
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void sendToThermalPrinter([t])}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E6DDD0] bg-white py-1.5 text-[11px] font-semibold text-[#DC531F] hover:bg-[#FCECE4]"
                    >
                      <Printer className="h-3 w-3" /> In 80mm
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
