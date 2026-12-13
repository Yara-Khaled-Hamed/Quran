import React, { useEffect, useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import type { AppDB, Member } from '../types';
import { compareNameLengthAsc, copyToClipboard, dateToStr, toEnglishDigits } from '../utils/arabic';
import { BottomSheet } from './BottomSheet';

interface WeeklyStarsSheetProps {
  open: boolean;
  onClose: () => void;
  db: AppDB;
  members: Member[];
  currentDate: string;
  showToast: (msg: string) => void;
}

export const WeeklyStarsSheet: React.FC<WeeklyStarsSheetProps> = ({
  open,
  onClose,
  db,
  members,
  currentDate,
  showToast,
}) => {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (!open) return;
    const d = new Date(`${currentDate}T00:00:00`);
    const daysSinceSat = (d.getDay() + 1) % 7;
    const sat = new Date(d);
    sat.setDate(d.getDate() - daysSinceSat);
    const fri = new Date(sat);
    fri.setDate(sat.getDate() + 6);
    setStartDate(dateToStr(sat));
    setEndDate(dateToStr(fri));
  }, [open, currentDate]);

  const { summary, message } = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) {
      return {
        summary: 'تأكد من اختيار التواريخ بشكل صحيح.',
        message: '',
      };
    }
    const memberIds = members.map((m) => m.id);
    const datesInRange = Object.keys(db.attendance || {})
      .filter((d) => d >= startDate && d <= endDate)
      .sort();
    const activeListeningDays = datesInRange.filter((d) =>
      memberIds.some((id) => Boolean(db.attendance[d]?.listening?.[id]))
    );
    const activeRecitationDays = datesInRange.filter((d) =>
      memberIds.some((id) => Boolean(db.attendance[d]?.recitation?.[id]))
    );

    if (!activeListeningDays.length || !activeRecitationDays.length) {
      return {
        summary: `أيام الاستماع: ${toEnglishDigits(activeListeningDays.length)} · أيام التسميع: ${toEnglishDigits(
          activeRecitationDays.length
        )} (يجب تسجيل الاستماع والتسميع)`,
        message: '🤍 مثابرات الإسبوع 🤍\n\nلم يكتمل تسجيل التسميع والاستماع لهذا الأسبوع بعد.',
      };
    }

    const stars = members.filter(
      (m) =>
        !m.recitationOnly &&
        activeListeningDays.every((d) => db.attendance[d]?.listening?.[m.id] === 'present') &&
        activeRecitationDays.every((d) => db.attendance[d]?.recitation?.[m.id] === 'present')
    );

    const msg = !stars.length
      ? '🤍 مثابرات الإسبوع 🤍\n\nلا يوجد أعضاء ملتزمون في الاستماع والتسميع معاً طوال هذا الأسبوع.'
      : `🤍 مثابرات الإسبوع 🤍\n\n${stars
          .sort((a, b) => compareNameLengthAsc(a.name, b.name))
          .map((m) => `🌻 الجميلة / ${m.name} 👑`)
          .join('\n\n')}`;

    return {
      summary: `أيام الاستماع: ${toEnglishDigits(activeListeningDays.length)} · أيام التسميع: ${toEnglishDigits(
        activeRecitationDays.length
      )} · المثابرات: ${toEnglishDigits(stars.length)} من ${toEnglishDigits(members.length)}`,
      message: msg,
    };
  }, [startDate, endDate, members, db.attendance]);

  const handleCopy = async () => {
    if (!message) return showToast('لا توجد رسالة للنسخ');
    const ok = await copyToClipboard(message);
    showToast(ok ? '✅ تم نسخ رسالة مثابرات الإسبوع بنجاح!' : 'تعذر النسخ التلقائي');
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="🤍 مثابرات الإسبوع 👑"
      subtitle="الملتزمات بالحضور الكامل في الاستماع والتسميع خلال الأسبوع"
      maxWidthClass="sm:max-w-lg"
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>نسخ رسالة مثابرات الإسبوع</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#182823] text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
              من يوم (بداية الأسبوع):
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-semibold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
              إلى يوم (نهاية الأسبوع):
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-semibold tabular-nums"
            />
          </div>
        </div>

        <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">{summary}</p>

        <pre
          dir="rtl"
          className="whitespace-pre-wrap break-words rounded-2xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 text-sm font-medium text-slate-800 dark:text-slate-100 leading-relaxed max-h-[38vh] overflow-y-auto"
        >
          {message}
        </pre>
      </div>
    </BottomSheet>
  );
};
