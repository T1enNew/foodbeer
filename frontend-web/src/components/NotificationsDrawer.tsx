import { useState } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';

export interface WebNotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'urgent' | 'booking' | 'schedule' | 'system';
  timeLabel: string;
  actionLabel?: string;
  onAction?: () => void;
}

const CAT_BADGE: Record<WebNotificationItem['category'], { label: string; cls: string }> = {
  urgent: { label: 'Cần xử lý', cls: 'bg-rose-100 text-rose-700' },
  booking: { label: 'Đặt bàn', cls: 'bg-[#FCECE4] text-[#C84314]' },
  schedule: { label: 'Lịch trực', cls: 'bg-amber-100 text-amber-800' },
  system: { label: 'Hệ thống', cls: 'bg-sky-100 text-sky-800' },
};

export function NotificationBellButton({
  count,
  onClick,
}: {
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Mở thông báo"
      title="Trung tâm thông báo"
      className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DDD0] bg-white text-[#231914] transition hover:border-[#DC531F] hover:text-[#DC531F]"
    >
      <Bell className={`h-4 w-4 ${count > 0 ? 'text-[#DC531F]' : 'text-[#5E4E45]'}`} />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white ring-2 ring-[#FAF7F2]">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}

export default function NotificationsDrawer({
  open,
  onClose,
  roleLabel,
  items,
}: {
  open: boolean;
  onClose: () => void;
  roleLabel: string;
  items: WebNotificationItem[];
}) {
  const [filter, setFilter] = useState<'all' | 'urgent' | 'booking' | 'other'>('all');
  const [readIds, setReadIds] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const filtered = items.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'urgent') return item.category === 'urgent';
    if (filter === 'booking') return item.category === 'booking';
    return item.category === 'schedule' || item.category === 'system';
  });

  const unreadCount = items.filter((i) => !readIds[i.id]).length;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[#E8DDD0] bg-[#FAF7F2] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E8DDD0] bg-white px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-extrabold text-[#231914]">Thông báo</h2>
              <span className="rounded-full bg-[#FCECE4] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#DC531F]">
                {roleLabel}
              </span>
            </div>
            <p className="text-xs text-[#746358]">
              {unreadCount > 0 ? `${unreadCount} thông báo cần chú ý` : 'Đã xem hết thông báo'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  items.forEach((i) => (next[i.id] = true));
                  setReadIds(next);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#DC531F] hover:bg-[#FCECE4]"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Đọc hết
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E8DDD0] bg-[#FAF7F2] text-[#231914]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Bộ lọc */}
        <div className="flex flex-wrap gap-1.5 border-b border-[#EFE6DA] bg-white/80 px-5 py-2.5 text-xs">
          {[
            { id: 'all', label: `Tất cả (${items.length})` },
            {
              id: 'urgent',
              label: `Cần xử lý (${items.filter((i) => i.category === 'urgent').length})`,
            },
            {
              id: 'booking',
              label: `Đặt bàn (${items.filter((i) => i.category === 'booking').length})`,
            },
            {
              id: 'other',
              label: `Lịch & Hệ thống (${items.filter((i) => i.category === 'schedule' || i.category === 'system').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as any)}
              className={`rounded-full px-3 py-1 font-bold transition ${
                filter === tab.id
                  ? 'bg-[#231914] text-white'
                  : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white/70 py-16 text-center">
              <Bell className="mx-auto mb-2 h-8 w-8 text-[#D4C5B4]" />
              <div className="text-sm font-bold text-[#231914]">Không có thông báo mới</div>
              <p className="mt-1 text-xs text-[#8A796E]">
                Mọi đầu việc của bạn hiện đang ổn định.
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const isRead = !!readIds[item.id];
              const badge = CAT_BADGE[item.category];
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    setReadIds((prev) => ({ ...prev, [item.id]: true }));
                    if (item.onAction) {
                      onClose();
                      item.onAction();
                    }
                  }}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isRead
                      ? 'border-[#EFE6DA] bg-white/70'
                      : 'border-[#E5D5C3] bg-white shadow-sm hover:border-[#DC531F]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <span className="text-[11px] font-medium text-[#8A796E]">{item.timeLabel}</span>
                  </div>
                  <div className="mt-2 text-sm font-extrabold text-[#231914]">{item.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#6B5A4E]">{item.message}</p>
                  {item.actionLabel && (
                    <div className="mt-2.5 flex justify-end">
                      <span className="rounded-full bg-[#FCECE4] px-3 py-1 text-[11px] font-extrabold text-[#DC531F]">
                        {item.actionLabel} →
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
