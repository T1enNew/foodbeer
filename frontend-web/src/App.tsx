import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import HomePage from './pages/HomePage';
import FullMenuPage from './pages/FullMenuPage';
import SpacePage from './pages/SpacePage';
import BookingPage from './pages/BookingPage';
import MemberPage from './pages/MemberPage';
import LoginPage from './pages/LoginPage';
import CustomerQrPage from './pages/CustomerQrPage';
import QrScanPage from './pages/QrScanPage';
import KdsPrinterPage from './pages/KdsPrinterPage';
import StaffWorkspacePage from './pages/StaffWorkspacePage';
import ManagerWorkspacePage from './pages/ManagerWorkspacePage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import ProfilePage from './pages/ProfilePage';
import {
  clearCustomerSession,
  clearStoredSession,
  createRealtimeSocket,
  getCustomerSession,
  getStoredSession,
  SessionRevokedDetail,
  setKickedNotice,
  subscribeCrossTabClaims,
} from './lib/api';

const INTERNAL_ROUTES = ['/admin', '/manager', '/staff', '/kds', '/profile'];

function GlobalSessionGuard() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const evictInternal = (reason: string) => {
      if (!getStoredSession()) return;
      clearStoredSession(false);
      setKickedNotice('INTERNAL', reason);
      if (INTERNAL_ROUTES.some((p) => location.pathname.startsWith(p))) {
        navigate('/login', { replace: true });
      }
    };

    const evictCustomer = (reason: string) => {
      if (!getCustomerSession()) return;
      setKickedNotice('CUSTOMER', reason);
      clearCustomerSession(false);
      if (location.pathname.startsWith('/member')) {
        navigate('/login', { replace: true });
      }
    };

    // 1. Chặn mở nhiều tab trên CÙNG trình duyệt (BroadcastChannel + storage ping)
    const unsubTabs = subscribeCrossTabClaims((claim) => {
      if (claim.scope === 'INTERNAL') {
        const cur = getStoredSession();
        if (cur && cur.user.id === claim.userId) {
          evictInternal(
            'Tài khoản đã được đăng nhập ở một tab khác. Phiên này đã tự động đăng xuất.',
          );
        }
      } else if (claim.scope === 'CUSTOMER') {
        const cur = getCustomerSession();
        if (cur && cur.customer.id === claim.userId) {
          evictCustomer(
            'Tài khoản thành viên đang được sử dụng ở một tab trình duyệt khác.',
          );
        }
      }
    });

    // 2. Xử lý khi API trả về 401 SESSION_REPLACED
    const onApiRevoked = (ev: Event) => {
      const detail = (ev as CustomEvent<SessionRevokedDetail>).detail;
      if (!detail) return;
      if (detail.scope === 'INTERNAL') evictInternal(detail.reason);
      else evictCustomer(detail.reason);
    };
    window.addEventListener('foodbeer:session-revoked', onApiRevoked);

    // 3. Realtime Socket đá phiên cũ tức thì khi đăng nhập từ trình duyệt / máy khác
    const socket = createRealtimeSocket();
    socket.on('session:revoked', (payload: any) => {
      if (!payload || payload.platform !== 'WEB') return;
      if (payload.accountType === 'CUSTOMER') {
        const cur = getCustomerSession();
        if (cur && cur.customer.id === payload.userId && cur.sessionId !== payload.activeSid) {
          evictCustomer(
            payload.reason ||
              'Tài khoản thành viên vừa đăng nhập ở trình duyệt khác. Phiên này đã đăng xuất.',
          );
        }
      } else {
        const cur = getStoredSession();
        if (cur && cur.user.id === payload.userId && cur.sessionId !== payload.activeSid) {
          evictInternal(
            payload.reason ||
              'Tài khoản vừa đăng nhập ở trình duyệt / thiết bị Web khác. Phiên này đã tự động đăng xuất.',
          );
        }
      }
    });

    return () => {
      unsubTabs();
      window.removeEventListener('foodbeer:session-revoked', onApiRevoked);
      socket.disconnect();
    };
  }, [location.pathname, navigate]);

  return null;
}

export default function App() {
  // Hỗ trợ nhấn phím Esc để đóng nhanh mọi Modal / Drawer / Popup đang mở (lớp trên cùng)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const overlays = Array.from(
        document.querySelectorAll<HTMLElement>('div.fixed.inset-0.z-50'),
      ).filter((el) => {
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
      });
      const topOverlay = overlays[overlays.length - 1];
      if (topOverlay) {
        e.preventDefault();
        topOverlay.click();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <GlobalSessionGuard />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/menu" element={<FullMenuPage />} />
        <Route path="/space" element={<SpacePage />} />
        <Route path="/booking" element={<BookingPage />} />
        <Route path="/member" element={<MemberPage />} />
        <Route path="/scan" element={<QrScanPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/menu/:qrToken" element={<CustomerQrPage />} />
        <Route path="/kds" element={<KdsPrinterPage />} />
        <Route path="/staff" element={<StaffWorkspacePage />} />
        <Route path="/manager" element={<ManagerWorkspacePage />} />
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
