import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Info,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCcw,
  Send,
  SkipForward,
  X,
} from 'lucide-react';
import type { AppDB, Group, Member } from '../types';
import { copyToClipboard, getArabicWeekday, toEnglishDigits } from '../utils/arabic';
import {
  buildPersonalizedFollowUpMessage,
  buildWhatsAppUrl,
  computeThreeDayAbsenceFollowUps,
  getFollowUpVariantCount,
  getWeekRangeForDate,
  type ThreeDayAbsenceFollowUp,
} from '../utils/followUp';
import { BottomSheet } from './BottomSheet';

const SENT_LOG_STORAGE_KEY = 'taahadu_whatsapp_sent_log_v1';
const SEND_COUNTS_STORAGE_KEY = 'taahadu_whatsapp_send_counts_v1';

interface FollowUpWhatsAppSheetProps {
  open: boolean;
  onClose: () => void;
  db: AppDB;
  group: Group;
  members: Member[];
  currentDate: string;
  onSaveMemberPhone: (memberId: string, phone: string) => void;
  onSaveMemberFollowUpReset: (memberId: string, resetDate: string) => void;
  showToast: (msg: string) => void;
}

export const FollowUpWhatsAppSheet: React.FC<FollowUpWhatsAppSheetProps> = ({
  open,
  onClose,
  db,
  group,
  members,
  currentDate,
  onSaveMemberPhone,
  onSaveMemberFollowUpReset,
  showToast,
}) => {
  const [weekStart, setWeekStart] = useState('');
  const [weekEnd, setWeekEnd] = useState('');
  const [showOnlyPending, setShowOnlyPending] = useState(false);
  const [customMessages, setCustomMessages] = useState<Record<string, string>>({});
  const [variantOffsets, setVariantOffsets] = useState<Record<string, number>>({});
  const [initialSendCounts, setInitialSendCounts] = useState<Record<string, number>>({});
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [sentMap, setSentMap] = useState<Record<string, string>>({});
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      prevOpenRef.current = false;
      return;
    }
    const justOpened = !prevOpenRef.current;
    prevOpenRef.current = true;
    if (!justOpened) return;

    const { startDate, endDate } = getWeekRangeForDate(currentDate);
    setWeekStart(startDate);
    setWeekEnd(endDate);
    setCustomMessages({});
    setVariantOffsets({});
    setEditingPhoneId(null);
    setPhoneDraft('');
    setQueueIds([]);
    setQueueIndex(0);

    try {
      const rawCounts = localStorage.getItem(SEND_COUNTS_STORAGE_KEY);
      setInitialSendCounts(rawCounts ? (JSON.parse(rawCounts) as Record<string, number>) : {});
    } catch {
      setInitialSendCounts({});
    }
  }, [open, currentDate, members]);

  // Load persisted sent-log for the selected week
  const weekLogKey = `${group.id}_${weekStart}_${weekEnd}`;
  useEffect(() => {
    if (!open || !weekStart || !weekEnd) return;
    try {
      const raw = localStorage.getItem(SENT_LOG_STORAGE_KEY);
      const all = raw ? (JSON.parse(raw) as Record<string, Record<string, string>>) : {};
      setSentMap(all[weekLogKey] || {});
    } catch {
      setSentMap({});
    }
  }, [open, weekLogKey, weekStart, weekEnd]);

  const getLatestDisplayDate = (it: ThreeDayAbsenceFollowUp) =>
    it.displayDays[it.displayDays.length - 1]?.date || currentDate;

  const setMemberSent = (memberId: string, val: boolean, latestDisplayDate: string) => {
    setSentMap((prev) => {
      const wasSent = prev[memberId] === latestDisplayDate;
      const next = { ...prev };
      if (val) {
        next[memberId] = latestDisplayDate;
      } else {
        delete next[memberId];
      }
      try {
        const raw = localStorage.getItem(SENT_LOG_STORAGE_KEY);
        const all = raw ? (JSON.parse(raw) as Record<string, Record<string, string>>) : {};
        all[weekLogKey] = next;
        localStorage.setItem(SENT_LOG_STORAGE_KEY, JSON.stringify(all));

        if (val && !wasSent) {
          const rawCounts = localStorage.getItem(SEND_COUNTS_STORAGE_KEY);
          const counts = rawCounts ? (JSON.parse(rawCounts) as Record<string, number>) : {};
          counts[memberId] = (counts[memberId] || 0) + 1;
          localStorage.setItem(SEND_COUNTS_STORAGE_KEY, JSON.stringify(counts));
        }
      } catch {
        // ignore
      }
      return next;
    });

    if (val) {
      onSaveMemberFollowUpReset(memberId, latestDisplayDate);
    } else {
      onSaveMemberFollowUpReset(memberId, '');
    }
  };

  const items: ThreeDayAbsenceFollowUp[] = useMemo(() => {
    if (!open || !weekStart || !weekEnd || weekStart > weekEnd) return [];
    return computeThreeDayAbsenceFollowUps(
      db,
      group,
      members,
      currentDate,
      weekStart,
      weekEnd,
      initialSendCounts
    );
  }, [open, db, group, members, currentDate, weekStart, weekEnd, initialSendCounts]);

  const isItemSent = (it: ThreeDayAbsenceFollowUp) =>
    it.alreadyContacted || sentMap[it.member.id] === getLatestDisplayDate(it);

  const visibleItems = useMemo(
    () =>
      showOnlyPending
        ? items.filter((it) => !it.alreadyContacted && sentMap[it.member.id] !== getLatestDisplayDate(it))
        : items,
    [items, showOnlyPending, sentMap, currentDate]
  );

  const consecutiveCount = items.filter((x) => x.mode === 'consecutive').length;
  const scatteredCount = items.filter((x) => x.mode === 'scattered').length;
  const excusedCount = items.filter((x) => x.mode === 'excused_check').length;
  const sentCount = items.filter((x) => isItemSent(x)).length;

  const getItemVariantInfo = (it: ThreeDayAbsenceFollowUp) => {
    const activeVariant = it.defaultVariant + (variantOffsets[it.member.id] || 0);
    const totalVariants = getFollowUpVariantCount(it.mode);
    const displayVariantNum =
      (((activeVariant % totalVariants) + totalVariants) % totalVariants) + 1;
    const autoMsg = buildPersonalizedFollowUpMessage(
      it.member,
      it.mode,
      it.displayDays,
      activeVariant
    );
    const currentMsg = customMessages[it.member.id] ?? autoMsg;
    const isEdited =
      customMessages[it.member.id] !== undefined && customMessages[it.member.id] !== autoMsg;
    return { activeVariant, totalVariants, displayVariantNum, autoMsg, currentMsg, isEdited };
  };

  const pendingItems = items.filter((it) => !isItemSent(it));
  const readyPendingItems = pendingItems.filter((it) =>
    Boolean(buildWhatsAppUrl(it.member.phone, getItemVariantInfo(it).currentMsg))
  );
  const missingPhonePendingCount = pendingItems.length - readyPendingItems.length;

  const activeQueueMemberId = queueIds[queueIndex] || null;
  const activeQueueItem = activeQueueMemberId
    ? items.find((it) => it.member.id === activeQueueMemberId) || null
    : null;

  const startSendAllQueue = () => {
    if (!readyPendingItems.length) {
      if (missingPhonePendingCount > 0) {
        showToast('أضيفي أرقام الواتساب للعضوات أولاً لتفعيل الإرسال');
      } else {
        showToast('تم إرسال الرسائل لجميع العضوات بالفعل ✅');
      }
      return;
    }
    setQueueIds(readyPendingItems.map((x) => x.member.id));
    setQueueIndex(0);
  };

  const handleCopyAllMessages = async () => {
    const targetList = pendingItems.length > 0 ? pendingItems : items;
    if (!targetList.length) return;
    const text = targetList
      .map((it, idx) => {
        const { currentMsg } = getItemVariantInfo(it);
        const phonePart = it.member.phone ? ` (${toEnglishDigits(it.member.phone)})` : '';
        return `${toEnglishDigits(idx + 1)}) ${it.member.name}${phonePart}\n${currentMsg}`;
      })
      .join('\n\n──────────\n\n');
    const ok = await copyToClipboard(text);
    showToast(
      ok
        ? `✅ تم نسخ ${toEnglishDigits(targetList.length)} رسالة دفعة واحدة`
        : 'تعذر النسخ التلقائي'
    );
  };

  const formatShortDayChip = (dateStr: string, listening: boolean, recitation: boolean) => {
    const wd = getArabicWeekday(dateStr);
    const p = dateStr.split('-');
    const dm = p.length === 3 ? `${Number(p[2])}/${Number(p[1])}` : dateStr;
    const tag =
      listening && recitation
        ? 'استماع + تسميع'
        : listening
          ? 'استماع'
          : 'تسميع';
    return `${wd} ${toEnglishDigits(dm)} · ${tag}`;
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="رسائل المتابعة التلقائية (الغياب والأعذار)"
      subtitle="رصد يومين+ غياب متتاليين أو ٣+ أيام متفرقة أو ٤+ أيام بعذر"
      maxWidthClass="sm:max-w-2xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[48px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-800 dark:text-slate-100 font-bold text-sm cursor-pointer"
        >
          إغلاق
        </button>
      }
    >
      <div className="space-y-3.5">
        {/* Rule & Delivery Clarification Banner */}
        <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-950 dark:text-emerald-200 space-y-1 leading-relaxed">
          <div className="font-extrabold flex items-center gap-1.5">
            <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>آلية الاحتساب والإرسال التلقائي:</span>
          </div>
          <p>
            • يُحسب الغياب أو العذر في <strong>الاستماع أو التسميع</strong> (وفي نفس اليوم يُحسب يوماً واحداً فقط)، وتُخصَّص الرسالة تلقائياً لـ <strong>تمام الاستماع</strong> أو <strong>تمام التسميع</strong> حسب سبب الغياب.
          </p>
          <p>
            • تظهر العضوة من أول <strong>يومين متتاليين</strong> أو <strong>٣ أيام متفرقة</strong> غياب (أو ٤+ أيام بعذر)، ولا تُزال من القائمة إلا بعد تسجيل <strong>التمام (حاضر)</strong>.
          </p>
          <p>
            • عند التحديد بـ <strong>«تم الإرسال»</strong> تظل العضوة ظاهرة بانتظار التمام، ويبدأ عدّ رسائل المتابعة الجديدة للأيام التالية من جديد.
          </p>
        </div>

        {/* Week Date Range */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
              بداية الأسبوع:
            </label>
            <input
              type="date"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-semibold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
              نهاية الأسبوع:
            </label>
            <input
              type="date"
              value={weekEnd}
              onChange={(e) => setWeekEnd(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-semibold tabular-nums"
            />
          </div>
        </div>

        {/* Summary Counters & Filter */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">
            المستحقات: <strong>{toEnglishDigits(items.length)}</strong> · متتالية:{' '}
            <strong className="text-red-600 dark:text-red-400">{toEnglishDigits(consecutiveCount)}</strong> · متفرقة:{' '}
            <strong className="text-amber-600 dark:text-amber-400">{toEnglishDigits(scatteredCount)}</strong>
            {excusedCount > 0 && (
              <>
                {' '}
                · بعذر (٤+ أيام):{' '}
                <strong className="text-sky-700 dark:text-sky-300">{toEnglishDigits(excusedCount)}</strong>
              </>
            )}{' '}
            · تم التواصل:{' '}
            <strong className="text-emerald-700 dark:text-emerald-400">{toEnglishDigits(sentCount)}</strong>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOnlyPending((v) => !v)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                showOnlyPending
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-[#131f1b] border-slate-200 dark:border-emerald-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {showOnlyPending ? 'عرض الكل' : 'المتبقي فقط'}
            </button>
          )}
        </div>

        {/* Bulk / Sequential Send-All Toolbar */}
        {items.length > 0 && (
          <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
            {activeQueueItem ? (
              (() => {
                const qMember = activeQueueItem.member;
                const qLatestDate = getLatestDisplayDate(activeQueueItem);
                const qInfo = getItemVariantInfo(activeQueueItem);
                const qWaUrl = buildWhatsAppUrl(qMember.phone, qInfo.currentMsg);
                const remainingCount = queueIds.length - queueIndex - 1;
                const advanceQueue = (markSent: boolean) => {
                  const isLast = queueIndex >= queueIds.length - 1;
                  if (markSent) setMemberSent(qMember.id, true, qLatestDate);
                  if (isLast) {
                    setQueueIds([]);
                    setQueueIndex(0);
                    showToast(
                      markSent
                        ? '✅ تم إرسال الرسائل لجميع العضوات الجاهزات!'
                        : 'تم إنهاء قائمة الإرسال المتتابع'
                    );
                  } else {
                    setQueueIndex((idx) => idx + 1);
                  }
                };

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[11px] font-extrabold tabular-nums">
                          {toEnglishDigits(queueIndex + 1)} من {toEnglishDigits(queueIds.length)}
                        </span>
                        <span className="font-extrabold text-sm text-emerald-950 dark:text-emerald-100">
                          {qMember.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setQueueIds([]);
                          setQueueIndex(0);
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>إغلاق</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span dir="ltr" className="tabular-nums">
                        {toEnglishDigits(qMember.phone || '')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setVariantOffsets((prev) => ({
                            ...prev,
                            [qMember.id]: (prev[qMember.id] || 0) + 1,
                          }));
                          setCustomMessages((prev) => {
                            if (prev[qMember.id] === undefined) return prev;
                            const next = { ...prev };
                            delete next[qMember.id];
                            return next;
                          });
                        }}
                        className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>صيغة أخرى</span>
                      </button>
                    </div>

                    <textarea
                      dir="rtl"
                      rows={3}
                      value={qInfo.currentMsg}
                      onChange={(e) =>
                        setCustomMessages((prev) => ({ ...prev, [qMember.id]: e.target.value }))
                      }
                      className="w-full p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-xs sm:text-sm leading-relaxed"
                    />

                    <div className="flex flex-col sm:flex-row gap-2">
                      {qWaUrl && (
                        <a
                          href={qWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            window.setTimeout(() => advanceQueue(true), 150);
                          }}
                          className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm"
                        >
                          <Send className="w-4 h-4 shrink-0" />
                          <span>
                            {remainingCount > 0
                              ? `فتح واتساب وإرسال (${toEnglishDigits(remainingCount)} متبقية)`
                              : 'فتح واتساب وإرسال (الأخيرة)'}
                          </span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => advanceQueue(false)}
                        className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-slate-700 dark:text-slate-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                        <span>تخطي</span>
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={startSendAllQueue}
                    className="min-h-[46px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>
                      إرسال جميع الرسائل تباعاً ({toEnglishDigits(readyPendingItems.length)})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyAllMessages}
                    className="min-h-[46px] px-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-emerald-900 dark:text-emerald-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>نسخ جميع الرسائل</span>
                  </button>
                </div>
                <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/80 leading-relaxed">
                  يفتح واتساب كل محادثة خاصة بشكل مستقل؛ هذا الزر يمر على جميع العضوات الجاهزات واحدة تلو الأخرى بضغطة سريعة دون بحث.
                  {missingPhonePendingCount > 0 && (
                    <span className="block font-bold text-amber-800 dark:text-amber-300 mt-0.5">
                      • توجد {toEnglishDigits(missingPhonePendingCount)} عضوة بدون رقم واتساب مسجل.
                    </span>
                  )}
                </p>
              </>
            )}
          </div>
        )}

        {/* Qualifying Members Cards */}
        {!items.length ? (
          <div className="py-10 px-4 text-center rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50">
            <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
              ✨ ما شاء الله! لا توجد أي عضوة غابت يومين متتاليين أو ٣ أيام متفرقة أو بعذر ٤ أيام بدون تمام.
            </p>
          </div>
        ) : !visibleItems.length ? (
          <div className="py-8 px-4 text-center rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
            <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
              ✅ تم التواصل مع جميع العضوات المستحقات لهذه الفترة!
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleItems.map((it) => {
              const m = it.member;
              const latestDate = getLatestDisplayDate(it);
              const { totalVariants, displayVariantNum, currentMsg, isEdited } =
                getItemVariantInfo(it);
              const waUrl = buildWhatsAppUrl(m.phone, currentMsg);
              const isSent = isItemSent(it);
              const onlyL = it.displayDays.some((d) => d.listening) && !it.displayDays.some((d) => d.recitation);
              const onlyR = !it.displayDays.some((d) => d.listening) && it.displayDays.some((d) => d.recitation);

              return (
                <div
                  key={m.id}
                  className={`rounded-2xl p-3.5 border space-y-2.5 transition-colors ${
                    isSent
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-800'
                      : it.mode === 'consecutive'
                        ? 'bg-red-50/35 dark:bg-red-950/20 border-red-200 dark:border-red-900/60'
                        : it.mode === 'excused_check'
                          ? 'bg-sky-50/45 dark:bg-sky-950/20 border-sky-200 dark:border-sky-900/60'
                          : 'bg-amber-50/35 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
                  }`}
                >
                  {/* Header: Name & Reason */}
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <div className="font-extrabold text-sm sm:text-[15px] text-slate-900 dark:text-slate-100">
                        {m.name}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5 items-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                            it.mode === 'consecutive'
                              ? 'bg-red-600 text-white'
                              : it.mode === 'excused_check'
                                ? 'bg-sky-600 text-white'
                                : 'bg-amber-600 text-white'
                          }`}
                        >
                          {it.mode === 'consecutive'
                            ? it.consecutiveDays.length === 2
                              ? 'يومين متتاليين'
                              : `${toEnglishDigits(it.consecutiveDays.length)} أيام متتالية`
                            : it.mode === 'excused_check'
                              ? `عذر ${toEnglishDigits(it.displayDays.length)} أيام (اطمئنان)`
                              : `${toEnglishDigits(it.weekAbsentDays.length)} أيام متفرقة`}
                        </span>
                        {(onlyL || onlyR) && (
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            · {onlyL ? 'تمام الاستماع فقط' : 'تمام التسميع فقط'}
                          </span>
                        )}
                        {isSent && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[11px] font-bold">
                            <Check className="w-3 h-3" />
                            <span>تم التواصل</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMemberSent(m.id, !isSent, latestDate)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border inline-flex items-center gap-1 cursor-pointer ${
                        isSent
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white dark:bg-[#131f1b] border-slate-200 dark:border-emerald-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isSent ? 'تم الإرسال ✓' : 'تحديد كـ تم الإرسال'}</span>
                    </button>
                  </div>

                  {isSent && (
                    <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      ✓ تم الإرسال — تظل بالقائمة حتى تسجل التمام، والعد الجديد بدأ بعد {toEnglishDigits(m.followUpResetDate || latestDate)}
                    </div>
                  )}

                  {/* Missed / Excused Days Breakdown */}
                  <div className="flex flex-wrap gap-1.5">
                    {it.displayDays.map((d) => (
                      <span
                        key={d.date}
                        className="px-2 py-1 rounded-lg bg-white/90 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums"
                      >
                        {formatShortDayChip(d.date, d.listening, d.recitation)}
                      </span>
                    ))}
                  </div>

                  {/* Phone Number Control */}
                  <div className="p-2.5 rounded-xl bg-white/90 dark:bg-[#0f1916] border border-slate-200/90 dark:border-emerald-900/50">
                    {editingPhoneId === m.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="tel"
                          dir="ltr"
                          value={phoneDraft}
                          onChange={(e) => setPhoneDraft(e.target.value)}
                          placeholder="01012345678 أو 9665..."
                          className="flex-1 min-w-[160px] min-h-[40px] px-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onSaveMemberPhone(m.id, phoneDraft.trim());
                            setEditingPhoneId(null);
                          }}
                          className="min-h-[40px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          حفظ الرقم
                        </button>
                        {m.phone && (
                          <button
                            type="button"
                            onClick={() => setEditingPhoneId(null)}
                            className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        )}
                      </div>
                    ) : !m.phone ? (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5" />
                          <span>لا يوجد رقم واتساب مسجل لهذه العضوة</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPhoneId(m.id);
                            setPhoneDraft('');
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          + إضافة رقم واتساب
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                          <span dir="ltr">{toEnglishDigits(m.phone)}</span>
                          {!waUrl && (
                            <span className="text-[11px] text-red-600 dark:text-red-400">(رقم غير مكتمل)</span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPhoneId(m.id);
                            setPhoneDraft(m.phone || '');
                          }}
                          className="text-xs font-bold text-emerald-700 dark:text-emerald-300 underline cursor-pointer"
                        >
                          تعديل الرقم
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Personalized Message Editor */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        نص رسالة الواتساب (صيغة {toEnglishDigits(displayVariantNum)}/{toEnglishDigits(totalVariants)}):
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setVariantOffsets((prev) => ({
                              ...prev,
                              [m.id]: (prev[m.id] || 0) + 1,
                            }));
                            setCustomMessages((prev) => {
                              if (prev[m.id] === undefined) return prev;
                              const next = { ...prev };
                              delete next[m.id];
                              return next;
                            });
                          }}
                          className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>صيغة أخرى</span>
                        </button>
                        {isEdited && (
                          <button
                            type="button"
                            onClick={() =>
                              setCustomMessages((prev) => {
                                const next = { ...prev };
                                delete next[m.id];
                                return next;
                              })
                            }
                            className="text-[11px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>استعادة التلقائية</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      dir="rtl"
                      rows={3}
                      value={currentMsg}
                      onChange={(e) => setCustomMessages((prev) => ({ ...prev, [m.id]: e.target.value }))}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-xs sm:text-sm leading-relaxed"
                    />
                  </div>

                  {/* Send / Copy Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setMemberSent(m.id, true, latestDate)}
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>إرسال عبر واتساب</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPhoneId(m.id);
                          setPhoneDraft(m.phone || '');
                          showToast('أضيفي رقم الواتساب الصحيح أولاً ثم اضغطي إرسال');
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-slate-200 dark:bg-emerald-950/60 text-slate-600 dark:text-slate-300 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>أضيفي الرقم للإرسال عبر واتساب</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyToClipboard(currentMsg);
                        showToast(ok ? `✅ تم نسخ رسالة "${m.name}"` : 'تعذر النسخ التلقائي');
                      }}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Copy className="w-4 h-4 shrink-0" />
                      <span>نسخ الرسالة</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
