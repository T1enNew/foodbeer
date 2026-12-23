import { Navigate, Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';
import FullMenuPage from './pages/FullMenuPage';
import BookingPage from './pages/BookingPage';
import LoginPage from './pages/LoginPage';
import CustomerQrPage from './pages/CustomerQrPage';
import QrScanPage from './pages/QrScanPage';
import KdsPrinterPage from './pages/KdsPrinterPage';
import ManagerWorkspacePage from './pages/ManagerWorkspacePage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import ProfilePage from './pages/ProfilePage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/menu" element={<FullMenuPage />} />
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
