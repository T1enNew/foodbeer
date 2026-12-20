# FoodBeer — Hệ thống Đặt món Hybrid & Quản lý Vận hành Quán ăn

Triển khai theo tài liệu đặc tả **SRS-FNB-2026-v1.0** (4 Roles: Khách hàng, Nhân viên, Quản lý, Admin) kèm **Web KDS Bếp/Bar** & **Virtual Thermal Printer 80mm** cho môi trường phát triển không cần máy in nhiệt vật lý.

## Cấu trúc thư mục chuẩn BE / FE

```text
foodbeer/
├── backend/              # BE: NestJS Modular Monolith + Prisma + BullMQ + Socket.IO (Port 4000)
│   ├── prisma/           # Schema 14 bảng & Seed dữ liệu quán mẫu
│   └── src/              # Modules: auth, tables, menu, orders, payments, print, admin, audit, realtime
├── frontend-web/         # FE Web: React + Vite + React Router + Tailwind CSS (Port 5173)
│   └── src/pages/
│       ├── HomePage.tsx           # Trung tâm điều hướng 4 vai trò
│       ├── CustomerQrPage.tsx     # Web-App QR Khách hàng (0 PIN, Undo 20s, VietQR)
│       ├── KdsPrinterPage.tsx     # KDS Bếp/Bar Realtime + Máy in nhiệt ảo 80mm
│       └── AdminDashboardPage.tsx # Dashboard Quản lý/Admin, Duyệt ngoại lệ, COGS, Audit Log
├── frontend-mobile/      # FE Mobile: Flutter (iOS & Android) — App nội bộ gộp Nhân viên + Quản lý
│   └── lib/
│       ├── main.dart
│       ├── core/api_client.dart
│       └── screens/               # login_screen, main_shell, table_detail_screen
└── docker-compose.yml    # PostgreSQL 16 (port 5433) + Redis 7 (port 6380)
```

## Tài khoản Demo (đã seed sẵn)

| Vai trò | Tên đăng nhập | Mật khẩu |
| :--- | :--- | :--- |
| **Admin (Chủ quán)** | `admin` | `123456` |
| **Quản lý (Manager)** | `manager` | `123456` |
| **Nhân viên (Staff)** | `staff1` | `123456` |
| **Bếp / Bar (KDS)** | `kitchen` | `123456` |

## Lệnh chạy nhanh

```bash
# 1. Bật PostgreSQL (5433) & Redis (6380)
npm run infra:up

# 2. Chạy Backend (http://localhost:4000 | Swagger: http://localhost:4000/docs)
npm run be:dev

# 3. Chạy Frontend Web (http://localhost:5173)
npm run fe:web:dev

# 4. Chạy Frontend Mobile Flutter (iOS Simulator & Android Emulator)
cd frontend-mobile && flutter run
```
