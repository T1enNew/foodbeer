import { Link } from 'react-router-dom';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Building2,
  Clock,
  FileText,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getCustomerSession } from '@/lib/api';

type PolicyKey = 'BOOKING' | 'PRIVACY' | 'MEMBER' | null;

const POLICY_CONTENT: Record<
  Exclude<PolicyKey, null>,
  { title: string; updated: string; sections: Array<{ heading: string; body: string }> }
> = {
  BOOKING: {
    title: 'Chính sách Đặt bàn, Cọc & Hoàn hủy',
    updated: 'Áp dụng toàn hệ thống FoodBeer',
    sections: [
      {
        heading: '1. Đặt bàn tiêu chuẩn (0đ cọc)',
        body: 'Bàn được giữ trong 15 phút kể từ giờ hẹn đã xác nhận. Quý khách có thể thay đổi giờ hoặc hủy miễn phí bất kỳ lúc nào trước giờ đến qua mục Tra cứu đặt bàn hoặc Hotline.',
      },
      {
        heading: '2. Đặt bàn kèm chọn món trước (Cọc VietQR 30%)',
        body: 'Khoản đặt cọc 30% được khấu trừ trực tiếp vào tổng hóa đơn khi thanh toán tại bàn. Bếp sẽ sơ chế nguyên liệu tươi trước giờ hẹn để món ra đúng nhịp khi đoàn đến.',
      },
      {
        heading: '3. Quy định hoàn cọc',
        body: 'Hủy trước giờ hẹn từ 2 tiếng trở lên: hoàn 100% tiền cọc. Trong vòng 2 tiếng trước giờ hẹn, nguyên liệu đã được bếp chuẩn bị nên khoản cọc không hoàn lại (hỗ trợ dời giờ 1 lần trong ngày khi báo trước qua Hotline).',
      },
    ],
  },
  PRIVACY: {
    title: 'Chính sách Bảo mật Thông tin Khách hàng',
    updated: 'Tiêu chuẩn bảo vệ dữ liệu cá nhân',
    sections: [
      {
        heading: '1. Phạm vi thu thập',
        body: 'FoodBeer chỉ thu thập họ tên, số điện thoại và email (nếu cung cấp) nhằm phục vụ việc xác nhận đặt bàn, tích điểm thành viên, xuất hóa đơn VAT và chăm sóc khách hàng.',
      },
      {
        heading: '2. Cam kết bảo mật',
        body: 'Thông tin cá nhân và lịch sử giao dịch được mã hóa, lưu trữ bảo mật và tuyệt đối không chia sẻ, mua bán cho bên thứ ba ngoài mục đích vận hành dịch vụ.',
      },
      {
        heading: '3. Quyền kiểm soát của khách hàng',
        body: 'Quý khách có quyền xem, cập nhật thông tin hoặc yêu cầu xóa tài khoản hội viên bất cứ lúc nào thông qua kênh CSKH chính thức của FoodBeer.',
      },
    ],
  },
  MEMBER: {
    title: 'Điều khoản Chương trình Hội viên FoodBeer Club',
    updated: 'Quyền lợi tích điểm & thăng hạng',
    sections: [
      {
        heading: '1. Tích điểm hóa đơn',
        body: 'Mỗi 10.000đ thanh toán thực tế được quy đổi thành 1 điểm thưởng. Thành viên Hạng Bạc (+10%), Hạng Vàng (+20%) và Hạng VIP (+30%) nhận thêm hệ số điểm thưởng tương ứng.',
      },
      {
        heading: '2. Thăng hạng trọn đời',
        body: 'Hạng thành viên được tính theo tổng điểm tích lũy trọn đời (Bạc: 100đ, Vàng: 300đ, VIP: 700đ). Việc đổi điểm lấy Voucher không làm giảm hạng thành viên hiện tại.',
      },
      {
        heading: '3. Sử dụng Voucher',
        body: 'Voucher đổi từ điểm có hiệu lực 30 ngày kể từ ngày phát hành, áp dụng trực tiếp khi thanh toán tại bàn theo giá trị đơn tối thiểu của từng mã.',
      },
    ],
  },
};

