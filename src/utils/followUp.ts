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
  const countPhrase = count <= 10 ? `${toEnglishDigits(count)} أيام` : `${toEnglishDigits(count)} يوماً`;
  const greeting = `السلام عليكم ورحمة الله وبركاته\nازيك يا ${firstName} يا حبيبتي عاملة إيه؟ 🌷`;

  if (mode === 'consecutive') {
    const variants = [
      `${greeting}\nبقالك ${countPhrase} مش بتبعتي التمام ليه؟ طمنينا عليكِ الأول، وخلي بالك الغياب المتتابع بيأثر على تثبيت حفظك.\nالالتزام بالورد اليومي سر البركة والثبات، مستنيين تمامك النهاردة بهمة عالية 💪🤍`,
      `${greeting}\nملاحظين إن بقالك ${countPhrase} مش بتبعتي التمام، خير إن شاء الله؟\nمش عايزين الفتور يغلبك، شدي حيلك وارجعي لوردك ومراجعتك، إنتِ قدها وإن شاء الله نشوف تمامك قريب 🌸🤍`,
      `${greeting}\nليه الغياب؟ بقالك ${countPhrase} مش بتبعتي التمام!\nالقرآن بيحب المداومة والصبر، لو فيه أي ظرف قوليلنا بس متسيبيش وردك يتراكم عليكِ. مستنيينك ترجعي بقوة 💪✨`,
      `${greeting}\nعدى ${countPhrase} ومش بتبعتي التمام، المانع خير؟\nتعاهد القرآن محتاج مجاهدة ومواصلة علشان الحفظ ميتفلتش، ابدأي من النهاردة وبإذن الله ربنا يثبتك ويقويكِ 🤍🌿`,
      `${greeting}\nبقالك ${countPhrase} غايبة عن بعت التمام، قلقتينا عليكِ!\nالالتزام خطوة خطوة بيصنع فرق كبير في حفظك، يلا استعيني بالله وارجعي كمّلي مشوارك معانا بحماس 🌸💪`,
    ];
    return variants[((variantIndex % variants.length) + variants.length) % variants.length];
  }

  if (mode === 'excused_check') {
    const variants = [
      `${greeting}\nحابة أطمن عليكِ، عاملة إيه دلوقتي؟ وهتقدري ترجعي تبعتي التمام ولا إيه؟\nربنا يعينك ويقويكِ ونطمن عليكِ قريب ترجعي لوردك بكل همة 🤍`,
      `${greeting}\nبقالك فترة بعذر فحبيت أسأل وأطمن عليكِ، أخبارك إيه دلوقتي؟ وهتقدري ترجعي تبعتي التمام إمتى؟\nربنا ييسرلك كل عسير ويرجعك لحلقتك بأتم صحة وعافية 🌸🤍`,
      `${greeting}\nطمنينا عليكِ عاملة إيه دلوقتي بعد فترة العذر؟ وهل هتقدري ترجعي تبعتي التمام ولا لسه محتاجة وقت؟\nفي انتظارك دايماً، ربنا يبارك فيكِ ويهون عليكِ كل صعب 🌿🤍`,
      `${greeting}\nمفتقدين تمامك معانا، حبيت أطمن عليكِ عاملة إيه دلوقتي؟ وهتقدري ترجعي تبعتي التمام قريب ولا إيه الأخبار؟\nربنا يقويكِ ويثبتك ويرزقك البركة في وقتك وحفظك 🤍✨`,
    ];
    return variants[((variantIndex % variants.length) + variants.length) % variants.length];
  }

  const scatteredVariants = [
    `${greeting}\nإنتِ غبتي خلال الأسبوع ده ${countPhrase} ليه؟ طمنينا عليكِ.\nالالتزام مع القرآن محتاج مداومة ومجاهدة علشان متفقديش اللي حفظتيه، مستنيين تمامك بانتظام يا بطلة 💪🤍`,
    `${greeting}\nلاحظنا إنك غبتي ${countPhrase} خلال الأسبوع ده، خير إن شاء الله؟\nالتقطع في المتابعة بيضعف الحفظ، نظمي وقتك واستعيني بالله علشان نشوف تمامك بانتظام الأيام الجاية 🌸💪`,
    `${greeting}\nليه غبتي ${countPhrase} خلال الأسبوع ده؟ طمنينا إيه السبب.\nعارفين إنك قادرة تلتزمي وتنتظمي، شدي همتك وحافظي على وردك يوم بيوم علشان ربنا يباركلك في حفظك 🤍✨`,
    `${greeting}\nالأسبوع ده فاتك ${countPhrase} بدون بعت التمام، المانع خير؟\nالاستمرار هو سر التفوق مع القرآن، مستنيين نشوف التزامك الكامل الأيام الجاية وربنا يثبتك 🌿💪`,
    `${greeting}\nغبتي خلال الأسبوع ده ${countPhrase}، عايزين نعرف السبب ونطمن عليكِ.\nالالتزام بالورد اليومي محتاج عزيمة قوية، متخليش أي انشغال يبعدك عن القرآن وارجعي انتظمي معانا 🌸🤍`,
  ];
  return scatteredVariants[((variantIndex % scatteredVariants.length) + scatteredVariants.length) % scatteredVariants.length];
}

