import type { AppDB, AttendanceStatus, Group, Member, Partnership } from '../types';
import { compareArabic, getAbsenceCount, getArabicWeekday, getTodayStr, toEnglishDigits } from './arabic';

export type DashPeriodMode = 'all' | 'month' | 'custom';

export interface DashboardScope {
  mode: DashPeriodMode;
  label: string;
  dates: string[];
  endDate: string;
}

export interface MemberHistoryEntry {
  date: string;
  listening: AttendanceStatus | '' | 'recitationOnly';
  recitation: AttendanceStatus | '';
}

export interface MemberCommitmentStat {
  member: Member;
  rosterOrder: number;
  partnerNum: number | null;
  lPresent: number;
  lExcused: number;
  lAbsent: number;
  lRecorded: number;
  lRate: number | null;
  rPresent: number;
  rExcused: number;
  rAbsent: number;
  rRecorded: number;
  rRate: number | null;
  totalPresent: number;
  totalExcused: number;
  totalAbsent: number;
  totalSessions: number;
  overallRate: number | null;
  bestStreak: number;
  curAbsL: number;
  curAbsR: number;
  history: MemberHistoryEntry[];
}

export interface DailySeriesEntry {
  date: string;
  lRec: number;
  lPres: number;
  lPct: number | null;
  rRec: number;
  rPres: number;
  rPct: number | null;
}

export interface DashboardComputation {
  scope: DashboardScope;
  memberStats: MemberCommitmentStat[];
  dailySeries: DailySeriesEntry[];
  activeCount: number;
  totalMembers: number;
  avgOverall: number | null;
  avgListen: number | null;
  avgRecit: number | null;
}

export interface MonthDeltaSummary {
  prevLabel: string;
  overall: number | null;
  listen: number | null;
  recit: number | null;
}

export function formatDashMonthLabel(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(String(ym || ''))) return toEnglishDigits(ym || '');
  try {
    const d = new Date(`${ym}-01T00:00:00`);
    return toEnglishDigits(d.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }));
  } catch {
    return toEnglishDigits(ym);
  }
}

export function formatDashDateWithDay(dateStr: string): string {
  if (!dateStr) return '';
  const dayName = getArabicWeekday(dateStr);
  return `${dayName ? `${dayName} ` : ''}${toEnglishDigits(dateStr)}`;
}

export function getGroupAttendanceDates(db: AppDB, groupMembers: Member[]): string[] {
  if (!groupMembers.length) return [];
  const memberIds = groupMembers.map((m) => m.id);
  return Object.keys(db.attendance || {})
    .filter((d) =>
      memberIds.some((id) => Boolean(db.attendance[d]?.listening?.[id] || db.attendance[d]?.recitation?.[id]))
    )
    .sort();
}

export function buildDashboardScope(
  allGroupDates: string[],
  currentDate: string,
  mode: DashPeriodMode,
  monthValue: string,
  customStart: string,
  customEnd: string
): DashboardScope {
  const firstDate = allGroupDates.length ? allGroupDates[0] : '';
  const lastDate = allGroupDates.length ? allGroupDates[allGroupDates.length - 1] : currentDate;

  if (mode === 'month') {
    const ym = /^\d{4}-\d{2}$/.test(monthValue) ? monthValue : getTodayStr().slice(0, 7);
    const dates = allGroupDates.filter((d) => d.startsWith(ym));
    return {
      mode: 'month',
      label: `خلال شهر ${formatDashMonthLabel(ym)}`,
      dates,
      endDate: dates.length ? dates[dates.length - 1] : `${ym}-31`,
    };
  }

  if (mode === 'custom') {
    const valid = Boolean(customStart && customEnd && customStart <= customEnd);
    const dates = valid ? allGroupDates.filter((d) => d >= customStart && d <= customEnd) : [];
    return {
      mode: 'custom',
      label: valid
        ? `من ${formatDashDateWithDay(customStart)} إلى ${formatDashDateWithDay(customEnd)}`
        : 'يرجى تحديد فترة زمنية صحيحة',
      dates,
      endDate: customEnd || lastDate,
    };
  }

  return {
    mode: 'all',
    label: allGroupDates.length
      ? `منذ البداية (${formatDashDateWithDay(firstDate)} ← ${formatDashDateWithDay(lastDate)})`
      : 'منذ البداية (لا توجد تسجيلات بعد)',
    dates: allGroupDates,
    endDate: lastDate,
  };
}

