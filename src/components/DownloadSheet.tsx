import React from 'react';
import { Download, Smartphone } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { BottomSheet } from './BottomSheet';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface DownloadSheetProps {
  open: boolean;
  onClose: () => void;
  deferredPrompt: BeforeInstallPromptEvent | null;
  onInstallClick: () => Promise<void>;
}

export const DownloadSheet: React.FC<DownloadSheetProps> = ({
  open,
  onClose,
  deferredPrompt,
  onInstallClick,
}) => {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="تثبيت التطبيق على الهاتف"
      subtitle="لتشغيل التطبيق من الشاشة الرئيسية بدون متصفح"
      maxWidthClass="sm:max-w-md"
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
      <div className="space-y-4">
        <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60">
          <AppLogo size={54} />
          <div className="min-w-0">
            <div className="text-base font-extrabold text-emerald-900 dark:text-emerald-200">
              جروبات تعاهدوا القرءان
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-0.5">
              تطبيق ويب سريع يعمل بملء الشاشة
            </div>
          </div>
        </div>

        {deferredPrompt && (
          <button
            type="button"
            onClick={onInstallClick}
            className="w-full min-h-[50px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>تثبيت التطبيق الآن مباشرة</span>
          </button>
        )}

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200/80 dark:border-emerald-900/50 space-y-2 text-xs leading-relaxed">
          <div className="font-extrabold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
            <span>أندرويد (Google Chrome):</span>
          </div>
          <p className="text-slate-600 dark:text-slate-300 font-medium">
            اضغطي على القائمة (⋮) في أعلى المتصفح ← اختاري <strong>«إضافة إلى الشاشة الرئيسية»</strong> أو{' '}
            <strong>«تثبيت التطبيق»</strong>.
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200/80 dark:border-emerald-900/50 space-y-2 text-xs leading-relaxed">
          <div className="font-extrabold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>آيفون (Safari):</span>
          </div>
          <p className="text-slate-600 dark:text-slate-300 font-medium">
            اضغطي على زر المشاركة في أسفل Safari ← اختاري{' '}
            <strong>«إضافة إلى الصفحة الرئيسية» (Add to Home Screen)</strong>.
          </p>
        </div>
      </div>
    </BottomSheet>
  );
};
