import type { AppDB, MonthSchedule, SchedulePlan, ScheduleRow } from '../types';
import { ARABIC_WEEKDAYS, arabicIncludes, normalizeArabicText, toArabicDigits, toEnglishDigits } from './arabic';

export const HIJRI_MONTHS_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخر',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

export const SCHED_WEEK_COLORS = [
  { accent: '#a9d08e', tint: '#e2efda' },
  { accent: '#9bc2e6', tint: '#ddebf7' },
  { accent: '#ffe699', tint: '#fff2cc' },
  { accent: '#f4b0d0', tint: '#fce4f0' },
  { accent: '#f4b084', tint: '#fce4d6' },
];

export function getHijriPartsUTC(dateObj: Date): { year: number; month: number; day: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(dateObj);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    return { year: get('year'), month: get('month'), day: get('day') };
  } catch {
    return { year: 1448, month: 6, day: 1 };
  }
}

export function getCurrentHijriMonthKey(): string {
  const now = new Date();
  const utcNow = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const p = getHijriPartsUTC(utcNow);
  return `${p.year}-${String(p.month).padStart(2, '0')}`;
}

export function isValidHijriMonthKey(mk: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(String(mk || ''))) return false;
  const y = Number(mk.slice(0, 4));
  return y >= 1400 && y <= 1600;
}

export function addHijriMonthsKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function formatHijriMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const mName = HIJRI_MONTHS_AR[Math.max(0, Math.min(11, m - 1))];
  return `جدول شهر ${mName} ${toArabicDigits(y)} هـ`;
}

export interface HijriDayInfo {
  hDay: number;
  hMonth: number;
  hYear: number;
  weekdayNum: number;
  dayName: string;
  hijriText: string;
  gregDate: Date;
}

export function getHijriMonthDaysUTC(hYear: number, hMonth: number, shiftDays = 0): HijriDayInfo[] {
  const approxDays = Math.floor((hYear - 1) * 354.367056 + (hMonth - 1) * 29.530588 + 15);
  const epoch = Date.UTC(622, 6, 19);
  let probe = new Date(epoch + approxDays * 86400000);
  for (let i = 0; i < 90; i++) {
    const p = getHijriPartsUTC(probe);
    const cmp = (p.year - hYear) * 12 + (p.month - hMonth);
    if (cmp === 0) break;
    probe = new Date(probe.getTime() + (cmp < 0 ? 12 : -12) * 86400000);
  }
  for (let i = 0; i < 35; i++) {
    const prev = new Date(probe.getTime() - 86400000);
    const p = getHijriPartsUTC(prev);
    if (p.year === hYear && p.month === hMonth) probe = prev;
    else break;
  }
  const mName = HIJRI_MONTHS_AR[Math.max(0, Math.min(11, hMonth - 1))];
  const days: HijriDayInfo[] = [];
  let cur = new Date(probe.getTime());
  while (true) {
    const p = getHijriPartsUTC(cur);
    if (p.year !== hYear || p.month !== hMonth) break;
    const shifted = new Date(cur.getTime() + (Number(shiftDays) || 0) * 86400000);
    days.push({
      hDay: p.day,
      hMonth,
      hYear,
      weekdayNum: shifted.getUTCDay(),
      dayName: ARABIC_WEEKDAYS[shifted.getUTCDay()],
      hijriText: `${toArabicDigits(p.day)} ${mName}`,
      gregDate: shifted,
    });
    cur = new Date(cur.getTime() + 86400000);
    if (days.length > 32) break;
  }
  return days;
}

export function formatGregSpanForHijri(days: HijriDayInfo[]): string {
  if (!days || !days.length) return '';
  try {
    const fmt = new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `يوافق ميلادياً: ${fmt.format(days[0].gregDate)} — ${fmt.format(days[days.length - 1].gregDate)}`;
  } catch {
    return '';
  }
}

