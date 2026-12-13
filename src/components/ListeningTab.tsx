import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Copy,
  FileText,
  Search,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import type { AttendanceStatus, ConfirmDialogState, Member } from '../types';
import {
  arabicIncludes,
  compareArabic,
  matchTypedNameToMember,
  normalizeArabicText,
  parseListeningBatchNames,
} from '../utils/arabic';

type ListeningFilter = 'all' | 'absent' | 'excused' | 'unmarked' | 'present';

interface ListeningTabProps {
  listeningMembers: Member[];
  dayListening: Record<string, AttendanceStatus>;
  getAbsCount: (memberId: string) => number;
  onSetStatus: (memberId: string, status: AttendanceStatus) => void;
  onMarkAllPresent: () => void;
  onMarkRemainingAbsent: () => void;
  onClearDay: () => void;
  onApplyBatch: (ids: string[], excusedIds: Set<string>, status: AttendanceStatus, autoRest: boolean) => void;
  onCopyAbsence: () => void;
  onOpenOcr: () => void;
  onOpenMemberDetail: (memberId: string) => void;
  onConfirm: (cfg: ConfirmDialogState) => void;
  showToast: (msg: string) => void;
}

export const ListeningTab: React.FC<ListeningTabProps> = ({
  listeningMembers,
  dayListening,
  getAbsCount,
  onSetStatus,
  onMarkAllPresent,
  onMarkRemainingAbsent,
  onClearDay,
  onApplyBatch,
  onCopyAbsence,
  onOpenOcr,
  onOpenMemberDetail,
  onConfirm,
  showToast,
}) => {
  const [searchQ, setSearchQ] = useState('');
  const [filter, setFilter] = useState<ListeningFilter>('all');
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchAutoRest, setBatchAutoRest] = useState(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());

  const counts = useMemo(() => {
    let absent = 0;
    let excused = 0;
    let present = 0;
    let unmarked = 0;
    listeningMembers.forEach((m) => {
      const st = dayListening[m.id];
      if (st === 'absent') absent++;
      else if (st === 'excused') excused++;
      else if (st === 'present') present++;
      else unmarked++;
    });
    return { absent, excused, present, unmarked, recorded: listeningMembers.length - unmarked };
  }, [listeningMembers, dayListening]);

  const filteredMembers = useMemo(() => {
    return listeningMembers
      .filter((m) => {
        if (!arabicIncludes(m.name, searchQ)) return false;
        const st = dayListening[m.id];
        if (filter === 'absent') return st === 'absent';
        if (filter === 'excused') return st === 'excused';
        if (filter === 'present') return st === 'present';
        if (filter === 'unmarked') return !st;
        return true;
      })
      .sort((a, b) => compareArabic(a.name, b.name));
  }, [listeningMembers, dayListening, searchQ, filter]);

  const batchPreview = useMemo(() => {
    if (!batchText.trim()) return null;
    const items = parseListeningBatchNames(batchText);
    const matched: Member[] = [];
    const matchedSet = new Set<string>();
    const excusedSet = new Set<string>();
    const ambiguous: Array<{ entry: string; names: string[] }> = [];
    const unmatched: string[] = [];

    items.forEach((item) => {
      const res = matchTypedNameToMember(item.name, listeningMembers);
      if (res.status === 'matched') {
        if (!excludedIds.has(res.member.id)) {
          if (item.excused) excusedSet.add(res.member.id);
          if (!matchedSet.has(res.member.id)) {
            matchedSet.add(res.member.id);
            matched.push(res.member);
          }
        }
      } else if (res.status === 'ambiguous') {
        ambiguous.push({ entry: res.entry, names: res.names });
      } else if (res.status === 'unmatched') {
        unmatched.push(res.entry);
      }
    });

    return { matched, excusedSet, ambiguous, unmatched };
  }, [batchText, listeningMembers, excludedIds]);

  const resolveAmbiguous = (rawEntry: string, chosenName: string) => {
    const items = parseListeningBatchNames(batchText);
    const normRaw = normalizeArabicText(rawEntry);
    let replaced = false;
    const updated = items.map((it) => {
      if (!replaced && normalizeArabicText(it.name) === normRaw) {
        replaced = true;
        return it.excused ? `${chosenName} عذر` : chosenName;
      }
      return it.excused ? `${it.name} عذر` : it.name;
    });
    if (!replaced) updated.push(chosenName);
    setBatchText(updated.join('\n'));
  };

  const handleApplyBatch = (status: AttendanceStatus) => {
    if (!batchPreview || !batchPreview.matched.length) {
      return showToast('اكتبي أو الصقي أسماء صحيحة من قائمة الاستماع أولاً');
    }
    onApplyBatch(
      batchPreview.matched.map((m) => m.id),
      batchPreview.excusedSet,
      status,
      batchAutoRest
    );
    setBatchText('');
    setExcludedIds(new Set());
  };

  return (
    <div className="space-y-3.5 animate-fade-in">
      {/* Primary Toolbar Card */}
      <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <button
          type="button"
          onClick={onCopyAbsence}
          className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-l from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Copy className="w-4 h-4 shrink-0" />
          <span>نسخ رسالة غياب الاستماع لليوم (مع الإنذارات 🔴)</span>
        </button>

        {listeningMembers.length > 0 && (
          <div className="text-center text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            المُسجَّل اليوم: {counts.recorded} من {listeningMembers.length} · المتبقي: {counts.unmarked}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onOpenOcr}
            className="min-h-[48px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>قراءة من صور الواتساب</span>
          </button>
          <button
            type="button"
            onClick={() => setBatchOpen((v) => !v)}
            className={`min-h-[48px] px-4 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 border transition-colors cursor-pointer ${
              batchOpen
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>كتابة / لصق أسماء دفعة واحدة</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${batchOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {batchOpen && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/60 space-y-2.5 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-300">
                تسجيل مجموعة أسماء دفعة واحدة
              </strong>
              <button
                type="button"
                onClick={() => setBatchOpen(false)}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              اكتبي أو الصقي الأسماء (كل اسم في سطر، أو بينهم فاصلة <code>،</code>).
            </p>
            <textarea
              dir="rtl"
              rows={4}
              value={batchText}
              onChange={(e) => {
                setBatchText(e.target.value);
                if (!e.target.value.trim()) setExcludedIds(new Set());
              }}
              placeholder={'مثال:\nسلسبيل محمد\nمريم كرم، أسماء أبو حسين'}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-sm"
            />

            {batchPreview && (
              <div className="p-2.5 rounded-xl bg-white dark:bg-[#131f1b] border border-dashed border-slate-300 dark:border-emerald-800 space-y-2 text-xs">
                <div className="font-extrabold text-emerald-800 dark:text-emerald-300">
                  الأسماء المطابقة ({batchPreview.matched.length}):
                </div>
                {batchPreview.matched.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {batchPreview.matched.map((m) => {
                      const isExc = batchPreview.excusedSet.has(m.id);
                      return (
                        <span
                          key={m.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-bold ${
                            isExc
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                          }`}
                        >
                          <span>
                            {m.name}
                            {isExc ? ' (بعذر)' : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExcludedIds((prev) => new Set(prev).add(m.id))}
                            aria-label="إزالة"
                            className="hover:opacity-100 opacity-75 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-slate-500">لم تتم مطابقة أي اسم من قائمة الاستماع بعد.</div>
                )}

                {batchPreview.ambiguous.map((a, idx) => (
                  <div key={idx} className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                    <div className="font-bold text-amber-900 dark:text-amber-200 mb-1">
                      ⚠️ «{a.entry}» يطابق أكثر من عضوة — اختاري:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {a.names.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => resolveAmbiguous(a.entry, n)}
                          className="px-2.5 py-1 rounded-full bg-white dark:bg-[#131f1b] border border-amber-400 text-amber-900 dark:text-amber-200 font-bold cursor-pointer"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                {batchPreview.unmatched.length > 0 && (
                  <div className="text-red-600 dark:text-red-400 font-bold">
                    ❌ أسماء لم نجدها: {batchPreview.unmatched.join(' ، ')}
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-300 cursor-pointer min-h-[36px]">
              <input
                type="checkbox"
                checked={batchAutoRest}
                onChange={(e) => setBatchAutoRest(e.target.checked)}
                className="w-4 h-4 accent-emerald-700"
              />
              <span>تسجيل باقي غير المسجلين بالعكس تلقائياً</span>
            </label>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleApplyBatch('present')}
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
              >
                ✅ تسجيل المحددين حاضر مرة واحدة
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyBatch('absent')}
                  className="min-h-[42px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
                >
                  ❌ غياب
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBatchText('');
                    setExcludedIds(new Set());
                  }}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] font-bold text-xs cursor-pointer"
                >
                  مسح
                </button>
              </div>
            </div>
          </div>
        )}

        <hr className="border-slate-100 dark:border-emerald-900/40" />

        {/* Search & Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="ابحث عن اسم في الاستماع..."
              className="w-full min-h-[44px] pr-9 pl-9 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
            />
            {searchQ && (
              <button
                type="button"
                onClick={() => setSearchQ('')}
                aria-label="مسح البحث"
                className="absolute left-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as ListeningFilter)}
              aria-label="تصفية قائمة الاستماع"
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold tabular-nums cursor-pointer"
            >
              <option value="all">الكل ({listeningMembers.length})</option>
              <option value="unmarked">⏳ لم يُسجل ({counts.unmarked})</option>
              <option value="absent">❌ الغائبين ({counts.absent})</option>
              <option value="excused">⏳ بعذر ({counts.excused})</option>
              <option value="present">✅ الحاضرين ({counts.present})</option>
            </select>
            {filter !== 'all' && (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                الكل
              </button>
            )}
          </div>
        </div>

        {/* Quick Bulk Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onMarkAllPresent}
            className="min-h-[44px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>تحضير الكل</span>
          </button>
          <button
            type="button"
            onClick={onMarkRemainingAbsent}
            className="min-h-[44px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserX className="w-4 h-4" />
            <span>الباقي غياب</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!Object.keys(dayListening).length) return showToast('لا يوجد تسجيل في الاستماع لهذا اليوم');
              onConfirm({
                title: 'مسح تسجيل الاستماع لليوم',
                message: 'هل تريد مسح جميع تسجيلات الاستماع لهذا اليوم؟',
                confirmLabel: 'نعم، مسح',
                danger: true,
                onConfirm: onClearDay,
              });
            }}
            className="col-span-2 sm:col-span-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-300 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>مسح اليوم</span>
          </button>
        </div>
      </div>

      {/* Member Cards */}
      {!listeningMembers.length ? (
        <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-8 text-center text-sm font-semibold text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-emerald-900/50">
          لا يوجد أعضاء لعرضهم في الاستماع.
        </div>
      ) : !filteredMembers.length ? (
        <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-8 text-center text-sm font-semibold text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-emerald-900/50">
          {filter === 'absent' ? '✨ ما شاء الله، لا يوجد غياب في الاستماع اليوم!' : 'لا يوجد أعضاء مطابقون للتصفية الحالية.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {filteredMembers.map((m) => {
            const st = dayListening[m.id];
            const absCount = getAbsCount(m.id);
            const rowBorder =
              st === 'present'
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/35'
                : st === 'absent'
                  ? 'border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-950/30'
                  : st === 'excused'
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/30'
                    : 'border-slate-200/90 dark:border-emerald-900/50 bg-white dark:bg-[#131f1b]';

            return (
              <div
                key={m.id}
                className={`rounded-2xl p-3.5 border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${rowBorder}`}
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenMemberDetail(m.id)}
                    className="text-right font-extrabold text-[15px] text-slate-900 dark:text-slate-100 hover:text-emerald-700 dark:hover:text-emerald-300 underline decoration-dotted decoration-emerald-700/40 underline-offset-4 cursor-pointer"
                  >
                    {m.name}
                  </button>
                  {absCount > 0 && (
                    <div className="text-xs font-bold text-red-600 dark:text-red-400 mt-1">
                      غياب متتابع: {'🔴'.repeat(absCount)} {absCount > 2 ? '(إنذار بالحذف)' : ''}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSetStatus(m.id, 'present')}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                      st === 'present'
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                        : 'bg-white dark:bg-[#0f1916] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>حاضر</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetStatus(m.id, 'excused')}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                      st === 'excused'
                        ? 'bg-amber-600 border-amber-600 text-white shadow-sm'
                        : 'bg-white dark:bg-[#0f1916] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>بعذر</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetStatus(m.id, 'absent')}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                      st === 'absent'
                        ? 'bg-red-600 border-red-600 text-white shadow-sm'
                        : 'bg-white dark:bg-[#0f1916] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>غائب</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
