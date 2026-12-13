import React, { useRef, useState } from 'react';
import { CalendarDays, Crown, Eye, EyeOff, Moon, Smartphone, Sun } from 'lucide-react';
import type { AppDB, Group } from '../types';
import { normalizeGroupNameForMatch, normalizePassword, toEnglishDigits } from '../utils/arabic';
import { AppLogo } from './AppLogo';

interface LoginScreenProps {
  db: AppDB;
  darkMode: boolean;
  onToggleDark: () => void;
  onLoginHead: () => void;
  onLoginGroup: (groupId: string) => void;
  onCreateGroup: (groupName: string, supervisorName: string, password: string) => void;
  onOpenSchedules: () => void;
  onOpenDownload: () => void;
  showToast: (msg: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  db,
  darkMode,
  onToggleDark,
  onLoginHead,
  onLoginGroup,
  onCreateGroup,
  onOpenSchedules,
  onOpenDownload,
  showToast,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [quickSelectedGroupId, setQuickSelectedGroupId] = useState<string | null>(null);
  const [step, setStep] = useState<'login' | 'create'>('login');
  const [newSupervisorName, setNewSupervisorName] = useState('');
  const [pendingPass, setPendingPass] = useState('');
  const passwordRef = useRef<HTMLInputElement>(null);

  const handleSelectChip = (label: string, groupId: string | null) => {
    setNameInput(label);
    setQuickSelectedGroupId(groupId);
    setPasswordInput('');
    setTimeout(() => passwordRef.current?.focus(), 40);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = nameInput.trim();
    const passNorm = normalizePassword(passwordInput);
    if (!name) return showToast('من فضلك أدخلي اسم الجروب أولاً');
    if (!passwordInput) return showToast('من فضلك أدخلي كلمة المرور');

    if (
      !quickSelectedGroupId &&
      normalizeGroupNameForMatch(name) === normalizeGroupNameForMatch(db.headSupervisor.name)
    ) {
      if (passNorm === normalizePassword(db.headSupervisor.password)) {
        onLoginHead();
        return;
      }
      return showToast('❌ كلمة المرور غير صحيحة للمشرف الرئيسي');
    }

    const normInput = normalizeGroupNameForMatch(name);
    let matchedGroup: Group | undefined = quickSelectedGroupId
      ? db.groups.find((g) => g.id === quickSelectedGroupId)
      : undefined;
    if (!matchedGroup) {
      matchedGroup = db.groups.find((g) => normalizeGroupNameForMatch(g.name) === normInput);
    }

    if (matchedGroup) {
      const passOk =
        (matchedGroup.password !== undefined &&
          matchedGroup.password !== '' &&
          normalizePassword(matchedGroup.password) === passNorm) ||
        (matchedGroup.supervisors || []).some((s) => normalizePassword(s.password) === passNorm);
      if (!passOk) return showToast('❌ كلمة مرور الجروب غير صحيحة');
      onLoginGroup(matchedGroup.id);
      return;
    }

    setPendingPass(passNorm);
    setNewSupervisorName('');
    setStep('create');
  };

  const handleCreateSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const supName = newSupervisorName.trim();
    if (!supName) return showToast('اكتبي اسم المشرف / المشرفة');
    onCreateGroup(nameInput.trim(), supName, pendingPass);
    setStep('login');
    setNameInput('');
    setPasswordInput('');
    setQuickSelectedGroupId(null);
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-6 bg-gradient-to-b from-emerald-900 via-emerald-800/90 to-[#f3f7f5] dark:from-[#071913] dark:via-[#0b1f18] dark:to-[#0b1210] relative">
      <button
        type="button"
        onClick={onToggleDark}
        aria-label={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي المريح'}
        className="fixed top-4 left-4 min-h-[44px] min-w-[44px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 backdrop-blur-md flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors"
      >
        {darkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-amber-200" />}
        <span>{darkMode ? 'الوضع النهاري' : 'وضع ليلي مريح'}</span>
      </button>

      <div className="w-full max-w-md bg-white dark:bg-[#131f1b] rounded-3xl p-6 sm:p-7 shadow-2xl border border-emerald-900/10 dark:border-emerald-900/50 animate-sheet-up">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="mb-3 drop-shadow-md">
            <AppLogo size={72} />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-300">
            جروبات تعاهدوا القرءان
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            متابعة حضور الاستماع والتسميع لحفظة كتاب الله
          </p>
        </div>

        {step === 'login' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                اسم الجروب (أو المشرف الرئيسي)
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setQuickSelectedGroupId(null);
                }}
                placeholder="اكتبي اسم الجروب أو اختاريه من الأسفل..."
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 focus:ring-3 focus:ring-emerald-600/15 transition"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                كلمة المرور (الباسورد)
              </label>
              <div className="relative flex items-center">
                <input
                  ref={passwordRef}
                  type={showPw ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="كلمة مرور الجروب (أرقام عربي أو إنجليزي)"
                  className="w-full min-h-[48px] pl-12 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 focus:ring-3 focus:ring-emerald-600/15 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-emerald-700 cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[50px] rounded-xl bg-gradient-to-l from-emerald-800 to-emerald-600 hover:from-emerald-900 hover:to-emerald-700 text-white font-extrabold text-base shadow-lg shadow-emerald-900/20 active:scale-[0.98] transition-all cursor-pointer"
            >
              دخول
            </button>

            <div className="pt-2">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-2">
                الجروبات المسجلة (اضغطي لاختيار الجروب):
              </p>
              <div className="max-h-52 overflow-y-auto flex flex-wrap gap-2 p-2.5 rounded-2xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200/80 dark:border-emerald-900/40">
                {db.groups.map((g) => {
                  const isSel = quickSelectedGroupId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelectChip(toEnglishDigits(g.name), g.id)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all active:scale-[0.97] cursor-pointer ${
                        isSel
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                          : 'bg-white dark:bg-[#172621] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60 hover:border-emerald-500'
                      }`}
                    >
                      {toEnglishDigits(g.name)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleSelectChip(db.headSupervisor.name, null)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5 hover:bg-amber-100 active:scale-[0.97] transition-all cursor-pointer"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{db.headSupervisor.name}</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-950 dark:text-emerald-200">
              لم نجد جروباً باسم «<strong>{toEnglishDigits(nameInput)}</strong>» بعد — يمكنكِ إنشاؤه الآن:
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                اسم المشرف / المشرفة (يظهر أعلى صفحة الجروب)
              </label>
              <input
                type="text"
                autoFocus
                value={newSupervisorName}
                onChange={(e) => setNewSupervisorName(e.target.value)}
                placeholder="مثال: أميرة، سارة، أحمد..."
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex gap-2.5">
              <button
                type="submit"
                className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
              >
                إنشاء الجروب والدخول
              </button>
              <button
                type="button"
                onClick={() => setStep('login')}
                className="min-h-[48px] px-5 rounded-xl border border-slate-200 dark:border-emerald-900/60 font-bold text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                رجوع
              </button>
            </div>
          </form>
        )}

        <hr className="border-slate-100 dark:border-emerald-900/40 my-5" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onOpenSchedules}
            className="min-h-[46px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all cursor-pointer"
          >
            <CalendarDays className="w-4 h-4 shrink-0" />
            <span>الجداول الشهرية</span>
          </button>
          <button
            type="button"
            onClick={onOpenDownload}
            className="min-h-[46px] px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>تثبيت على الموبايل</span>
          </button>
        </div>
      </div>
    </div>
  );
};
