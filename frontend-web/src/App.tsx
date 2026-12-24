import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';
import FullMenuPage from './pages/FullMenuPage';
import SpacePage from './pages/SpacePage';
import BookingPage from './pages/BookingPage';
import LoginPage from './pages/LoginPage';
import CustomerQrPage from './pages/CustomerQrPage';
import QrScanPage from './pages/QrScanPage';
import KdsPrinterPage from './pages/KdsPrinterPage';
import ManagerWorkspacePage from './pages/ManagerWorkspacePage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import ProfilePage from './pages/ProfilePage';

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
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/menu" element={<FullMenuPage />} />
      <Route path="/space" element={<SpacePage />} />
      <Route path="/booking" element={<BookingPage />} />
      <Route path="/scan" element={<QrScanPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/menu/:qrToken" element={<CustomerQrPage />} />
      <Route path="/kds" element={<KdsPrinterPage />} />
      <Route path="/manager" element={<ManagerWorkspacePage />} />
      <Route path="/admin" element={<AdminDashboardPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
