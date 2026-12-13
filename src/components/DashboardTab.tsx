import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Minus,
  Search,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { AppDB, Group, Member, Partnership } from '../types';
import { arabicIncludes, compareArabic, copyToClipboard, toEnglishDigits } from '../utils/arabic';
import {
  buildDashboardScope,
  buildDashboardSummaryMessage,
  computeStatsForScope,
  type DashPeriodMode,
  getGroupAttendanceDates,
  getPreviousMonthDelta,
} from '../utils/dashboard';

interface DashboardTabProps {
  db: AppDB;
  group: Group;
  members: Member[];
  partnerships: Partnership[];
  currentDate: string;
  periodMode: DashPeriodMode;
  onPeriodModeChange: (mode: DashPeriodMode) => void;
  monthValue: string;
  onMonthValueChange: (ym: string) => void;
  customStart: string;
  customEnd: string;
  onCustomRangeChange: (start: string, end: string) => void;
  onOpenMemberDetail: (memberId: string, scopeMode: DashPeriodMode) => void;
  showToast: (msg: string) => void;
}

type TierFilter = 'all' | 'high' | 'mid' | 'low';
type SortOption = 'rate_desc' | 'rate_asc' | 'absent_desc' | 'roster' | 'name';

export const DashboardTab: React.FC<DashboardTabProps> = ({
  db,
  group,
  members,
  partnerships,
  currentDate,
  periodMode,
  onPeriodModeChange,
  monthValue,
  onMonthValueChange,
  customStart,
  customEnd,
  onCustomRangeChange,
  onOpenMemberDetail,
  showToast,
}) => {
  const [searchQ, setSearchQ] = useState('');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('rate_desc');

  const allGroupDates = useMemo(() => getGroupAttendanceDates(db, members), [db, members]);

  const data = useMemo(() => {
    const scope = buildDashboardScope(allGroupDates, currentDate, periodMode, monthValue, customStart, customEnd);
    return computeStatsForScope(db, group, members, partnerships, scope);
  }, [allGroupDates, currentDate, periodMode, monthValue, customStart, customEnd, db, group, members, partnerships]);

  const monthDelta = useMemo(() => {
    if (data.scope.mode !== 'month') return null;
    return getPreviousMonthDelta(db, group, members, partnerships, allGroupDates, monthValue, data);
  }, [data, db, group, members, partnerships, allGroupDates, monthValue]);

  const shiftMonth = (delta: number) => {
    const [y, m] = (monthValue || currentDate.slice(0, 7)).split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    onMonthValueChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleCopySummary = async () => {
    const msg = buildDashboardSummaryMessage(group, data);
    if (!msg) return showToast('لا توجد بيانات التزام مسجلة في هذه الفترة للنسخ');
    const ok = await copyToClipboard(msg);
    showToast(ok ? '✅ تم نسخ ملخص الالتزام بنجاح!' : 'تعذر النسخ التلقائي');
  };

  const { memberStats, dailySeries, avgOverall, avgListen, avgRecit, totalMembers } = data;
  const highCount = memberStats.filter((s) => s.overallRate !== null && s.overallRate >= 90).length;
  const midCount = memberStats.filter((s) => s.overallRate !== null && s.overallRate >= 70 && s.overallRate < 90).length;
  const lowCount = memberStats.filter((s) => s.overallRate !== null && s.overallRate < 70).length;
  const listenDaysCount = data.scope.dates.filter((_, idx) => dailySeries[idx].lRec > 0).length;
  const recitDaysCount = data.scope.dates.filter((_, idx) => dailySeries[idx].rRec > 0).length;

  const topCommitted = useMemo(() => {
    return memberStats
      .filter((s) => s.overallRate !== null)
      .sort(
        (a, b) =>
          (b.overallRate ?? 0) - (a.overallRate ?? 0) ||
          b.totalPresent - a.totalPresent ||
          compareArabic(a.member.name, b.member.name)
      )
      .slice(0, 5);
  }, [memberStats]);

  const needFollowUp = useMemo(() => {
    return memberStats
      .filter((s) => s.overallRate !== null && ((s.overallRate ?? 100) < 85 || s.totalAbsent > 0))
      .sort(
        (a, b) =>
          (a.overallRate ?? 0) - (b.overallRate ?? 0) ||
          b.totalAbsent - a.totalAbsent ||
          compareArabic(a.member.name, b.member.name)
      )
      .slice(0, 5);
  }, [memberStats]);

  const filteredRows = useMemo(() => {
    let list = memberStats.filter((s) => arabicIncludes(s.member.name, searchQ));
    if (tierFilter === 'high') list = list.filter((s) => s.overallRate !== null && s.overallRate >= 90);
    else if (tierFilter === 'mid')
      list = list.filter((s) => s.overallRate !== null && s.overallRate >= 70 && s.overallRate < 90);
    else if (tierFilter === 'low') list = list.filter((s) => s.overallRate !== null && s.overallRate < 70);

    return [...list].sort((a, b) => {
      if (sortBy === 'rate_desc') {
        if (a.overallRate === null && b.overallRate !== null) return 1;
        if (a.overallRate !== null && b.overallRate === null) return -1;
        return (
          (b.overallRate ?? -1) - (a.overallRate ?? -1) ||
          b.totalPresent - a.totalPresent ||
          compareArabic(a.member.name, b.member.name)
        );
      }
      if (sortBy === 'rate_asc') {
        if (a.overallRate === null && b.overallRate !== null) return 1;
        if (a.overallRate !== null && b.overallRate === null) return -1;
        return (
          (a.overallRate ?? 999) - (b.overallRate ?? 999) ||
          b.totalAbsent - a.totalAbsent ||
          compareArabic(a.member.name, b.member.name)
        );
      }
      if (sortBy === 'absent_desc') {
        return (
          b.totalAbsent - a.totalAbsent ||
          (a.overallRate ?? 999) - (b.overallRate ?? 999) ||
          compareArabic(a.member.name, b.member.name)
        );
      }
      if (sortBy === 'roster') {
        return a.rosterOrder - b.rosterOrder || compareArabic(a.member.name, b.member.name);
      }
      return compareArabic(a.member.name, b.member.name);
    });
  }, [memberStats, searchQ, tierFilter, sortBy]);

  const tierTextClass = (rate: number | null) => {
    if (rate === null) return 'text-slate-400 dark:text-slate-500';
    if (rate >= 90) return 'text-emerald-700 dark:text-emerald-300 font-extrabold';
    if (rate >= 70) return 'text-amber-700 dark:text-amber-300 font-extrabold';
    return 'text-red-700 dark:text-red-300 font-extrabold';
  };

  const tierBarColor = (rate: number | null) => {
    if (rate === null) return '#94a3b8';
    if (rate >= 90) return '#059669';
    if (rate >= 70) return '#d97706';
    return '#dc2626';
  };

  const tierLabel = (rate: number | null) => {
    if (rate === null) return 'بدون تسجيل';
    if (rate >= 90) return 'ملتزمة جداً';
    if (rate >= 70) return 'جيد';
    return 'تحتاج متابعة';
  };

  const renderDelta = (deltaVal: number | null | undefined) => {
    if (deltaVal === null || deltaVal === undefined) return null;
    if (deltaVal > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
          <ArrowUpRight className="w-3.5 h-3.5" />+{toEnglishDigits(deltaVal)}%
        </span>
      );
    }
    if (deltaVal < 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-red-600 dark:text-red-300 tabular-nums">
          <ArrowDownRight className="w-3.5 h-3.5" />
          {toEnglishDigits(deltaVal)}%
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
        <Minus className="w-3 h-3" />
        0%
      </span>
    );
  };

  const renderRingCard = (
    title: string,
    rate: number | null,
    strokeColor: string,
    trackClass: string,
    cardClass: string,
    titleClass: string,
    subNode: React.ReactNode,
    deltaVal: number | null | undefined
  ) => {
    const pct = rate !== null ? Math.max(0, Math.min(100, rate)) : 0;
    const r = 29;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - pct / 100);
    return (
      <div className={`rounded-2xl p-3.5 border flex flex-col items-center text-center gap-2 ${cardClass}`}>
        <div className={`text-xs font-extrabold ${titleClass}`}>{title}</div>
        <div className="flex items-center justify-center gap-2">
          <div className="relative w-[74px] h-[74px]">
            <svg viewBox="0 0 72 72" width="74" height="74" aria-hidden="true">
              <circle cx="36" cy="36" r={r} fill="none" className={trackClass} strokeWidth="7" />
              {rate !== null && (
                <circle
                  cx="36"
                  cy="36"
                  r={r}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circ.toFixed(2)}
                  strokeDashoffset={offset.toFixed(2)}
                  transform="rotate(-90 36 36)"
                />
              )}
            </svg>
            <div className={`absolute inset-0 flex items-center justify-center text-base font-extrabold tabular-nums ${titleClass}`}>
              {rate !== null ? `${toEnglishDigits(rate)}%` : '—'}
            </div>
          </div>
          {renderDelta(deltaVal)}
        </div>
        <div className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 leading-snug">
          {subNode}
          {deltaVal !== null && deltaVal !== undefined && (
            <span className="text-slate-400 dark:text-slate-500"> · عن الشهر السابق</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Period Control Card */}
      <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-base font-extrabold text-emerald-900 dark:text-emerald-300">
              داشبورد متابعة الالتزام
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5 tabular-nums">
              {data.scope.label} · {toEnglishDigits(data.scope.dates.length)} يوم مسجَّل
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopySummary}
            className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>نسخ ملخص الالتزام</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/60"
            role="tablist"
            aria-label="الفترة الزمنية"
          >
            {(
              [
                { id: 'all', label: 'منذ البداية' },
                { id: 'month', label: 'خلال الشهر' },
                { id: 'custom', label: 'فترة مخصصة' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={periodMode === opt.id}
                onClick={() => onPeriodModeChange(opt.id)}
                className={`min-h-[42px] px-3 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                  periodMode === opt.id
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-emerald-900 dark:text-emerald-200 hover:bg-white/70 dark:hover:bg-emerald-900/30'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {periodMode === 'month' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="الشهر السابق"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={monthValue}
                onChange={(e) => {
                  if (e.target.value) onMonthValueChange(e.target.value);
                }}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs font-bold tabular-nums"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="الشهر التالي"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          )}

          {periodMode === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500">من:</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => onCustomRangeChange(e.target.value, customEnd)}
                  className="flex-1 min-w-0 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs font-semibold tabular-nums"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500">إلى:</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => onCustomRangeChange(customStart, e.target.value)}
                  className="flex-1 min-w-0 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs font-semibold tabular-nums"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* KPI Ring Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {renderRingCard(
          'متوسط الالتزام العام',
          avgOverall,
          '#059669',
          'stroke-emerald-100 dark:stroke-emerald-950/80',
          'bg-gradient-to-b from-emerald-50/90 to-white dark:from-emerald-950/40 dark:to-[#131f1b] border-emerald-200 dark:border-emerald-900/60',
          'text-emerald-700 dark:text-emerald-300',
          <>
            <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
              {toEnglishDigits(highCount)} ≥ 90%
            </span>{' '}
            ·{' '}
            <span className="text-red-600 dark:text-red-300 tabular-nums">
              {toEnglishDigits(lowCount)} متابعة
            </span>
          </>,
          monthDelta?.overall
        )}
        {renderRingCard(
          'التزام الاستماع',
          avgListen,
          '#0284c7',
          'stroke-sky-100 dark:stroke-sky-950/80',
          'bg-gradient-to-b from-sky-50/90 to-white dark:from-sky-950/35 dark:to-[#131f1b] border-sky-200 dark:border-sky-900/50',
          'text-sky-700 dark:text-sky-300',
          <span className="tabular-nums">{toEnglishDigits(listenDaysCount)} يوم للاستماع</span>,
          monthDelta?.listen
        )}
        {renderRingCard(
          'التزام التسميع',
          avgRecit,
          '#d97706',
          'stroke-amber-100 dark:stroke-amber-950/80',
          'bg-gradient-to-b from-amber-50/90 to-white dark:from-amber-950/35 dark:to-[#131f1b] border-amber-200 dark:border-amber-900/50',
          'text-amber-700 dark:text-amber-300',
          <span className="tabular-nums">{toEnglishDigits(recitDaysCount)} يوم للتسميع</span>,
          monthDelta?.recit
        )}
        <div className="rounded-2xl p-3.5 border border-violet-200 dark:border-violet-900/50 bg-gradient-to-b from-violet-50/90 to-white dark:from-violet-950/35 dark:to-[#131f1b] flex flex-col items-center justify-between text-center gap-2">
          <div className="text-xs font-extrabold text-violet-700 dark:text-violet-300">أيام المتابعة / الأعضاء</div>
          <div className="flex items-center justify-center gap-3.5 py-2">
            <div>
              <div className="text-2xl font-extrabold text-violet-700 dark:text-violet-300 tabular-nums">
                {toEnglishDigits(data.scope.dates.length)}
              </div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">يوم</div>
            </div>
            <div className="w-px h-8 bg-violet-200 dark:bg-violet-800/60" />
            <div>
              <div className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">
                {toEnglishDigits(totalMembers)}
              </div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">عضوة</div>
            </div>
          </div>
          <div className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            المسجلون في الجروب: {toEnglishDigits(totalMembers)}
          </div>
        </div>
      </section>

      {/* Top Committed & Needs Follow-up */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h3 className="text-sm font-extrabold text-emerald-900 dark:text-emerald-300 inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>الأكثر التزاماً</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">أعلى نسبة حضور</span>
          </div>
          {!topCommitted.length ? (
            <div className="py-6 text-center text-xs font-semibold text-slate-400">لا توجد تسجيلات كافية بعد</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-emerald-900/40">
              {topCommitted.map((s, idx) => (
                <button
                  key={s.member.id}
                  type="button"
                  onClick={() => onOpenMemberDetail(s.member.id, periodMode)}
                  className="w-full py-2.5 px-1.5 rounded-xl hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {toEnglishDigits(idx + 1)}. {s.member.name}
                    </div>
                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                      حضر {toEnglishDigits(s.totalPresent)} من {toEnglishDigits(s.totalSessions)} · سلسلة:{' '}
                      {toEnglishDigits(s.bestStreak)} يوم
                    </div>
                  </div>
                  <span className={`text-sm shrink-0 tabular-nums ${tierTextClass(s.overallRate)}`}>
                    {toEnglishDigits(s.overallRate)}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h3 className="text-sm font-extrabold text-red-700 dark:text-red-300 inline-flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" />
              <span>تحتاج متابعة وتشجيع</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">أكثر غياباً أو أقل نسبة</span>
          </div>
          {!needFollowUp.length ? (
            <div className="py-6 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              ✨ ما شاء الله، جميع الأعضاء ملتزمون في هذه الفترة!
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-emerald-900/40">
              {needFollowUp.map((s) => (
                <button
                  key={s.member.id}
                  type="button"
                  onClick={() => onOpenMemberDetail(s.member.id, periodMode)}
                  className="w-full py-2.5 px-1.5 rounded-xl hover:bg-red-50/50 dark:hover:bg-red-950/20 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {s.member.name}
                    </div>
                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                      غياب: {toEnglishDigits(s.totalAbsent)} · بعذر: {toEnglishDigits(s.totalExcused)} · متتابع:{' '}
                      {toEnglishDigits(Math.max(s.curAbsL, s.curAbsR))}
                    </div>
                  </div>
                  <span className={`text-sm shrink-0 tabular-nums ${tierTextClass(s.overallRate)}`}>
                    {toEnglishDigits(s.overallRate)}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Full Members Commitment Table */}
      <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-1.5">
          <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            جدول التزام جميع الأعضاء ({toEnglishDigits(filteredRows.length)})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
            اضغطي على أي اسم لعرض سجل أيامه
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="ابحث عن اسم في الداشبورد..."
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
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs font-extrabold cursor-pointer"
          >
            <option value="rate_desc">الأعلى التزاماً</option>
            <option value="rate_asc">الأقل التزاماً</option>
            <option value="absent_desc">الأكثر غياباً</option>
            <option value="roster">ترتيب الكشف</option>
            <option value="name">أبجدي</option>
          </select>
        </div>

        {/* Tier filter tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              { key: 'all', label: `الكل (${toEnglishDigits(memberStats.length)})`, activeCls: 'bg-emerald-700 text-white border-emerald-700' },
              { key: 'high', label: `≥90% (${toEnglishDigits(highCount)})`, activeCls: 'bg-emerald-700 text-white border-emerald-700' },
              { key: 'mid', label: `70-89% (${toEnglishDigits(midCount)})`, activeCls: 'bg-amber-600 text-white border-amber-600' },
              { key: 'low', label: `<70% (${toEnglishDigits(lowCount)})`, activeCls: 'bg-red-600 text-white border-red-600' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setTierFilter(f.key)}
              className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-extrabold transition-colors tabular-nums cursor-pointer ${
                tierFilter === f.key
                  ? f.activeCls
                  : 'border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0f1916] text-slate-700 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {!memberStats.length ? (
          <div className="py-8 text-center text-sm font-semibold text-slate-500">لا يوجد أعضاء في هذا الجروب بعد.</div>
        ) : !filteredRows.length ? (
          <div className="py-8 text-center text-sm font-semibold text-slate-500">
            لا توجد نتائج مطابقة للبحث أو التصفية الحالية.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-right border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-emerald-900/50 text-[11.5px] font-extrabold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2">#</th>
                  <th className="py-2.5 px-2">الاسم</th>
                  <th className="py-2.5 px-2">نسبة الالتزام</th>
                  <th className="py-2.5 px-2">الاستماع</th>
                  <th className="py-2.5 px-2">التسميع</th>
                  <th className="py-2.5 px-2">الحضور / الغياب / بعذر</th>
                  <th className="py-2.5 px-2">التقييم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                {filteredRows.map((s, idx) => {
                  const rateStr = s.overallRate !== null ? `${toEnglishDigits(s.overallRate)}%` : '—';
                  const fillW = s.overallRate !== null ? s.overallRate : 0;
                  const listenStr = s.member.recitationOnly
                    ? 'تسميع فقط'
                    : s.lRate !== null
                      ? `${toEnglishDigits(s.lRate)}% (${toEnglishDigits(s.lPresent)}/${toEnglishDigits(s.lRecorded)})`
                      : '—';
                  const recitStr =
                    s.rRate !== null
                      ? `${toEnglishDigits(s.rRate)}% (${toEnglishDigits(s.rPresent)}/${toEnglishDigits(s.rRecorded)})`
                      : '—';

                  return (
                    <tr
                      key={s.member.id}
                      onClick={() => onOpenMemberDetail(s.member.id, periodMode)}
                      className="hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-2 font-bold text-slate-400 tabular-nums">{toEnglishDigits(idx + 1)}</td>
                      <td className="py-3 px-2">
                        <div className="font-extrabold text-slate-900 dark:text-slate-100 text-[13px]">
                          {s.member.name}
                        </div>
                        {s.partnerNum && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            كشف #{toEnglishDigits(s.partnerNum)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 min-w-[110px]">
                        <div className={`text-sm tabular-nums mb-1 ${tierTextClass(s.overallRate)}`}>{rateStr}</div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-emerald-950 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${fillW}%`, backgroundColor: tierBarColor(s.overallRate) }}
                          />
                        </div>
                      </td>
                      <td
                        className={`py-3 px-2 font-bold tabular-nums ${
                          s.member.recitationOnly
                            ? 'text-slate-400'
                            : 'text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {listenStr}
                      </td>
                      <td className="py-3 px-2 font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                        {recitStr}
                      </td>
                      <td className="py-3 px-2 font-bold whitespace-nowrap tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-300">{toEnglishDigits(s.totalPresent)}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="text-red-600 dark:text-red-300">{toEnglishDigits(s.totalAbsent)}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="text-amber-700 dark:text-amber-300">{toEnglishDigits(s.totalExcused)}</span>
                      </td>
                      <td className={`py-3 px-2 whitespace-nowrap ${tierTextClass(s.overallRate)}`}>
                        {tierLabel(s.overallRate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
