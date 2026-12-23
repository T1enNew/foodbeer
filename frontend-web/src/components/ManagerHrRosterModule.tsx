import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatVnd } from '@/lib/api';

const SHIFT_PRESETS = [
  { name: 'Ca Sáng', start: '09:00', end: '15:00' },
  { name: 'Ca Chiều', start: '14:00', end: '22:00' },
  { name: 'Ca Tối', start: '16:00', end: '23:30' },
  { name: 'Full ca', start: '10:00', end: '22:00' },
];

interface ManagerHrRosterModuleProps {
  token: string;
  actorRole: string;
  staffList: any[];
  schedules: any[];
  onRefresh: () => void;
  onFlash: (msg: string) => void;
}

function fmtDateIso(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeExcelDate(val: unknown): string {
  if (typeof val === 'number' && val > 20000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return fmtDateIso(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  const s = String(val ?? '').trim();
  // Hỗ trợ DD/MM/YYYY → YYYY-MM-DD
  const dm = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dm) {
    return `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
  }
  return s;
}

function normalizeExcelTime(val: unknown): string {
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMins = Math.round(val * 24 * 60);
    const h = Math.floor(totalMins / 60) % 24;
    const m = totalMins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const s = String(val ?? '').trim();
  const hm = s.match(/^(\d{1,2}):(\d{2})/);
  if (hm) return `${hm[1].padStart(2, '0')}:${hm[2]}`;
  return s;
}

interface ParsedImportRow {
  rowNo: number;
  username: string;
  fullName?: string;
  workDate: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  note: string;
  error?: string;
}

export default function ManagerHrRosterModule({
  token,
  actorRole,
  staffList,
  schedules,
  onRefresh,
  onFlash,
}: ManagerHrRosterModuleProps) {
  const todayIso = useMemo(() => fmtDateIso(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STAFF' | 'KDS' | 'MANAGER'>('ALL');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'scheduled' | 'unscheduled'>('scheduled');
  const [collapsedShifts, setCollapsedShifts] = useState<Record<string, boolean>>({});
  const [selectedUnscheduledIds, setSelectedUnscheduledIds] = useState<string[]>([]);

  // Modal Import Excel / CSV hàng loạt
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modal Phân ca tay / Sửa 1 ca
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalUserIds, setModalUserIds] = useState<string[]>([]);
  const [modalSearch, setModalSearch] = useState('');
  const [modalDept, setModalDept] = useState<'ALL' | 'STAFF' | 'KDS' | 'MANAGER'>('ALL');
  const [modalOnlyUnscheduled, setModalOnlyUnscheduled] = useState(false);
  const [modalDate, setModalDate] = useState(todayIso);
  const [modalShiftName, setModalShiftName] = useState('Ca Tối');
  const [modalStart, setModalStart] = useState('16:00');
  const [modalEnd, setModalEnd] = useState('23:30');
  const [modalNote, setModalNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Phân cấp RBAC chặt: Manager chỉ quản lý STAFF & KDS; Admin quản lý MANAGER / STAFF / KDS
  const subordinateStaff = useMemo(
    () =>
      staffList.filter((u) => {
        if (u.isActive === false) return false;
        if (actorRole === 'ADMIN') return u.role !== 'ADMIN';
        return u.role === 'STAFF' || u.role === 'KDS';
      }),
    [staffList, actorRole],
  );

  const subordinateSchedules = useMemo(
    () =>
      schedules.filter((s) => {
        const r = s.user?.role;
        if (actorRole === 'ADMIN') return r !== 'ADMIN';
        return r === 'STAFF' || r === 'KDS';
      }),
    [schedules, actorRole],
  );

  const next7Days = useMemo(() => {
    const base = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return d;
    });
  }, []);

  const daySchedulesAll = useMemo(
    () => subordinateSchedules.filter((s) => s.workDate === selectedDate),
    [subordinateSchedules, selectedDate],
  );

  const scheduledUserIdsOnDate = useMemo(
    () => new Set(daySchedulesAll.map((s) => s.userId || s.user?.id)),
    [daySchedulesAll],
  );

  const matchesSearchAndRole = (fullName: string, username: string, role: string) => {
    if (roleFilter !== 'ALL' && role !== roleFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return fullName.toLowerCase().includes(q) || username.toLowerCase().includes(q);
  };

  const filteredSchedules = useMemo(
    () =>
      daySchedulesAll.filter((s) =>
        matchesSearchAndRole(
          s.user?.fullName || '',
          s.user?.username || '',
          s.user?.role || 'STAFF',
        ),
      ),
    [daySchedulesAll, roleFilter, search],
  );

  const groupedByShift = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const s of filteredSchedules) {
      const key = `${s.shiftName} • ${s.startTime} – ${s.endTime}`;
      const list = map.get(key) || [];
      list.push(s);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredSchedules]);

  const filteredUnscheduled = useMemo(
    () =>
      subordinateStaff.filter(
        (u) =>
          !scheduledUserIdsOnDate.has(u.id) &&
          matchesSearchAndRole(u.fullName || '', u.username || '', u.role || 'STAFF'),
      ),
    [subordinateStaff, scheduledUserIdsOnDate, roleFilter, search],
  );

  const openBulkModal = (prefillIds?: string[]) => {
    setEditingId(null);
    setModalUserIds(prefillIds && prefillIds.length > 0 ? prefillIds : []);
    setModalDate(selectedDate);
    setModalShiftName('Ca Tối');
    setModalStart('16:00');
    setModalEnd('23:30');
    setModalNote('');
    setModalSearch('');
    setModalDept('ALL');
    setModalOnlyUnscheduled(true);
    setModalOpen(true);
  };

  const openEditModal = (s: any) => {
    setEditingId(s.id);
    setModalUserIds([s.userId || s.user?.id]);
    setModalDate(s.workDate);
    setModalShiftName(s.shiftName);
    setModalStart(s.startTime);
    setModalEnd(s.endTime);
    setModalNote(s.note || '');
    setModalSearch('');
    setModalDept('ALL');
    setModalOnlyUnscheduled(false);
    setModalOpen(true);
  };

  const saveModalSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalUserIds.length === 0) {
      onFlash('Vui lòng chọn ít nhất 1 nhân viên để phân ca.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/admin/schedules/${editingId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({
            userId: modalUserIds[0],
            workDate: modalDate,
            shiftName: modalShiftName,
            startTime: modalStart,
            endTime: modalEnd,
            note: modalNote,
          }),
        });
        onFlash('Đã cập nhật lịch làm việc & gửi thông báo đến nhân viên!');
      } else if (modalUserIds.length === 1) {
        await apiFetch('/admin/schedules', {
          method: 'POST',
          token,
          body: JSON.stringify({
            userId: modalUserIds[0],
            workDate: modalDate,
            shiftName: modalShiftName,
            startTime: modalStart,
            endTime: modalEnd,
            note: modalNote || undefined,
          }),
        });
        onFlash('Đã phân ca & gửi thông báo trực tiếp đến nhân viên!');
      } else {
        await apiFetch('/admin/schedules/bulk', {
          method: 'POST',
          token,
          body: JSON.stringify({
            userIds: modalUserIds,
            workDate: modalDate,
            shiftName: modalShiftName,
            startTime: modalStart,
            endTime: modalEnd,
            note: modalNote || undefined,
          }),
        });
        onFlash(`Đã phân ca hàng loạt cho ${modalUserIds.length} nhân viên & gửi thông báo!`);
      }
      setModalOpen(false);
      setSelectedUnscheduledIds([]);
      onRefresh();
    } catch (err: any) {
      onFlash(err.message || 'Không lưu được lịch làm việc.');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    await apiFetch(`/admin/schedules/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ status }),
    });
    onRefresh();
  };

  const updateBonusPenalty = async (id: string, field: 'bonus' | 'penalty', current: number) => {
    const input = window.prompt(
      field === 'bonus' ? 'Nhập tiền thưởng ca (VNĐ):' : 'Nhập tiền phạt đi trễ/lỗi (VNĐ):',
      String(current || 0),
    );
    if (input === null) return;
    await apiFetch(`/admin/schedules/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ [field]: Math.max(0, Number(input) || 0) }),
    });
    onFlash('Đã cập nhật thưởng/phạt ca làm việc!');
    onRefresh();
  };

  const deleteSchedule = async (s: any) => {
    if (
      !window.confirm(
        `Xóa ${s.shiftName} (${s.workDate}) của ${s.user?.fullName || 'nhân viên'} và gửi thông báo hủy ca?`,
      )
    )
      return;
    await apiFetch(`/admin/schedules/${s.id}`, { method: 'DELETE', token });
    onFlash('Đã xóa lịch & gửi thông báo hủy ca cho nhân viên.');
    onRefresh();
  };

  const downloadExcelTemplate = () => {
    const sampleUsers = subordinateStaff.slice(0, 4);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tmrIso = fmtDateIso(tomorrow);

    const rows =
      sampleUsers.length > 0
        ? sampleUsers.map((u, idx) => {
            const preset = SHIFT_PRESETS[idx % SHIFT_PRESETS.length];
            return {
              username: u.username,
              workDate: idx % 2 === 0 ? selectedDate : tmrIso,
              shiftName: preset.name,
              startTime: preset.start,
              endTime: preset.end,
              note: u.role === 'KDS' ? 'Bếp nóng / Quầy Bar' : 'Khu Sân vườn',
            };
          })
        : [
            {
              username: 'staff1',
              workDate: selectedDate,
              shiftName: 'Ca Tối',
              startTime: '16:00',
              endTime: '23:30',
              note: 'Phụ trách bàn VIP',
            },
          ];

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 14 },
      { wch: 14 },
      { wch: 11 },
      { wch: 11 },
      { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PhanCa');
    XLSX.writeFile(wb, `mau-phan-ca-foodbeer-${selectedDate}.xlsx`);
    onFlash('Đã tải file Excel mẫu (.xlsx) kèm đúng username nhân sự của quán!');
  };

  const handleExcelUpload = async (file?: File | null) => {
    if (!file) return;
    setImportFileName(file.name);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

    const staffByUname = new Map(
      subordinateStaff.map((u) => [(u.username || '').toLowerCase(), u]),
    );
    const allByUname = new Map(
      staffList.map((u) => [(u.username || '').toLowerCase(), u]),
    );

    const validated: ParsedImportRow[] = rawJson.map((r, idx) => {
      const getCol = (...keys: string[]) => {
        for (const k of Object.keys(r)) {
          const nk = k.trim().toLowerCase().replace(/\s+/g, '_');
          if (keys.includes(nk)) return r[k];
        }
        return '';
      };

      const username = String(getCol('username', 'tai_khoan', 'ma_nv', 'user')).trim();
      const workDate = normalizeExcelDate(getCol('workdate', 'work_date', 'ngay', 'ngay_lam'));
      const shiftName = String(getCol('shiftname', 'shift_name', 'ten_ca', 'ca') || 'Ca trực').trim();
      const startTime = normalizeExcelTime(getCol('starttime', 'start_time', 'gio_vao', 'bat_dau'));
      const endTime = normalizeExcelTime(getCol('endtime', 'end_time', 'gio_tan', 'ket_thuc'));
      const note = String(getCol('note', 'ghi_chu')).trim();

      const key = username.toLowerCase();
      const subUser = staffByUname.get(key);
      const anyUser = allByUname.get(key);

      let error: string | undefined;
      if (!username) {
        error = 'Thiếu username';
      } else if (!anyUser) {
        error = `Không tồn tại "${username}"`;
      } else if (!subUser) {
        error = `Không có quyền phân ca cho ${anyUser.role}`;
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
        error = `Sai ngày "${workDate}" (YYYY-MM-DD)`;
      } else if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
        error = `Sai giờ "${startTime}–${endTime}" (HH:mm)`;
      }

      return {
        rowNo: idx + 2,
        username,
        fullName: subUser?.fullName || anyUser?.fullName,
        workDate,
        shiftName,
        startTime,
        endTime,
        note,
        error,
      };
    });

    setParsedRows(validated);
  };

  const confirmImportExcel = async () => {
    const validRows = parsedRows.filter((r) => !r.error);
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      const res = await apiFetch<{ importedCount: number; errorCount: number }>(
        '/admin/schedules/import',
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            rows: validRows.map((r) => ({
              username: r.username,
              workDate: r.workDate,
              shiftName: r.shiftName,
              startTime: r.startTime,
              endTime: r.endTime,
              note: r.note || undefined,
            })),
          }),
        },
      );
      setImportOpen(false);
      setParsedRows([]);
      setImportFileName('');
      onFlash(`Đã import thành công ${res.importedCount} ca làm việc từ Excel!`);
      onRefresh();
    } catch (e: any) {
      onFlash(e.message || 'Import Excel thất bại.');
    } finally {
      setImporting(false);
    }
  };

  const exportCsv = () => {
    const header = ['Ngay', 'Nhan vien', 'Vai tro', 'Ca', 'Bat dau', 'Ket thuc', 'Trang thai', 'Thuong', 'Phat', 'Ghi chu'];
    const rows = subordinateSchedules.map((s) => [
      s.workDate,
      s.user?.fullName || '',
      s.user?.role || '',
      s.shiftName,
      s.startTime,
      s.endTime,
      s.status,
      s.bonus || 0,
      s.penalty || 0,
      (s.note || '').replace(/,/g, ';'),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bang-cong-foodbeer-${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onFlash('Đã xuất file Bảng công CSV!');
  };

  const modalScheduledSet = useMemo(
    () =>
      new Set(
        subordinateSchedules
          .filter((s) => s.workDate === modalDate)
          .map((s) => s.userId || s.user?.id),
      ),
    [subordinateSchedules, modalDate],
  );

  const modalFilteredStaff = useMemo(
    () =>
      subordinateStaff.filter((u) => {
        if (modalDept !== 'ALL' && u.role !== modalDept) return false;
        if (modalOnlyUnscheduled && modalScheduledSet.has(u.id)) return false;
        const q = modalSearch.trim().toLowerCase();
        if (!q) return true;
        return (
          (u.fullName || '').toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q)
        );
      }),
    [subordinateStaff, modalDept, modalOnlyUnscheduled, modalScheduledSet, modalSearch],
  );

  const wdLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  return (
    <div className="space-y-4">
      {/* Thanh Lịch 7 ngày + Hành động chính */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E8DDD0] bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {next7Days.map((d) => {
            const iso = fmtDateIso(d);
            const active = selectedDate === iso;
            const cnt = subordinateSchedules.filter((s) => s.workDate === iso).length;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => {
                  setSelectedDate(iso);
                  setSelectedUnscheduledIds([]);
                }}
                className={`flex min-w-[64px] flex-col items-center rounded-2xl border px-3 py-2 transition ${
                  active
                    ? 'border-[#DC531F] bg-[#DC531F] text-white shadow-sm'
                    : iso === todayIso
                    ? 'border-[#231914] bg-[#FAF7F2] text-[#231914]'
                    : 'border-[#EAE0D3] bg-[#FAF7F2]/60 text-[#231914] hover:border-[#DC531F]/50'
                }`}
              >
                <span className="text-[10px] font-bold opacity-80">
                  {iso === todayIso ? 'H.nay' : wdLabels[d.getDay()]}
                </span>
                <span className="text-base font-extrabold leading-tight tabular-nums">
                  {d.getDate()}/{d.getMonth() + 1}
                </span>
                <span
                  className={`mt-0.5 text-[10px] font-bold tabular-nums ${
                    active ? 'text-white/90' : cnt > 0 ? 'text-emerald-700' : 'text-[#A09084]'
                  }`}
                >
                  {cnt} ca
                </span>
              </button>
            );
          })}

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedDate(e.target.value);
                setSelectedUnscheduledIds([]);
              }
            }}
            className="rounded-2xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2.5 text-xs font-bold text-[#231914]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setParsedRows([]);
              setImportFileName('');
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Import Excel
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#231914] bg-white px-3.5 py-2 text-xs font-bold text-[#231914] hover:bg-[#FAF7F2]"
          >
            <Download className="h-3.5 w-3.5" /> Xuất CSV
          </button>
          <button
            type="button"
            onClick={() => openBulkModal()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#B94114]"
          >
            <Plus className="h-4 w-4" /> Phân ca tay
          </button>
        </div>
      </div>

      {/* Thanh Tìm kiếm + Bộ phận + Chuyển Tab Đã xếp / Chưa có ca */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DDD0] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A796E]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Tìm trong ${subordinateStaff.length} nhân sự...`}
              className="w-full rounded-full border border-[#DFD4C5] bg-[#FAF7F2] py-1.5 pl-9 pr-3 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: `Tất cả (${subordinateStaff.length})` },
              {
                id: 'STAFF',
                label: `Phục vụ (${subordinateStaff.filter((u) => u.role === 'STAFF').length})`,
              },
              {
                id: 'KDS',
                label: `Bếp/Bar (${subordinateStaff.filter((u) => u.role === 'KDS').length})`,
              },
              ...(actorRole === 'ADMIN'
                ? [
                    {
                      id: 'MANAGER',
                      label: `Quản lý (${subordinateStaff.filter((u) => u.role === 'MANAGER').length})`,
                    },
                  ]
                : []),
            ].map((dept) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => setRoleFilter(dept.id as any)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  roleFilter === dept.id
                    ? 'bg-[#231914] text-white'
                    : 'bg-[#FAF7F2] text-[#5E4E45] hover:bg-[#EFE6DA]'
                }`}
              >
                {dept.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex rounded-full border border-[#E8DDD0] bg-[#F3ECE1] p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('scheduled')}
            className={`rounded-full px-3.5 py-1 transition ${
              activeTab === 'scheduled' ? 'bg-white text-[#231914] shadow-xs' : 'text-[#5E4E45]'
            }`}
          >
            Đã xếp ca ({filteredSchedules.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('unscheduled')}
            className={`rounded-full px-3.5 py-1 transition ${
              activeTab === 'unscheduled' ? 'bg-white text-[#DC531F] shadow-xs' : 'text-[#5E4E45]'
            }`}
          >
            Chưa có ca ({filteredUnscheduled.length})
          </button>
        </div>
      </div>

      {/* TAB 1: NHÓM ACCORDION THEO CA (Gọn sạch với 50-100+ nhân sự) */}
      {activeTab === 'scheduled' ? (
        groupedByShift.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#DFD4C5] bg-white py-14 text-center">
            <CalendarClock className="mx-auto mb-2 h-8 w-8 text-[#D4C5B4]" />
            <div className="text-sm font-bold text-[#231914]">
              Chưa có lịch trực cho ngày {selectedDate}
            </div>
            <p className="mt-1 text-xs text-[#746358]">
              Chuyển sang tab &ldquo;Chưa có ca&rdquo; để chọn hàng loạt hoặc bấm &ldquo;Phân ca hàng loạt&rdquo;.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {groupedByShift.map(([groupKey, items]) => {
              const collapsed = !!collapsedShifts[groupKey];
              return (
                <div
                  key={groupKey}
                  className="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedShifts((prev) => ({ ...prev, [groupKey]: !collapsed }))
                    }
                    className="flex w-full items-center justify-between bg-[#FAF7F2]/80 px-5 py-3.5 text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#DC531F]" />
                      <span className="font-display text-sm font-extrabold text-[#231914]">
                        {groupKey}
                      </span>
                      <span className="rounded-full bg-[#FCECE4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#DC531F] tabular-nums">
                        {items.length} nhân sự
                      </span>
                    </div>
                    {collapsed ? (
                      <ChevronDown className="h-4 w-4 text-[#746358]" />
                    ) : (
                      <ChevronUp className="h-4 w-4 text-[#746358]" />
                    )}
                  </button>

                  {!collapsed && (
                    <div className="divide-y divide-[#F2EAE0]">
                      {items.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-[#FAF7F2]/50"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-[#231914]">
                                {s.user?.fullName}
                              </span>
                              <span className="rounded-full bg-[#F3ECE1] px-2 py-0.5 text-[10px] font-bold text-[#5E4E45]">
                                {s.user?.role === 'KDS' ? 'Bếp / Bar' : s.user?.role}
                              </span>
                              {s.note && (
                                <span className="truncate text-[#746358]">• {s.note}</span>
                              )}
                            </div>
                            {(s.bonus > 0 || s.penalty > 0) && (
                              <div className="mt-1 flex gap-3 text-[11px]">
                                {s.bonus > 0 && (
                                  <span className="font-bold text-emerald-700">
                                    +Thưởng {formatVnd(s.bonus)}
                                  </span>
                                )}
                                {s.penalty > 0 && (
                                  <span className="font-bold text-rose-700">
                                    -Phạt {formatVnd(s.penalty)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              value={s.status}
                              onChange={(e) => updateStatus(s.id, e.target.value)}
                              className="rounded-lg border border-[#DFD4C5] bg-white px-2 py-1 text-[11px] font-bold"
                            >
                              <option value="SCHEDULED">Đã xếp ca</option>
                              <option value="CHECKED_IN">Đang trực</option>
                              <option value="COMPLETED">Hoàn thành</option>
                              <option value="OFF">Xin nghỉ</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => updateBonusPenalty(s.id, 'bonus', s.bonus)}
                              className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              +Thưởng
                            </button>
                            <button
                              type="button"
                              onClick={() => updateBonusPenalty(s.id, 'penalty', s.penalty)}
                              className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                            >
                              -Phạt
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(s)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DFD4C5] bg-white px-2.5 py-1 text-[11px] font-bold text-[#231914] hover:border-[#DC531F] hover:text-[#DC531F]"
                            >
                              <Pencil className="h-3 w-3" /> Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSchedule(s)}
                              className="rounded-lg bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* TAB 2: DANH SÁCH CHƯA CÓ CA — CHỌN HÀNG LOẠT */
        <div className="rounded-3xl border border-[#E8DDD0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#5E4E45]">
              Nhân sự chưa được xếp lịch ngày <b className="text-[#231914]">{selectedDate}</b> ({filteredUnscheduled.length} người)
            </div>
            <div className="flex items-center gap-2">
              {filteredUnscheduled.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const allIds = filteredUnscheduled.map((u) => u.id);
                    const allPicked = allIds.every((id) => selectedUnscheduledIds.includes(id));
                    setSelectedUnscheduledIds(allPicked ? [] : allIds);
                  }}
                  className="rounded-full border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#231914]"
                >
                  {filteredUnscheduled.every((u) => selectedUnscheduledIds.includes(u.id))
                    ? 'Bỏ chọn tất cả'
                    : `Chọn tất cả (${filteredUnscheduled.length})`}
                </button>
              )}
              {selectedUnscheduledIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => openBulkModal(selectedUnscheduledIds)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#DC531F] px-4 py-1.5 text-xs font-bold text-white shadow-sm"
                >
                  <Users className="h-3.5 w-3.5" /> Phân ca cho {selectedUnscheduledIds.length} người
                </button>
              )}
            </div>
          </div>

          {filteredUnscheduled.length === 0 ? (
            <div className="py-12 text-center text-xs font-semibold text-emerald-700">
              Tất cả nhân sự đang lọc đã được xếp lịch ngày {selectedDate}!
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filteredUnscheduled.map((u) => {
                const checked = selectedUnscheduledIds.includes(u.id);
                return (
                  <div
                    key={u.id}
                    onClick={() =>
                      setSelectedUnscheduledIds((prev) =>
                        checked ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                      )
                    }
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border p-3 text-xs transition ${
                      checked
                        ? 'border-[#DC531F] bg-[#FFF8F3]'
                        : 'border-[#EFE6DA] bg-[#FAF7F2]/60 hover:bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          checked
                            ? 'border-[#DC531F] bg-[#DC531F] text-white'
                            : 'border-[#CFC1B0] bg-white'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-extrabold text-[#231914]">{u.fullName}</div>
                        <div className="truncate text-[11px] text-[#746358]">
                          {u.role === 'KDS' ? 'Bếp & Bar' : 'Phục vụ'} • @{u.username}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBulkModal([u.id]);
                      }}
                      className="shrink-0 rounded-full border border-[#DFD4C5] bg-white px-2.5 py-1 text-[11px] font-bold text-[#DC531F] hover:border-[#DC531F]"
                    >
                      + Xếp
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL PHÂN CA HÀNG LOẠT / SỬA CA */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={saveModalSchedule}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#EFE6DA] px-6 py-4">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#231914]">
                  {editingId ? 'Sửa lịch làm việc nhân viên' : 'Phân ca hàng loạt nhân viên'}
                </h3>
                <p className="text-xs text-[#746358]">
                  Chọn nhân viên, ngày làm việc và khung giờ ca trực
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#231914]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-5 overflow-y-auto p-6 md:grid-cols-12">
              {/* Cột trái: Tìm kiếm & chọn 1 hoặc nhiều nhân viên */}
              <div className="flex flex-col space-y-2.5 md:col-span-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#231914]">
                    1. Nhân viên ({modalUserIds.length} đã chọn)
                  </span>
                  {!editingId && modalFilteredStaff.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const ids = modalFilteredStaff.map((u) => u.id);
                        const allIn = ids.every((id) => modalUserIds.includes(id));
                        setModalUserIds(allIn ? [] : ids);
                      }}
                      className="text-[11px] font-bold text-[#DC531F]"
                    >
                      Chọn tất cả lọc
                    </button>
                  )}
                </div>

                <input
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  placeholder="Tìm nhanh tên / username..."
                  className="rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-xs outline-none focus:border-[#DC531F] focus:bg-white"
                />

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(['ALL', 'STAFF', 'KDS'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setModalDept(d)}
                      className={`rounded-full px-2.5 py-1 font-bold ${
                        modalDept === d
                          ? 'bg-[#231914] text-white'
                          : 'bg-[#FAF7F2] text-[#5E4E45]'
                      }`}
                    >
                      {d === 'ALL' ? 'Tất cả' : d === 'STAFF' ? 'Phục vụ' : 'Bếp/Bar'}
                    </button>
                  ))}
                  {!editingId && (
                    <label className="ml-auto inline-flex cursor-pointer items-center gap-1 font-bold text-[#DC531F]">
                      <input
                        type="checkbox"
                        checked={modalOnlyUnscheduled}
                        onChange={(e) => setModalOnlyUnscheduled(e.target.checked)}
                      />
                      Chưa có ca
                    </label>
                  )}
                </div>

                <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-2xl border border-[#EFE6DA] bg-[#FAF7F2]/50 p-2">
                  {modalFilteredStaff.map((u) => {
                    const checked = modalUserIds.includes(u.id);
                    const hasShift = modalScheduledSet.has(u.id);
                    return (
                      <div
                        key={u.id}
                        onClick={() => {
                          if (editingId) {
                            setModalUserIds([u.id]);
                          } else {
                            setModalUserIds((prev) =>
                              checked ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                            );
                          }
                        }}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                          checked
                            ? 'border-[#DC531F] bg-[#FCECE4]/60'
                            : 'border-transparent bg-white hover:border-[#DFD4C5]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold text-[#231914]">{u.fullName}</div>
                          <div className="text-[10px] text-[#746358]">
                            {u.role} • @{u.username}
                          </div>
                        </div>
                        {hasShift && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            Đã có ca
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cột phải: Ngày, Ca mẫu, Giờ, Ghi chú */}
              <div className="space-y-3 text-xs md:col-span-6">
                <div>
                  <label className="font-extrabold text-[#231914]">2. Ngày làm việc</label>
                  <input
                    type="date"
                    required
                    value={modalDate}
                    onChange={(e) => setModalDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-[#231914]">3. Chọn nhanh ca mẫu</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {SHIFT_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => {
                          setModalShiftName(p.name);
                          setModalStart(p.start);
                          setModalEnd(p.end);
                        }}
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          modalShiftName === p.name
                            ? 'border-[#DC531F] bg-[#FCECE4] text-[#DC531F]'
                            : 'border-[#E8DDD0] bg-[#FAF7F2] text-[#231914]'
                        }`}
                      >
                        <div className="font-bold">{p.name}</div>
                        <div className="text-[10px] opacity-80">
                          {p.start} – {p.end}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Giờ vào</label>
                    <input
                      type="time"
                      required
                      value={modalStart}
                      onChange={(e) => setModalStart(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#5E4E45]">Giờ tan</label>
                    <input
                      type="time"
                      required
                      value={modalEnd}
                      onChange={(e) => setModalEnd(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-sm font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[#5E4E45]">Ghi chú ca (tùy chọn)</label>
                  <input
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="VD: Phụ trách khu Sân vườn..."
                    className="mt-1 w-full rounded-xl border border-[#DFD4C5] bg-[#FAF7F2] px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#EFE6DA] bg-[#FAF7F2]/60 px-6 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-xs font-bold text-[#231914]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving || modalUserIds.length === 0}
                className="rounded-xl bg-[#DC531F] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#B94114] disabled:opacity-50"
              >
                {saving
                  ? 'Đang lưu...'
                  : editingId
                  ? 'Lưu thay đổi'
                  : modalUserIds.length > 1
                  ? `Xác nhận phân ca (${modalUserIds.length} người)`
                  : 'Xác nhận phân ca'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL IMPORT FILE EXCEL / CSV PHÂN CA HÀNG LOẠT */}
      {importOpen && (
        <div
          onClick={() => setImportOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#EFE6DA] px-6 py-4">
              <div>
                <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-[#231914]">
                  <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                  Import Lịch Phân Ca từ Excel (.xlsx / .csv)
                </h3>
                <p className="text-xs text-[#746358]">
                  Phân công nhanh 50 – 200+ ca cả tuần chỉ trong 1 lần tải file
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF7F2] text-[#231914]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {/* Bước 1: Tải file mẫu chuẩn */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
                <div>
                  <div className="font-extrabold text-emerald-950">
                    Bước 1: Tải file Excel mẫu chuẩn (đã điền sẵn username nhân sự của quán)
                  </div>
                  <div className="mt-0.5 text-emerald-800">
                    Cột chuẩn: <code className="font-mono font-bold">username</code>,{' '}
                    <code className="font-mono font-bold">workDate</code> (YYYY-MM-DD),{' '}
                    <code className="font-mono font-bold">shiftName</code>,{' '}
                    <code className="font-mono font-bold">startTime</code>,{' '}
                    <code className="font-mono font-bold">endTime</code>,{' '}
                    <code className="font-mono font-bold">note</code>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadExcelTemplate}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <Download className="h-3.5 w-3.5" /> Tải file mẫu .xlsx
                </button>
              </div>

              {/* Bước 2: Chọn file từ máy */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleExcelUpload(e.target.files?.[0])}
                />
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#DFD4C5] bg-[#FAF7F2] px-4 py-7 text-center transition hover:border-[#DC531F] hover:bg-[#FFF9F4]"
                >
                  <Upload className="h-7 w-7 text-[#DC531F]" />
                  <div className="mt-2 text-sm font-extrabold text-[#231914]">
                    {importFileName ? `Đã chọn: ${importFileName}` : 'Bước 2: Bấm để chọn file Excel (.xlsx, .xls, .csv)'}
                  </div>
                  <div className="mt-0.5 text-xs text-[#746358]">
                    Hệ thống sẽ kiểm tra lỗi từng dòng trước khi lưu
                  </div>
                </div>
              </div>

              {/* Bước 3: Bảng xem trước & đối soát lỗi */}
              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-[#231914]">
                      Xem trước {parsedRows.length} dòng đọc từ file:
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Hợp lệ: {parsedRows.filter((r) => !r.error).length}
                      </span>
                      {parsedRows.some((r) => r.error) && (
                        <span className="inline-flex items-center gap-1 text-rose-700">
                          <AlertCircle className="h-3.5 w-3.5" />
                          Lỗi bỏ qua: {parsedRows.filter((r) => r.error).length}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="max-h-64 overflow-auto rounded-2xl border border-[#EFE6DA]">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="sticky top-0 bg-[#FAF7F2] text-[#746358]">
                        <tr>
                          <th className="px-3 py-2">Dòng</th>
                          <th className="px-3 py-2">Nhân sự</th>
                          <th className="px-3 py-2">Ngày</th>
                          <th className="px-3 py-2">Ca &amp; Giờ</th>
                          <th className="px-3 py-2">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F2EAE0]">
                        {parsedRows.map((row) => (
                          <tr
                            key={row.rowNo}
                            className={row.error ? 'bg-rose-50/60' : 'bg-white'}
                          >
                            <td className="px-3 py-2 font-mono text-[#8A796E]">#{row.rowNo}</td>
                            <td className="px-3 py-2">
                              <div className="font-bold text-[#231914]">
                                {row.fullName || row.username}
                              </div>
                              <div className="font-mono text-[10px] text-[#746358]">
                                @{row.username}
                              </div>
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold">{row.workDate}</td>
                            <td className="px-3 py-2">
                              <b>{row.shiftName}</b> • {row.startTime}–{row.endTime}
                            </td>
                            <td className="px-3 py-2">
                              {row.error ? (
                                <span className="font-bold text-rose-700">✗ {row.error}</span>
                              ) : (
                                <span className="font-bold text-emerald-700">✓ Hợp lệ</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#EFE6DA] bg-[#FAF7F2]/60 px-6 py-4">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-xl border border-[#DFD4C5] bg-white px-4 py-2.5 text-xs font-bold text-[#231914]"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={importing || parsedRows.filter((r) => !r.error).length === 0}
                onClick={confirmImportExcel}
                className="rounded-xl bg-[#DC531F] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#B94114] disabled:opacity-50"
              >
                {importing
                  ? 'Đang import...'
                  : `Xác nhận Import (${parsedRows.filter((r) => !r.error).length} ca)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
