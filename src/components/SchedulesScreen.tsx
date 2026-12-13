import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Moon,
  Plus,
  Printer,
  RefreshCw,
  Repeat,
  Save,
  Sun,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { AppDB, MonthSchedule, SchedulePlan, ScheduleRow, ScheduleRowType } from '../types';
import {
  ARABIC_WEEKDAYS,
  findArabicWeekdayIndex,
  normalizePassword,
  toArabicDigits,
} from '../utils/arabic';
import {
  HIJRI_MONTHS_AR,
  SCHED_WEEK_COLORS,
  addHijriMonthsKey,
  applyReviewSequenceToRows,
  buildFreeScheduleMonth,
  computeRowColorsForSchedule,
  detectHijriMonthKeyFromText,
  formatHijriMonthTitle,
  getCurrentHijriMonthKey,
  isValidHijriMonthKey,
  normalizeImportedSchedule,
  normalizeSchedulePlan,
  parseScheduleTextToData,
  renderScheduleToPngAndDownload,
  resolveMonthSchedule,
  type ParsedSchedulePayload,
} from '../utils/hijri';
import { AppLogo } from './AppLogo';
import { BottomSheet } from './BottomSheet';

/* ---------- Password Unlock Sheet (exported for use before entering screen) ---------- */

interface SchedulesAuthSheetProps {
  open: boolean;
  onClose: () => void;
  expectedPassword: string;
  onSuccess: () => void;
  showToast: (msg: string) => void;
}

export const SchedulesAuthSheet: React.FC<SchedulesAuthSheetProps> = ({
  open,
  onClose,
  expectedPassword,
  onSuccess,
  showToast,
}) => {
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);

  useEffect(() => {
    if (open) {
      setPw('');
      setShowPw(false);
    }
  }, [open]);

  const isDefault = normalizePassword(expectedPassword || '123') === '123';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw) return showToast('أدخلي كلمة مرور الجداول');
    if (normalizePassword(pw) !== normalizePassword(expectedPassword || '123')) {
      return showToast('❌ كلمة مرور الجداول غير صحيحة');
    }
    onSuccess();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="🔒 الدخول إلى الجداول الشهرية"
      subtitle="أدخلي كلمة مرور الجداول الشهرية للمتابعة"
      maxWidthClass="sm:max-w-md"
      footer={
        <div className="flex gap-2">
          <button
            type="submit"
            form="sched-auth-form"
            className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm cursor-pointer"
          >
            دخول للجداول
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      }
    >
      <form id="sched-auth-form" onSubmit={handleSubmit} className="space-y-3">
        <div className="relative">
          <input
            type={showPw ? 'text' : 'password'}
            autoFocus
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="كلمة مرور الجداول..."
            className="w-full min-h-[48px] px-3.5 pl-11 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-base"
          />
          <button
            type="button"
            onClick={() => setShowPw((s) => !s)}
            aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            className="absolute left-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 cursor-pointer"
          >
            {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {isDefault && (
          <p className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl px-3 py-2">
            كلمة المرور الافتراضية الحالية هي <strong className="tabular-nums">123</strong> — يمكنك تغييرها من زر «باسورد الجداول».
          </p>
        )}
      </form>
    </BottomSheet>
  );
};

/* ---------- Main Schedules Screen ---------- */

type SchedColKey =
  | 'dayName'
  | 'hijriText'
  | 'listenText'
  | 'hifzText'
  | 'extraText'
  | 'reviewText'
  | 'freeText'
  | 'mergedText';

interface SwapCellRef {
  rowIdx: number;
  colKey: SchedColKey;
}

interface SwapState {
  active: boolean;
  mode: 'single' | 'group' | 'cols';
  singleFirst: SwapCellRef | null;
  groupAStart: SwapCellRef | null;
  groupAEnd: { rowIdx: number; colKey: SchedColKey; cSpan: number; validRowsCount: number } | null;
  groupACells: SwapCellRef[];
  groupBStart: SwapCellRef | null;
  groupBCells: SwapCellRef[];
  undoStack: ScheduleRow[][];
}

const INITIAL_SWAP: SwapState = {
  active: false,
  mode: 'single',
  singleFirst: null,
  groupAStart: null,
  groupAEnd: null,
  groupACells: [],
  groupBStart: null,
  groupBCells: [],
  undoStack: [],
};

interface SchedulesScreenProps {
  db: AppDB;
  initialGroupId: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onBack: () => void;
  onLock: () => void;
  onSync: () => Promise<void>;
  onSaveSchedulesPassword: (newPw: string) => void;
  onSaveGroupSchedule: (groupId: string, plan: SchedulePlan, monthKey: string, monthSched: MonthSchedule) => void;
  showToast: (msg: string) => void;
}

