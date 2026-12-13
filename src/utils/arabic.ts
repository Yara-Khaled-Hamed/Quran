import type { AppDB, Member, Partnership } from '../types';

export const ARABIC_WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function toEnglishDigits(str: string | number | null | undefined): string {
  return String(str ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function toArabicDigits(str: string | number | null | undefined): string {
  return String(str ?? '').replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function normalizePassword(pw: string): string {
  return toEnglishDigits(String(pw || ''));
}

export function normalizeArabicText(s: string): string {
  return String(s || '')
    .trim()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function normalizeForSearch(s: string): string {
  return normalizeArabicText(toEnglishDigits(s)).toLowerCase();
}

export function arabicIncludes(text: string, query: string): boolean {
  const nq = normalizeForSearch(query);
  if (!nq) return true;
  return normalizeForSearch(text).includes(nq);
}

export function normalizeGroupNameForMatch(str: string): string {
  return normalizeArabicText(toEnglishDigits(String(str || '')))
    .replace(/[-–—_.,،:()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function findArabicWeekdayIndex(name: string): number {
  const n = normalizeArabicText(name);
  return ARABIC_WEEKDAYS.findIndex((d) => normalizeArabicText(d) === n);
}

export function stripArabicDots(s: string): string {
  return normalizeArabicText(s)
    .replace(/[بتثني]/g, 'ب')
    .replace(/[جحخ]/g, 'ح')
    .replace(/[دذ]/g, 'د')
    .replace(/[رز]/g, 'ر')
    .replace(/[سش]/g, 'س')
    .replace(/[صض]/g, 'ص')
    .replace(/[طظ]/g, 'ط')
    .replace(/[عغ]/g, 'ع')
    .replace(/[فق]/g, 'ف');
}

export function compareArabic(a: string, b: string): number {
  return normalizeArabicText(a).localeCompare(normalizeArabicText(b), 'ar');
}

let measureCtx: CanvasRenderingContext2D | null = null;
export function getVisualNameWidth(s: string): number {
  const clean = String(s || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  try {
    if (!measureCtx && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      measureCtx = c.getContext('2d');
      if (measureCtx) {
        measureCtx.font = '15px Tajawal, system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
      }
    }
    if (measureCtx) return measureCtx.measureText(clean).width;
  } catch {
    // fallback to char length
  }
  return clean.length;
}

export function compareNameLengthAsc(a: string, b: string): number {
  const cleanLen = (s: string) =>
    String(s || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .trim()
      .replace(/\s+/g, ' ').length;
  const wa = getVisualNameWidth(a);
  const wb = getVisualNameWidth(b);
  if (Math.abs(wa - wb) >= 0.5) return wa - wb;
  return cleanLen(a) - cleanLen(b) || compareArabic(a, b);
}

const COMPOUND_PREFIXES = new Set(['عبد', 'ابو', 'ام', 'ال', 'بن', 'بنت', 'ذي']);

export function extractFirstTwoArabicNames(rawName: string, allowSplitExtra = false): string {
  const words = String(rawName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '';
  const picked: string[] = [];
  let logicalCount = 0;
  let i = 0;
  while (i < words.length && logicalCount < 2) {
    const w = words[i];
    picked.push(w);
    i++;
    if (COMPOUND_PREFIXES.has(normalizeArabicText(w)) && i < words.length) {
      picked.push(words[i]);
      i++;
    } else if (allowSplitExtra && w.length <= 2 && i < words.length) {
      picked.push(words[i]);
      i++;
    }
    logicalCount++;
  }
  return picked.join(' ');
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

export function nameSimilarity(a: string, b: string): number {
  const s1 = normalizeArabicText(a).replace(/\s+/g, '');
  const s2 = normalizeArabicText(b).replace(/\s+/g, '');
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  return 1 - levenshtein(s1, s2) / Math.max(s1.length, s2.length);
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function dateToStr(d: Date): string {
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().split('T')[0];
}

export function getTodayStr(): string {
  return dateToStr(new Date());
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return dateToStr(d);
}

export function formatArabicDate(dateStr: string): string {
  try {
    return toEnglishDigits(
      new Date(`${dateStr}T00:00:00`).toLocaleDateString('ar-EG', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    );
  } catch {
    return toEnglishDigits(dateStr);
  }
}

export function getArabicWeekday(dateStr: string): string {
  try {
    return ARABIC_WEEKDAYS[new Date(`${dateStr}T00:00:00`).getDay()] || dateStr;
  } catch {
    return dateStr;
  }
}

export function getShortDayChipParts(dateStr: string): { dayName: string; dayNum: string } {
  try {
    const d = new Date(`${dateStr}T00:00:00`);
    return {
      dayName: ARABIC_WEEKDAYS[d.getDay()] || '',
      dayNum: String(d.getDate()),
    };
  } catch {
    return { dayName: '', dayNum: dateStr.slice(-2) };
  }
}

export function extractExcuseMarker(rawSegment: string): { text: string; excused: boolean } {
  const s = String(rawSegment || '').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE0E\uFE0F]/g, '');
  let excused = false;
  const excuseSet = new Set([
    'عذر', 'بعذر', 'بالعذر', 'العذر', 'عذرا', 'لعذر', 'للعذر', 'اعذار',
    'وعذر', 'وبعذر', 'معذوره', 'معذور', 'معتذره', 'معتذر', 'اعتذار', 'باذن', 'اذن',
  ]);
  const cleaned = s
    .replace(/[^\u0621-\u064A\u0671-\u06D3\u064B-\u065F\u06700-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { text: '', excused: false };
  const words = cleaned.split(/\s+/);
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const nw = normalizeArabicText(words[i]);
    const nextNw = i + 1 < words.length ? normalizeArabicText(words[i + 1]) : '';
    if ((nw === 'عذر' || nw === 'بعذر') && (nextNw === 'شرعي' || nextNw === 'مقبول')) {
      excused = true;
      i++;
      continue;
    }
    if (excuseSet.has(nw)) {
      excused = true;
      continue;
    }
    kept.push(words[i]);
  }
  return { text: kept.join(' ').trim(), excused };
}

export function parseListeningBatchNames(rawText: string): Array<{ name: string; excused: boolean }> {
  const raw = toEnglishDigits(String(rawText || '')).replace(
    /(?:^|\n)\s*[^\n]*(?:غياب\s+(?:ال[اإ]ستماع|التسميع)|مثابرات\s+ا?ل[اإ]سبوع|لا يوجد غياب)[^\n]*/g,
    ''
  );
  const segments = raw.split(/[\r\n،,;؛/]+/);
  const items: Array<{ name: string; excused: boolean }> = [];
  segments.forEach((seg) => {
    const s = seg
      .replace(/[🌹🍃👑🌻🥀🔴⚠️•▪▫●○♦️🔹🔸✅❌⏳🎧📖#]/g, ' ')
      .replace(/إنذار\s+بالحذف/g, ' ')
      .replace(/الجميل[هة]\s*\/?/g, ' ')
      .replace(/\d+/g, ' ')
      .replace(/^[\s\-–—.*ـ:()]+|[\s\-–—.*ـ:()]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return;
    const { text, excused } = extractExcuseMarker(s);
    if (!text && excused) {
      if (items.length) items[items.length - 1].excused = true;
      return;
    }
    if (text) items.push({ name: text, excused });
  });
  return items;
}

export function parseUnifiedRecitationInput(rawText: string): {
  numbers: Array<{ num: number; excused: boolean }>;
  nameTokens: Array<{ name: string; excused: boolean }>;
} {
  const raw = toEnglishDigits(String(rawText || ''));
  const segments = raw.split(/[\r\n،,;؛/]+/);
  const numbers: Array<{ num: number; excused: boolean }> = [];
  const nameTokens: Array<{ name: string; excused: boolean }> = [];
  let lastKind: 'num' | 'name' | null = null;

  segments.forEach((seg) => {
    const s = seg
      .replace(/[🌹🍃👑🌻🥀🔴⚠️•▪▫●○♦️🔹🔸✅❌⏳#]/g, ' ')
      .replace(/إنذار\s+بالحذف/g, ' ')
      .replace(/(?:^|\s)رقم\s*(?=\d)/g, ' ')
      .trim();
    if (!s) return;
    const { text: withoutExcuse, excused } = extractExcuseMarker(s);
    if (!withoutExcuse && excused) {
      if (lastKind === 'num' && numbers.length) numbers[numbers.length - 1].excused = true;
      else if (lastKind === 'name' && nameTokens.length) nameTokens[nameTokens.length - 1].excused = true;
      return;
    }
    const segNums = withoutExcuse.match(/\d+/g) || [];
    segNums.forEach((dStr) => {
      const n = parseInt(dStr, 10);
      if (n > 0) {
        const existing = numbers.find((x) => x.num === n);
        if (existing) {
          if (excused) existing.excused = true;
        } else {
          numbers.push({ num: n, excused });
        }
        lastKind = 'num';
      }
    });
    const namePart = withoutExcuse
      .replace(/\d+/g, ' ')
      .replace(/^[\s\-–—.*ـ:()]+|[\s\-–—.*ـ:()]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (namePart) {
      nameTokens.push({ name: namePart, excused });
      lastKind = 'name';
    }
  });
  return { numbers, nameTokens };
}

export type NameMatchResult =
  | { status: 'empty' }
  | { status: 'matched'; member: Member }
  | { status: 'ambiguous'; entry: string; names: string[] }
  | { status: 'unmatched'; entry: string };

export function matchTypedNameToMember(entry: string, members: Member[]): NameMatchResult {
  const normEntry = normalizeArabicText(entry);
  const normWords = normEntry.split(' ').filter(Boolean);
  const normEntryNoSpace = normEntry.replace(/\s+/g, '');
  if (!normEntry) return { status: 'empty' };

  if (normWords.length === 1) {
    const fw = normWords[0];
    const exactSolo = members.filter((m) => {
      const mw = normalizeArabicText(m.name).split(' ').filter(Boolean);
      return mw.length === 1 && mw[0] === fw;
    });
    if (exactSolo.length === 1) return { status: 'matched', member: exactSolo[0] };
    const startsMatches = members.filter((m) => {
      const mNorm = normalizeArabicText(m.name);
      return mNorm.split(' ')[0] === fw || mNorm.startsWith(fw);
    });
    if (startsMatches.length === 1) return { status: 'matched', member: startsMatches[0] };
    if (startsMatches.length > 1) {
      return { status: 'ambiguous', entry, names: startsMatches.slice(0, 5).map((x) => x.name) };
    }
  }

  const entryShortNorm = normalizeArabicText(extractFirstTwoArabicNames(entry));
  const entryShortNoSpace = entryShortNorm.replace(/\s+/g, '');
  let bestM: Member | null = null;
  let bestScore = 0;

  members.forEach((m) => {
    const mFullNorm = normalizeArabicText(m.name);
    const mShortNorm = normalizeArabicText(extractFirstTwoArabicNames(m.name));
    const mFullNoSpace = mFullNorm.replace(/\s+/g, '');
    const mShortNoSpace = mShortNorm.replace(/\s+/g, '');
    let score = 0;
    if (
      normEntry === mFullNorm ||
      normEntry === mShortNorm ||
      normEntryNoSpace === mShortNoSpace ||
      normEntryNoSpace === mFullNoSpace ||
      entryShortNoSpace === mShortNoSpace
    ) {
      score = 1.0;
    } else if (
      mFullNorm.startsWith(normEntry) ||
      mFullNoSpace.startsWith(normEntryNoSpace) ||
      normEntry.startsWith(mShortNorm)
    ) {
      score = 0.94;
    } else {
      const sim1 = Math.max(
        nameSimilarity(normEntry, mFullNorm),
        nameSimilarity(normEntry, mShortNorm),
        nameSimilarity(entryShortNorm, mShortNorm)
      );
      const dotSim = Math.max(
        nameSimilarity(stripArabicDots(normEntry), stripArabicDots(mShortNorm)),
        nameSimilarity(stripArabicDots(entryShortNorm), stripArabicDots(mShortNorm))
      );
      score = sim1 >= 0.5 ? 0.65 * sim1 + 0.35 * dotSim : sim1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestM = m;
    }
  });

  if (bestM && bestScore >= 0.7) return { status: 'matched', member: bestM };
  return { status: 'unmatched', entry };
}

export function parseMemberNameAndFlags(raw: string): { name: string; recitationOnly: boolean } {
  let s = raw
    .replace(/[🌹🍃👑🌻🥀•▪▫●○♦️🔹🔸]/g, ' ')
    .replace(/^[\s\-–—.*ـ:]+|[\s\-–—.*ـ:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  let recitationOnly = false;
  if (/[-–]?\s*تسميع\s+فقط/i.test(s)) {
    recitationOnly = true;
    s = s
      .replace(/[-–]?\s*تسميع\s+فقط/gi, '')
      .replace(/^[\s\-–—.*]+|[\s\-–—.*]+$/g, '')
      .trim();
  }
  return { name: s, recitationOnly };
}

export function splitRosterLineItems(text: string): Array<{ name: string; recitationOnly: boolean; matchedMember?: Member }> {
  return String(text || '')
    .split(/\s*\/\s*/)
    .map((part) => parseMemberNameAndFlags(part))
    .filter((p) => p.name);
}

export interface ParsedRosterGroup {
  number: number | null;
  items: Array<{ name: string; recitationOnly: boolean; matchedMember?: Member }>;
}

export function parseBulkRosterGroups(rawText: string, autoPair: boolean, startSeq = 1): ParsedRosterGroup[] {
  const rawLines = String(rawText || '').split(/\r?\n/);
  const hasStructured = rawLines.some(
    (l) => /^\d+\s*[🌹🍃\-–.)]*/.test(toEnglishDigits(l.trim())) || /^[🌹🍃]/.test(l.trim())
  );
  let nextSeq = startSeq;
  const parsedGroups: ParsedRosterGroup[] = [];

  if (hasStructured && autoPair) {
    let cur: ParsedRosterGroup | null = null;
    rawLines.forEach((orig) => {
      const line = orig.trim();
      if (!line) return;
      const cleanedNumLine = toEnglishDigits(line).replace(/^[🌹🍃✨•▪▫\s]+(?=\d)/, '');
      if ((/^🌹.*🌹$/.test(line) || /كشف\s+أسماء/i.test(line)) && !/^\d/.test(cleanedNumLine)) return;
      const m = cleanedNumLine.match(/^(\d+)\s*[-–.)ـ:]*\s*(.*)$/);
      if (m) {
        const items = splitRosterLineItems(m[2]);
        cur = { number: parseInt(m[1], 10), items: [...items] };
        parsedGroups.push(cur);
      } else if (/^🌹/.test(line) && (!cur || cur.items.length >= 2)) {
        const items = splitRosterLineItems(line);
        if (items.length) {
          cur = { number: nextSeq++, items: [...items] };
          parsedGroups.push(cur);
        }
      } else {
        const items = splitRosterLineItems(line);
        if (!items.length) return;
        if (!cur || cur.items.length >= 3) {
          cur = { number: nextSeq++, items: [] };
          parsedGroups.push(cur);
        }
        cur.items.push(...items);
      }
    });
  } else if (autoPair) {
    if (/\n\s*\n/.test(rawText.trim())) {
      rawText
        .trim()
        .split(/\n\s*\n+/)
        .forEach((blk) => {
          const items = blk.split(/\r?\n/).flatMap(splitRosterLineItems);
          if (items.length) parsedGroups.push({ number: nextSeq++, items });
        });
    } else {
      const items = rawLines.flatMap(splitRosterLineItems);
      for (let i = 0; i < items.length; i += 2) {
        parsedGroups.push({ number: nextSeq++, items: items.slice(i, i + 2) });
      }
    }
  } else {
    const items = rawLines.flatMap((l) =>
      splitRosterLineItems(
        toEnglishDigits(l.trim())
          .replace(/^[🌹🍃✨•▪▫\s]+(?=\d)/, '')
          .replace(/^\d+\s*[-–.)ـ:]*\s*/, '')
      )
    );
    if (items.length) parsedGroups.push({ number: null, items });
  }

  const normalized: ParsedRosterGroup[] = [];
  parsedGroups.forEach((pg) => {
    if (!pg.items.length) return;
    if (!autoPair || pg.number === null || pg.items.length <= 3) normalized.push(pg);
    else {
      for (let i = 0; i < pg.items.length; i += 2) {
        const sl = pg.items.slice(i, i + 2);
        if (sl.length) normalized.push({ number: pg.number + Math.floor(i / 2), items: sl });
      }
    }
  });
  return normalized;
}

export function getAbsenceCount(
  db: AppDB,
  groupId: string,
  memberId: string,
  type: 'listening' | 'recitation',
  upToDate: string
): number {
  const group = db.groups.find((g) => g.id === groupId);
  const startDate = group?.absenceStartDate || '';
  const dates = Object.keys(db.attendance || {})
    .filter((date) => date <= upToDate && (!startDate || date >= startDate))
    .sort((a, b) => b.localeCompare(a));
  let count = 0;
  for (const date of dates) {
    const st = db.attendance[date]?.[type]?.[memberId];
    if (st === 'present') break;
    if (st === 'absent') count++;
  }
  return count;
}

export function buildAbsenceSection(
  db: AppDB,
  groupId: string,
  currentDate: string,
  type: 'listening' | 'recitation'
): string {
  const groupMembers = db.members.filter((m) => m.groupId === groupId);
  const members = type === 'listening' ? groupMembers.filter((m) => !m.recitationOnly) : groupMembers;
  const dayMap = db.attendance[currentDate]?.[type] || {};
  const title =
    type === 'listening'
      ? `🌹غياب الإستماع ليوم ${getArabicWeekday(currentDate)}🌹`
      : `🌹غياب التسميع ليوم ${getArabicWeekday(currentDate)}🌹`;

  const absentList = members
    .filter((m) => dayMap[m.id] === 'absent')
    .map((m) => ({ name: m.name, count: getAbsenceCount(db, groupId, m.id, type, currentDate) }))
    .sort((a, b) => a.count - b.count || compareNameLengthAsc(a.name, b.name));

  const excusedList = members
    .filter((m) => dayMap[m.id] === 'excused')
    .map((m) => ({ name: m.name }))
    .sort((a, b) => compareNameLengthAsc(a.name, b.name));

  if (!absentList.length && !excusedList.length) {
    return `${title}\n\n✨ ما شاء الله، لا يوجد غياب اليوم!`;
  }
  const blocks: string[] = [];
  if (absentList.length) {
    blocks.push(
      absentList
        .map((it) => `🥀${it.name} ${'🔴'.repeat(Math.max(1, it.count))}${it.count > 2 ? ' إنذار بالحذف' : ''}`)
        .join('\n')
    );
  }
  if (excusedList.length) {
    blocks.push(excusedList.map((it) => `🥀${it.name} ⭕بعذر`).join('\n'));
  }
  return `${title}\n\n${blocks.join('\n\n')}`;
}

export function buildRosterCopyText(members: Member[], partnerships: Partnership[]): string {
  const memberMap = Object.fromEntries(members.map((m) => [m.id, m]));
  const sortedP = [...partnerships].sort((a, b) => (a.number || 999) - (b.number || 999));
  const used = new Set<string>();
  const lines = ['🌹كشف أسماء الأميرات🌹', ''];
  sortedP.forEach((p, idx) => {
    const valid = (p.memberIds || []).map((id) => memberMap[id]).filter(Boolean);
    if (!valid.length) return;
    const pNum = p.number || idx + 1;
    valid.forEach((m, i) => {
      used.add(m.id);
      const suffix = m.recitationOnly ? ' - تسميع فقط' : '';
      lines.push(i === 0 ? `${pNum} 🌹${m.name}${suffix}` : `🍃${m.name}${suffix}`);
    });
    if (valid.length === 1) lines.push('🍃');
  });
  const unnumbered = members.filter((m) => !used.has(m.id));
  if (unnumbered.length) {
    let nextNum = sortedP.reduce((max, p) => Math.max(max, Number(p.number) || 0), 0) + 1;
    unnumbered.forEach((m) => {
      const suffix = m.recitationOnly ? ' - تسميع فقط' : '';
      lines.push(`${nextNum++} 🌹${m.name}${suffix}`);
      lines.push('🍃');
    });
  }
  return lines.join('\n').trim();
}

export async function copyToClipboard(text: string): Promise<boolean> {
  const fallback = (): boolean => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
    document.body.appendChild(ta);
    if (/ipad|iphone|ipod/i.test(navigator.userAgent)) {
      ta.contentEditable = 'true';
      ta.readOnly = false;
      const r = document.createRange();
      r.selectNodeContents(ta);
      const s = window.getSelection();
      if (s) {
        s.removeAllRanges();
        s.addRange(r);
      }
      ta.setSelectionRange(0, 999999);
    } else {
      ta.select();
    }
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  };

  if (!window.isSecureContext) return fallback();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return fallback();
    }
  }
  return fallback();
}