export function defaultSchedulePlan(db: AppDB, groupId: string): SchedulePlan {
  const g = db.groups.find((x) => x.id === groupId);
  const gName = toArabicDigits(g ? g.name : 'تعاهدوا القرءان');
  return {
    mode: 'free',
    reviewSeqItems: [],
    reviewSeqRepeatDays: 1,
    reviewSeqCycles: 0,
    reviewSeqSkipSpecial: true,
    colListenLabel: 'الإستماع',
    colHifzLabel: 'الحفظ',
    colReviewLabel: 'المراجعة',
    colFreeLabel: 'قراءة ما تيسر',
    footerText: `مجموعة ${gName}`,
  };
}

export function normalizeSchedulePlan(db: AppDB, groupId: string, rawPlan?: Partial<SchedulePlan> | null): SchedulePlan {
  const def = defaultSchedulePlan(db, groupId);
  if (!rawPlan || typeof rawPlan !== 'object') return def;
  const g = db.groups.find((x) => x.id === groupId);
  const footerDefault = `مجموعة ${toArabicDigits(g ? g.name : 'تعاهدوا القرءان')}`;
  const rawItems = Array.isArray(rawPlan.reviewSeqItems) ? rawPlan.reviewSeqItems : [];
  const reviewSeqItems = rawItems.map((x) => toArabicDigits(String(x || '').trim())).filter(Boolean);
  const reviewSeqRepeatDays = Math.max(1, Math.min(30, Number(rawPlan.reviewSeqRepeatDays) || 1));
  const reviewSeqCycles = Math.max(0, Math.min(30, Number(rawPlan.reviewSeqCycles ?? 0)));
  return {
    ...def,
    mode: 'free',
    reviewSeqItems,
    reviewSeqRepeatDays,
    reviewSeqCycles,
    reviewSeqSkipSpecial: rawPlan.reviewSeqSkipSpecial !== false,
    colListenLabel: toArabicDigits(rawPlan.colListenLabel || def.colListenLabel),
    colHifzLabel: toArabicDigits(rawPlan.colHifzLabel || def.colHifzLabel),
    colReviewLabel: toArabicDigits(rawPlan.colReviewLabel || def.colReviewLabel),
    colFreeLabel: toArabicDigits(rawPlan.colFreeLabel || def.colFreeLabel),
    footerText: toArabicDigits((rawPlan.footerText || footerDefault).trim()),
  };
}

export function computeRowColorsForSchedule(rows: ScheduleRow[]): ScheduleRow[] {
  let wIdx = 0;
  return rows.map((r, i) => {
    if (i > 0 && rows[i - 1].weekdayNum === 5) wIdx = (wIdx + 1) % SCHED_WEEK_COLORS.length;
    return { ...r, weekColorIdx: wIdx };
  });
}

export function applyReviewSequenceToRows(
  rows: ScheduleRow[],
  options: Pick<SchedulePlan, 'reviewSeqItems' | 'reviewSeqRepeatDays' | 'reviewSeqCycles' | 'reviewSeqSkipSpecial'>,
  startRowIdx = 0
): number {
  const items = (options?.reviewSeqItems || []).map((x) => toArabicDigits(String(x || '').trim())).filter(Boolean);
  if (!items.length || !Array.isArray(rows) || !rows.length) return 0;
  const repeatDays = Math.max(1, Math.min(30, Number(options.reviewSeqRepeatDays) || 1));
  const cycles = Math.max(0, Math.min(30, Number(options.reviewSeqCycles ?? 0)));
  const skipSpecial = options.reviewSeqSkipSpecial !== false;
  const startAt = Math.max(0, Math.min(rows.length - 1, Number(startRowIdx) || 0));

  let workingDayIdx = 0;
  let filled = 0;
  for (let i = startAt; i < rows.length; i++) {
    const r = rows[i];
    const isSpec = r.weekdayNum === 5 || r.type === 'friday' || r.type === 'exam' || r.type === 'merged_review';
    if (skipSpecial && isSpec) continue;
    if (r.type === 'friday' || r.type === 'exam' || r.type === 'merged_review') continue;

    const cycleIdx = Math.floor(workingDayIdx / (items.length * repeatDays));
    if (cycles > 0 && cycleIdx >= cycles) break;

    const itemIdx = Math.floor(workingDayIdx / repeatDays) % items.length;
    r.reviewText = items[itemIdx];
    workingDayIdx++;
    filled++;
  }
  return filled;
}