async function prepareScheduleImageForUpload(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve({ base64: dataUrl.split(',')[1] || '', mimeType: file.type || 'image/png' });
      img.onload = () => {
        const maxDim = 1800;
        if (img.width <= maxDim && img.height <= maxDim && file.size <= 3500000) {
          resolve({ base64: dataUrl.split(',')[1] || '', mimeType: file.type || 'image/png' });
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const outUrl = c.toDataURL('image/jpeg', 0.92);
          resolve({ base64: outUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
        } else {
          resolve({ base64: dataUrl.split(',')[1] || '', mimeType: file.type || 'image/png' });
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function serializeParsedScheduleToEditableText(parsed: ParsedSchedulePayload & { rows: ScheduleRow[] }): string {
  const lines: string[] = [];
  if (parsed.title) lines.push(parsed.title);
  const colsHead = ['اليوم', 'التاريخ', parsed.colListenLabel || 'الإستماع', parsed.colHifzLabel || 'الحفظ'];
  if (parsed.extraEnabled) colsHead.push(parsed.extraLabel || 'مراجعة إضافية');
  colsHead.push(parsed.colReviewLabel || 'المراجعة', parsed.colFreeLabel || 'قراءة ما تيسر');
  lines.push(colsHead.join('\t'));

  (parsed.rows || []).forEach((r) => {
    if (r.type === 'friday' || r.type === 'exam') {
      lines.push([r.dayName || '', r.hijriText || '', r.mergedText || '', r.freeText || ''].join('\t'));
    } else if (r.type === 'merged_review') {
      lines.push([r.dayName || '', r.hijriText || '', r.listenText || '', r.mergedText || '', r.freeText || ''].join('\t'));
    } else {
      const cols = [r.dayName || '', r.hijriText || '', r.listenText || '', r.hifzText || ''];
      if (parsed.extraEnabled) cols.push(r.extraText || '');
      cols.push(r.reviewText || '', r.freeText || '');
      lines.push(cols.join('\t'));
    }
  });
  if (parsed.footerText) lines.push(parsed.footerText);
  return lines.join('\n');
}

export const SchedulesScreen: React.FC<SchedulesScreenProps> = ({
  db,
  initialGroupId,
  darkMode,
  onToggleDarkMode,
  onBack,
  onLock,
  onSync,
  onSaveSchedulesPassword,
  onSaveGroupSchedule,
  showToast,
}) => {
  const resolveInitialGroup = () => {
    if (initialGroupId && db.groups.some((g) => g.id === initialGroupId)) return initialGroupId;
    return db.groups[0]?.id || 'general';
  };

  const [schedGroupId, setSchedGroupId] = useState<string>(resolveInitialGroup);
  const [schedMonthKey, setSchedMonthKey] = useState<string>(() => getCurrentHijriMonthKey());
  const [syncing, setSyncing] = useState(false);

  // Plan & Review Sequence builder state
  const [planOpen, setPlanOpen] = useState(false);
  const [footerText, setFooterText] = useState('');
  const [revSeqItems, setRevSeqItems] = useState<string[]>([]);
  const [revSeqInput, setRevSeqInput] = useState('');
  const [revBulkOpen, setRevBulkOpen] = useState(false);
  const [revBulkText, setRevBulkText] = useState('');
  const [revRepeatDays, setRevRepeatDays] = useState(1);
  const [revCycles, setRevCycles] = useState(0);
  const [revStartRow, setRevStartRow] = useState(0);
  const [revSkipSpecial, setRevSkipSpecial] = useState(true);
  const [applyRevOnCreate, setApplyRevOnCreate] = useState(true);

  // Active editable month schedule
  const [currentSchedule, setCurrentSchedule] = useState<MonthSchedule>(() =>
    resolveMonthSchedule(db, resolveInitialGroup(), getCurrentHijriMonthKey()).schedule
  );
  const [sourceKind, setSourceKind] = useState<'saved' | 'preview'>(() =>
    resolveMonthSchedule(db, resolveInitialGroup(), getCurrentHijriMonthKey()).source
  );

  // Modals / Bottom Sheets
  const [pwSheetOpen, setPwSheetOpen] = useState(false);
  const [newSchedPw, setNewSchedPw] = useState('');

  // Column editor state
  const [colEditorKey, setColEditorKey] = useState<SchedColKey | null>(null);
  const [colTitleDraft, setColTitleDraft] = useState('');
  const [colRowsDraft, setColRowsDraft] = useState<string[]>([]);
  const [colQuickRepeat, setColQuickRepeat] = useState<number>(3);

  // Cell editor state
  const [cellEditorState, setCellEditorState] = useState<{ rowIdx: number; colKey: SchedColKey } | null>(null);
  const [cellValueDraft, setCellValueDraft] = useState('');
  const [cellRepeatChoice, setCellRepeatChoice] = useState<number | 'custom'>(1);
  const [cellRepeatCustom, setCellRepeatCustom] = useState<number>(4);
  const [cellRepeatSkip, setCellRepeatSkip] = useState(true);

  // Swap state
  const [swapState, setSwapState] = useState<SwapState>(INITIAL_SWAP);
  const [swapColA, setSwapColA] = useState<SchedColKey>('listenText');
  const [swapColB, setSwapColB] = useState<SchedColKey>('hifzText');

  // Import sheet state
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'gemini' | 'paste_text'>('gemini');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreviewUrl, setImportPreviewUrl] = useState('');
  const [importText, setImportText] = useState('');
  const [importApplyMonth, setImportApplyMonth] = useState(true);
  const [importInFlight, setImportInFlight] = useState(false);
  const [importStatus, setImportStatus] = useState<{ msg: string; err: boolean } | null>(null);

  const revSeqBoxRef = useRef<HTMLDivElement>(null);
  const revAddInputRef = useRef<HTMLInputElement>(null);

  // Load plan inputs when group changes
  useEffect(() => {
    const savedPlan = db.schedules?.[schedGroupId]?.plan;
    const plan = normalizeSchedulePlan(db, schedGroupId, savedPlan);
    setRevSeqItems([...(plan.reviewSeqItems || [])]);
    setFooterText(toArabicDigits(plan.footerText));
    setRevRepeatDays(plan.reviewSeqRepeatDays || 1);
    setRevCycles(plan.reviewSeqCycles ?? 0);
    setRevSkipSpecial(plan.reviewSeqSkipSpecial !== false);
  }, [db, schedGroupId]);

  // Reload month schedule when group or month changes (or db updates externally when not editing modal)
  useEffect(() => {
    const resolved = resolveMonthSchedule(db, schedGroupId, schedMonthKey);
    setCurrentSchedule(resolved.schedule);
    setSourceKind(resolved.source);
    const firstNormal = resolved.schedule.rows.findIndex(
      (r) => r.type !== 'friday' && r.type !== 'exam' && r.type !== 'merged_review'
    );
    setRevStartRow(firstNormal > -1 ? firstNormal : 0);
  }, [db, schedGroupId, schedMonthKey]);

  const [curYearStr, curMonthStr] = schedMonthKey.split('-');
  const yearOptions = useMemo(() => {
    const curY = Number(curYearStr) || 1448;
    const minY = Math.min(curY - 1, 1446);
    const maxY = Math.max(curY + 3, 1450);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [curYearStr]);

  const buildPlanFromState = (schedRef?: MonthSchedule): SchedulePlan => {
    const basePlan = normalizeSchedulePlan(db, schedGroupId, db.schedules?.[schedGroupId]?.plan);
    const g = db.groups.find((x) => x.id === schedGroupId);
    const defaultFooter = `مجموعة ${toArabicDigits(g ? g.name : 'تعاهدوا القرءان')}`;
    const pendingExtra = toArabicDigits(revSeqInput.trim());
    const combinedItems = pendingExtra ? [...revSeqItems, pendingExtra] : [...revSeqItems];
    if (pendingExtra) {
      setRevSeqItems(combinedItems);
      setRevSeqInput('');
    }
    const cleanSeq = combinedItems.map((x) => toArabicDigits(String(x || '').trim())).filter(Boolean);
    const s = schedRef || currentSchedule;
    return {
      ...basePlan,
      mode: 'free',
      reviewSeqItems: cleanSeq,
      reviewSeqRepeatDays: Math.max(1, Math.min(30, revRepeatDays || 1)),
      reviewSeqCycles: Math.max(0, Math.min(30, revCycles ?? 0)),
      reviewSeqSkipSpecial: revSkipSpecial,
      footerText: toArabicDigits((footerText || defaultFooter).trim()),
      colListenLabel: toArabicDigits(s?.colListenLabel || basePlan.colListenLabel || 'الإستماع'),
      colHifzLabel: toArabicDigits(s?.colHifzLabel || basePlan.colHifzLabel || 'الحفظ'),
      colReviewLabel: toArabicDigits(s?.colReviewLabel || basePlan.colReviewLabel || 'المراجعة'),
      colFreeLabel: toArabicDigits(s?.colFreeLabel || basePlan.colFreeLabel || 'قراءة ما تيسر'),
    };
  };

  const commitMonthSchedule = (schedToSave: MonthSchedule, planToSave?: SchedulePlan, targetMK = schedMonthKey) => {
    const plan = planToSave || buildPlanFromState(schedToSave);
    const updated: MonthSchedule = {
      ...schedToSave,
      monthKey: targetMK,
      autoGenerated: false,
      updatedAt: new Date().toISOString(),
      footerText: toArabicDigits(plan.footerText || schedToSave.footerText || ''),
      colListenLabel: toArabicDigits(schedToSave.colListenLabel || plan.colListenLabel || 'الإستماع'),
      colHifzLabel: toArabicDigits(schedToSave.colHifzLabel || plan.colHifzLabel || 'الحفظ'),
      colReviewLabel: toArabicDigits(schedToSave.colReviewLabel || plan.colReviewLabel || 'المراجعة'),
      colFreeLabel: toArabicDigits(schedToSave.colFreeLabel || plan.colFreeLabel || 'قراءة ما تيسر'),
      rows: computeRowColorsForSchedule(schedToSave.rows || []),
    };
    plan.colListenLabel = updated.colListenLabel;
    plan.colHifzLabel = updated.colHifzLabel;
    plan.colReviewLabel = updated.colReviewLabel;
    plan.colFreeLabel = updated.colFreeLabel;
    setCurrentSchedule(updated);
    setSourceKind('saved');
    onSaveGroupSchedule(schedGroupId, plan, targetMK, updated);
  };

  const handleSaveCurrent = () => {
    commitMonthSchedule(currentSchedule);
    showToast('💾 تم حفظ جدول هذا الشهر بنجاح!');
  };

  const handleCreateFreeMonth = () => {
    const plan = buildPlanFromState();
    const applyRev = applyRevOnCreate && plan.reviewSeqItems.length > 0;
    const created = buildFreeScheduleMonth(db, schedGroupId, schedMonthKey, plan, applyRev);
    commitMonthSchedule(created, plan);
    showToast(
      applyRev
        ? '✍️ تم إنشاء الجدول الحر وتطبيق ترتيب المراجعة المتكرر بنجاح!'
        : '✍️ تم إنشاء جدول الشهر الهجري الحر وحفظه بنجاح!'
    );
  };

  const handleApplyRevSeqToSchedule = () => {
    const plan = buildPlanFromState();
    if (!plan.reviewSeqItems.length) {
      setPlanOpen(true);
      setTimeout(() => revAddInputRef.current?.focus(), 120);
      return showToast('أضيفي عنصر مراجعة واحد على الأقل أولاً');
    }
    const baseSched =
      currentSchedule && currentSchedule.rows.length
        ? { ...currentSchedule, rows: currentSchedule.rows.map((r) => ({ ...r })) }
        : buildFreeScheduleMonth(db, schedGroupId, schedMonthKey, plan, false);
    const filled = applyReviewSequenceToRows(baseSched.rows, plan, revStartRow);
    if (!filled) {
      return showToast('لا توجد أيام متاحة لتطبيق ترتيب المراجعة عليها');
    }
    commitMonthSchedule(baseSched, plan);
    showToast(`🔁 تم تطبيق ترتيب المراجعة المتكرر على ${toArabicDigits(filled)} يوماً بنجاح!`);
  };

  const getColMeta = (colKey: SchedColKey, sched: MonthSchedule = currentSchedule) => {
    const map: Record<SchedColKey, { label: string; fixedTitle: boolean; schedProp: keyof MonthSchedule | null }> = {
      dayName: { label: 'اليوم', fixedTitle: true, schedProp: null },
      hijriText: { label: 'التاريخ', fixedTitle: true, schedProp: null },
      listenText: { label: sched.colListenLabel || 'الإستماع', fixedTitle: false, schedProp: 'colListenLabel' },
      hifzText: { label: sched.colHifzLabel || 'الحفظ', fixedTitle: false, schedProp: 'colHifzLabel' },
      extraText: { label: sched.extraLabel || 'عمود إضافي', fixedTitle: false, schedProp: 'extraLabel' },
      reviewText: { label: sched.colReviewLabel || 'المراجعة', fixedTitle: false, schedProp: 'colReviewLabel' },
      freeText: { label: sched.colFreeLabel || 'قراءة ما تيسر', fixedTitle: false, schedProp: 'colFreeLabel' },
      mergedText: { label: 'النص المدمج', fixedTitle: true, schedProp: null },
    };
    return map[colKey] || { label: 'العمود', fixedTitle: true, schedProp: null };
  };

  /* ---------- Column Editor Handlers ---------- */
  const openColEditor = (colKey: SchedColKey) => {
    if (!currentSchedule.rows.length) return;
    const meta = getColMeta(colKey);
    const isLessonCol = ['listenText', 'hifzText', 'extraText', 'reviewText'].includes(colKey);
    const vals = currentSchedule.rows.map((r) => {
      const locked =
        isLessonCol && (r.type === 'friday' || r.type === 'exam' || (r.type === 'merged_review' && colKey !== 'listenText'));
      return locked
        ? toArabicDigits(r.mergedText || (r.type === 'friday' ? 'قراءة سورة الكهف' : 'إختبار'))
        : toArabicDigits((r[colKey] as string) || '');
    });
    setColEditorKey(colKey);
    setColTitleDraft(toArabicDigits(meta.label));
    setColRowsDraft(vals);
  };

  const isColRowLocked = (r: ScheduleRow, colKey: SchedColKey) => {
    const isLessonCol = ['listenText', 'hifzText', 'extraText', 'reviewText'].includes(colKey);
    return isLessonCol && (r.type === 'friday' || r.type === 'exam' || (r.type === 'merged_review' && colKey !== 'listenText'));
  };

  const repeatColCell = (startIdx: number) => {
    if (!colEditorKey) return;
    const val = colRowsDraft[startIdx] ?? '';
    const isWeekEnd = colQuickRepeat === 6;
    const next = [...colRowsDraft];
    let filled = 0;
    for (let i = startIdx + 1; i < currentSchedule.rows.length; i++) {
      const r = currentSchedule.rows[i];
      if (isWeekEnd && (r.weekdayNum === 5 || r.type === 'friday')) break;
      if (isColRowLocked(r, colEditorKey)) continue;
      next[i] = val;
      filled++;
      if (!isWeekEnd && filled >= colQuickRepeat - 1) break;
    }
    setColRowsDraft(next);
    showToast(
      filled > 0 ? `🔁 تم تكرار الخلية على ${toArabicDigits(filled + 1)} أيام` : 'لا توجد أيام تالية متاحة في هذا النطاق'
    );
  };

  const autoNumberCol = () => {
    if (!colEditorKey) return;
    let n = 1;
    const next = colRowsDraft.map((v, idx) =>
      isColRowLocked(currentSchedule.rows[idx], colEditorKey) ? v : toArabicDigits(n++)
    );
    setColRowsDraft(next);
    showToast('🔢 تم ترقيم خانات العمود بالعربي');
  };

  const clearColInputs = () => {
    if (!colEditorKey) return;
    const next = colRowsDraft.map((v, idx) =>
      isColRowLocked(currentSchedule.rows[idx], colEditorKey) ? v : ''
    );
    setColRowsDraft(next);
    showToast('🗑️ تم تفريغ خانات العمود (اضغطي حفظ للاعتماد)');
  };

  const applyRevSeqInColModal = () => {
    const plan = buildPlanFromState();
    if (!plan.reviewSeqItems.length) {
      setColEditorKey(null);
      setPlanOpen(true);
      setTimeout(() => revAddInputRef.current?.focus(), 150);
      return showToast('أضيفي عناصر ترتيب المراجعة أولاً');
    }
    const repeatDays = Math.max(1, plan.reviewSeqRepeatDays || 1);
    const cycles = Math.max(0, plan.reviewSeqCycles ?? 0);
    const skipSpecial = plan.reviewSeqSkipSpecial !== false;
    const next = [...colRowsDraft];
    let workingDayIdx = 0;
    let filled = 0;
    for (let i = 0; i < currentSchedule.rows.length; i++) {
      const r = currentSchedule.rows[i];
      if (colEditorKey && isColRowLocked(r, colEditorKey)) continue;
      const isSpec = r.weekdayNum === 5 || r.type === 'friday' || r.type === 'exam' || r.type === 'merged_review';
      if (skipSpecial && isSpec) continue;
      const cycleIdx = Math.floor(workingDayIdx / (plan.reviewSeqItems.length * repeatDays));
      if (cycles > 0 && cycleIdx >= cycles) break;
      const itemIdx = Math.floor(workingDayIdx / repeatDays) % plan.reviewSeqItems.length;
      next[i] = toArabicDigits(plan.reviewSeqItems[itemIdx]);
      workingDayIdx++;
      filled++;
    }
    setColRowsDraft(next);
    showToast(`🔁 تم تعبئة ${toArabicDigits(filled)} خانة بالترتيب المتكرر (اضغطي حفظ لاعتمادها)`);
  };

  const saveColEditor = () => {
    if (!colEditorKey) return;
    const meta = getColMeta(colEditorKey);
    const nextSched: MonthSchedule = {
      ...currentSchedule,
      rows: currentSchedule.rows.map((r, idx) => {
        if (isColRowLocked(r, colEditorKey)) return r;
        const val = toArabicDigits((colRowsDraft[idx] || '').trim());
        const updatedRow = { ...r, [colEditorKey]: val };
        if (colEditorKey === 'dayName') {
          const wdIdx = findArabicWeekdayIndex(val);
          if (wdIdx > -1) updatedRow.weekdayNum = wdIdx;
        }
        return updatedRow;
      }),
    };
    if (!meta.fixedTitle && meta.schedProp) {
      const prop = meta.schedProp;
      (nextSched as unknown as Record<string, unknown>)[prop] = toArabicDigits(colTitleDraft.trim() || meta.label);
    }
    setColEditorKey(null);
    commitMonthSchedule(nextSched);
    showToast('💾 تم حفظ تعديلات العمود بنجاح!');
  };

  /* ---------- Cell Editor & Swap Handlers ---------- */
  const openCellEditor = (rowIdx: number, colKey: SchedColKey) => {
    const r = currentSchedule.rows[rowIdx];
    if (!r) return;
    setCellEditorState({ rowIdx, colKey });
    setCellValueDraft(toArabicDigits((r[colKey] as string) || ''));
    setCellRepeatChoice(1);
    setCellRepeatSkip(true);
  };

  const setCellRowSpecial = (type: ScheduleRowType) => {
    if (!cellEditorState) return;
    const rows = currentSchedule.rows.map((x) => ({ ...x }));
    const r = rows[cellEditorState.rowIdx];
    if (!r) return;
    r.type = type;
    let nextColKey = cellEditorState.colKey;
    let nextVal = cellValueDraft;

    if (type === 'friday') {
      if (!r.mergedText || r.mergedText === 'إختبار ' || r.mergedText === 'تسميع ') r.mergedText = 'قراءة سورة الكهف';
      nextColKey = 'mergedText';
      nextVal = toArabicDigits(r.mergedText);
    } else if (type === 'exam') {
      if (!r.mergedText || r.mergedText === 'قراءة سورة الكهف' || r.mergedText === 'تسميع ') r.mergedText = 'إختبار ';
      nextColKey = 'mergedText';
      nextVal = toArabicDigits(r.mergedText);
    } else if (type === 'merged_review') {
      if (!r.mergedText || r.mergedText === 'قراءة سورة الكهف' || r.mergedText === 'إختبار ') r.mergedText = 'تسميع ';
      if (!r.listenText) r.listenText = '─────';
      nextColKey = 'mergedText';
      nextVal = toArabicDigits(r.mergedText);
    } else {
      if (nextColKey === 'mergedText') nextColKey = 'hifzText';
      nextVal = toArabicDigits((r[nextColKey] as string) || '');
    }

    setCurrentSchedule({ ...currentSchedule, rows: computeRowColorsForSchedule(rows) });
    setCellEditorState({ rowIdx: cellEditorState.rowIdx, colKey: nextColKey });
    setCellValueDraft(nextVal);
  };

  const saveCellEditor = () => {
    if (!cellEditorState) return;
    const { rowIdx, colKey } = cellEditorState;
    const rows = currentSchedule.rows.map((x) => ({ ...x }));
    const r = rows[rowIdx];
    if (!r) return;
    const val = toArabicDigits(cellValueDraft.trim());
    (r as unknown as Record<string, unknown>)[colKey] = val;
    if (colKey === 'dayName') {
      const wdIdx = findArabicWeekdayIndex(val);
      if (wdIdx > -1) r.weekdayNum = wdIdx;
    }

    const isRepeatable = ['listenText', 'hifzText', 'extraText', 'reviewText', 'freeText'].includes(colKey);
    const repTotal = isRepeatable
      ? cellRepeatChoice === 'custom'
        ? Math.max(1, cellRepeatCustom || 1)
        : Math.max(1, Number(cellRepeatChoice) || 1)
      : 1;

    let extraFilled = 0;
    if (isRepeatable && repTotal > 1) {
      const isLessonCol = colKey !== 'freeText';
      for (let i = rowIdx + 1; i < rows.length && extraFilled < repTotal - 1; i++) {
        const target = rows[i];
        const isSpec =
          target.weekdayNum === 5 || target.type === 'friday' || target.type === 'exam' || target.type === 'merged_review';
        if (cellRepeatSkip && isSpec) continue;
        if (isLessonCol && (target.type === 'friday' || target.type === 'exam' || (target.type === 'merged_review' && colKey !== 'listenText'))) {
          continue;
        }
        (target as unknown as Record<string, unknown>)[colKey] = val;
        extraFilled++;
      }
    }

    setCellEditorState(null);
    commitMonthSchedule({ ...currentSchedule, rows });
    showToast(
      extraFilled > 0
        ? `🔁 تم حفظ الخلية وتكرارها على ${toArabicDigits(extraFilled + 1)} أيام بنجاح!`
        : '💾 تم حفظ الخلية بنجاح!'
    );
  };

  /* ---------- Swap Logic ---------- */
  const visibleCols: SchedColKey[] = useMemo(() => {
    return [
      'dayName',
      'hijriText',
      'listenText',
      'hifzText',
      ...(currentSchedule.extraEnabled ? (['extraText'] as const) : []),
      'reviewText',
      'freeText',
    ];
  }, [currentSchedule.extraEnabled]);

  const isCellSwappableInGroup = (row: ScheduleRow | undefined, colKey: SchedColKey) => {
    if (!row || colKey === 'mergedText') return false;
    if (row.type === 'friday' || row.type === 'exam') {
      return ['dayName', 'hijriText', 'freeText'].includes(colKey);
    }
    if (row.type === 'merged_review') {
      return ['dayName', 'hijriText', 'listenText', 'freeText'].includes(colKey);
    }
    return ['dayName', 'hijriText', 'listenText', 'hifzText', 'extraText', 'reviewText', 'freeText'].includes(colKey);
  };

  const resetSwapSelection = (clearUndo = false) => {
    setSwapState((prev) => ({
      ...prev,
      singleFirst: null,
      groupAStart: null,
      groupAEnd: null,
      groupACells: [],
      groupBStart: null,
      groupBCells: [],
      undoStack: clearUndo ? [] : prev.undoStack,
    }));
  };

  const pushUndoSnapshot = (rows: ScheduleRow[], prevStack: ScheduleRow[][]): ScheduleRow[][] => {
    const next = [...prevStack, JSON.parse(JSON.stringify(rows))];
    if (next.length > 15) next.shift();
    return next;
  };

  const undoLastSwap = () => {
    if (!swapState.undoStack.length) return;
    const prevRows = swapState.undoStack[swapState.undoStack.length - 1];
    const nextStack = swapState.undoStack.slice(0, -1);
    setSwapState((s) => ({
      ...s,
      singleFirst: null,
      groupAStart: null,
      groupAEnd: null,
      groupACells: [],
      groupBStart: null,
      groupBCells: [],
      undoStack: nextStack,
    }));
    commitMonthSchedule({ ...currentSchedule, rows: prevRows });
    showToast('↩️ تم التراجع عن آخر تبديل بنجاح!');
  };

  const onCellClick = (rowIdx: number, colKey: SchedColKey) => {
    if (!swapState.active) {
      openCellEditor(rowIdx, colKey);
      return;
    }
    const rows = currentSchedule.rows;
    const row = rows[rowIdx];
    if (!row) return;

    if (swapState.mode === 'cols') {
      showToast('اختاري العمودين من الأعلى ثم اضغطي تبديل العمودين');
      return;
    }

    if (swapState.mode === 'single') {
      const first = swapState.singleFirst;
      if (!first) {
        setSwapState((s) => ({ ...s, singleFirst: { rowIdx, colKey } }));
        return;
      }
      if (first.rowIdx === rowIdx && first.colKey === colKey) {
        setSwapState((s) => ({ ...s, singleFirst: null }));
        return;
      }
      if ((first.colKey === 'mergedText') !== (colKey === 'mergedText')) {
        return showToast('⚠️ لا يمكن تبديل صف مدمج (الجمعة/الاختبار) مع خلية عادية');
      }
      const nextUndo = pushUndoSnapshot(rows, swapState.undoStack);
      const nextRows = rows.map((x) => ({ ...x }));
      const r1 = nextRows[first.rowIdx];
      const r2 = nextRows[rowIdx];
      const tmp = (r1[first.colKey] as string) || '';
      (r1 as unknown as Record<string, unknown>)[first.colKey] = toArabicDigits((r2[colKey] as string) || '');
      (r2 as unknown as Record<string, unknown>)[colKey] = toArabicDigits(tmp);
      if (first.colKey === 'dayName') {
        const wd1 = findArabicWeekdayIndex(r1.dayName);
        if (wd1 > -1) r1.weekdayNum = wd1;
      }
      if (colKey === 'dayName') {
        const wd2 = findArabicWeekdayIndex(r2.dayName);
        if (wd2 > -1) r2.weekdayNum = wd2;
      }
      setSwapState((s) => ({ ...s, singleFirst: null, undoStack: nextUndo }));
      commitMonthSchedule({ ...currentSchedule, rows: nextRows });
      showToast('⇄ تم تبديل الخليتين بنجاح!');
      return;
    }

    // Group swap
    if (!isCellSwappableInGroup(row, colKey)) {
      return showToast('⚠️ هذه الخلية مدمجة (جمعة أو اختبار) — اختاري خلية دروس عادية');
    }
    if (!swapState.groupAStart) {
      setSwapState((s) => ({
        ...s,
        groupAStart: { rowIdx, colKey },
        groupACells: [{ rowIdx, colKey }],
        groupAEnd: null,
        groupBStart: null,
        groupBCells: [],
      }));
      return;
    }
    if (!swapState.groupAEnd) {
      const aStart = swapState.groupAStart;
      const rMin = Math.min(aStart.rowIdx, rowIdx);
      const rMax = Math.max(aStart.rowIdx, rowIdx);
      const c1 = visibleCols.indexOf(aStart.colKey);
      const c2 = visibleCols.indexOf(colKey);
      const cMin = Math.min(c1, c2);
      const cMax = Math.max(c1, c2);
      const cells: SwapCellRef[] = [];
      let validRows = 0;
      for (let r = rMin; r <= rMax; r++) {
        let allOk = true;
        for (let c = cMin; c <= cMax; c++) {
          if (!isCellSwappableInGroup(rows[r], visibleCols[c])) {
            allOk = false;
            break;
          }
        }
        if (!allOk) continue;
        validRows++;
        for (let c = cMin; c <= cMax; c++) {
          cells.push({ rowIdx: r, colKey: visibleCols[c] });
        }
      }
      if (!cells.length) return showToast('⚠️ لم يتم العثور على خلايا صالحة في هذا النطاق');
      setSwapState((s) => ({
        ...s,
        groupAEnd: { rowIdx, colKey, cSpan: cMax - cMin + 1, validRowsCount: validRows },
        groupACells: cells,
        groupBStart: null,
        groupBCells: [],
      }));
      return;
    }

    const cSpan = swapState.groupAEnd.cSpan || 1;
    const targetRowCount = swapState.groupAEnd.validRowsCount || 1;
    const bColStartIdx = visibleCols.indexOf(colKey);
    if (bColStartIdx < 0 || bColStartIdx + cSpan > visibleCols.length) {
      return showToast(toArabicDigits(`⚠️ المجموعة الأولى عرضها ${cSpan} أعمدة — اختاري عمود بداية يتسع لها`));
    }
    const bCells: SwapCellRef[] = [];
    let matchedRows = 0;
    for (let r = rowIdx; r < rows.length && matchedRows < targetRowCount; r++) {
      let allOk = true;
      for (let cOff = 0; cOff < cSpan; cOff++) {
        if (!isCellSwappableInGroup(rows[r], visibleCols[bColStartIdx + cOff])) {
          allOk = false;
          break;
        }
      }
      if (!allOk) continue;
      for (let cOff = 0; cOff < cSpan; cOff++) {
        bCells.push({ rowIdx: r, colKey: visibleCols[bColStartIdx + cOff] });
      }
      matchedRows++;
    }
    if (bCells.length !== swapState.groupACells.length) {
      return showToast(
        toArabicDigits(`⚠️ عدد الأيام المتبقية لا يكفي لتبديل ${swapState.groupACells.length} خلايا — اختاري خلية بداية أبكر`)
      );
    }
    const aKeys = new Set(swapState.groupACells.map((c) => `${c.rowIdx}:${c.colKey}`));
    if (bCells.some((c) => aKeys.has(`${c.rowIdx}:${c.colKey}`))) {
      return showToast('⚠️ المجموعتان متداخلتان في بعض الخلايا — اختاري مكاناً غير متداخل');
    }
    setSwapState((s) => ({ ...s, groupBStart: { rowIdx, colKey }, groupBCells: bCells }));
  };

  const executeGroupSwap = () => {
    const aCells = swapState.groupACells;
    const bCells = swapState.groupBCells;
    if (!aCells.length || aCells.length !== bCells.length) return showToast('يرجى تحديد المجموعتين أولاً');
    const nextUndo = pushUndoSnapshot(currentSchedule.rows, swapState.undoStack);
    const nextRows = currentSchedule.rows.map((x) => ({ ...x }));
    for (let i = 0; i < aCells.length; i++) {
      const a = aCells[i];
      const b = bCells[i];
      const tmp = (nextRows[a.rowIdx][a.colKey] as string) || '';
      (nextRows[a.rowIdx] as unknown as Record<string, unknown>)[a.colKey] = toArabicDigits(
        (nextRows[b.rowIdx][b.colKey] as string) || ''
      );
      (nextRows[b.rowIdx] as unknown as Record<string, unknown>)[b.colKey] = toArabicDigits(tmp);
      if (a.colKey === 'dayName') {
        const wd = findArabicWeekdayIndex(nextRows[a.rowIdx].dayName);
        if (wd > -1) nextRows[a.rowIdx].weekdayNum = wd;
      }
      if (b.colKey === 'dayName') {
        const wd = findArabicWeekdayIndex(nextRows[b.rowIdx].dayName);
        if (wd > -1) nextRows[b.rowIdx].weekdayNum = wd;
      }
    }
    setSwapState((s) => ({
      ...s,
      singleFirst: null,
      groupAStart: null,
      groupAEnd: null,
      groupACells: [],
      groupBStart: null,
      groupBCells: [],
      undoStack: nextUndo,
    }));
    commitMonthSchedule({ ...currentSchedule, rows: nextRows });
    showToast(`⇄ تم تبديل ${toArabicDigits(aCells.length)} خلايا بين المجموعتين بنجاح!`);
  };

  const executeColSwap = () => {
    if (!swapColA || !swapColB || swapColA === swapColB) {
      return showToast('اختاري عمودين مختلفين للتبديل بينهما');
    }
    const nextUndo = pushUndoSnapshot(currentSchedule.rows, swapState.undoStack);
    let swapped = 0;
    const nextRows = currentSchedule.rows.map((r) => {
      if (!isCellSwappableInGroup(r, swapColA) || !isCellSwappableInGroup(r, swapColB)) return r;
      const copy = { ...r };
      const tmp = (copy[swapColA] as string) || '';
      (copy as unknown as Record<string, unknown>)[swapColA] = toArabicDigits((copy[swapColB] as string) || '');
      (copy as unknown as Record<string, unknown>)[swapColB] = toArabicDigits(tmp);
      swapped++;
      return copy;
    });
    setSwapState((s) => ({ ...s, undoStack: nextUndo }));
    commitMonthSchedule({ ...currentSchedule, rows: nextRows });
    showToast(`📊 تم تبديل العمودين بالكامل (${toArabicDigits(swapped)} يوماً) بنجاح!`);
  };

  const getSwapCellClass = (idx: number, colKey: SchedColKey) => {
    if (!swapState.active) return '';
    if (swapState.mode === 'single') {
      if (swapState.singleFirst?.rowIdx === idx && swapState.singleFirst?.colKey === colKey) {
        return ' sched-cell-swap-a';
      }
      return '';
    }
    if (swapState.mode === 'group') {
      if (swapState.groupACells.some((c) => c.rowIdx === idx && c.colKey === colKey)) return ' sched-cell-swap-a';
      if (swapState.groupBCells.some((c) => c.rowIdx === idx && c.colKey === colKey)) return ' sched-cell-swap-b';
    }
    return '';
  };

  /* ---------- Import from Image or Text ---------- */
  const applyParsedSchedule = (parsed: ParsedSchedulePayload) => {
    let targetMK = schedMonthKey;
    const detected =
      parsed.monthKey && isValidHijriMonthKey(parsed.monthKey)
        ? parsed.monthKey
        : detectHijriMonthKeyFromText(parsed.title || '');
    if (importApplyMonth && detected && isValidHijriMonthKey(detected)) {
      targetMK = detected;
      setSchedMonthKey(detected);
    }
    const newSched = normalizeImportedSchedule(db, schedGroupId, parsed, targetMK);
    newSched.gregSpan = toArabicDigits(currentSchedule.gregSpan || '');
    if (importMode !== 'paste_text') {
      setImportText(serializeParsedScheduleToEditableText({ ...parsed, rows: newSched.rows }));
    }
    const basePlan = buildPlanFromState(newSched);
    basePlan.footerText = newSched.footerText;
    setFooterText(newSched.footerText);
    commitMonthSchedule(newSched, basePlan, targetMK);
    setImportOpen(false);
    showToast('✅ تم قراءة وتنفيذ الجدول بنجاح!');
  };

  const runImport = async () => {
    if (importMode === 'paste_text') {
      try {
        const parsed = parseScheduleTextToData(importText);
        applyParsedSchedule(parsed);
      } catch (err) {
        setImportStatus({ msg: `❌ ${err instanceof Error ? err.message : 'تعذر قراءة النص المدخل'}`, err: true });
      }
      return;
    }
    if (!importFile) return showToast('اختاري صورة الجدول أولاً');
    if (importInFlight) return;
    setImportInFlight(true);
    setImportStatus({ msg: '⏳ جاري قراءة الجدول من الصورة وتنفيذه...', err: false });
    try {
      const prepared = await prepareScheduleImageForUpload(importFile);
      const res = await fetch('/api/parse-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: prepared.base64, mimeType: prepared.mimeType }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.schedule) {
        throw new Error(data.error || 'تعذر قراءة الجدول من الصورة');
      }
      applyParsedSchedule(data.schedule);
    } catch (err) {
      setImportStatus({ msg: `❌ ${err instanceof Error ? err.message : 'تعذر قراءة صورة الجدول'}`, err: true });
    } finally {
      setImportInFlight(false);
    }
  };

  const rows = useMemo(() => computeRowColorsForSchedule(currentSchedule.rows || []), [currentSchedule.rows]);
  const hasExtra = Boolean(currentSchedule.extraEnabled);
  const totalCols = hasExtra ? 7 : 6;
  const midSpan = hasExtra ? 4 : 3;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact Sticky Header */}
      <header className="no-print sticky top-0 z-30 bg-emerald-800 dark:bg-[#0d221b] text-white border-b border-emerald-700/60 dark:border-emerald-900/60 shadow-sm">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="min-h-[42px] min-w-[42px] -mr-1.5 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <AppLogo size={34} subtle />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold truncate leading-tight">
                الجداول الشهرية الهجرية
              </h1>
              <p className="text-[11px] text-emerald-100/85 truncate">صانع الجداول بالشهور الهجرية</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'الوضع النهاري' : 'الوضع الليلي المريح'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={async () => {
                setSyncing(true);
                await onSync();
                setSyncing(false);
              }}
              aria-label="مزامنة"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setNewSchedPw(db.schedulesPassword || '123');
                setPwSheetOpen(true);
              }}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">باسورد</span>
            </button>
            <button
              type="button"
              onClick={onLock}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>قفل</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Group & Hijri Month Selector */}
        <section className="no-print bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold text-emerald-900 dark:text-emerald-300 mb-1">
                المجموعة:
              </label>
              <select
                value={schedGroupId}
                onChange={(e) => {
                  resetSwapSelection(true);
                  setSchedGroupId(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold"
              >
                {db.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {toArabicDigits(g.name)}
                  </option>
                ))}
                <option value="general">🌟 جدول عام / مجموعة مخصصة</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-emerald-900 dark:text-emerald-300 mb-1">
                الشهر الهجري المطلوب:
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    resetSwapSelection(true);
                    setSchedMonthKey((k) => addHijriMonthsKey(k, -1));
                  }}
                  aria-label="الشهر السابق"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <select
                  value={curMonthStr}
                  onChange={(e) => {
                    resetSwapSelection(true);
                    setSchedMonthKey(`${curYearStr}-${e.target.value}`);
                  }}
                  className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold"
                >
                  {HIJRI_MONTHS_AR.map((mName, idx) => {
                    const val = String(idx + 1).padStart(2, '0');
                    return (
                      <option key={val} value={val}>
                        {toArabicDigits(idx + 1)} — {mName}
                      </option>
                    );
                  })}
                </select>
                <select
                  value={curYearStr}
                  onChange={(e) => {
                    resetSwapSelection(true);
                    setSchedMonthKey(`${e.target.value}-${curMonthStr}`);
                  }}
                  className="w-24 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={String(y)}>
                      {toArabicDigits(y)} هـ
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    resetSwapSelection(true);
                    setSchedMonthKey((k) => addHijriMonthsKey(k, 1));
                  }}
                  aria-label="الشهر التالي"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-emerald-900/40">
            <div>
              <div className="text-base font-extrabold text-emerald-900 dark:text-emerald-300 inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                <span>{toArabicDigits(formatHijriMonthTitle(schedMonthKey))}</span>
              </div>
              {currentSchedule.gregSpan && (
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                  {toArabicDigits(currentSchedule.gregSpan)}
                </div>
              )}
            </div>
            <div
              className={`text-xs font-extrabold ${
                sourceKind === 'saved'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {sourceKind === 'saved' ? '✅ جدول محفوظ ومعتمد' : '✍️ جدول حر جاهز للتعديل والحفظ'}
            </div>
          </div>
        </section>

        {/* Free Schedule & Repeating Review Sequence Builder */}
        <section className="no-print bg-white dark:bg-[#131f1b] rounded-2xl border border-slate-200/80 dark:border-emerald-900/50 shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setPlanOpen((o) => !o)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-right cursor-pointer hover:bg-slate-50/70 dark:hover:bg-emerald-950/20 transition-colors"
          >
            <span className="text-sm sm:text-base font-extrabold text-emerald-900 dark:text-emerald-300 inline-flex items-center gap-2">
              <Repeat className="w-4 h-4" />
              <span>إعداد الجدول الحر وترتيب المراجعة المتكرر</span>
            </span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {planOpen ? 'إخفاء' : 'إظهار'}
            </span>
          </button>

          {planOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-emerald-900/40 space-y-3">
              <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/50 rounded-xl p-3 leading-relaxed">
                جدول الشهر الهجري الحر جاهز بأيامه وألوانه الأسبوعية ويوم الجمعة (قراءة سورة الكهف). يمكنكِ تعديل أي عمود أو خلية يدوياً، أو تجهيز ترتيب المراجعة وتكراره على أيام الجدول.
              </p>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                  النص أسفل الجدول (اسم المجموعة):
                </label>
                <input
                  type="text"
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="مثال: مجموعة تعاهدوا القرءان - ٥ -"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-semibold"
                />
              </div>

              <div
                ref={revSeqBoxRef}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 space-y-3"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <strong className="text-sm font-extrabold text-emerald-900 dark:text-emerald-300">
                    🔁 ترتيب المراجعة المتكرر
                  </strong>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRevBulkOpen((b) => !b)}
                      className="min-h-[36px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span>قائمة دفعة واحدة</span>
                    </button>
                    {revSeqItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRevSeqItems([]);
                          showToast('🗑️ تم مسح عناصر ترتيب المراجعة');
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>مسح</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    ref={revAddInputRef}
                    type="text"
                    value={revSeqInput}
                    onChange={(e) => setRevSeqInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const val = toArabicDigits(revSeqInput.trim());
                        if (!val) return showToast('اكتبي عنصر المراجعة أولاً');
                        setRevSeqItems((prev) => [...prev, val]);
                        setRevSeqInput('');
                      }
                    }}
                    placeholder="اكتبي عنصر المراجعة (مثال: حزب ٥٩)"
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = toArabicDigits(revSeqInput.trim());
                      if (!val) return showToast('اكتبي عنصر المراجعة أولاً');
                      setRevSeqItems((prev) => [...prev, val]);
                      setRevSeqInput('');
                      revAddInputRef.current?.focus();
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة</span>
                  </button>
                </div>

                {revBulkOpen && (
                  <div className="p-3 rounded-xl bg-white dark:bg-[#131f1b] border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <label className="block text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
                      كل عنصر في سطر مستقل:
                    </label>
                    <textarea
                      dir="rtl"
                      rows={4}
                      value={revBulkText}
                      onChange={(e) => setRevBulkText(e.target.value)}
                      placeholder={'حزب ٥٩\nحزب ٦٠\nباقي الجزء'}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0f1916] text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const lines = revBulkText
                            .split(/\r?\n/)
                            .map((x) => toArabicDigits(x.trim()))
                            .filter(Boolean);
                          if (!lines.length) return showToast('اكتبي سطوراً لإضافتها إلى الترتيب');
                          setRevSeqItems((prev) => [...prev, ...lines]);
                          setRevBulkText('');
                          setRevBulkOpen(false);
                          showToast(`✅ تمت إضافة ${toArabicDigits(lines.length)} عنصر لترتيب المراجعة`);
                        }}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        إضافة السطور
                      </button>
                      <button
                        type="button"
                        onClick={() => setRevBulkOpen(false)}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
                      >
                        إغلاق
                      </button>
                    </div>
                  </div>
                )}

                {!revSeqItems.length ? (
                  <div className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-emerald-800 text-center text-xs text-slate-500">
                    لا توجد عناصر مضافة بعد — أضيفي عناصر المراجعة بالترتيب لتكرارها في الجدول.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {revSeqItems.map((val, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <span className="w-6 text-xs font-extrabold text-slate-500 text-center shrink-0">
                          {toArabicDigits(idx + 1)}.
                        </span>
                        <input
                          type="text"
                          value={toArabicDigits(val)}
                          onChange={(e) => {
                            const next = [...revSeqItems];
                            next[idx] = toArabicDigits(e.target.value);
                            setRevSeqItems(next);
                          }}
                          className="flex-1 min-w-0 min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-xs font-bold"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...revSeqItems];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            setRevSeqItems(next);
                          }}
                          aria-label="تحريك لأعلى"
                          className="min-h-[38px] min-w-[36px] rounded-lg border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === revSeqItems.length - 1}
                          onClick={() => {
                            const next = [...revSeqItems];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            setRevSeqItems(next);
                          }}
                          aria-label="تحريك لأسفل"
                          className="min-h-[38px] min-w-[36px] rounded-lg border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRevSeqItems((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="حذف"
                          className="min-h-[38px] min-w-[36px] rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-900/50 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-400 mb-1">
                      تكرار كل عنصر:
                    </label>
                    <select
                      value={revRepeatDays}
                      onChange={(e) => setRevRepeatDays(Number(e.target.value))}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-xs font-bold"
                    >
                      <option value={1}>١ يوم (عنصر جديد كل يوم)</option>
                      <option value={2}>٢ يومان لكل عنصر</option>
                      <option value={3}>٣ أيام لكل عنصر</option>
                      <option value={4}>٤ أيام لكل عنصر</option>
                      <option value={5}>٥ أيام لكل عنصر</option>
                      <option value={6}>٦ أيام لكل عنصر</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-400 mb-1">
                      مرات تكرار الترتيب:
                    </label>
                    <select
                      value={revCycles}
                      onChange={(e) => setRevCycles(Number(e.target.value))}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-xs font-bold"
                    >
                      <option value={0}>تكرار مستمر حتى نهاية الشهر</option>
                      <option value={1}>مرة واحدة فقط (١)</option>
                      <option value={2}>مرتين (٢)</option>
                      <option value={3}>٣ مرات</option>
                      <option value={4}>٤ مرات</option>
                      <option value={5}>٥ مرات</option>
                      <option value={6}>٦ مرات</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-400 mb-1">
                      بداية من يوم:
                    </label>
                    <select
                      value={revStartRow}
                      onChange={(e) => setRevStartRow(Number(e.target.value))}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#131f1b] text-xs font-bold"
                    >
                      {rows.map((r, idx) => (
                        <option key={idx} value={idx}>
                          {toArabicDigits(
                            `${r.dayName} ${r.hijriText}${
                              r.type === 'friday' ? ' (جمعة)' : r.type === 'exam' ? ' (اختبار)' : ''
                            }`
                          )}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={revSkipSpecial}
                      onChange={(e) => setRevSkipSpecial(e.target.checked)}
                      className="w-4 h-4 accent-emerald-700"
                    />
                    <span>تخطي أيام الجمعة (سورة الكهف) والاختبارات والتسميع المدمج</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyRevOnCreate}
                      onChange={(e) => setApplyRevOnCreate(e.target.checked)}
                      className="w-4 h-4 accent-emerald-700"
                    />
                    <span>تعبئة عمود المراجعة بهذا الترتيب عند إنشاء جدول حر جديد للشهر</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCreateFreeMonth}
                  className="min-h-[46px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs sm:text-sm cursor-pointer"
                >
                  ✍️ إنشاء جدول حر جديد للشهر
                </button>
                <button
                  type="button"
                  onClick={handleApplyRevSeqToSchedule}
                  className="min-h-[46px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs sm:text-sm cursor-pointer"
                >
                  🔁 تطبيق ترتيب المراجعة على الجدول الحالي
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Actions Bar & Interactive Schedule Table */}
        <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-3 sm:p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
          <div className="no-print grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <button
              type="button"
              onClick={handleSaveCurrent}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ وتثبيت</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!rows.length) return showToast('لا يوجد جدول لتحويله إلى صورة');
                await renderScheduleToPngAndDownload(currentSchedule, schedMonthKey);
                showToast('🖼️ تم تحميل صورة الجدول بنجاح!');
              }}
              className="min-h-[44px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>صورة الجدول</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setImportFile(null);
                setImportPreviewUrl('');
                setImportStatus(null);
                setImportMode('gemini');
                setImportOpen(true);
              }}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>من صورة / نص</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlanOpen(true);
                setTimeout(() => {
                  revSeqBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  revAddInputRef.current?.focus();
                }, 120);
              }}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Repeat className="w-4 h-4" />
              <span>ترتيب المراجعة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSwapState((s) => {
                  const nextActive = !s.active;
                  return nextActive
                    ? { ...s, active: true }
                    : { ...s, active: false, singleFirst: null, groupAStart: null, groupAEnd: null, groupACells: [], groupBStart: null, groupBCells: [] };
                });
              }}
              className={`min-h-[44px] px-3 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer border ${
                swapState.active
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>{swapState.active ? 'التبديل مُفعّل' : 'تبديل خلايا'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-slate-700 dark:text-slate-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / PDF</span>
            </button>
          </div>

          {/* Swap Mode Banner */}
          {swapState.active && (
            <div className="no-print p-3 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'single', label: '🔹 خلية ↔ خلية' },
                      { id: 'group', label: '📦 مجموعة ↔ مجموعة' },
                      { id: 'cols', label: '📊 عمود ↔ عمود' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setSwapState((s) => ({
                          ...s,
                          mode: m.id,
                          singleFirst: null,
                          groupAStart: null,
                          groupAEnd: null,
                          groupACells: [],
                          groupBStart: null,
                          groupBCells: [],
                        }))
                      }
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold border cursor-pointer ${
                        swapState.mode === m.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white dark:bg-[#131f1b] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {swapState.undoStack.length > 0 && (
                    <button
                      type="button"
                      onClick={undoLastSwap}
                      className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#131f1b] border border-emerald-300 dark:border-emerald-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>تراجع</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSwapState((s) => ({ ...s, active: false }))}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
                  >
                    ✕ إنهاء
                  </button>
                </div>
              </div>

              {swapState.mode === 'single' && (
                <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center justify-between flex-wrap gap-2">
                  {!swapState.singleFirst ? (
                    <span>👆 اضغطي على الخلية الأولى في الجدول، ثم اضغطي على الخلية الثانية لتبديلهما فوراً.</span>
                  ) : (
                    <>
                      <span>
                        ✅ الخلية الأولى:{' '}
                        <strong>
                          {toArabicDigits(
                            `${rows[swapState.singleFirst.rowIdx]?.dayName || ''} ${
                              rows[swapState.singleFirst.rowIdx]?.hijriText || ''
                            } (${getColMeta(swapState.singleFirst.colKey).label})`
                          )}
                        </strong>{' '}
                        — اضغطي الآن على الخلية الثانية.
                      </span>
                      <button
                        type="button"
                        onClick={() => resetSwapSelection(false)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#131f1b] border border-emerald-300 text-xs font-bold cursor-pointer"
                      >
                        إلغاء الاختيار
                      </button>
                    </>
                  )}
                </div>
              )}

              {swapState.mode === 'group' && (
                <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center justify-between flex-wrap gap-2">
                  {!swapState.groupAStart ? (
                    <span>👆 الخطوة ١: اضغطي على أول خلية في المجموعة الأولى (يمكن تحديد نطاق من عدة أيام أو أعمدة).</span>
                  ) : !swapState.groupAEnd ? (
                    <>
                      <span>👆 الخطوة ٢: اضغطي الآن على آخر خلية في المجموعة الأولى.</span>
                      <button
                        type="button"
                        onClick={() => resetSwapSelection(false)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#131f1b] border border-emerald-300 text-xs font-bold cursor-pointer"
                      >
                        إعادة التحديد
                      </button>
                    </>
                  ) : !swapState.groupBStart ? (
                    <>
                      <span>
                        ✅ المجموعة الأولى ({toArabicDigits(swapState.groupACells.length)} خلايا) محددة بالأخضر — الخطوة ٣:
                        اضغطي على بداية المجموعة الثانية.
                      </span>
                      <button
                        type="button"
                        onClick={() => resetSwapSelection(false)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#131f1b] border border-emerald-300 text-xs font-bold cursor-pointer"
                      >
                        إعادة التحديد
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-amber-800 dark:text-amber-200">
                        🔁 جاهز: تبديل {toArabicDigits(swapState.groupACells.length)} خلايا (الأخضر) ↔ (البرتقالي).
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={executeGroupSwap}
                          className="min-h-[38px] px-3 rounded-lg bg-amber-600 text-white text-xs font-extrabold cursor-pointer"
                        >
                          ⇄ تنفيذ التبديل الآن
                        </button>
                        <button
                          type="button"
                          onClick={() => resetSwapSelection(false)}
                          className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#131f1b] border border-emerald-300 text-xs font-bold cursor-pointer"
                        >
                          إعادة التحديد
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {swapState.mode === 'cols' && (
                <div className="flex items-center flex-wrap gap-2">
                  <span className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">تبديل عمود:</span>
                  <select
                    value={swapColA}
                    onChange={(e) => setSwapColA(e.target.value as SchedColKey)}
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold"
                  >
                    <option value="listenText">{toArabicDigits(currentSchedule.colListenLabel || 'الإستماع')}</option>
                    <option value="hifzText">{toArabicDigits(currentSchedule.colHifzLabel || 'الحفظ')}</option>
                    {currentSchedule.extraEnabled && (
                      <option value="extraText">{toArabicDigits(currentSchedule.extraLabel || 'مراجعة إضافية')}</option>
                    )}
                    <option value="reviewText">{toArabicDigits(currentSchedule.colReviewLabel || 'المراجعة')}</option>
                    <option value="freeText">{toArabicDigits(currentSchedule.colFreeLabel || 'قراءة ما تيسر')}</option>
                  </select>
                  <strong className="text-emerald-800 dark:text-emerald-300">⇄</strong>
                  <select
                    value={swapColB}
                    onChange={(e) => setSwapColB(e.target.value as SchedColKey)}
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold"
                  >
                    <option value="listenText">{toArabicDigits(currentSchedule.colListenLabel || 'الإستماع')}</option>
                    <option value="hifzText">{toArabicDigits(currentSchedule.colHifzLabel || 'الحفظ')}</option>
                    {currentSchedule.extraEnabled && (
                      <option value="extraText">{toArabicDigits(currentSchedule.extraLabel || 'مراجعة إضافية')}</option>
                    )}
                    <option value="reviewText">{toArabicDigits(currentSchedule.colReviewLabel || 'المراجعة')}</option>
                    <option value="freeText">{toArabicDigits(currentSchedule.colFreeLabel || 'قراءة ما تيسر')}</option>
                  </select>
                  <button
                    type="button"
                    onClick={executeColSwap}
                    className="min-h-[40px] px-3.5 rounded-xl bg-amber-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    ⇄ تبديل العمودين
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="no-print text-xs font-bold text-emerald-800 dark:text-emerald-300">
            💡 اضغطي على رأس أي عمود (الأصفر) لتعديل العمود بالكامل، أو اضغطي على أي خلية لتعديلها وتكرارها:
          </p>

          <div className="sched-excel-wrap">
            <table className={`sched-excel-table ${swapState.active ? 'sched-swap-mode' : ''}`}>
              <thead>
                <tr>
                  <th colSpan={totalCols} className="sched-excel-title-cell">
                    {toArabicDigits(currentSchedule.title || formatHijriMonthTitle(schedMonthKey))}
                  </th>
                </tr>
                <tr>
                  <th
                    className="sched-excel-head-cell sched-col-clickable"
                    style={{ width: 76 }}
                    onClick={() => openColEditor('dayName')}
                  >
                    اليوم <span className="opacity-60 text-[10px]">✏️</span>
                  </th>
                  <th
                    className="sched-excel-head-cell sched-col-clickable"
                    style={{ width: 115 }}
                    onClick={() => openColEditor('hijriText')}
                  >
                    التاريخ <span className="opacity-60 text-[10px]">✏️</span>
                  </th>
                  <th className="sched-excel-head-cell sched-col-clickable" onClick={() => openColEditor('listenText')}>
                    {toArabicDigits(currentSchedule.colListenLabel || 'الإستماع')}{' '}
                    <span className="opacity-60 text-[10px]">✏️</span>
                  </th>
                  <th className="sched-excel-head-cell sched-col-clickable" onClick={() => openColEditor('hifzText')}>
                    {toArabicDigits(currentSchedule.colHifzLabel || 'الحفظ')}{' '}
                    <span className="opacity-60 text-[10px]">✏️</span>
                  </th>
                  {hasExtra && (
                    <th className="sched-excel-head-cell sched-col-clickable" onClick={() => openColEditor('extraText')}>
                      {toArabicDigits(currentSchedule.extraLabel || 'مراجعة')}{' '}
                      <span className="opacity-60 text-[10px]">✏️</span>
                    </th>
                  )}
                  <th className="sched-excel-head-cell sched-col-clickable" onClick={() => openColEditor('reviewText')}>
                    {toArabicDigits(currentSchedule.colReviewLabel || 'المراجعة')}{' '}
                    <span className="opacity-60 text-[10px]">✏️</span>
                  </th>
                  <th
                    className="sched-excel-head-cell sched-col-clickable"
                    style={{ width: 110 }}
                    onClick={() => openColEditor('freeText')}
                  >
                    {toArabicDigits(currentSchedule.colFreeLabel || 'قراءة ما تيسر')}{' '}
                    <span className="opacity-60 text-[10px]">✏️</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => {
                  const wc = SCHED_WEEK_COLORS[(r.weekColorIdx || 0) % SCHED_WEEK_COLORS.length];
                  if (r.type === 'friday') {
                    return (
                      <tr key={idx}>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'dayName')}`}
                          style={{ background: wc.accent }}
                          onClick={() => onCellClick(idx, 'dayName')}
                        >
                          {toArabicDigits(r.dayName)}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'hijriText')}`}
                          style={{ background: wc.accent }}
                          onClick={() => onCellClick(idx, 'hijriText')}
                        >
                          {toArabicDigits(r.hijriText)}
                        </td>
                        <td
                          colSpan={midSpan}
                          className={`sched-cell-clickable font-extrabold${getSwapCellClass(idx, 'mergedText')}`}
                          style={{ background: wc.accent }}
                          onClick={() => onCellClick(idx, 'mergedText')}
                        >
                          {toArabicDigits(r.mergedText || 'قراءة سورة الكهف')}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'freeText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'freeText')}
                        >
                          {toArabicDigits(r.freeText || '')}
                        </td>
                      </tr>
                    );
                  }
                  if (r.type === 'exam') {
                    return (
                      <tr key={idx}>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'dayName')}`}
                          style={{ background: wc.accent }}
                          onClick={() => onCellClick(idx, 'dayName')}
                        >
                          {toArabicDigits(r.dayName)}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'hijriText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'hijriText')}
                        >
                          {toArabicDigits(r.hijriText)}
                        </td>
                        <td
                          colSpan={midSpan}
                          className={`sched-excel-exam-cell sched-cell-clickable${getSwapCellClass(idx, 'mergedText')}`}
                          onClick={() => onCellClick(idx, 'mergedText')}
                        >
                          {toArabicDigits(r.mergedText || 'إختبار')}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'freeText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'freeText')}
                        >
                          {toArabicDigits(r.freeText || '')}
                        </td>
                      </tr>
                    );
                  }
                  if (r.type === 'merged_review') {
                    return (
                      <tr key={idx}>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'dayName')}`}
                          style={{ background: wc.accent }}
                          onClick={() => onCellClick(idx, 'dayName')}
                        >
                          {toArabicDigits(r.dayName)}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'hijriText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'hijriText')}
                        >
                          {toArabicDigits(r.hijriText)}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'listenText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'listenText')}
                        >
                          {toArabicDigits(r.listenText || '─────')}
                        </td>
                        <td
                          colSpan={midSpan - 1}
                          className={`sched-cell-clickable font-extrabold${getSwapCellClass(idx, 'mergedText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'mergedText')}
                        >
                          {toArabicDigits(r.mergedText || '')}
                        </td>
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'freeText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'freeText')}
                        >
                          {toArabicDigits(r.freeText || '')}
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr key={idx}>
                      <td
                        className={`sched-cell-clickable${getSwapCellClass(idx, 'dayName')}`}
                        style={{ background: wc.accent }}
                        onClick={() => onCellClick(idx, 'dayName')}
                      >
                        {toArabicDigits(r.dayName)}
                      </td>
                      <td
                        className={`sched-cell-clickable${getSwapCellClass(idx, 'hijriText')}`}
                        style={{ background: wc.tint }}
                        onClick={() => onCellClick(idx, 'hijriText')}
                      >
                        {toArabicDigits(r.hijriText)}
                      </td>
                      <td
                        className={`sched-cell-clickable${getSwapCellClass(idx, 'listenText')}`}
                        style={{ background: wc.tint }}
                        onClick={() => onCellClick(idx, 'listenText')}
                      >
                        {toArabicDigits(r.listenText || '')}
                      </td>
                      <td
                        className={`sched-cell-clickable${getSwapCellClass(idx, 'hifzText')}`}
                        style={{ background: wc.tint }}
                        onClick={() => onCellClick(idx, 'hifzText')}
                      >
                        {toArabicDigits(r.hifzText || '')}
                      </td>
                      {hasExtra && (
                        <td
                          className={`sched-cell-clickable${getSwapCellClass(idx, 'extraText')}`}
                          style={{ background: wc.tint }}
                          onClick={() => onCellClick(idx, 'extraText')}
                        >
                          {toArabicDigits(r.extraText || '')}
                        </td>
                      )}
                      <td
                        className={`sched-cell-clickable${getSwapCellClass(idx, 'reviewText')}`}
                        style={{ background: wc.tint }}
                        onClick={() => onCellClick(idx, 'reviewText')}
                      >
                        {toArabicDigits(r.reviewText || '')}
                      </td>
                      <td
                        className={`sched-cell-clickable${getSwapCellClass(idx, 'freeText')}`}
                        style={{ background: wc.tint }}
                        onClick={() => onCellClick(idx, 'freeText')}
                      >
                        {toArabicDigits(r.freeText || '')}
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <td colSpan={totalCols} className="sched-excel-footer-cell">
                    {toArabicDigits(currentSchedule.footerText || 'مجموعة تعاهدوا القرءان')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Full Column Editor Bottom Sheet */}
      <BottomSheet
        open={Boolean(colEditorKey)}
        onClose={() => setColEditorKey(null)}
        title={colEditorKey ? toArabicDigits(`📋 تعديل عمود: ${getColMeta(colEditorKey).label}`) : ''}
        maxWidthClass="sm:max-w-xl"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveColEditor}
              className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm cursor-pointer"
            >
              💾 حفظ تعديلات العمود
            </button>
            <button
              type="button"
              onClick={() => setColEditorKey(null)}
              className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        }
      >
        {colEditorKey && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                عنوان العمود:
              </label>
              <input
                type="text"
                value={colTitleDraft}
                disabled={getColMeta(colEditorKey).fixedTitle}
                onChange={(e) => setColTitleDraft(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold disabled:opacity-60"
              />
            </div>

            {colEditorKey === 'reviewText' && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  {revSeqItems.filter((x) => x.trim()).length > 0
                    ? toArabicDigits(`🔁 لديكِ ترتيب مراجعة من ${revSeqItems.filter((x) => x.trim()).length} عنصر`)
                    : '🔁 لم تتم إضافة عناصر ترتيب المراجعة بعد'}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={applyRevSeqInColModal}
                    className="min-h-[36px] px-2.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer"
                  >
                    تعبئة بالترتيب المتكرر
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setColEditorKey(null);
                      setPlanOpen(true);
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#131f1b] border border-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    تعديل الترتيب
                  </button>
                </div>
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300">التكرار السريع:</span>
              <select
                value={colQuickRepeat}
                onChange={(e) => setColQuickRepeat(Number(e.target.value))}
                className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold"
              >
                <option value={2}>يومان (٢)</option>
                <option value={3}>٣ أيام</option>
                <option value={6}>لآخر الأسبوع</option>
              </select>
              <button
                type="button"
                onClick={autoNumberCol}
                className="min-h-[36px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                🔢 ترقيم ١، ٢، ٣
              </button>
              <button
                type="button"
                onClick={clearColInputs}
                className="min-h-[36px] px-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 text-xs font-bold cursor-pointer"
              >
                🗑️ تفريغ
              </button>
            </div>

            <div className="space-y-2 max-h-[48vh] overflow-y-auto pl-1">
              {currentSchedule.rows.map((r, idx) => {
                const locked = isColRowLocked(r, colEditorKey);
                const dayColor =
                  r.type === 'friday'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : r.type === 'exam'
                      ? 'text-red-600 dark:text-red-300'
                      : 'text-slate-700 dark:text-slate-200';
                return (
                  <div key={idx} className="grid grid-cols-[105px_1fr_auto] items-center gap-1.5">
                    <div className={`text-xs font-extrabold truncate ${dayColor}`}>
                      {toArabicDigits(`${r.dayName} ${r.hijriText}`)}
                    </div>
                    <input
                      type="text"
                      disabled={locked}
                      value={colRowsDraft[idx] ?? ''}
                      onChange={(e) => {
                        const next = [...colRowsDraft];
                        next[idx] = e.target.value;
                        setColRowsDraft(next);
                      }}
                      className="min-w-0 min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs font-bold disabled:opacity-60"
                    />
                    {locked ? (
                      <span className="text-[11px] font-bold text-slate-400 px-2">
                        {r.type === 'friday' ? '💚 جمعة' : r.type === 'exam' ? '🔴 اختبار' : '🔁 مدمج'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => repeatColCell(idx)}
                        className="min-h-[38px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
                      >
                        🔁 تكرار
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Single Cell Editor Bottom Sheet */}
      <BottomSheet
        open={Boolean(cellEditorState)}
        onClose={() => setCellEditorState(null)}
        title={
          cellEditorState && currentSchedule.rows[cellEditorState.rowIdx]
            ? toArabicDigits(
                `✏️ ${currentSchedule.rows[cellEditorState.rowIdx].dayName} (${
                  currentSchedule.rows[cellEditorState.rowIdx].hijriText
                })`
              )
            : ''
        }
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveCellEditor}
              className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm cursor-pointer"
            >
              💾 حفظ
            </button>
            <button
              type="button"
              onClick={() => setCellEditorState(null)}
              className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        }
      >
        {cellEditorState && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                {toArabicDigits(`تعديل خانة «${getColMeta(cellEditorState.colKey).label}»:`)}
              </label>
              <input
                type="text"
                autoFocus
                value={cellValueDraft}
                onChange={(e) => setCellValueDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveCellEditor();
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold"
              />
            </div>

            {['listenText', 'hifzText', 'extraText', 'reviewText', 'freeText'].includes(cellEditorState.colKey) && (
              <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
                <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
                  🔁 تكرار نفس الخلية للأيام التالية:
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([1, 2, 3, 'custom'] as const).map((choice) => (
                    <button
                      key={String(choice)}
                      type="button"
                      onClick={() => setCellRepeatChoice(choice)}
                      className={`min-h-[38px] rounded-xl text-xs font-extrabold border cursor-pointer ${
                        cellRepeatChoice === choice
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white dark:bg-[#131f1b] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-800'
                      }`}
                    >
                      {choice === 1 ? 'اليوم فقط' : choice === 2 ? 'يومين' : choice === 3 ? '٣ أيام' : 'محدد'}
                    </button>
                  ))}
                </div>
                {cellRepeatChoice === 'custom' && (
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                      إجمالي عدد الأيام (شاملاً هذا اليوم):
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={cellRepeatCustom}
                      onChange={(e) => setCellRepeatCustom(Number(e.target.value) || 1)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-sm font-bold"
                    />
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cellRepeatSkip}
                    onChange={(e) => setCellRepeatSkip(e.target.checked)}
                    className="w-4 h-4 accent-emerald-700"
                  />
                  <span>تخطي أيام الجمعة (سورة الكهف) والاختبارات</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCellRowSpecial('exam')}
                className="min-h-[38px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 text-xs font-bold cursor-pointer"
              >
                🔴 تحويل اليوم لاختبار
              </button>
              <button
                type="button"
                onClick={() => setCellRowSpecial('friday')}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                💚 سورة الكهف
              </button>
              <button
                type="button"
                onClick={() => setCellRowSpecial('merged_review')}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                🔁 تسميع مدمج
              </button>
              <button
                type="button"
                onClick={() => setCellRowSpecial('normal')}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                📖 يوم عادي
              </button>
              <button
                type="button"
                onClick={() => {
                  const st = cellEditorState;
                  setCellEditorState(null);
                  setSwapState((s) => ({
                    ...s,
                    active: true,
                    mode: 'single',
                    singleFirst: st,
                    groupAStart: null,
                    groupAEnd: null,
                    groupACells: [],
                    groupBStart: null,
                    groupBCells: [],
                  }));
                  showToast('⇄ اضغطي الآن على الخلية الثانية في الجدول للتبديل معها');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                ⇄ تبديل مع خلية أخرى
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetCol = cellEditorState.colKey === 'mergedText' ? 'hifzText' : cellEditorState.colKey;
                  setCellEditorState(null);
                  openColEditor(targetCol);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
              >
                📋 تعديل العمود بالكامل
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Import Schedule from Image or Text Bottom Sheet */}
      <BottomSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="📸 تنفيذ جدول من صورة أو نص"
        maxWidthClass="sm:max-w-lg"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              disabled={
                importMode === 'paste_text' ? !importText.trim() : !importFile || importInFlight
              }
              onClick={runImport}
              className="flex-1 min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-extrabold text-sm cursor-pointer"
            >
              {importMode === 'paste_text' ? '✨ تنفيذ الجدول من النص الآن' : '✨ قراءة وتنفيذ الجدول الآن'}
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setImportMode('gemini');
                setImportStatus(null);
              }}
              className={`min-h-[44px] rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                importMode === 'gemini'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-[#0f1916] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-800'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>تنفيذ من صورة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setImportMode('paste_text');
                setImportStatus(null);
              }}
              className={`min-h-[44px] rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                importMode === 'paste_text'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-[#0f1916] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-800'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>لصق نص / إكسل</span>
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {importMode === 'gemini'
              ? 'اختاري صورة جدول شهري (إكسل أو مكتوب بخط اليد)، وسيتم قراءته وتنفيذه مباشرة في الجدول لتعديله وحفظه وتحميله.'
              : 'الصقي بيانات الجدول مباشرة من الإكسل أو الواتساب (كل سطر يوم — الأعمدة مفصولة بـ Tab أو |) لتنفيذه فوراً.'}
          </p>

          {importMode === 'gemini' ? (
            <div className="space-y-2.5">
              <label className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer">
                <Camera className="w-4 h-4" />
                <span>اختيار صورة الجدول</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setImportFile(f);
                    setImportStatus(null);
                    const reader = new FileReader();
                    reader.onload = () => setImportPreviewUrl(String(reader.result || ''));
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
              {importPreviewUrl && (
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 text-center">
                  <img
                    src={importPreviewUrl}
                    alt="معاينة صورة الجدول"
                    className="max-w-full max-h-60 mx-auto rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
          ) : (
            <textarea
              dir="rtl"
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={
                'جدول شهر جمادى الأولى ١٤٤٨ هـ\nالسبت | ١ جمادي الاول | الوجه الأول | ١ : ١٢ الحاقة | الحزب ٦٠ | وجهين\nالأحد | ٢ | الوجه الثاني | ١ : ٢٤ الحاقة | الحزب ٥٩ | وجهين\nالجمعة | ٧ | قراءة سورة الكهف'
              }
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs leading-relaxed"
            />
          )}

          <label className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-300 cursor-pointer">
            <input
              type="checkbox"
              checked={importApplyMonth}
              onChange={(e) => setImportApplyMonth(e.target.checked)}
              className="w-4 h-4 accent-emerald-700"
            />
            <span>تحديد الشهر الهجري تلقائياً حسب المكتوب داخل الجدول</span>
          </label>

          {importStatus && (
            <div
              className={`p-3 rounded-xl text-xs font-extrabold text-center ${
                importStatus.err
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
              }`}
            >
              {importStatus.msg}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Change Schedules Password Sheet */}
      <BottomSheet
        open={pwSheetOpen}
        onClose={() => setPwSheetOpen(false)}
        title="🔐 تغيير كلمة مرور الجداول"
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const val = normalizePassword(newSchedPw);
                if (!val) return showToast('اكتبي كلمة مرور صالحة للجداول');
                onSaveSchedulesPassword(val);
                setPwSheetOpen(false);
              }}
              className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm cursor-pointer"
            >
              💾 حفظ كلمة المرور
            </button>
            <button
              type="button"
              onClick={() => setPwSheetOpen(false)}
              className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
            كلمة المرور الجديدة للجداول الشهرية:
          </label>
          <input
            type="text"
            autoFocus
            value={newSchedPw}
            onChange={(e) => setNewSchedPw(e.target.value)}
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-base font-bold"
          />
        </div>
      </BottomSheet>
    </div>
  );
};
