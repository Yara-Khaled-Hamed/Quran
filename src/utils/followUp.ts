import type { AppDB, Group, Member } from '../types';
import { normalizeArabicText, shiftDateStr, toEnglishDigits } from './arabic';

export interface CombinedDayItem {
  date: string;
  listening: boolean;
  recitation: boolean;
}

export type FollowUpMode = 'consecutive' | 'scattered' | 'excused_check';

export interface ThreeDayAbsenceFollowUp {
  member: Member;
  mode: FollowUpMode;
  consecutiveDays: CombinedDayItem[];
  weekAbsentDays: CombinedDayItem[];
  consecutiveExcusedDays: CombinedDayItem[];
  weekExcusedDays: CombinedDayItem[];
  displayDays: CombinedDayItem[];
  alreadyContacted: boolean;
  defaultVariant: number;
  message: string;
  waPhone: string;
  waUrl: string | null;
}

/**
 * Normalizes a phone number into international digits format suitable for wa.me links.
 * Defaults local Egyptian numbers (01xxxxxxxxx -> 201xxxxxxxxx) and Saudi numbers (05xxxxxxxx -> 9665xxxxxxxx).
 */
export function normalizePhoneForWhatsApp(rawPhone: string | undefined | null): string {
  const english = toEnglishDigits(String(rawPhone || '')).trim();
  if (!english) return '';
  let digits = english.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  digits = digits.replace(/\D/g, '');
  if (!digits) return '';

  if (/^01[0125]\d{8}$/.test(digits)) {
    return `2${digits}`; // Egypt: 010... -> 2010...
  }
  if (/^05\d{8}$/.test(digits)) {
    return `966${digits.slice(1)}`; // Saudi Arabia: 05... -> 9665...
  }
  return digits;
}

export function formatPhoneDisplay(rawPhone: string | undefined | null): string {
  return toEnglishDigits(String(rawPhone || '')).trim();
}