/**
 * Computes members eligible for automated WhatsApp follow-up:
 * 1) >= 3 consecutive absent days up to `currentDate` (takes priority even if scattered days also exist)
 * 2) >= 4 absent days within `[weekStart, weekEnd]`
 * 3) >= 4 excused days (consecutive up to `currentDate` or within `[weekStart, weekEnd]`)
 * - Same-day Listening + Recitation always counts strictly as 1 day.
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

  const datesUpToCurrentDesc = groupRecordedDates
    .filter((d) => d <= currentDate && (!absenceStart || d >= absenceStart))
    .sort((a, b) => b.localeCompare(a));

  const datesInWeekAsc = groupRecordedDates.filter((d) => d >= rangeStart && d <= rangeEnd);

  const results: ThreeDayAbsenceFollowUp[] = [];

  members.forEach((m) => {
    // 1. Consecutive absent streak ending at latest recorded date <= currentDate
    const consecutiveAbsentDesc: CombinedDayItem[] = [];
    let absStarted = false;
    for (const d of datesUpToCurrentDesc) {
      const state = getMemberCombinedDayState(db, m, d);
      if (!absStarted && state === 'unmarked') continue;
      absStarted = true;
      if (state === 'absent') {
        consecutiveAbsentDesc.push({
          date: d,
          listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'absent',
          recitation: db.attendance[d]?.recitation?.[m.id] === 'absent',
        });
      } else {
        break;
      }
    }
    const consecutiveDays = [...consecutiveAbsentDesc].reverse();

    // 2. Consecutive excused streak ending at latest recorded date <= currentDate
    const consecutiveExcusedDesc: CombinedDayItem[] = [];
    let excStarted = false;
    for (const d of datesUpToCurrentDesc) {
      const state = getMemberCombinedDayState(db, m, d);
      if (!excStarted && state === 'unmarked') continue;
      excStarted = true;
      if (state === 'excused') {
        consecutiveExcusedDesc.push({
          date: d,
          listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'excused',
          recitation: db.attendance[d]?.recitation?.[m.id] === 'excused',
        });
      } else {
        break;
      }
    }
    const consecutiveExcusedDays = [...consecutiveExcusedDesc].reverse();

    // 3. Weekly absent & excused days within [rangeStart, rangeEnd] (deduplicated per date)
    const weekAbsentDays: CombinedDayItem[] = [];
    const weekExcusedDays: CombinedDayItem[] = [];
    for (const d of datesInWeekAsc) {
      const state = getMemberCombinedDayState(db, m, d);
      if (state === 'absent') {
        weekAbsentDays.push({
          date: d,
          listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'absent',
          recitation: db.attendance[d]?.recitation?.[m.id] === 'absent',
        });
      } else if (state === 'excused') {
        weekExcusedDays.push({
          date: d,
          listening: !m.recitationOnly && db.attendance[d]?.listening?.[m.id] === 'excused',
          recitation: db.attendance[d]?.recitation?.[m.id] === 'excused',
        });
      }
    }

    const isConsecutiveAbsent = consecutiveDays.length >= 3;
    const isScatteredAbsent = weekAbsentDays.length >= 4;
    const isExcusedLong = consecutiveExcusedDays.length >= 4 || weekExcusedDays.length >= 4;

    if (!isConsecutiveAbsent && !isScatteredAbsent && !isExcusedLong) return;

    let mode: FollowUpMode;
    let displayDays: CombinedDayItem[];
    if (isConsecutiveAbsent) {
      mode = 'consecutive';
      displayDays = consecutiveDays;
    } else if (isScatteredAbsent) {
      mode = 'scattered';
      displayDays = weekAbsentDays;
    } else if (consecutiveExcusedDays.length >= 4) {
      mode = 'excused_check';
      displayDays = consecutiveExcusedDays;
    } else {
      mode = 'excused_check';
      displayDays = weekExcusedDays;
    }

    const latestDay = displayDays[displayDays.length - 1]?.date || currentDate;
    const priorSends = memberSendCounts?.[m.id] || 0;
    const defaultVariant =
      (hashSeed(`${m.id}_${mode}_${latestDay}_${displayDays.length}`) + priorSends) %
      getFollowUpVariantCount(mode);

    const message = buildPersonalizedFollowUpMessage(m, mode, displayDays, defaultVariant);
    const waPhone = normalizePhoneForWhatsApp(m.phone);
    const waUrl = buildWhatsAppUrl(m.phone, message);

    results.push({
      member: m,
      mode,
      consecutiveDays,
      weekAbsentDays,
      consecutiveExcusedDays,
      weekExcusedDays,
      displayDays,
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
    if (a.mode !== b.mode) return priority[a.mode] - priority[b.mode];
    if (b.displayDays.length !== a.displayDays.length) return b.displayDays.length - a.displayDays.length;
    return a.member.name.localeCompare(b.member.name, 'ar');
  });
}
