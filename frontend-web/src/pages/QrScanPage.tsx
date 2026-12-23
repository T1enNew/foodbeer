import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CameraOff,
  ImagePlus,
  QrCode,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

const SCANNER_ELEMENT_ID = 'foodbeer-qr-reader';

function extractQrToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('/menu/')) {
    return trimmed.split('/menu/').pop()?.split(/[?#]/)[0]?.trim() || '';
  }
  return trimmed;
}

export default function QrScanPage() {
  const navigate = useNavigate();
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handlingRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopCamera = async () => {
    const inst = scannerRef.current;
    if (!inst) {
      setCameraActive(false);
      return;
    }
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
      inst.clear();
    } catch {
      // ignore cleanup errors
    } finally {
      scannerRef.current = null;
      setCameraActive(false);
    }
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleDecodedValue = async (rawValue: string) => {
    if (handlingRef.current) return;
    const token = extractQrToken(rawValue);
    if (!token) {
      setErrorMsg('Mã QR không hợp lệ. Vui lòng quét đúng mã QR đặt trên bàn.');
      return;
    }

    handlingRef.current = true;
    setVerifying(true);
    setErrorMsg(null);
    await stopCamera();

    try {
      await apiFetch(`/tables/public/${encodeURIComponent(token)}`);
      navigate(`/menu/${encodeURIComponent(token)}`);
    } catch (e: any) {
      setErrorMsg(
        e?.message || 'Không tìm thấy mã QR bàn này. Hãy kiểm tra lại mã dán trên bàn.',
      );
      handlingRef.current = false;
    } finally {
      setVerifying(false);
    }
  };

  const startCamera = async () => {
    if (scannerRef.current) {
      await stopCamera();
    }
    // Mở khung camera trước khi khởi động html5-qrcode để element có clientWidth > 0
    // (nếu để display:none, html5-qrcode tạo <video style="width: 0px"> gây màn hình đen trên mobile/web).
    flushSync(() => {
      setErrorMsg(null);
      setCameraStarting(true);
    });
    try {
      const html5Qr = new Html5Qrcode(SCANNER_ELEMENT_ID);
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const size = Math.max(
              160,
              Math.min(240, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72)),
            );
            return { width: size, height: size };
          },
        },
        (decodedText) => {
          void handleDecodedValue(decodedText);
        },
        () => {},
      );
      const videoEl = document.querySelector(`#${SCANNER_ELEMENT_ID} video`);
      if (videoEl) {
        videoEl.setAttribute('playsinline', 'true');
        videoEl.setAttribute('webkit-playsinline', 'true');
      }
      setCameraActive(true);
    } catch {
      await stopCamera();
      setErrorMsg(
        'Không thể mở Camera trên trình duyệt này. Hãy thử mở bằng Safari/Chrome hoặc chọn ảnh mã QR bên dưới.',
      );
      setCameraActive(false);
    } finally {
      setCameraStarting(false);
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setVerifying(true);
    await stopCamera();

    try {
      const tempScanner = new Html5Qrcode('foodbeer-qr-file-decoder');
      const decoded = await tempScanner.scanFile(file, false);
      tempScanner.clear();
      await handleDecodedValue(decoded);
    } catch {
      setErrorMsg('Không đọc được mã QR từ ảnh này. Hãy chọn ảnh rõ nét chứa mã QR của bàn.');
      setVerifying(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#231914]">
      <header className="sticky top-0 z-30 border-b border-[#E8DDD0] bg-[#FAF7F2]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E8DDD0] bg-white px-3 py-1.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Trang chủ
          </Link>
          <span className="font-hand text-2xl font-bold text-[#231914]">
            FoodBeer<span className="text-[#DC531F]">.</span>
          </span>
          <Link
            to="/menu"
            className="rounded-full border border-[#E8DDD0] bg-white px-3 py-1.5 text-xs font-bold text-[#5E4E45] hover:border-[#DC531F] hover:text-[#DC531F]"
          >
            Thực đơn
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DC531F]/20 bg-[#FCECE4] text-[#DC531F]">
            <QrCode className="h-7 w-7" />
          </div>

          <h1 className="mt-3.5 font-display text-xl font-extrabold text-[#231914]">
            Quét mã QR bàn
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#746358]">
            Hướng camera vào mã QR đặt trên bàn để mở thực đơn gọi món trực tiếp.
          </p>

          {/* Hiện khung camera ngay khi bắt đầu mở để html5-qrcode đo được kích thước thật */}
          <div
            className={
              cameraStarting || cameraActive
                ? 'mt-4 overflow-hidden rounded-2xl border border-[#E8DDD0] bg-black'
                : 'hidden'
            }
          >
            <div
              id={SCANNER_ELEMENT_ID}
              className="min-h-[260px] w-full [&_video]:!h-auto [&_video]:!w-full [&_video]:object-cover"
            />
          </div>
          <div id="foodbeer-qr-file-decoder" className="hidden" />

          <div className="mt-5 space-y-2.5">
            {!cameraActive ? (
              <button
                type="button"
                disabled={cameraStarting || verifying}
                onClick={startCamera}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#DC531F] px-4 py-3 text-sm font-bold text-white shadow-sm shadow-[#DC531F]/25 transition hover:bg-[#C14515] disabled:opacity-60"
              >
                <Camera className="h-4 w-4" />
                {cameraStarting ? 'Đang mở camera...' : 'Mở Camera quét QR'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopCamera()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#231914] px-4 py-3 text-sm font-bold text-white transition hover:bg-black"
              >
                <CameraOff className="h-4 w-4" /> Tắt Camera
              </button>
            )}

            <button
              type="button"
              disabled={verifying}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E8DDD0] bg-[#FAF7F2] px-3 py-2.5 text-xs font-bold text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F] disabled:opacity-60"
            >
              <ImagePlus className="h-3.5 w-3.5" /> Chọn ảnh mã QR từ thiết bị
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleScanImageFile}
              className="hidden"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}
      </main>
    </div>
  );
}
