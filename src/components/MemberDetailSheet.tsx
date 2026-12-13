import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, X as XIcon } from 'lucide-react';
import type { AppDB, Group, Member, Partnership } from '../types';
import { getArabicWeekday, toEnglishDigits } from '../utils/arabic';
import {
  buildDashboardScope,
  computeStatsForScope,
  type DashPeriodMode,
  getGroupAttendanceDates,
} from '../utils/dashboard';
import { BottomSheet } from './BottomSheet';

interface MemberDetailSheetProps {
  memberId: string | null;
  onClose: () => void;
  db: AppDB;
  group: Group;
  members: Member[];
  partnerships: Partnership[];
  currentDate: string;
  initialScopeMode: DashPeriodMode;
  dashPeriodMode: DashPeriodMode;
  dashMonthValue: string;
  dashCustomStart: string;
  dashCustomEnd: string;
}

export const MemberDetailSheet: React.FC<MemberDetailSheetProps> = ({
  memberId,
  onClose,
  db,
  group,
  members,
  partnerships,
  currentDate,
  initialScopeMode,
  dashPeriodMode,
  dashMonthValue,
  dashCustomStart,
  dashCustomEnd,
}) => {
  const [scopeMode, setScopeMode] = useState<DashPeriodMode>(initialScopeMode);

  useEffect(() => {
    if (memberId) {
      setScopeMode(initialScopeMode);
    }
  }, [memberId, initialScopeMode]);

  const allGroupDates = useMemo(() => getGroupAttendanceDates(db, members), [db, members]);

  const stat = useMemo(() => {
    if (!memberId) return null;
    const effectiveMode: DashPeriodMode =
      scopeMode === 'custom' && dashPeriodMode !== 'custom' ? 'all' : scopeMode;
    const scope = buildDashboardScope(
      allGroupDates,
      currentDate,
      effectiveMode,
      dashMonthValue,
      dashCustomStart,
      dashCustomEnd
    );
    const data = computeStatsForScope(db, group, members, partnerships, scope);
    const found = data.memberStats.find((s) => s.member.id === memberId);
    if (!found) return null;
    return { found, scopeLabel: data.scope.label };
  }, [
    memberId,
    scopeMode,
    dashPeriodMode,
    allGroupDates,
    currentDate,
    dashMonthValue,
    dashCustomStart,
    dashCustomEnd,
    db,
    group,
    members,
    partnerships,
  ]);

  const renderStatus = (st: string) => {
    if (st === 'recitationOnly') {
      return <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">تسميع فقط</span>;
    }
    if (st === 'present') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
          <Check className="w-3.5 h-3.5" />
          <span>حاضر</span>
        </span>
      );
    }
    if (st === 'excused') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-700 dark:text-amber-300">
          <Clock className="w-3.5 h-3.5" />
          <span>بعذر</span>
        </span>
      );
    }
    if (st === 'absent') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-red-700 dark:text-red-300">
          <XIcon className="w-3.5 h-3.5" />
          <span>غائب</span>
        </span>
      );
    }
    return <span className="text-xs text-slate-400">—</span>;
  };

  return (
    <BottomSheet
      open={Boolean(memberId && stat)}
      onClose={onClose}
      title={stat?.found.member.name || ''}
      subtitle={
        stat
          ? `${stat.scopeLabel}${
              stat.found.partnerNum ? ` · كشف #${toEnglishDigits(stat.found.partnerNum)}` : ''
            }${stat.found.member.recitationOnly ? ' · تسميع فقط' : ''}`
          : undefined
      }
      maxWidthClass="sm:max-w-xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
        >
          إغلاق
        </button>
      }
    >
      {stat && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/60">
            <button
              type="button"
              onClick={() => setScopeMode('all')}
              className={`min-h-[40px] rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                scopeMode === 'all'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-emerald-900 dark:text-emerald-200 hover:bg-white/60 dark:hover:bg-emerald-900/30'
              }`}
            >
              منذ البداية
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('month')}
              className={`min-h-[40px] rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                scopeMode === 'month'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-emerald-900 dark:text-emerald-200 hover:bg-white/60 dark:hover:bg-emerald-900/30'
              }`}
            >
              خلال الشهر
            </button>
            {dashPeriodMode === 'custom' && (
              <button
                type="button"
                onClick={() => setScopeMode('custom')}
                className={`col-span-2 sm:col-span-1 min-h-[40px] rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                  scopeMode === 'custom'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-emerald-900 dark:text-emerald-200 hover:bg-white/60 dark:hover:bg-emerald-900/30'
                }`}
              >
                فترة الداشبورد
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-center">
              <div className="text-lg sm:text-xl font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums">
                {stat.found.overallRate !== null ? `${toEnglishDigits(stat.found.overallRate)}%` : '—'}
              </div>
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-0.5">نسبة الالتزام</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-900/50 text-center">
              <div className="text-lg sm:text-xl font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
                {toEnglishDigits(stat.found.totalPresent)} / {toEnglishDigits(stat.found.totalSessions)}
              </div>
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-0.5">جلسات الحضور</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200/80 dark:border-emerald-900/50 text-center">
              <div className="text-lg sm:text-xl font-extrabold text-slate-800 dark:text-slate-200 tabular-nums">
                {toEnglishDigits(stat.found.totalAbsent)}
              </div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                الغياب (سلسلة: {toEnglishDigits(stat.found.bestStreak)})
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-emerald-900/50 overflow-hidden bg-white dark:bg-[#0f1916]">
            {!stat.found.history.length ? (
              <div className="py-8 px-4 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
                لا توجد أيام مسجلة لهذه العضوة خلال هذه الفترة.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-emerald-900/40">
                <div className="grid grid-cols-3 gap-2 px-3.5 py-2.5 bg-slate-50 dark:bg-[#131f1b] text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
                  <div>اليوم والتاريخ</div>
                  <div>الاستماع</div>
                  <div>التسميع</div>
                </div>
                {stat.found.history.map((h) => (
                  <div
                    key={h.date}
                    className="grid grid-cols-3 gap-2 px-3.5 py-2.5 items-center text-xs"
                  >
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      <div>{getArabicWeekday(h.date)}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                        {toEnglishDigits(h.date)}
                      </div>
                    </div>
                    <div>{renderStatus(h.listening)}</div>
                    <div>{renderStatus(h.recitation)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