export function computeStatsForScope(
  db: AppDB,
  group: Group,
  members: Member[],
  partnerships: Partnership[],
  scope: DashboardScope
): DashboardComputation {
  const sortedP = [...partnerships].sort((a, b) => (a.number || 999) - (b.number || 999));
  const pNumMap: Record<string, { n: number; mIdx: number }> = {};
  sortedP.forEach((p, idx) => {
    const n = p.number || idx + 1;
    (p.memberIds || []).forEach((id, mIdx) => {
      pNumMap[id] = { n, mIdx };
    });
  });

  const dailySeries: DailySeriesEntry[] = [];
  let groupListenRecorded = 0;
  let groupListenPresent = 0;
  let groupRecitRecorded = 0;
  let groupRecitPresent = 0;

  scope.dates.forEach((d) => {
    const dayObj = db.attendance[d] || {};
    const lMap = dayObj.listening || {};
    const rMap = dayObj.recitation || {};
    let lRec = 0;
    let lPres = 0;
    let rRec = 0;
    let rPres = 0;
    members.forEach((m) => {
      if (!m.recitationOnly && lMap[m.id]) {
        lRec++;
        if (lMap[m.id] === 'present') lPres++;
      }
      if (rMap[m.id]) {
        rRec++;
        if (rMap[m.id] === 'present') rPres++;
      }
    });
    groupListenRecorded += lRec;
    groupListenPresent += lPres;
    groupRecitRecorded += rRec;
    groupRecitPresent += rPres;
    dailySeries.push({
      date: d,
      lRec,
      lPres,
      lPct: lRec > 0 ? Math.round((lPres / lRec) * 100) : null,
      rRec,
      rPres,
      rPct: rRec > 0 ? Math.round((rPres / rRec) * 100) : null,
    });
  });

  const memberStats: MemberCommitmentStat[] = members.map((m, idx) => {
    let lPresent = 0;
    let lExcused = 0;
    let lAbsent = 0;
    let rPresent = 0;
    let rExcused = 0;
    let rAbsent = 0;
    let curStreak = 0;
    let bestStreak = 0;
    const history: MemberHistoryEntry[] = [];

    scope.dates.forEach((d) => {
      const dayObj = db.attendance[d] || {};
      const lSt = !m.recitationOnly ? dayObj.listening?.[m.id] || '' : '';
      const rSt = dayObj.recitation?.[m.id] || '';
      if (!m.recitationOnly) {
        if (lSt === 'present') lPresent++;
        else if (lSt === 'excused') lExcused++;
        else if (lSt === 'absent') lAbsent++;
      }
      if (rSt === 'present') rPresent++;
      else if (rSt === 'excused') rExcused++;
      else if (rSt === 'absent') rAbsent++;

      if (lSt || rSt) {
        history.push({
          date: d,
          listening: m.recitationOnly ? 'recitationOnly' : lSt,
          recitation: rSt,
        });
        const lOk = m.recitationOnly || !lSt || lSt === 'present';
        const rOk = !rSt || rSt === 'present';
        const atLeastOnePresent = lSt === 'present' || rSt === 'present';
        if (lOk && rOk && atLeastOnePresent) {
          curStreak++;
          if (curStreak > bestStreak) bestStreak = curStreak;
        } else {
          curStreak = 0;
        }
      }
    });

    const lRecorded = lPresent + lExcused + lAbsent;
    const rRecorded = rPresent + rExcused + rAbsent;
    const lRate = !m.recitationOnly && lRecorded > 0 ? Math.round((lPresent / lRecorded) * 100) : null;
    const rRate = rRecorded > 0 ? Math.round((rPresent / rRecorded) * 100) : null;
    const totalPresent = (m.recitationOnly ? 0 : lPresent) + rPresent;
    const totalExcused = (m.recitationOnly ? 0 : lExcused) + rExcused;
    const totalAbsent = (m.recitationOnly ? 0 : lAbsent) + rAbsent;
    const totalSessions = totalPresent + totalExcused + totalAbsent;
    const overallRate = totalSessions > 0 ? Math.round((totalPresent / totalSessions) * 100) : null;
    const pInfo = pNumMap[m.id];

    return {
      member: m,
      rosterOrder: pInfo ? pInfo.n * 100 + pInfo.mIdx : 999999 + idx,
      partnerNum: pInfo ? pInfo.n : null,
      lPresent,
      lExcused,
      lAbsent,
      lRecorded,
      lRate,
      rPresent,
      rExcused,
      rAbsent,
      rRecorded,
      rRate,
      totalPresent,
      totalExcused,
      totalAbsent,
      totalSessions,
      overallRate,
      bestStreak,
      curAbsL: m.recitationOnly ? 0 : getAbsenceCount(db, group.id, m.id, 'listening', scope.endDate),
      curAbsR: getAbsenceCount(db, group.id, m.id, 'recitation', scope.endDate),
      history: history.reverse(),
    };
  });

  const activeStats = memberStats.filter((s) => s.overallRate !== null);
  const avgOverall = activeStats.length
    ? Math.round(activeStats.reduce((sum, s) => sum + (s.overallRate ?? 0), 0) / activeStats.length)
    : null;
  const avgListen = groupListenRecorded > 0 ? Math.round((groupListenPresent / groupListenRecorded) * 100) : null;
  const avgRecit = groupRecitRecorded > 0 ? Math.round((groupRecitPresent / groupRecitRecorded) * 100) : null;

  return {
    scope,
    memberStats,
    dailySeries,
    activeCount: activeStats.length,
    totalMembers: members.length,
    avgOverall,
    avgListen,
    avgRecit,
  };
}

