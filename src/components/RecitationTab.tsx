import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Copy,
  Hash,
  Search,
  Trash2,
  UserX,
  X,
  Zap,
} from 'lucide-react';
import type { AttendanceStatus, ConfirmDialogState, Member, Partnership } from '../types';
import {
  arabicIncludes,
  matchTypedNameToMember,
  parseUnifiedRecitationInput,
  toEnglishDigits,
} from '../utils/arabic';

type RecitationFilter = 'all' | 'absent' | 'excused' | 'unmarked' | 'present' | 'solo';

interface RecitationTabProps {
  members: Member[];
  partnerships: Partnership[];
  dayRecitation: Record<string, AttendanceStatus>;
  getAbsCount: (memberId: string) => number;
  onSetMemberStatus: (memberId: string, status: AttendanceStatus) => void;
  onTogglePartnership: (pId: string, markPresent: boolean) => void;
  onMarkAllPresent: () => void;
  onMarkRemainingAbsent: () => void;
  onClearDay: () => void;
  onApplyUnified: (matchedIds: string[], excusedIds: Set<string>, status: AttendanceStatus, autoRest: boolean) => void;
  onCopyAbsence: () => void;
  onOpenMemberDetail: (memberId: string) => void;
  onConfirm: (cfg: ConfirmDialogState) => void;
  showToast: (msg: string) => void;
}