export function buildWhatsAppUrl(rawPhone: string | undefined | null, message: string): string | null {
  const waPhone = normalizePhoneForWhatsApp(rawPhone);
  if (waPhone.length < 8) return null;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Returns a rolling 7-day week window ending on `anchorDate` (from 6 days prior up to `anchorDate`).
 */
export function getWeekRangeForDate(anchorDate: string): { startDate: string; endDate: string } {
  return {
    startDate: shiftDateStr(anchorDate, -6),
    endDate: anchorDate,
  };
}

function getMemberCombinedDayState(
  db: AppDB,
  member: Member,
  date: string
): 'absent' | 'present' | 'excused' | 'unmarked' {
  const lSt = !member.recitationOnly ? db.attendance[date]?.listening?.[member.id] : undefined;
  const rSt = db.attendance[date]?.recitation?.[member.id];

  // Absence in Listening and/or Recitation on the same date counts strictly as 1 absent day.
  if (lSt === 'absent' || rSt === 'absent') return 'absent';
  if (lSt === 'present' || rSt === 'present') return 'present';
  if (lSt === 'excused' || rSt === 'excused') return 'excused';
  return 'unmarked';
}

function extractFriendlyFirstName(fullName: string): string {
  const words = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '';
  const firstNorm = normalizeArabicText(words[0]);
  if ((firstNorm === 'ام' || firstNorm === 'عبد' || firstNorm === 'ابو') && words.length > 1) {
    return `${words[0]} ${words[1]}`;
  }
  return words[0];
}

function hashSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getFollowUpVariantCount(mode: FollowUpMode): number {
  if (mode === 'consecutive') return 5;
  if (mode === 'scattered') return 5;
  return 4;
}

export function buildPersonalizedFollowUpMessage(
  member: Member,
  mode: FollowUpMode,
  days: CombinedDayItem[],
  variantIndex = 0
): string {
  const firstName = extractFriendlyFirstName(member.name);
  const count = days.length;
  const countPhrase =
    count === 1
      ? 'يوم'
      : count === 2
        ? 'يومين'
        : count <= 10
          ? `${toEnglishDigits(count)} أيام`
          : `${toEnglishDigits(count)} يوماً`;

  const hasListening = days.some((d) => d.listening);
  const hasRecitation = days.some((d) => d.recitation);
  const onlyListening = hasListening && !hasRecitation;
  const onlyRecitation = !hasListening && hasRecitation;

  const tamamTarget = onlyListening
    ? 'تمام الاستماع'
    : onlyRecitation
      ? 'تمام التسميع'
      : 'التمام';

  const aboutTarget = onlyListening
    ? ' عن تمام الاستماع'
    : onlyRecitation
      ? ' عن تمام التسميع'
      : '';

  const spanIsMoreThanWeek =
    days.length >= 2 && days[days.length - 1].date > shiftDateStr(days[0].date, 6);
  const periodPhrase = spanIsMoreThanWeek ? 'الفترة دي' : 'الأسبوع ده';

  const greeting = `السلام عليكم ورحمة الله وبركاته\nازيك يا ${firstName} يا حبيبتي عاملة إيه؟ 🌷`;

  if (mode === 'consecutive') {
    const variants = [
      `${greeting}\nبقالك ${countPhrase} مش بتبعتي ${tamamTarget} ليه؟ طمنينا عليكِ.`,
      `${greeting}\nبقالك ${countPhrase} مش بتبعتي ${tamamTarget}، خير إن شاء الله؟ طمنينا عليكِ.`,
      `${greeting}\nليه الغياب؟ بقالك ${countPhrase} مش بتبعتي ${tamamTarget}! لو فيه أي ظرف طمنينا.`,
      `${greeting}\nعدى ${countPhrase} ومش بتبعتي ${tamamTarget}، المانع خير؟`,
      `${greeting}\nبقالك ${countPhrase} مش بتبعتي ${tamamTarget}، قلقتينا عليكِ!`,
    ];
    return variants[((variantIndex % variants.length) + variants.length) % variants.length];
  }

  if (mode === 'excused_check') {
    const variants = [
      `${greeting}\nعاملة إيه دلوقتي؟ وهتقدري ترجعي تبعتي ${tamamTarget} ولا إيه؟`,
      `${greeting}\nبقالك فترة بعذر، أخبارك إيه دلوقتي؟ وهتقدري ترجعي تبعتي ${tamamTarget} إمتى؟`,
      `${greeting}\nطمنينا عليكِ عاملة إيه دلوقتي؟ وهل هتقدري ترجعي تبعتي ${tamamTarget} ولا لسه؟`,
      `${greeting}\nمفتقدينك يا حبيبتي، عاملة إيه دلوقتي؟ وهتقدري ترجعي تبعتي ${tamamTarget} قريب؟`,
    ];
    return variants[((variantIndex % variants.length) + variants.length) % variants.length];
  }

  const scatteredVariants = [
    `${greeting}\nإنتِ غبتي خلال ${periodPhrase} ${countPhrase}${aboutTarget} ليه؟ طمنينا عليكِ.`,
    `${greeting}\nلاحظنا إنك غبتي ${countPhrase}${aboutTarget} خلال ${periodPhrase}، خير؟`,
    `${greeting}\nليه غبتي ${countPhrase}${aboutTarget} خلال ${periodPhrase}؟ طمنينا إيه السبب.`,
    `${greeting}\n${periodPhrase} فاتك ${countPhrase} بدون بعت ${tamamTarget}، المانع خير؟`,
    `${greeting}\nغبتي خلال ${periodPhrase} ${countPhrase}${aboutTarget}، عايزين نعرف السبب ونطمن عليكِ.`,
  ];
  return scatteredVariants[((variantIndex % scatteredVariants.length) + scatteredVariants.length) % scatteredVariants.length];
}

interface WindowQualification {
  mode: FollowUpMode;
  consecutiveDays: CombinedDayItem[];
  weekAbsentDays: CombinedDayItem[];
  consecutiveExcusedDays: CombinedDayItem[];
  weekExcusedDays: CombinedDayItem[];
  displayDays: CombinedDayItem[];
}

function evaluateDatesQualification(
  db: AppDB,
  m: Member,
  datesAsc: string[],
  rangeStart: string,
  rangeEnd: string
): WindowQualification | null {
  if (!datesAsc.length) return null;

  // 1. Latest contiguous run of >= 2 absent days within datesAsc
  let consecutiveDays: CombinedDayItem[] = [];
  let absRun: CombinedDayItem[] = [];
  for (const d of datesAsc) {
    const state = getMemberCombinedDayState(db, m, d);
    if (state === 'absent') {
      absRun.push({
        date: d,
        listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'absent',
        recitation: db.attendance[d]?.recitation?.[m.id] === 'absent',
      });
    } else if (state !== 'unmarked' || absRun.length > 0) {
      // Any recorded non-absent state ends the run; keep latest qualifying run
      if (state === 'unmarked') {
        // An unmarked day when other members were recorded breaks intermediate continuity
        if (absRun.length >= 2) consecutiveDays = absRun;
        absRun = [];
      } else {
        if (absRun.length >= 2) consecutiveDays = absRun;
        absRun = [];
      }
    }
  }
  if (absRun.length >= 2) consecutiveDays = absRun;

  // 2. Latest contiguous run of >= 4 excused days within datesAsc
  let consecutiveExcusedDays: CombinedDayItem[] = [];
  let excRun: CombinedDayItem[] = [];
  for (const d of datesAsc) {
    const state = getMemberCombinedDayState(db, m, d);
    if (state === 'excused') {
      excRun.push({
        date: d,
        listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'excused',
        recitation: db.attendance[d]?.recitation?.[m.id] === 'excused',
      });
    } else if (state !== 'unmarked' || excRun.length > 0) {
      if (excRun.length >= 4) consecutiveExcusedDays = excRun;
      excRun = [];
    }
  }
  if (excRun.length >= 4) consecutiveExcusedDays = excRun;

  // 3. Scattered absent & excused days (both within [rangeStart, rangeEnd] and overall since last present)
  const weekAbsentDays: CombinedDayItem[] = [];
  const allAbsentDays: CombinedDayItem[] = [];
  const weekExcusedDays: CombinedDayItem[] = [];
  const allExcusedDays: CombinedDayItem[] = [];

  for (const d of datesAsc) {
    const state = getMemberCombinedDayState(db, m, d);
    const inWeek = d >= rangeStart && d <= rangeEnd;
    if (state === 'absent') {
      const item: CombinedDayItem = {
        date: d,
        listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'absent',
        recitation: db.attendance[d]?.recitation?.[m.id] === 'absent',
      };
      allAbsentDays.push(item);
      if (inWeek) weekAbsentDays.push(item);
    } else if (state === 'excused') {
      const item: CombinedDayItem = {
        date: d,
        listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'excused',
        recitation: db.attendance[d]?.recitation?.[m.id] === 'excused',
      };
      allExcusedDays.push(item);
      if (inWeek) weekExcusedDays.push(item);
    }
  }

  const isConsecutiveAbsent = consecutiveDays.length >= 2;
  const scatteredSource = weekAbsentDays.length >= 3 ? weekAbsentDays : allAbsentDays;
  const isScatteredAbsent = scatteredSource.length >= 3;
  const excusedSource =
    consecutiveExcusedDays.length >= 4
      ? consecutiveExcusedDays
      : weekExcusedDays.length >= 4
        ? weekExcusedDays
        : allExcusedDays;
  const isExcusedLong = excusedSource.length >= 4;

  if (!isConsecutiveAbsent && !isScatteredAbsent && !isExcusedLong) return null;

  let mode: FollowUpMode;
  let displayDays: CombinedDayItem[];
  if (isConsecutiveAbsent) {
    mode = 'consecutive';
    displayDays = consecutiveDays;
  } else if (isScatteredAbsent) {
    mode = 'scattered';
    displayDays = scatteredSource;
  } else {
    mode = 'excused_check';
    displayDays = excusedSource;
  }

  return {
    mode,
    consecutiveDays,
    weekAbsentDays: scatteredSource,
    consecutiveExcusedDays,
    weekExcusedDays: weekExcusedDays.length >= 4 ? weekExcusedDays : allExcusedDays,
    displayDays,
  };
}

/**
 * Computes members eligible for automated WhatsApp follow-up:
 * 1) >= 2 consecutive absent days (takes priority)
 * 2) >= 3 scattered absent days
 * 3) >= 4 excused days
 * - Same-day Listening + Recitation always counts strictly as 1 day.
 * - Members remain in the follow-up list until they record `present` (التمام) after their absences.
 * - Marking "تم الإرسال" sets `followUpResetDate`: the member stays visible (`alreadyContacted: true`)
 *   until she records `present`, while new follow-up counting restarts from 0 after `followUpResetDate`.
 */
export function computeThreeDayAbsenceFollowUps(
  db: AppDB,
  group: Group | null,
  members: Member[],
  currentDate: string,
  weekStart?: string,
  weekEnd?: string,
  memberSendCounts?: Record<string, number>
): ThreeDayAbsenceFollowUp[] {
  if (!group || !members.length) return [];

  const defaultRange = getWeekRangeForDate(currentDate);
  const rangeStart = weekStart || defaultRange.startDate;
  const rangeEnd = weekEnd || defaultRange.endDate;
  const absenceStart = group.absenceStartDate || '';

  const memberIds = new Set(members.map((m) => m.id));
  const groupRecordedDates = Object.keys(db.attendance || {})
    .filter((d) => {
      const rec = db.attendance[d];
      if (!rec) return false;
      const hasL = Object.keys(rec.listening || {}).some((id) => memberIds.has(id));
      const hasR = Object.keys(rec.recitation || {}).some((id) => memberIds.has(id));
      return hasL || hasR;
    })
    .sort();

  const datesUpToCurrentAsc = groupRecordedDates.filter(
    (d) => d <= currentDate && (!absenceStart || d >= absenceStart)
  );

  const results: ThreeDayAbsenceFollowUp[] = [];

  members.forEach((m) => {
    const resetDate = m.followUpResetDate || '';

    // Find the latest date <= currentDate where this member completed `present` (التمام)
    let lastPresentDate = '';
    for (let i = datesUpToCurrentAsc.length - 1; i >= 0; i--) {
      const d = datesUpToCurrentAsc[i];
      if (getMemberCombinedDayState(db, m, d) === 'present') {
        lastPresentDate = d;
        break;
      }
    }

    // All recorded dates strictly after lastPresentDate (member has NOT done التمام since then)
    const datesSincePresentAsc = datesUpToCurrentAsc.filter(
      (d) => !lastPresentDate || d > lastPresentDate
    );

    const fullQual = evaluateDatesQualification(db, m, datesSincePresentAsc, rangeStart, rangeEnd);
    if (!fullQual) return;

    // Check if member was already messaged (resetDate) and whether she re-qualified strictly after resetDate
    let chosenQual = fullQual;
    let alreadyContacted = false;

    if (resetDate && (!lastPresentDate || resetDate >= lastPresentDate)) {
      const datesAfterResetAsc = datesSincePresentAsc.filter((d) => d > resetDate);
      const postResetQual = evaluateDatesQualification(
        db,
        m,
        datesAfterResetAsc,
        rangeStart,
        rangeEnd
      );
      if (postResetQual) {
        // Re-qualified after reset -> new follow-up message needed!
        chosenQual = postResetQual;
        alreadyContacted = false;
      } else {
        // Still hasn't done التمام, and hasn't accumulated a new qualifying round after resetDate yet
        alreadyContacted = true;
      }
    }

    const latestDay =
      chosenQual.displayDays[chosenQual.displayDays.length - 1]?.date || currentDate;
    const priorSends = memberSendCounts?.[m.id] || 0;
    const defaultVariant =
      (hashSeed(`${m.id}_${chosenQual.mode}_${latestDay}_${chosenQual.displayDays.length}`) +
        priorSends) %
      getFollowUpVariantCount(chosenQual.mode);

    const message = buildPersonalizedFollowUpMessage(
      m,
      chosenQual.mode,
      chosenQual.displayDays,
      defaultVariant
    );
    const waPhone = normalizePhoneForWhatsApp(m.phone);
    const waUrl = buildWhatsAppUrl(m.phone, message);

    results.push({
      member: m,
      mode: chosenQual.mode,
      consecutiveDays: chosenQual.consecutiveDays,
      weekAbsentDays: chosenQual.weekAbsentDays,
      consecutiveExcusedDays: chosenQual.consecutiveExcusedDays,
      weekExcusedDays: chosenQual.weekExcusedDays,
      displayDays: chosenQual.displayDays,
      alreadyContacted,
      defaultVariant,
      message,
      waPhone,
      waUrl,
    });
  });

  const priority: Record<FollowUpMode, number> = {
    consecutive: 0,
    scattered: 1,
    excused_check: 2,
  };

  return results.sort((a, b) => {
    if (a.alreadyContacted !== b.alreadyContacted) return a.alreadyContacted ? 1 : -1;
    if (a.mode !== b.mode) return priority[a.mode] - priority[b.mode];
    if (b.displayDays.length !== a.displayDays.length) return b.displayDays.length - a.displayDays.length;
    return a.member.name.localeCompare(b.member.name, 'ar');
  });
}
