import { io, Socket } from 'socket.io-client';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export interface StoredSession {
  token: string;
  user: {
    id: string;
    username: string;
    fullName: string;
    role: 'ADMIN' | 'MANAGER' | 'STAFF' | 'KDS';
  };
}

const SESSION_KEY = 'foodbeer_internal_session';

export function getStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }
}

export function clearStoredSession() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(SESSION_KEY);
  }
}

export function formatNumber(amount: number) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0));
}

export function parseFormattedNumber(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

export function formatVnd(amount: number) {
  return `${formatNumber(amount)}đ`;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers || {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new Error(
      `Không kết nối được tới máy chủ API (${API_URL}). Hãy kiểm tra máy chủ backend hoặc biến môi trường VITE_API_URL.`,
    );
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      (data && (Array.isArray(data.message) ? data.message.join(', ') : data.message)) ||
      `Lỗi ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function uploadImageFile(file: File, token: string): Promise<{ url: string; path: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`${API_URL}/uploads/image`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      (data && (Array.isArray(data.message) ? data.message.join(', ') : data.message)) ||
      `Lỗi tải ảnh (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

export function createRealtimeSocket(): Socket {
  return io(API_URL, {
    transports: ['websocket', 'polling'],
  });
}

export const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  PENDING_UNDO: {
    label: 'Đang đếm ngược',
    color: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  AWAIT_STAFF_CONFIRM: {
    label: 'Chờ NV xác nhận',
    color: 'bg-orange-100 text-orange-800 border-orange-300',
  },
  SENT_TO_KITCHEN: {
    label: 'Đã gửi Bếp/Bar',
    color: 'bg-sky-100 text-sky-800 border-sky-300',
  },
  PREPARING: {
    label: 'Đang chế biến',
    color: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  },
  READY: {
    label: 'Sẵn sàng ra món',
    color: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  SERVED: {
    label: 'Đã lên bàn',
    color: 'bg-[#EFE8DD] text-[#5E4E45] border-[#DDD2C2]',
  },
  VOIDED: {
    label: 'Đã hủy (VOID)',
    color: 'bg-rose-100 text-rose-800 border-rose-300',
  },
};
