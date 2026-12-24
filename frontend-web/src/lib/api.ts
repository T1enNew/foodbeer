import { io, Socket } from 'socket.io-client';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export interface StoredSession {
  token: string;
  sessionId?: string;
  user: {
    id: string;
    username: string;
    fullName: string;
    role: 'ADMIN' | 'MANAGER' | 'STAFF' | 'KDS';
  };
}

export interface StoredCustomerSession {
  token: string;
  sessionId?: string;
  customer: {
    id: string;
    phone: string;
    fullName: string;
    email?: string | null;
    points: number;
    lifetimePoints: number;
    tier: 'MEMBER' | 'SILVER' | 'GOLD' | 'VIP';
    tierInfo?: {
      label: string;
      multiplier: number;
      bonusLabel: string;
      nextTierLabel: string | null;
      nextThreshold: number;
      pointsToNext: number;
      progressPct: number;
    };
  };
}

const SESSION_KEY = 'foodbeer_internal_session';
const CUSTOMER_SESSION_KEY = 'foodbeer_customer_session';
const TAB_CLAIM_KEY = 'foodbeer_tab_claim_ping';
const KICK_INTERNAL_KEY = 'foodbeer_kicked_internal_msg';
const KICK_CUSTOMER_KEY = 'foodbeer_kicked_customer_msg';

// Mỗi tab trình duyệt có 1 TAB_ID duy nhất — đảm bảo 1 tài khoản chỉ hoạt động tối đa 1 tab Web
export const TAB_ID =
  typeof window !== 'undefined'
    ? (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`)
    : 'ssr';

export interface SessionClaimPayload {
  type: 'CLAIM_SESSION';
  scope: 'INTERNAL' | 'CUSTOMER';
  userId: string;
  tabId: string;
  sid?: string;
  ts: number;
}

export interface SessionRevokedDetail {
  scope: 'INTERNAL' | 'CUSTOMER';
  reason: string;
}

let sessionChannel: BroadcastChannel | null = null;
function getSessionChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!sessionChannel) {
    sessionChannel = new BroadcastChannel('foodbeer_session_guard');
  }
  return sessionChannel;
}

function broadcastClaim(scope: 'INTERNAL' | 'CUSTOMER', userId: string, sid?: string) {
  if (typeof window === 'undefined') return;
  const payload: SessionClaimPayload = {
    type: 'CLAIM_SESSION',
    scope,
    userId,
    tabId: TAB_ID,
    sid,
    ts: Date.now(),
  };
  try {
    getSessionChannel()?.postMessage(payload);
  } catch {
    // ignore BroadcastChannel failures on restricted origins
  }
  try {
    // Fallback cho các trình duyệt không đồng bộ BroadcastChannel giữa 2 tab
    localStorage.setItem(TAB_CLAIM_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function setKickedNotice(scope: 'INTERNAL' | 'CUSTOMER', message: string) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(scope === 'INTERNAL' ? KICK_INTERNAL_KEY : KICK_CUSTOMER_KEY, message);
  } catch {
    // ignore
  }
}

export function consumeKickedNotice(scope: 'INTERNAL' | 'CUSTOMER'): string | null {
  if (typeof window === 'undefined') return null;
  const key = scope === 'INTERNAL' ? KICK_INTERNAL_KEY : KICK_CUSTOMER_KEY;
  try {
    const msg = sessionStorage.getItem(key);
    if (msg) sessionStorage.removeItem(key);
    return msg;
  } catch {
    return null;
  }
}

function dispatchSessionRevoked(scope: 'INTERNAL' | 'CUSTOMER', reason: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<SessionRevokedDetail>('foodbeer:session-revoked', {
      detail: { scope, reason },
    }),
  );
}

// ===== PHIÊN NỘI BỘ (ADMIN / MANAGER / STAFF / KDS) — Lưu theo từng Tab (sessionStorage) =====
export function getStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    // Xóa khóa cũ ở localStorage nếu còn sót để không chia sẻ phiên giữa nhiều tab
    if (localStorage.getItem(SESSION_KEY)) {
      localStorage.removeItem(SESSION_KEY);
    }
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    broadcastClaim('INTERNAL', session.user.id, session.sessionId);
  } catch {
    // ignore
  }
}

export function clearStoredSession(notifyServer = false) {
  if (typeof window === 'undefined') return;
  const current = getStoredSession();
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
  if (notifyServer && current?.token) {
    fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${current.token}` },
      keepalive: true,
    }).catch(() => {});
  }
}

// ===== PHIÊN KHÁCH HÀNG THÀNH VIÊN (CUSTOMER) — Tùy chọn tích điểm =====
export function getCustomerSession(): StoredCustomerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(CUSTOMER_SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredCustomerSession) : null;
  } catch {
    return null;
  }
}

export function saveCustomerSession(session: StoredCustomerSession) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify(session));
    broadcastClaim('CUSTOMER', session.customer.id, session.sessionId);
    window.dispatchEvent(new Event('foodbeer:customer-changed'));
  } catch {
    // ignore
  }
}

export function clearCustomerSession(notifyServer = false) {
  if (typeof window === 'undefined') return;
  const current = getCustomerSession();
  try {
    sessionStorage.removeItem(CUSTOMER_SESSION_KEY);
    window.dispatchEvent(new Event('foodbeer:customer-changed'));
  } catch {
    // ignore
  }
  if (notifyServer && current?.token) {
    fetch(`${API_URL}/customers/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${current.token}` },
      keepalive: true,
    }).catch(() => {});
  }
}

export function subscribeCrossTabClaims(
  onClaim: (payload: SessionClaimPayload) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const ch = getSessionChannel();
  const handleChannelMsg = (ev: MessageEvent) => {
    const data = ev.data as SessionClaimPayload | undefined;
    if (data && data.type === 'CLAIM_SESSION' && data.tabId !== TAB_ID) {
      onClaim(data);
    }
  };
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key !== TAB_CLAIM_KEY || !ev.newValue) return;
    try {
      const data = JSON.parse(ev.newValue) as SessionClaimPayload;
      if (data && data.type === 'CLAIM_SESSION' && data.tabId !== TAB_ID) {
        onClaim(data);
      }
    } catch {
      // ignore
    }
  };

  ch?.addEventListener('message', handleChannelMsg);
  window.addEventListener('storage', handleStorage);
  return () => {
    ch?.removeEventListener('message', handleChannelMsg);
    window.removeEventListener('storage', handleStorage);
  };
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

    // Nếu server báo phiên đã bị thay thế bởi đăng nhập mới -> tự đăng xuất tab cũ ngay lập tức
    if (res.status === 401 && data?.code === 'SESSION_REPLACED' && token) {
      const internal = getStoredSession();
      const customer = getCustomerSession();
      if (internal && internal.token === token) {
        dispatchSessionRevoked('INTERNAL', msg);
      } else if (customer && customer.token === token) {
        dispatchSessionRevoked('CUSTOMER', msg);
      }
    }

    throw new Error(msg);
  }
  return data as T;
}

export async function uploadImageFile(
  file: File,
  token: string,
): Promise<{ url: string; path: string }> {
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
    if (res.status === 401 && data?.code === 'SESSION_REPLACED') {
      dispatchSessionRevoked('INTERNAL', msg);
    }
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
    label: 'Đã gửi Bếp',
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