export function buildFreeScheduleMonth(
  db: AppDB,
  groupId: string,
  monthKey: string,
  rawPlan?: Partial<SchedulePlan> | null,
  applyReviewSeq = false
): MonthSchedule {
  const plan = normalizeSchedulePlan(db, groupId, rawPlan);
  const [hYear, hMonth] = monthKey.split('-').map(Number);
  const monthDays = getHijriMonthDaysUTC(hYear, hMonth, 0);
  const group = db.groups.find((g) => g.id === groupId);
  const gName = toArabicDigits(group ? group.name : 'تعاهدوا القرءان');

  const rows: ScheduleRow[] = monthDays.map((dInfo) => {
    if (dInfo.weekdayNum === 5) {
      return {
        type: 'friday',
        weekdayNum: 5,
        dayName: dInfo.dayName,
        hijriText: dInfo.hijriText,
        mergedText: 'قراءة سورة الكهف',
        listenText: '',
        hifzText: '',
        reviewText: '',
        extraText: '',
        freeText: '',
      };
    }
    return {
      type: 'normal',
      weekdayNum: dInfo.weekdayNum,
      dayName: dInfo.dayName,
      hijriText: dInfo.hijriText,
      listenText: '',
      hifzText: '',
      reviewText: '',
      extraText: '',
      freeText: '',
      mergedText: '',
    };
  });

  const coloredRows = computeRowColorsForSchedule(rows);
  if (applyReviewSeq && plan.reviewSeqItems.length) {
    applyReviewSequenceToRows(coloredRows, plan, 0);
  }

  return {
    monthKey,
    title: formatHijriMonthTitle(monthKey),
    footerText: toArabicDigits((plan.footerText || `مجموعة ${gName}`).trim()),
    gregSpan: toArabicDigits(formatGregSpanForHijri(monthDays)),
    autoGenerated: false,
    updatedAt: new Date().toISOString(),
    colListenLabel: toArabicDigits(plan.colListenLabel || 'الإستماع'),
    colHifzLabel: toArabicDigits(plan.colHifzLabel || 'الحفظ'),
    colReviewLabel: toArabicDigits(plan.colReviewLabel || 'المراجعة'),
    colFreeLabel: toArabicDigits(plan.colFreeLabel || 'قراءة ما تيسر'),
    extraEnabled: false,
    extraLabel: '',
    endState: null,
    nextSummary: '',
    rows: coloredRows,
  };
}

export function resolveMonthSchedule(
  db: AppDB,
  groupId: string,
  targetMonthKey: string
): { schedule: MonthSchedule; source: 'saved' | 'preview'; hasPlan: boolean } {
  const entry = db.schedules?.[groupId] || { plan: null, months: {} };
  const plan = normalizeSchedulePlan(db, groupId, entry.plan);
  const months = entry.months || {};
  if (months[targetMonthKey] && Array.isArray(months[targetMonthKey].rows)) {
    return { schedule: months[targetMonthKey], source: 'saved', hasPlan: Boolean(entry.plan) };
  }
  const freePreview = buildFreeScheduleMonth(db, groupId, targetMonthKey, plan, false);
  return { schedule: freePreview, source: 'preview', hasPlan: Boolean(entry.plan) };
}

export function detectHijriMonthKeyFromText(text: string): string {
  const eng = toEnglishDigits(String(text || ''));
  const norm = normalizeArabicText(eng);
  const yearMatch = eng.match(/\b(14\d{2})\b/);
  let mNum = 0;
  const aliases = [
    { m: 1, keys: ['محرم'] },
    { m: 2, keys: ['صفر'] },
    { m: 3, keys: ['ربيع الاول', 'ربيع اول'] },
    { m: 4, keys: ['ربيع الاخر', 'ربيع الثاني', 'ربيع اخر', 'ربيع ثاني'] },
    { m: 5, keys: ['جمادي الاول', 'جمادي الاولي', 'جماد الاول'] },
    { m: 6, keys: ['جمادي الاخر', 'جمادي الاخره', 'جمادي الثاني', 'جمادي الثانيه', 'جماد الاخر'] },
    { m: 7, keys: ['رجب'] },
    { m: 8, keys: ['شعبان'] },
    { m: 9, keys: ['رمضان'] },
    { m: 10, keys: ['شوال'] },
    { m: 11, keys: ['ذو القعده', 'ذي القعده', 'القعده'] },
    { m: 12, keys: ['ذو الحجه', 'ذي الحجه', 'الحجه'] },
  ];
  for (const a of aliases) {
    if (a.keys.some((k) => norm.includes(k))) {
      mNum = a.m;
      break;
    }
  }
  if (yearMatch && mNum > 0) {
    return `${yearMatch[1]}-${String(mNum).padStart(2, '0')}`;
  }
  return '';
}