export default function SiteFooter() {
  const [policyModal, setPolicyModal] = useState<PolicyKey>(null);
  const memberSession = getCustomerSession();
  const accountLink = memberSession ? '/member' : '/login';

  return (
    <footer className="mt-10 border-t border-[#2A211C] bg-[#140F0C] text-[#EFE7DE]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Dải đầu Footer: Định vị thương hiệu + CTA Đặt bàn / Đặt tiệc doanh nghiệp */}
        <div className="flex flex-col justify-between gap-5 border-b border-white/10 py-8 md:flex-row md:items-center">
          <div className="max-w-xl">
            <Link to="/" className="inline-flex items-baseline gap-2">
              <span className="font-hand text-3xl font-bold text-white">
                FoodBeer<span className="text-[#DC531F]">.</span>
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                Craft Beer &amp; Kitchen
              </span>
            </Link>
            <p className="mt-2 text-xs leading-relaxed text-white/65 sm:text-[13px]">
              Chuỗi không gian bia thủ công &amp; bếp nướng than hoa — phục vụ chuẩn mực cho thực
              khách cá nhân, tiệc công ty và sự kiện doanh nghiệp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/booking"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#DC531F] px-4 text-xs font-semibold text-white shadow-sm shadow-[#DC531F]/25 transition hover:bg-[#B94114]"
            >
              Đặt bàn trực tuyến <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <a
              href="tel:0989022785"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-4 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-white/10"
            >
              <Phone className="h-3.5 w-3.5 text-[#F4A07B]" />
              0989 022 785
            </a>
          </div>
        </div>

        {/* Lưới 4 cột doanh nghiệp cân đối toàn chiều ngang */}
        <div className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Cột 1 (4/12): Pháp nhân & Địa chỉ trụ sở */}
          <div className="space-y-3 lg:col-span-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
              Thông tin doanh nghiệp
            </div>
            <div className="text-sm font-semibold text-white">
              Hệ thống Ẩm thực &amp; Bia thủ công FoodBeer
            </div>
            <ul className="space-y-2.5 text-xs leading-relaxed text-white/70">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4A07B]" />
                <span>6A Số 494, P. Tăng Nhơn Phú, Hồ Chí Minh, Việt Nam</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#F4A07B]" />
                <a href="mailto:tiensoaica69@gmail.com" className="transition hover:text-white">
                  tiensoaica69@gmail.com
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4A07B]" />
                <span>Hỗ trợ xuất hóa đơn VAT điện tử cho tiệc công ty &amp; đối tác doanh nghiệp</span>
              </li>
            </ul>
          </div>

          {/* Cột 2 (3/12): Dịch vụ & Trải nghiệm */}
          <div className="lg:col-span-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
              Dịch vụ &amp; Trải nghiệm
            </div>
            <ul className="mt-3 space-y-2.5 text-xs font-medium text-white/75">
              <li>
                <Link to="/menu" className="transition hover:text-white">
                  Thực đơn món ăn &amp; Bia thủ công
                </Link>
              </li>
              <li>
                <Link to="/space" className="transition hover:text-white">
                  Không gian &amp; Phòng VIP
                </Link>
              </li>
              <li>
                <Link to="/booking" className="transition hover:text-white">
                  Đặt bàn &amp; Tổ chức tiệc nhóm
                </Link>
              </li>
              <li>
                <Link to={accountLink} className="transition hover:text-white">
                  {memberSession ? 'Hội viên FoodBeer Club' : 'Đăng nhập / Hội viên Club'}
                </Link>
              </li>
              <li>
                <Link to="/scan" className="transition hover:text-white">
                  Quét mã QR gọi món tại bàn
                </Link>
              </li>
            </ul>
          </div>

          {/* Cột 3 (3/12): Giờ hoạt động & Tiện ích */}
          <div className="lg:col-span-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
              Giờ phục vụ
            </div>
            <div className="mt-3 space-y-2.5 text-xs text-white/75">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="inline-flex items-center gap-1.5 text-white/60">
                  <Clock className="h-3.5 w-3.5 text-[#F4A07B]" /> Thứ 2 – Thứ 6
                </span>
                <span className="font-semibold tabular-nums text-white">10:00 – 23:30</span>
              </div>
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-white/60">Thứ 7, CN &amp; Lễ</span>
                <span className="font-semibold tabular-nums text-white">10:00 – 00:00</span>
              </div>
              <div className="pt-1 text-[11.5px] leading-relaxed text-white/60">
                Bãi giữ xe ô tô &amp; xe máy miễn phí ngay mặt tiền. Nhận đặt tiệc đoàn từ 10 – 60
                khách.
              </div>
            </div>
          </div>

          {/* Cột 4 (2/12): Chính sách & Hỗ trợ */}
          <div className="lg:col-span-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
              Chính sách
            </div>
            <ul className="mt-3 space-y-2.5 text-xs font-medium text-white/75">
              <li>
                <button
                  type="button"
                  onClick={() => setPolicyModal('BOOKING')}
                  className="text-left transition hover:text-white"
                >
                  Đặt cọc &amp; Hoàn hủy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setPolicyModal('MEMBER')}
                  className="text-left transition hover:text-white"
                >
                  Quy định Hội viên
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setPolicyModal('PRIVACY')}
                  className="text-left transition hover:text-white"
                >
                  Bảo mật thông tin
                </button>
              </li>
              <li>
                <Link to="/booking?mode=LOOKUP" className="transition hover:text-white">
                  Tra cứu đơn đặt bàn
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Thanh pháp lý & bản quyền cuối trang */}
        <div className="flex flex-col items-start justify-between gap-3 border-t border-white/10 py-5 text-[11.5px] text-white/45 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>© {new Date().getFullYear()} FoodBeer Craft Beer &amp; Kitchen. Bảo lưu mọi quyền.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-white/55">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Thanh toán VietQR an toàn
            </span>
            <Link to="/login" className="text-white/55 transition hover:text-white">
              Cổng đăng nhập
            </Link>
          </div>
        </div>
      </div>

      {/* Modal đọc Chính sách gọn sắc (không link chết) */}
      {policyModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPolicyModal(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#18120E]/65 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-panel-in w-full max-w-lg overflow-hidden rounded-xl border border-[#EAE2D7] bg-white text-[#1C1613] shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#EFE8DF] px-5 py-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#DC531F]">
                    <FileText className="h-3.5 w-3.5" /> {POLICY_CONTENT[policyModal].updated}
                  </div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#1C1613]">
                    {POLICY_CONTENT[policyModal].title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPolicyModal(null)}
                  aria-label="Đóng"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#5C4F46] hover:bg-[#EFE7DC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[70vh] space-y-4 overflow-y-auto px-5 py-4 text-sm">
                {POLICY_CONTENT[policyModal].sections.map((sec) => (
                  <div key={sec.heading}>
                    <div className="text-xs font-semibold text-[#1C1613]">{sec.heading}</div>
                    <p className="mt-1 text-xs leading-relaxed text-[#5C4F46]">{sec.body}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-[#EFE8DF] bg-[#FDFBF8] px-5 py-3 text-right">
                <button
                  type="button"
                  onClick={() => setPolicyModal(null)}
                  className="h-9 rounded-lg bg-[#1C1613] px-4 text-xs font-semibold text-white transition hover:bg-[#DC531F]"
                >
                  Đã hiểu
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </footer>
  );
}