export const RecitationTab: React.FC<RecitationTabProps> = ({
  members,
  partnerships,
  dayRecitation,
  getAbsCount,
  onSetMemberStatus,
  onTogglePartnership,
  onMarkAllPresent,
  onMarkRemainingAbsent,
  onClearDay,
  onApplyUnified,
  onCopyAbsence,
  onOpenMemberDetail,
  onConfirm,
  showToast,
}) => {
  const [searchQ, setSearchQ] = useState('');
  const [filter, setFilter] = useState<RecitationFilter>('all');
  const [quickOpen, setQuickOpen] = useState(true);
  const [unifiedInput, setUnifiedInput] = useState('');
  const [autoRest, setAutoRest] = useState(true);

  const sortedPartnerships = useMemo(
    () => [...partnerships].sort((a, b) => (a.number || 999) - (b.number || 999)),
    [partnerships]
  );

  const memberMap = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members]);

  const { numberedIds, multiPairedIds } = useMemo(() => {
    const validIds = new Set(members.map((m) => m.id));
    const nIds = new Set<string>();
    const mIds = new Set<string>();
    sortedPartnerships.forEach((p) => {
      const valid = (p.memberIds || []).filter((id) => validIds.has(id));
      valid.forEach((id) => nIds.add(id));
      if (valid.length >= 2) valid.forEach((id) => mIds.add(id));
    });
    return { numberedIds: nIds, multiPairedIds: mIds };
  }, [members, sortedPartnerships]);

  const counts = useMemo(() => {
    let absent = 0;
    let excused = 0;
    let present = 0;
    let unmarked = 0;
    members.forEach((m) => {
      const st = dayRecitation[m.id];
      if (st === 'absent') absent++;
      else if (st === 'excused') excused++;
      else if (st === 'present') present++;
      else unmarked++;
    });
    const soloCount = members.filter((m) => !multiPairedIds.has(m.id)).length;
    return { absent, excused, present, unmarked, recorded: members.length - unmarked, soloCount };
  }, [members, dayRecitation, multiPairedIds]);

  const unifiedPreview = useMemo(() => {
    if (!unifiedInput.trim()) return null;
    const { numbers, nameTokens } = parseUnifiedRecitationInput(unifiedInput);
    const byNum: Record<number, Partnership> = {};
    sortedPartnerships.forEach((p, idx) => {
      byNum[p.number || idx + 1] = p;
    });

    const allMatchedSet = new Set<string>();
    const excusedSet = new Set<string>();
    const foundNumberLines: Array<{ num: number; excused: boolean; names: string[] }> = [];
    const missingNums: number[] = [];

    numbers.forEach(({ num, excused }) => {
      const p = byNum[num];
      if (p) {
        const pM = p.memberIds.map((id) => memberMap[id]).filter(Boolean);
        pM.forEach((m) => {
          allMatchedSet.add(m.id);
          if (excused) excusedSet.add(m.id);
        });
        foundNumberLines.push({ num, excused, names: pM.map((m) => m.name) });
      } else {
        missingNums.push(num);
      }
    });

    const matchedIndividual: Member[] = [];
    const indSet = new Set<string>();
    const ambiguous: Array<{ entry: string; names: string[] }> = [];
    const unmatched: string[] = [];

    nameTokens.forEach((item) => {
      const res = matchTypedNameToMember(item.name, members);
      if (res.status === 'matched') {
        allMatchedSet.add(res.member.id);
        if (item.excused) excusedSet.add(res.member.id);
        if (!indSet.has(res.member.id)) {
          indSet.add(res.member.id);
          matchedIndividual.push(res.member);
        }
      } else if (res.status === 'ambiguous') {
        ambiguous.push({ entry: res.entry, names: res.names });
      } else if (res.status === 'unmatched') {
        unmatched.push(res.entry);
      }
    });

    return {
      matchedIds: Array.from(allMatchedSet),
      excusedSet,
      foundNumberLines,
      missingNums,
      matchedIndividual,
      ambiguous,
      unmatched,
    };
  }, [unifiedInput, sortedPartnerships, memberMap, members]);

  const handleApplyUnified = (status: AttendanceStatus) => {
    if (!unifiedPreview || !unifiedPreview.matchedIds.length) {
      return showToast('اكتبي أرقام رفقاء أو أسماء صحيحة موجودة بالجروب أولاً');
    }
    onApplyUnified(unifiedPreview.matchedIds, unifiedPreview.excusedSet, status, autoRest);
    setUnifiedInput('');
  };

  const normQ = toEnglishDigits(searchQ.trim()).replace(/^#/, '').replace(/^رقم\s*/, '').trim().toLowerCase();
  const isNumSearch = /^\d+$/.test(normQ);

  const visiblePartnerships = useMemo(() => {
    let list = sortedPartnerships.map((p, idx) => ({ p, pNum: p.number || idx + 1 }));
    if (normQ) {
      if (isNumSearch) {
        list = list
          .filter((it) => String(it.pNum).startsWith(normQ))
          .sort((a, b) => (a.pNum === Number(normQ) ? 0 : 1) - (b.pNum === Number(normQ) ? 0 : 1) || a.pNum - b.pNum);
      } else {
        list = list.filter((it) =>
          it.p.memberIds.some((id) => memberMap[id] && arabicIncludes(memberMap[id].name, searchQ))
        );
      }
    }
    return list;
  }, [sortedPartnerships, normQ, isNumSearch, memberMap, searchQ]);

  const matchesStatus = (st: AttendanceStatus | undefined) => {
    if (filter === 'all') return true;
    if (filter === 'absent') return st === 'absent';
    if (filter === 'excused') return st === 'excused';
    if (filter === 'present') return st === 'present';
    if (filter === 'unmarked') return !st;
    return true;
  };

  const unpairedMembers = useMemo(() => {
    let list = members.filter((m) => !numberedIds.has(m.id) && matchesStatus(dayRecitation[m.id]));
    if (normQ) {
      list = isNumSearch ? [] : list.filter((m) => arabicIncludes(m.name, searchQ));
    }
    return list;
  }, [members, numberedIds, dayRecitation, filter, normQ, isNumSearch, searchQ]);

  const renderMemberRow = (m: Member) => {
    const st = dayRecitation[m.id];
    const absCount = getAbsCount(m.id);
    const rowBg =
      st === 'present'
        ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/35'
        : st === 'absent'
          ? 'border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-950/30'
          : st === 'excused'
            ? 'border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/30'
            : 'border-slate-200/80 dark:border-emerald-900/50 bg-slate-50/40 dark:bg-[#0f1916]';

    return (
      <div
        key={m.id}
        className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${rowBg}`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onOpenMemberDetail(m.id)}
              className="text-right font-bold text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 hover:text-emerald-700 dark:hover:text-emerald-300 underline decoration-dotted decoration-emerald-700/40 underline-offset-4 cursor-pointer"
            >
              {m.name}
            </button>
            {m.recitationOnly && (
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">· تسميع فقط</span>
            )}
          </div>
          {absCount > 0 && (
            <div className="text-xs font-bold text-red-600 dark:text-red-400 mt-1">
              غياب التسميع المتتابع: {'🔴'.repeat(absCount)} {absCount > 2 ? '(إنذار بالحذف)' : ''}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 sm:flex gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSetMemberStatus(m.id, 'present')}
            className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
              st === 'present'
                ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                : 'bg-white dark:bg-[#131f1b] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>سمّع</span>
          </button>
          <button
            type="button"
            onClick={() => onSetMemberStatus(m.id, 'excused')}
            className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
              st === 'excused'
                ? 'bg-amber-600 border-amber-600 text-white shadow-sm'
                : 'bg-white dark:bg-[#131f1b] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>بعذر</span>
          </button>
          <button
            type="button"
            onClick={() => onSetMemberStatus(m.id, 'absent')}
            className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
              st === 'absent'
                ? 'bg-red-600 border-red-600 text-white shadow-sm'
                : 'bg-white dark:bg-[#131f1b] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            <span>لم يسمّع</span>
          </button>
        </div>
      </div>
    );
  };

  let renderedCardsCount = 0;

  return (
    <div className="space-y-3.5 animate-fade-in">
      {/* Primary Toolbar */}
      <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <button
          type="button"
          onClick={onCopyAbsence}
          className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-l from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Copy className="w-4 h-4 shrink-0" />
          <span>نسخ رسالة غياب التسميع لليوم (مع الإنذارات 🔴)</span>
        </button>

        {members.length > 0 && (
          <div className="text-center text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            المُسجَّل اليوم: {counts.recorded} من {members.length} · المتبقي: {counts.unmarked}
          </div>
        )}

        {/* Quick Unified Box */}
        <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/70 p-3.5 space-y-2.5">
          <button
            type="button"
            onClick={() => setQuickOpen((v) => !v)}
            className="w-full flex items-center justify-between text-sm font-extrabold text-emerald-900 dark:text-emerald-300 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>تسجيل سريع (بالأرقام والأسماء معاً)</span>
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${quickOpen ? 'rotate-180' : ''}`} />
          </button>

          {quickOpen && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                اكتبي أرقام الرفقاء (مثل <code>1 3 5</code>) أو الأسماء (كل اسم في سطر أو بفاصلة <code>،</code>).
              </p>
              <textarea
                dir="rtl"
                rows={3}
                value={unifiedInput}
                onChange={(e) => setUnifiedInput(e.target.value)}
                placeholder={'مثال: 1 3 5\nندى إمام، مريم كرم'}
                className="w-full p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
              />

              {unifiedPreview && (
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#0f1916] border border-dashed border-slate-300 dark:border-emerald-800 space-y-1.5 text-xs">
                  <div className="font-extrabold text-emerald-800 dark:text-emerald-300">
                    إجمالي المحددين ({unifiedPreview.matchedIds.length}):
                  </div>
                  {unifiedPreview.foundNumberLines.map((fn) => (
                    <div key={fn.num}>
                      <strong>
                        رقم {fn.num}
                        {fn.excused ? ' (بعذر)' : ''}:
                      </strong>{' '}
                      {fn.names.join(' ، ')}
                    </div>
                  ))}
                  {unifiedPreview.matchedIndividual.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {unifiedPreview.matchedIndividual.map((m) => {
                        const isExc = unifiedPreview.excusedSet.has(m.id);
                        return (
                          <span
                            key={m.id}
                            className={`px-2.5 py-0.5 rounded-full border font-bold ${
                              isExc
                                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 text-amber-800 dark:text-amber-200'
                                : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                            }`}
                          >
                            {m.name}
                            {isExc ? ' (بعذر)' : ''}
                          </span>
                        );
                      })}
                    </div>
                  )}
                  {!unifiedPreview.matchedIds.length && (
                    <div className="text-slate-500">لم تتم مطابقة أي رقم رفقاء أو اسم عضو بعد.</div>
                  )}
                  {unifiedPreview.missingNums.length > 0 && (
                    <div className="text-red-600 dark:text-red-400 font-bold">
                      ⚠️ أرقام رفقاء غير موجودة: {unifiedPreview.missingNums.join(' ، ')}
                    </div>
                  )}
                  {unifiedPreview.ambiguous.map((a, idx) => (
                    <div key={idx} className="text-amber-700 dark:text-amber-300 font-bold">
                      ⚠️ «{a.entry}» يطابق أكثر من عضو ({a.names.join('، ')}) — اكتبي الاسم الثنائي
                    </div>
                  ))}
                  {unifiedPreview.unmatched.length > 0 && (
                    <div className="text-red-600 dark:text-red-400 font-bold">
                      ❌ أسماء غير موجودة: {unifiedPreview.unmatched.join(' ، ')}
                    </div>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-300 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={autoRest}
                  onChange={(e) => setAutoRest(e.target.checked)}
                  className="w-4 h-4 accent-emerald-700"
                />
                <span>تسجيل باقي غير المسجلين بالعكس تلقائياً (مثلاً الباقي حضور عند تسجيل الغياب)</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyUnified('present')}
                  className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                >
                  ✅ تسجيل حضور (سمّع)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyUnified('absent')}
                  className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
                >
                  ❌ تسجيل غياب
                </button>
              </div>
            </div>
          )}
        </div>

        <hr className="border-slate-100 dark:border-emerald-900/40" />

        {/* Search & Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="ابحث برقم الرفقاء (مثال: 5) أو بالاسم..."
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
              onChange={(e) => setFilter(e.target.value as RecitationFilter)}
              aria-label="تصفية قائمة التسميع"
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold tabular-nums cursor-pointer"
            >
              <option value="all">الكل ({members.length})</option>
              <option value="unmarked">⏳ لم يُسجل ({counts.unmarked})</option>
              <option value="absent">❌ الغائبين ({counts.absent})</option>
              <option value="excused">⏳ بعذر ({counts.excused})</option>
              <option value="present">✅ الحاضرين ({counts.present})</option>
              {counts.soloCount > 0 && <option value="solo">👤 بدون رفيقة ({counts.soloCount})</option>}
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

        {/* Bulk Controls */}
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
              if (!Object.keys(dayRecitation).length) return showToast('لا يوجد تسجيل في التسميع لهذا اليوم');
              onConfirm({
                title: 'مسح تسجيل التسميع لليوم',
                message: 'هل تريد مسح جميع تسجيلات التسميع لهذا اليوم؟',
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

      {/* Partnership Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {visiblePartnerships.map(({ p, pNum }) => {
          const allValid = p.memberIds.map((id) => memberMap[id]).filter(Boolean);
          if (!allValid.length) return null;
          const isSolo = allValid.length === 1;
          if (filter === 'solo' && !isSolo) return null;

          let shownMembers = allValid.filter((m) => matchesStatus(dayRecitation[m.id]));
          if (filter === 'all' && normQ && !isNumSearch) shownMembers = allValid;
          if (!shownMembers.length) return null;
          renderedCardsCount++;

          const allPresent = allValid.every((m) => dayRecitation[m.id] === 'present');

          return (
            <div
              key={p.id}
              className={`rounded-2xl p-4 border shadow-sm space-y-3 ${
                allPresent
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/25'
                  : 'border-slate-200/80 dark:border-emerald-900/50 bg-white dark:bg-[#131f1b]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap pb-2.5 border-b border-dashed border-slate-200 dark:border-emerald-900/50">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-800 text-white text-xs font-extrabold tabular-nums">
                    <Hash className="w-3.5 h-3.5" />
                    <span>{isSolo ? `رقم ${pNum}` : `رفقاء ${pNum}`}</span>
                  </span>
                  {!isSolo && (
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {allValid.length === 3 ? 'ثلاثي' : 'ثنائي'}
                    </span>
                  )}
                </div>

                {!isSolo && (
                  <button
                    type="button"
                    onClick={() => onTogglePartnership(p.id, !allPresent)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                      allPresent
                        ? 'bg-emerald-700 text-white'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                    }`}
                  >
                    {allPresent ? '✅ سمّع الكل' : 'تسميع للكل'}
                  </button>
                )}
              </div>

              <div className="space-y-2">{shownMembers.map((m) => renderMemberRow(m))}</div>
            </div>
          );
        })}
      </div>

      {unpairedMembers.length > 0 && (
        <div className="rounded-2xl p-4 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
          <strong className="block text-sm font-extrabold text-amber-900 dark:text-amber-300">
            أعضاء بدون رقم كشف حالياً ({unpairedMembers.length}):
          </strong>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
            {unpairedMembers.map((m) => renderMemberRow(m))}
          </div>
        </div>
      )}

      {!members.length ? (
        <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-8 text-center text-sm font-semibold text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-emerald-900/50">
          لا يوجد أعضاء في هذا الجروب بعد.
        </div>
      ) : (
        !renderedCardsCount &&
        !unpairedMembers.length && (
          <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-8 text-center text-sm font-semibold text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-emerald-900/50">
            {filter === 'absent'
              ? '✨ ما شاء الله، لا يوجد غياب في التسميع اليوم!'
              : normQ && isNumSearch
                ? `لا توجد مجموعة أو عضوة برقم "${toEnglishDigits(searchQ)}".`
                : 'لا توجد نتائج مطابقة للبحث أو التصفية الحالية.'}
          </div>
        )
      )}
    </div>
  );
};