export function inferWeekdayNumFromArabic(dayName: string, fallbackWd: number): number {
  const norm = normalizeArabicText(dayName || '');
  if (norm.includes('احد')) return 0;
  if (norm.includes('اثنين') || norm.includes('اتنين')) return 1;
  if (norm.includes('ثلاث')) return 2;
  if (norm.includes('اربع')) return 3;
  if (norm.includes('خميس')) return 4;
  if (norm.includes('جمع')) return 5;
  if (norm.includes('سبت')) return 6;
  return fallbackWd;
}

export interface ParsedSchedulePayload {
  title?: string;
  monthKey?: string;
  footerText?: string;
  colListenLabel?: string;
  colHifzLabel?: string;
  extraEnabled?: boolean;
  extraLabel?: string;
  colReviewLabel?: string;
  colFreeLabel?: string;
  rows: Array<Partial<ScheduleRow>>;
}

export function parseScheduleTextToData(rawText: string): ParsedSchedulePayload {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) throw new Error('يرجى إدخال سطور الجدول أولاً');

  let title = '';
  let footerText = '';
  let monthKey = '';
  let colListenLabel = 'الإستماع';
  let colHifzLabel = 'الحفظ';
  let colReviewLabel = 'المراجعة';
  let colFreeLabel = 'قراءة ما تيسر';
  let extraEnabled = false;
  let extraLabel = '';
  const rows: Array<Partial<ScheduleRow>> = [];

  const startsWithDayRe = /^(?:ال)?(?:سبت|أحد|احد|إثنين|اثنين|اتنين|ثلاثاء|أربعاء|اربعاء|خميس|جمعة|جمعه)\b/;
  lines.forEach((line, idx) => {
    const cleanLine = line.replace(/^[*•\-–\s]+/, '').trim();
    const normLine = normalizeArabicText(cleanLine);

    const waMatch = cleanLine.match(
      /^(?:[🍃💚🔴🔁📖✨📌]\s*)?\*?((?:ال)?(?:سبت|أحد|احد|إثنين|اثنين|ثلاثاء|أربعاء|اربعاء|خميس|جمعة|جمعه)[^:*]*)\*?\s*:\s*(.+)$/u
    );
    if (waMatch && !cleanLine.includes('\t') && !cleanLine.includes('|')) {
      const headParts = waMatch[1].trim().split(/\s+/);
      const dayName = headParts[0] || '';
      const hijriText = headParts.slice(1).join(' ');
      const body = waMatch[2].trim();
      const normBody = normalizeArabicText(body);
      if (normBody.includes('كهف')) {
        rows.push({ type: 'friday', dayName, hijriText, mergedText: body });
      } else if (normBody.includes('اختبار')) {
        rows.push({ type: 'exam', dayName, hijriText, mergedText: body });
      } else if (normBody.includes('تسميع') && !body.includes('|')) {
        rows.push({ type: 'merged_review', dayName, hijriText, mergedText: body });
      } else {
        const parts = body.split(/\s*\|\s*/);
        const hifzText = (parts[0] || '').trim();
        let reviewText = '';
        parts.slice(1).forEach((p) => {
          if (normalizeArabicText(p).startsWith('مراجعه')) {
            reviewText = p.replace(/^مراجعة\s*:\s*/u, '').trim();
          } else if (!reviewText) {
            reviewText = p.trim();
          }
        });
        rows.push({ type: 'normal', dayName, hijriText, listenText: '', hifzText, extraText: '', reviewText, freeText: '' });
      }
      return;
    }

    const sep = cleanLine.includes('\t') ? '\t' : cleanLine.includes('|') ? '|' : '';
    const cells = sep ? cleanLine.split(sep).map((c) => c.trim()) : [cleanLine];

    if (idx === 0 && !startsWithDayRe.test(normLine) && (normLine.includes('جدول') || detectHijriMonthKeyFromText(cleanLine))) {
      title = cleanLine.replace(/\|/g, ' ').trim();
      const mk = detectHijriMonthKeyFromText(title);
      if (mk) monthKey = mk;
      return;
    }
    if (idx === lines.length - 1 && !startsWithDayRe.test(normLine) && normLine.startsWith('مجموعه')) {
      footerText = cleanLine.replace(/\|/g, ' ').trim();
      return;
    }
    if (
      (normLine.includes('اليوم') && (normLine.includes('الحفظ') || normLine.includes('المراجعه') || normLine.includes('التاريخ'))) ||
      (cells.length >= 4 && normalizeArabicText(cells[0]) === 'اليوم')
    ) {
      if (cells[2]) colListenLabel = cells[2];
      if (cells[3]) colHifzLabel = cells[3];
      if (cells.length >= 7) {
        extraEnabled = true;
        if (cells[4]) extraLabel = cells[4];
        if (cells[5]) colReviewLabel = cells[5];
        if (cells[6]) colFreeLabel = cells[6];
      } else {
        if (cells[4]) colReviewLabel = cells[4];
        if (cells[5]) colFreeLabel = cells[5];
      }
      return;
    }

    if (cells.length === 1) {
      if (!title && (normLine.includes('جدول') || detectHijriMonthKeyFromText(cleanLine))) {
        title = cleanLine;
        const mk = detectHijriMonthKeyFromText(title);
        if (mk) monthKey = mk;
      } else if (normLine.startsWith('مجموعه')) {
        footerText = cleanLine;
      }
      return;
    }

    const dayName = cells[0] || '';
    const hijriText = cells[1] || '';
    const restCells = cells.slice(2);
    const restJoined = restCells.filter(Boolean).join(' ').trim();
    const normRest = normalizeArabicText(restJoined);

    if (normRest.includes('كهف') && restCells.filter(Boolean).length <= 2) {
      rows.push({
        type: 'friday',
        dayName,
        hijriText,
        mergedText: restJoined || 'قراءة سورة الكهف',
        freeText: restCells[restCells.length - 1] === restJoined ? '' : restCells[restCells.length - 1] || '',
      });
    } else if (normRest.includes('اختبار') && restCells.filter(Boolean).length <= 2) {
      rows.push({ type: 'exam', dayName, hijriText, mergedText: restJoined });
    } else if (restCells.length >= 5) {
      extraEnabled = true;
      rows.push({
        type: 'normal',
        dayName,
        hijriText,
        listenText: restCells[0] || '',
        hifzText: restCells[1] || '',
        extraText: restCells[2] || '',
        reviewText: restCells[3] || '',
        freeText: restCells[4] || '',
      });
    } else {
      rows.push({
        type: 'normal',
        dayName,
        hijriText,
        listenText: restCells[0] || '',
        hifzText: restCells[1] || '',
        extraText: '',
        reviewText: restCells[2] || '',
        freeText: restCells[3] || '',
      });
    }
  });

  if (!rows.length) {
    throw new Error('لم يتم العثور على صفوف جدول صالحة في النص المدخل');
  }
  if (!monthKey && title) monthKey = detectHijriMonthKeyFromText(title);
  return {
    title,
    monthKey,
    footerText,
    colListenLabel,
    colHifzLabel,
    extraEnabled,
    extraLabel,
    colReviewLabel,
    colFreeLabel,
    rows,
  };
}

