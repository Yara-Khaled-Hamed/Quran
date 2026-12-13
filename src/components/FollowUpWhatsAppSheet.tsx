import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Info,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCcw,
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
  const [sentMap, setSentMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    const { startDate, endDate } = getWeekRangeForDate(currentDate);
    setWeekStart(startDate);
    setWeekEnd(endDate);
    setCustomMessages({});
    setVariantOffsets({});
    setEditingPhoneId(null);
    setPhoneDraft('');
    try {
      const rawCounts = localStorage.getItem(SEND_COUNTS_STORAGE_KEY);
      setInitialSendCounts(rawCounts ? (JSON.parse(rawCounts) as Record<string, number>) : {});
    } catch {
      setInitialSendCounts({});
    }
  }, [open, currentDate]);

  // Load persisted sent-log for the selected week
  const weekLogKey = `${group.id}_${weekStart}_${weekEnd}`;
  useEffect(() => {
    if (!open || !weekStart || !weekEnd) return;
    try {
      const raw = localStorage.getItem(SENT_LOG_STORAGE_KEY);
      const all = raw ? (JSON.parse(raw) as Record<string, Record<string, boolean>>) : {};
      setSentMap(all[weekLogKey] || {});
    } catch {
      setSentMap({});
    }
  }, [open, weekLogKey, weekStart, weekEnd]);

  const setMemberSent = (memberId: string, val: boolean) => {
    setSentMap((prev) => {
      const wasSent = Boolean(prev[memberId]);
      const next = { ...prev, [memberId]: val };
      if (!val) delete next[memberId];
      try {
        const raw = localStorage.getItem(SENT_LOG_STORAGE_KEY);
        const all = raw ? (JSON.parse(raw) as Record<string, Record<string, boolean>>) : {};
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

  const visibleItems = useMemo(
    () => (showOnlyPending ? items.filter((it) => !sentMap[it.member.id]) : items),
    [items, showOnlyPending, sentMap]
  );

  const consecutiveCount = items.filter((x) => x.mode === 'consecutive').length;
  const scatteredCount = items.filter((x) => x.mode === 'scattered').length;
  const excusedCount = items.filter((x) => x.mode === 'excused_check').length;
  const sentCount = items.filter((x) => sentMap[x.member.id]).length;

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
      subtitle="رصد ٣+ أيام غياب متتالية أو ٤+ أيام متفرقة أو ٤+ أيام بعذر"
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
            • يُحسب الغياب أو العذر في <strong>الاستماع أو التسميع</strong> — ولو تكرر في الاستماع والتسميع في{' '}
            <strong>نفس اليوم يُحسب يوماً واحداً فقط</strong>.
          </p>
          <p>
            • يتم تجهيز رسالة مخصصة ومتنوعة الصياغة في كل مرة (للغياب ٣+ أيام متتالية أو ٤+ أيام متفرقة خلال الأسبوع، وللاطمئنان على من أخذت عذراً ٤+ أيام). اضغطي{' '}
            <strong>«إرسال عبر واتساب»</strong> لفتح محادثتها بالرسالة جاهزة.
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

        {/* Qualifying Members Cards */}
        {!items.length ? (
          <div className="py-10 px-4 text-center rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50">
            <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
              ✨ ما شاء الله! لا توجد أي عضوة غابت ٣ أيام متتالية أو ٤ أيام متفرقة أو بعذر ٤ أيام خلال هذه الفترة.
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
              const activeVariant = it.defaultVariant + (variantOffsets[m.id] || 0);
              const totalVariants = getFollowUpVariantCount(it.mode);
              const displayVariantNum =
                (((activeVariant % totalVariants) + totalVariants) % totalVariants) + 1;
              const autoMsg = buildPersonalizedFollowUpMessage(
                m,
                it.mode,
                it.displayDays,
                activeVariant
              );
              const currentMsg = customMessages[m.id] ?? autoMsg;
              const isEdited = customMessages[m.id] !== undefined && customMessages[m.id] !== autoMsg;
              const waUrl = buildWhatsAppUrl(m.phone, currentMsg);
              const isSent = Boolean(sentMap[m.id]);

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
                            ? `${toEnglishDigits(it.consecutiveDays.length)} أيام متتالية`
                            : it.mode === 'excused_check'
                              ? `عذر ${toEnglishDigits(it.displayDays.length)} أيام (اطمئنان)`
                              : `${toEnglishDigits(it.weekAbsentDays.length)} أيام خلال الأسبوع`}
                        </span>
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
                      onClick={() => setMemberSent(m.id, !isSent)}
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
                        onClick={() => setMemberSent(m.id, true)}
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