export function getPreviousMonthDelta(
  db: AppDB,
  group: Group,
  members: Member[],
  partnerships: Partnership[],
  allGroupDates: string[],
  curYM: string,
  currentData: DashboardComputation
): MonthDeltaSummary | null {
  if (!/^\d{4}-\d{2}$/.test(curYM)) return null;
  const [y, m] = curYM.split('-').map(Number);
  const prevDateObj = new Date(y, m - 2, 1);
  const prevYM = `${prevDateObj.getFullYear()}-${String(prevDateObj.getMonth() + 1).padStart(2, '0')}`;
  const prevDates = allGroupDates.filter((d) => d.startsWith(prevYM));
  if (!prevDates.length) return null;
  const prevStats = computeStatsForScope(db, group, members, partnerships, {
    mode: 'month',
    label: `خلال شهر ${formatDashMonthLabel(prevYM)}`,
    dates: prevDates,
    endDate: prevDates[prevDates.length - 1],
  });
  return {
    prevLabel: formatDashMonthLabel(prevYM),
    overall:
      currentData.avgOverall !== null && prevStats.avgOverall !== null
        ? currentData.avgOverall - prevStats.avgOverall
        : null,
    listen:
      currentData.avgListen !== null && prevStats.avgListen !== null
        ? currentData.avgListen - prevStats.avgListen
        : null,
    recit:
      currentData.avgRecit !== null && prevStats.avgRecit !== null
        ? currentData.avgRecit - prevStats.avgRecit
        : null,
  };
}

export function buildDashboardSummaryMessage(group: Group, data: DashboardComputation): string | null {
  const active = data.memberStats
    .filter((s) => s.overallRate !== null)
    .sort((a, b) => (b.overallRate ?? 0) - (a.overallRate ?? 0) || compareArabic(a.member.name, b.member.name));
  if (!active.length) return null;
  const header = `📊 تقرير التزام ${toEnglishDigits(group.name)}\n📅 ${data.scope.label}\n✨ متوسط الالتزام العام: ${
    data.avgOverall !== null ? `${toEnglishDigits(data.avgOverall)}%` : '—'
  }`;
  const lines = active.map(
    (s, i) =>
      `${toEnglishDigits(i + 1)}. ${s.member.name} — ${toEnglishDigits(s.overallRate)}% (حضر ${toEnglishDigits(
        s.totalPresent
      )}/${toEnglishDigits(s.totalSessions)}، غياب ${toEnglishDigits(s.totalAbsent)})`
  );
  return `${header}\n\n${lines.join('\n')}`;
}