export function normalizeImportedSchedule(
  db: AppDB,
  groupId: string,
  parsed: ParsedSchedulePayload,
  targetMonthKey: string
): MonthSchedule {
  const rawRows = Array.isArray(parsed.rows) ? parsed.rows : [];
  if (!rawRows.length) throw new Error('لم يتم العثور على صفوف صالحة في الجدول');

  let prevWd = 6;
  let currentMonthSuffix = '';
  let prevHijriText = '';
  let fallbackMonthName = '';
  if (isValidHijriMonthKey(targetMonthKey)) {
    const mIdx = Number(targetMonthKey.slice(5, 7)) - 1;
    if (mIdx >= 0 && mIdx < 12) fallbackMonthName = HIJRI_MONTHS_AR[mIdx];
  }
  const parsedTitle = String(parsed.title || '');
  const titleFoundMonth = HIJRI_MONTHS_AR.find((m) => arabicIncludes(parsedTitle, m));
  if (titleFoundMonth) fallbackMonthName = titleFoundMonth;

  const prevColVals: Record<string, string> = {
    listenText: '',
    hifzText: '',
    extraText: '',
    reviewText: '',
    freeText: '',
  };
  const dittoOnlyRe = /^(?:\/\/+|\\\\+|""+|''+|"|،،+|〃|=|—|–|-)\s*$/;
  const trailingDittoRe = /(?:\s*(?:\/\/+|\\\\+|""+|''+|"|،،+|〃|\/))+\s*$/;

  const mappedRows: ScheduleRow[] = rawRows.map((r, idx) => {
    const wd = inferWeekdayNumFromArabic(r.dayName || '', idx === 0 ? 6 : (prevWd + 1) % 7);
    prevWd = wd;
    const cleanType: ScheduleRow['type'] =
      r.type === 'normal' || r.type === 'friday' || r.type === 'exam' || r.type === 'merged_review'
        ? r.type
        : wd === 5
          ? 'friday'
          : 'normal';

    const rawHijri = toEnglishDigits(r.hijriText || '').trim();
    const cleanedHijri = rawHijri.replace(trailingDittoRe, '').replace(/^(\d{1,2})\s*[-–—.]+\s*$/, '$1').trim();
    let resolvedHijri = '';
    if (dittoOnlyRe.test(rawHijri) && prevHijriText) {
      resolvedHijri = prevHijriText;
    } else if (cleanedHijri) {
      const mDayMonth = cleanedHijri.match(
        /^(\d{1,2})[\s\-/]+(?:من\s+)?([\u0600-\u06FF][\u0600-\u06FF\s]*?)(?:\s*[-–—/]?\s*\d{4})?\s*(?:هـ)?\.?$/
      );
      const mMonthDay = !mDayMonth
        ? cleanedHijri.match(/^([\u0600-\u06FF][\u0600-\u06FF\s]*?)[\s\-/]+(\d{1,2})(?:\s*[-–—/]?\s*\d{4})?\s*(?:هـ)?\.?$/)
        : null;
      const mDayOnly = cleanedHijri.match(/^(\d{1,2})$/);
      if (mDayMonth && mDayMonth[2].trim().length >= 2) {
        const monthPart = mDayMonth[2].replace(/\s*هـ\s*$/, '').trim();
        currentMonthSuffix = monthPart;
        resolvedHijri = toArabicDigits(`${mDayMonth[1]} ${monthPart}`);
      } else if (mMonthDay && mMonthDay[1].trim().length >= 2) {
        const monthPart = mMonthDay[1].replace(/\s*هـ\s*$/, '').trim();
        currentMonthSuffix = monthPart;
        resolvedHijri = toArabicDigits(`${mMonthDay[2]} ${monthPart}`);
      } else if (mDayOnly) {
        const suffix = currentMonthSuffix || fallbackMonthName;
        resolvedHijri = toArabicDigits(suffix ? `${mDayOnly[1]} ${suffix}` : mDayOnly[1]);
      } else {
        resolvedHijri = toArabicDigits(cleanedHijri);
      }
    }
    if (resolvedHijri) prevHijriText = resolvedHijri;

    const resolveCol = (colName: 'listenText' | 'hifzText' | 'extraText' | 'reviewText' | 'freeText') => {
      const val = String(r[colName] || '').trim();
      if (val && /^(?:\/\/+|\\\\+|""+|''+|"|،،+|〃)$/.test(val) && prevColVals[colName]) {
        return prevColVals[colName];
      }
      const arVal = toArabicDigits(val);
      if (arVal && cleanType !== 'friday' && cleanType !== 'exam') prevColVals[colName] = arVal;
      return arVal;
    };

    return {
      type: cleanType,
      weekdayNum: wd,
      dayName: toArabicDigits((r.dayName || ARABIC_WEEKDAYS[wd] || '').trim()),
      hijriText: resolvedHijri,
      listenText: resolveCol('listenText'),
      hifzText: resolveCol('hifzText'),
      extraText: resolveCol('extraText'),
      reviewText: resolveCol('reviewText'),
      freeText: resolveCol('freeText'),
      mergedText: toArabicDigits((r.mergedText || (cleanType === 'friday' ? 'قراءة سورة الكهف' : '')).trim()),
    };
  });

  const basePlan = normalizeSchedulePlan(db, groupId, db.schedules?.[groupId]?.plan);
  const g = db.groups.find((x) => x.id === groupId);
  const defaultFooter = `مجموعة ${toArabicDigits(g ? g.name : 'تعاهدوا القرءان')}`;

  return {
    monthKey: targetMonthKey,
    title: toArabicDigits((parsed.title || formatHijriMonthTitle(targetMonthKey)).trim()),
    footerText: toArabicDigits((parsed.footerText || defaultFooter).trim()),
    gregSpan: '',
    autoGenerated: false,
    updatedAt: new Date().toISOString(),
    colListenLabel: toArabicDigits((parsed.colListenLabel || basePlan.colListenLabel || 'الإستماع').trim()),
    colHifzLabel: toArabicDigits((parsed.colHifzLabel || basePlan.colHifzLabel || 'الحفظ').trim()),
    colReviewLabel: toArabicDigits((parsed.colReviewLabel || basePlan.colReviewLabel || 'المراجعة').trim()),
    colFreeLabel: toArabicDigits((parsed.colFreeLabel || basePlan.colFreeLabel || 'قراءة ما تيسر').trim()),
    extraEnabled: Boolean(parsed.extraEnabled),
    extraLabel: toArabicDigits((parsed.extraLabel || 'مراجعة إضافية').trim()),
    endState: null,
    nextSummary: '',
    rows: computeRowColorsForSchedule(mappedRows),
  };
}

export async function renderScheduleToPngAndDownload(s: MonthSchedule, schedMonthKey: string): Promise<void> {
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  } catch {
    // ignore
  }
  const rows = computeRowColorsForSchedule(s.rows || []);
  const hasExtra = Boolean(s.extraEnabled);
  const cols = [
    { key: 'day', label: 'اليوم', w: 108 },
    { key: 'date', label: 'التاريخ', w: 162 },
    { key: 'listen', label: toArabicDigits(s.colListenLabel || 'الإستماع'), w: hasExtra ? 185 : 215 },
    { key: 'hifz', label: toArabicDigits(s.colHifzLabel || 'الحفظ'), w: hasExtra ? 225 : 265 },
    ...(hasExtra ? [{ key: 'extra', label: toArabicDigits(s.extraLabel || 'مراجعة'), w: 135 }] : []),
    { key: 'review', label: toArabicDigits(s.colReviewLabel || 'المراجعة'), w: hasExtra ? 175 : 225 },
    { key: 'free', label: toArabicDigits(s.colFreeLabel || 'قراءة ما تيسر'), w: 145 },
  ];
  const tableW = cols.reduce((acc, c) => acc + c.w, 0);
  const topH = 50;
  const headH = 44;
  const rowH = 38;
  const footH = 46;
  const tableH = topH + headH + rows.length * rowH + footH;
  const S = Math.max(tableW + 64, tableH + 64, 1080);
  const offX = Math.round((S - tableW) / 2);
  const offY = Math.round((S - tableH) / 2);

  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const drawCell = (
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    text: string,
    textColor = '#111827',
    fontWeight = '700',
    baseSize = 17
  ) => {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(x, y, w, h);
    const arText = toArabicDigits(text || '');
    if (!arText) return;
    ctx.fillStyle = textColor;
    let fSize = baseSize;
    ctx.font = `${fontWeight} ${fSize}px Tajawal, Arial, sans-serif`;
    while (fSize > 11 && ctx.measureText(arText).width > w - 12) {
      fSize -= 1;
      ctx.font = `${fontWeight} ${fSize}px Tajawal, Arial, sans-serif`;
    }
    ctx.fillText(arText, x + w / 2, y + h / 2);
  };

  const colRects: Array<{ key: string; label: string; w: number; x: number }> = [];
  let curRight = offX + tableW;
  cols.forEach((col) => {
    colRects.push({ ...col, x: curRight - col.w });
    curRight -= col.w;
  });

  let y = offY;
  drawCell(offX, y, tableW, topH, '#ffffff', s.title || formatHijriMonthTitle(schedMonthKey), '#000000', '800', 22);
  y += topH;
  colRects.forEach((cr) => drawCell(cr.x, y, cr.w, headH, '#ffff00', cr.label, '#000000', '800', 17));
  y += headH;

  const midStartX = colRects[colRects.length - 2].x;
  const midEndRight = colRects[2].x + colRects[2].w;
  const midW = midEndRight - midStartX;
  const hifzToRevLeft = colRects[colRects.length - 2].x;
  const hifzToRevW = colRects[3].x + colRects[3].w - hifzToRevLeft;

  rows.forEach((r) => {
    const wc = SCHED_WEEK_COLORS[(r.weekColorIdx || 0) % SCHED_WEEK_COLORS.length];
    if (r.type === 'friday') {
      drawCell(colRects[0].x, y, colRects[0].w, rowH, wc.accent, r.dayName, '#000000', '800', 16);
      drawCell(colRects[1].x, y, colRects[1].w, rowH, wc.accent, r.hijriText, '#000000', '700', 16);
      drawCell(midStartX, y, midW, rowH, wc.accent, r.mergedText || 'قراءة سورة الكهف', '#000000', '800', 17);
      drawCell(colRects[colRects.length - 1].x, y, colRects[colRects.length - 1].w, rowH, wc.tint, r.freeText || '', '#000000', '700', 16);
    } else if (r.type === 'exam') {
      drawCell(colRects[0].x, y, colRects[0].w, rowH, wc.accent, r.dayName, '#000000', '800', 16);
      drawCell(colRects[1].x, y, colRects[1].w, rowH, wc.tint, r.hijriText, '#000000', '700', 16);
      drawCell(midStartX, y, midW, rowH, '#ff0000', r.mergedText || 'إختبار', '#ffffff', '800', 17);
      drawCell(colRects[colRects.length - 1].x, y, colRects[colRects.length - 1].w, rowH, wc.tint, r.freeText || '', '#000000', '700', 16);
    } else if (r.type === 'merged_review') {
      drawCell(colRects[0].x, y, colRects[0].w, rowH, wc.accent, r.dayName, '#000000', '800', 16);
      drawCell(colRects[1].x, y, colRects[1].w, rowH, wc.tint, r.hijriText, '#000000', '700', 16);
      drawCell(colRects[2].x, y, colRects[2].w, rowH, wc.tint, r.listenText || '─────', '#000000', '700', 16);
      drawCell(hifzToRevLeft, y, hifzToRevW, rowH, wc.tint, r.mergedText || '', '#000000', '800', 16);
      drawCell(colRects[colRects.length - 1].x, y, colRects[colRects.length - 1].w, rowH, wc.tint, r.freeText || '', '#000000', '700', 16);
    } else {
      colRects.forEach((cr) => {
        const val =
          cr.key === 'day'
            ? r.dayName
            : cr.key === 'date'
              ? r.hijriText
              : cr.key === 'listen'
                ? r.listenText
                : cr.key === 'hifz'
                  ? r.hifzText
                  : cr.key === 'extra'
                    ? r.extraText
                    : cr.key === 'review'
                      ? r.reviewText
                      : r.freeText;
        drawCell(
          cr.x,
          y,
          cr.w,
          rowH,
          cr.key === 'day' ? wc.accent : wc.tint,
          val || '',
          '#000000',
          cr.key === 'day' ? '800' : '700',
          15.5
        );
      });
    }
    y += rowH;
  });

  drawCell(offX, y, tableW, footH, '#ffffff', s.footerText || 'مجموعة تعاهدوا القرءان', '#000000', '800', 19);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(offX, offY, tableW, tableH);

  const a = document.createElement('a');
  a.download = `جدول_${schedMonthKey}.png`;
  a.href = c.toDataURL('image/png');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
