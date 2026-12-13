import React, { useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  Crown,
  Eye,
  KeyRound,
  LogOut,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import type { AppDB, ConfirmDialogState, Group } from '../types';
import { formatArabicDate, normalizeForSearch, normalizePassword, toEnglishDigits, uid } from '../utils/arabic';
import { AppLogo } from './AppLogo';

interface HeadDashboardProps {
  db: AppDB;
  currentDate: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onSync: () => void;
  onOpenSchedules: () => void;
  onOpenDownload: () => void;
  onLogout: () => void;
  onOpenGroup: (groupId: string) => void;
  onSaveGroup: (group: Group) => void;
  onCreateGroup: (group: Group) => void;
  onDeleteGroup: (groupId: string) => void;
  onSaveCredentials: (headName: string, headPass: string, schedPass: string) => void;
  onConfirm: (cfg: ConfirmDialogState) => void;
  showToast: (msg: string) => void;
}

export const HeadDashboard: React.FC<HeadDashboardProps> = ({
  db,
  currentDate,
  darkMode,
  onToggleDark,
  onSync,
  onOpenSchedules,
  onOpenDownload,
  onLogout,
  onOpenGroup,
  onSaveGroup,
  onCreateGroup,
  onDeleteGroup,
  onSaveCredentials,
  onConfirm,
  showToast,
}) => {
  const [addGName, setAddGName] = useState('');
  const [addSName, setAddSName] = useState('');
  const [addSPass, setAddSPass] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGName, setEditGName] = useState('');
  const [editSups, setEditSups] = useState<Array<{ id: string; name: string; password: string }>>([]);
  const [newCoSupName, setNewCoSupName] = useState('');
  const [newCoSupPass, setNewCoSupPass] = useState('');
  const [headEditName, setHeadEditName] = useState(db.headSupervisor.name);
  const [headEditPass, setHeadEditPass] = useState(db.headSupervisor.password);
  const [headSchedPass, setHeadSchedPass] = useState(db.schedulesPassword || '123');
  const [showCreds, setShowCreds] = useState(false);

  const dayRecord = db.attendance[currentDate] || { listening: {}, recitation: {} };

  const handleAddGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const gName = addGName.trim();
    const sName = addSName.trim();
    const sPass = normalizePassword(addSPass.trim());
    if (!gName || !sName || !sPass) return showToast('أكمل اسم الجروب واسم المشرف وكلمة المرور');
    const newGroup: Group = {
      id: uid('g'),
      name: gName,
      supervisors: [{ id: uid('s'), name: sName, password: sPass }],
      absenceStartDate: '',
    };
    onCreateGroup(newGroup);
    setAddGName('');
    setAddSName('');
    setAddSPass('');
    showToast('تمت إضافة الجروب والمشرف بنجاح');
  };

  const startEditing = (g: Group) => {
    setEditingGroupId(g.id);
    setEditGName(g.name);
    setEditSups((g.supervisors || []).map((s) => ({ ...s })));
    setNewCoSupName('');
    setNewCoSupPass('');
  };

  const handleAddCoSupervisor = (g: Group) => {
    const sName = newCoSupName.trim();
    const sPass = normalizePassword(newCoSupPass.trim());
    if (!sName || !sPass) return showToast('اكتب اسم المشرف المشارك وكلمة المرور');
    const lower = normalizeForSearch(sName);
    if (editSups.some((s) => normalizeForSearch(s.name) === lower)) {
      return showToast('هذا الاسم مسجل بالفعل في نفس هذا الجروب');
    }
    const nextSup = { id: uid('s'), name: sName, password: sPass };
    const updated = [...editSups, nextSup];
    setEditSups(updated);
    onSaveGroup({ ...g, name: editGName.trim() || g.name, supervisors: updated });
    setNewCoSupName('');
    setNewCoSupPass('');
    showToast(`تمت إضافة "${sName}" كمشرف مشارك`);
  };

  const handleRemoveSupervisor = (g: Group, supId: string, supName: string) => {
    if (editSups.length <= 1) return showToast('يجب أن يبقى مشرف واحد على الأقل');
    onConfirm({
      title: 'إزالة مشرف',
      message: `هل تريد إزالة المشرف "${supName}" من هذا الجروب؟`,
      confirmLabel: 'نعم، إزالة',
      danger: true,
      onConfirm: () => {
        const updated = editSups.filter((s) => s.id !== supId);
        setEditSups(updated);
        onSaveGroup({ ...g, supervisors: updated });
        showToast('تمت إزالة المشرف');
      },
    });
  };

  const handleSaveEdit = (g: Group) => {
    const gName = editGName.trim();
    if (!gName) return showToast('اكتب اسم الجروب');
    const seen = new Set<string>();
    const cleanSups: Array<{ id: string; name: string; password: string }> = [];
    for (const s of editSups) {
      const n = s.name.trim();
      const p = normalizePassword(s.password.trim());
      if (!n || !p) return showToast('تأكد من كتابة اسم وباسورد كل مشرف');
      const lower = normalizeForSearch(n);
      if (seen.has(lower)) return showToast(`الاسم "${n}" مكرر داخل نفس الجروب`);
      seen.add(lower);
      cleanSups.push({ id: s.id, name: n, password: p });
    }
    onSaveGroup({ ...g, name: gName, supervisors: cleanSups });
    setEditingGroupId(null);
    showToast('تم حفظ التعديلات');
  };

  return (
    <div className="min-h-dvh pb-10">
      <header className="sticky top-0 z-30 bg-emerald-900/95 dark:bg-[#0b1f18]/95 backdrop-blur-md text-white border-b border-emerald-800/60 dark:border-emerald-900/60">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppLogo size={36} subtle />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold truncate flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                <span>لوحة المشرف الرئيسي</span>
              </h1>
              <p className="text-[11px] text-emerald-100/80 truncate">{db.headSupervisor.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenSchedules}
              className="min-h-[40px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <CalendarDays className="w-4 h-4" />
              <span className="hidden sm:inline">الجداول</span>
            </button>
            <button
              type="button"
              onClick={onSync}
              aria-label="تحديث"
              className="min-h-[40px] min-w-[40px] px-2 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="تبديل المظهر"
              className="min-h-[40px] min-w-[40px] px-2 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenDownload}
              aria-label="تثبيت التطبيق"
              className="hidden sm:flex min-h-[40px] min-w-[40px] px-2 rounded-xl bg-white/15 hover:bg-white/25 items-center justify-center cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-2.5 rounded-xl bg-white/15 hover:bg-red-500/80 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-5 pt-4 space-y-4">
        <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm">
          <h2 className="text-base font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5 mb-3">
            <Plus className="w-4 h-4" />
            <span>إضافة جروب ومشرف جديد</span>
          </h2>
          <form onSubmit={handleAddGroup} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={addGName}
              onChange={(e) => setAddGName(e.target.value)}
              placeholder="اسم الجروب..."
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
            />
            <input
              type="text"
              value={addSName}
              onChange={(e) => setAddSName(e.target.value)}
              placeholder="اسم المشرف..."
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={addSPass}
                onChange={(e) => setAddSPass(e.target.value)}
                placeholder="الباسورد (مثلاً 123)"
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm shrink-0 cursor-pointer"
              >
                إضافة
              </button>
            </div>
          </form>
        </section>

        <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              جميع الجروبات ({toEnglishDigits(db.groups.length)})
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
              إحصائيات اليوم · {formatArabicDate(currentDate)}
            </span>
          </div>

          {!db.groups.length ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 font-semibold">
              لا توجد جروبات مسجلة بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {db.groups.map((g) => {
                const members = db.members.filter((m) => m.groupId === g.id);
                const listenMembers = members.filter((m) => !m.recitationOnly);
                const listenPresent = listenMembers.filter((m) => dayRecord.listening?.[m.id] === 'present').length;
                const recitPresent = members.filter((m) => dayRecord.recitation?.[m.id] === 'present').length;
                const isEditing = editingGroupId === g.id;

                if (isEditing) {
                  return (
                    <div
                      key={g.id}
                      className="rounded-2xl p-4 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 space-y-3 md:col-span-2"
                    >
                      <div>
                        <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                          اسم الجروب:
                        </label>
                        <input
                          type="text"
                          value={editGName}
                          onChange={(e) => setEditGName(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-sm font-bold"
                        />
                      </div>

                      <div>
                        <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 mb-1.5">
                          المشرفون المشاركون ({editSups.length}):
                        </div>
                        <div className="space-y-2">
                          {editSups.map((s) => (
                            <div key={s.id} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={s.name}
                                onChange={(e) =>
                                  setEditSups((prev) =>
                                    prev.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x))
                                  )
                                }
                                placeholder="اسم المشرف"
                                className="flex-1 min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
                              />
                              <input
                                type="text"
                                value={s.password}
                                onChange={(e) =>
                                  setEditSups((prev) =>
                                    prev.map((x) => (x.id === s.id ? { ...x, password: e.target.value } : x))
                                  )
                                }
                                placeholder="الباسورد"
                                className="w-28 min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
                              />
                              {editSups.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSupervisor(g, s.id, s.name)}
                                  className="min-h-[42px] min-w-[42px] rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-[#0f1916] border border-dashed border-slate-300 dark:border-emerald-800">
                        <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-2">
                          إضافة مشرف مشارك لنفس الجروب:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={newCoSupName}
                            onChange={(e) => setNewCoSupName(e.target.value)}
                            placeholder="اسم المشرف..."
                            className="flex-1 min-w-[130px] min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-sm"
                          />
                          <input
                            type="text"
                            value={newCoSupPass}
                            onChange={(e) => setNewCoSupPass(e.target.value)}
                            placeholder="الباسورد"
                            className="w-28 min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddCoSupervisor(g)}
                            className="min-h-[42px] px-3.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-bold text-xs cursor-pointer"
                          >
                            إضافة
                          </button>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(g)}
                          className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
                        >
                          حفظ التعديلات
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingGroupId(null)}
                          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-sm font-bold cursor-pointer"
                        >
                          إغلاق
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={g.id}
                    className="rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 bg-slate-50/50 dark:bg-[#0f1916] flex flex-col justify-between gap-3"
                  >
                    <div>
                      <h3 className="text-base font-extrabold text-emerald-900 dark:text-emerald-300">
                        {toEnglishDigits(g.name)}
                      </h3>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                        {(g.supervisors || []).map((s, idx) => (
                          <span key={s.id}>
                            {idx > 0 && <span className="mx-1.5 text-slate-400">·</span>}
                            <span className="font-bold">{s.name}</span>{' '}
                            <span className="text-slate-400 tabular-nums">({toEnglishDigits(s.password)})</span>
                          </span>
                        ))}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-2 tabular-nums">
                        الأعضاء: {members.length} · الاستماع: {listenPresent}/{listenMembers.length} · التسميع:{' '}
                        {recitPresent}/{members.length}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenGroup(g.id)}
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        <span>فتح الجروب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditing(g)}
                        className="min-h-[44px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onConfirm({
                            title: 'حذف الجروب نهائياً',
                            message: `هل أنت متأكد من حذف "${g.name}" وجميع أعضائه نهائياً؟`,
                            confirmLabel: 'نعم، حذف نهائي',
                            danger: true,
                            onConfirm: () => onDeleteGroup(g.id),
                          })
                        }
                        aria-label="حذف الجروب"
                        className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-900/60 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#131f1b] rounded-2xl border border-slate-200/80 dark:border-emerald-900/50 shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setShowCreds((v) => !v)}
            className="w-full min-h-[52px] px-4 sm:px-5 flex items-center justify-between text-sm font-bold text-emerald-900 dark:text-emerald-300 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              <span>تغيير اسم أو كلمات المرور (المشرف الرئيسي والجداول)</span>
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${showCreds ? 'rotate-180' : ''}`} />
          </button>
          {showCreds && (
            <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-slate-100 dark:border-emerald-900/40 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">اسم دخول المشرف الرئيسي:</label>
                  <input
                    type="text"
                    value={headEditName}
                    onChange={(e) => setHeadEditName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">كلمة مرور المشرف الرئيسي:</label>
                  <input
                    type="text"
                    value={headEditPass}
                    onChange={(e) => setHeadEditPass(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">كلمة مرور جزئية الجداول:</label>
                  <input
                    type="text"
                    value={headSchedPass}
                    onChange={(e) => setHeadSchedPass(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!headEditName.trim() || !normalizePassword(headEditPass.trim())) {
                    return showToast('اكتب الاسم وكلمة المرور');
                  }
                  onSaveCredentials(
                    headEditName.trim(),
                    normalizePassword(headEditPass.trim()),
                    normalizePassword(headSchedPass.trim())
                  );
                }}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
              >
                حفظ كلمات المرور والبيانات
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
