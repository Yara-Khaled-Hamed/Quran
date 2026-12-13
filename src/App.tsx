import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Crown,
  Headphones,
  HelpCircle,
  LogOut,
  MessageCircle,
  Moon,
  MoreVertical,
  RefreshCw,
  Repeat,
  Smartphone,
  Sun,
  Users,
} from 'lucide-react';
import type {
  AppDB,
  AttendanceStatus,
  ConfirmDialogState,
  Group,
  MainTab,
  Member,
  MonthSchedule,
  Partnership,
  SchedulePlan,
  ScreenMode,
  SessionData,
} from './types';
import {
  buildAbsenceSection,
  copyToClipboard,
  formatArabicDate,
  getAbsenceCount,
  getShortDayChipParts,
  getTodayStr,
  normalizeArabicText,
  normalizePassword,
  parseBulkRosterGroups,
  shiftDateStr,
  toEnglishDigits,
  uid,
} from './utils/arabic';
import { type DashPeriodMode, getGroupAttendanceDates } from './utils/dashboard';
import { computeThreeDayAbsenceFollowUps } from './utils/followUp';
import {
  GUIDE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  cloudDeleteGroup,
  cloudDeleteMember,
  cloudDeletePartnership,
  cloudPatchAttendance,
  cloudSaveBulkMembersAndPartners,
  cloudSaveGroup,
  cloudSaveGroupSchedule,
  cloudSaveHead,
  cloudSaveMember,
  cloudSavePartnership,
  cloudSaveSchedulesPassword,
  cloudSetAttendance,
  fetchRemoteDB,
  loadLocalDB,
  loadSession,
  saveLocalDB,
  saveSession,
} from './services/firebaseSync';
import { AppLogo, usePwaSetup } from './components/AppLogo';
import { BottomSheet, ConfirmSheet } from './components/BottomSheet';
import { DashboardTab } from './components/DashboardTab';
import { type BeforeInstallPromptEvent, DownloadSheet } from './components/DownloadSheet';
import { FollowUpWhatsAppSheet } from './components/FollowUpWhatsAppSheet';
import { HeadDashboard } from './components/HeadDashboard';
import { ListeningTab } from './components/ListeningTab';
import { LoginScreen } from './components/LoginScreen';
import { ManageMembersTab } from './components/ManageMembersTab';
import { MemberDetailSheet } from './components/MemberDetailSheet';
import { OcrBottomSheet } from './components/OcrBottomSheet';
import { RecitationTab } from './components/RecitationTab';
import { SchedulesAuthSheet, SchedulesScreen } from './components/SchedulesScreen';
import { WeeklyStarsSheet } from './components/WeeklyStarsSheet';

export default function App() {
  usePwaSetup();

  const [db, setDb] = useState<AppDB>(() => loadLocalDB());
  const [session, setSession] = useState<SessionData | null>(() => loadSession());
  const [screen, setScreen] = useState<ScreenMode>(() => {
    const s = loadSession();
    const initialDb = loadLocalDB();
    if (s?.role === 'head') {
      if (s.groupId && initialDb.groups.some((g) => g.id === s.groupId)) return 'app';
      return 'head';
    }
    if ((s?.role === 'group' || s?.role === 'supervisor') && s.groupId && initialDb.groups.some((g) => g.id === s.groupId)) {
      return 'app';
    }
    return 'login';
  });

  const [currentDate, setCurrentDate] = useState<string>(() => getTodayStr());
  const [currentTab, setCurrentTab] = useState<MainTab>('listening');

  // Theme (Night eye-care mode)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Quick Guide
  const [guideDismissed, setGuideDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUIDE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Dashboard persistent scope
  const [dashPeriodMode, setDashPeriodMode] = useState<DashPeriodMode>('all');
  const [dashMonthValue, setDashMonthValue] = useState<string>(() => getTodayStr().slice(0, 7));
  const [dashCustomStart, setDashCustomStart] = useState<string>('');
  const [dashCustomEnd, setDashCustomEnd] = useState<string>('');

  // Sheets & Modals
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [switchGroupOpen, setSwitchGroupOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [weeklyStarsOpen, setWeeklyStarsOpen] = useState(false);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [memberDetailState, setMemberDetailState] = useState<{ memberId: string; scope: DashPeriodMode } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  // Schedules navigation & lock
  const [schedUnlocked, setSchedUnlocked] = useState(false);
  const [schedAuthOpen, setSchedAuthOpen] = useState(false);
  const [pendingSchedTarget, setPendingSchedTarget] = useState<{ groupId: string | null; from: ScreenMode }>({
    groupId: null,
    from: 'login',
  });
  const [schedReturnScreen, setSchedReturnScreen] = useState<ScreenMode>('login');
  const [schedInitialGroupId, setSchedInitialGroupId] = useState<string | null>(null);

  // PWA install prompt
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Scroll-to-top button visibility
  const [showScrollTop, setShowScrollTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Toast
  const [toast, setToast] = useState<{ msg: string; id: number } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ msg, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Refs for cloud sync polling
  const dbRef = useRef(db);
  dbRef.current = db;
  const lastRemoteSnapshotRef = useRef<string>('');
  const [syncing, setSyncing] = useState(false);

  const commitDB = useCallback((updater: (prev: AppDB) => AppDB) => {
    setDb((prev) => {
      const next = updater(prev);
      saveLocalDB(next);
      return next;
    });
  }, []);

  const updateSession = useCallback((nextSession: SessionData | null) => {
    setSession(nextSession);
    saveSession(nextSession);
  }, []);

  const syncFromCloud = useCallback(
    async (silent = true) => {
      if (!silent) setSyncing(true);
      try {
        const res = await fetchRemoteDB(dbRef.current);
        if (!res) return;
        if (res.snapshot !== lastRemoteSnapshotRef.current) {
          if (silent) {
            const ae = document.activeElement;
            if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) {
              return;
            }
          }
          lastRemoteSnapshotRef.current = res.snapshot;
          setDb(res.db);
          saveLocalDB(res.db);
          if (!silent) showToast('🔄 تم تحديث البيانات من السحابة بنجاح');
        } else if (!silent) {
          showToast('✅ البيانات محدّثة بالفعل');
        }
      } catch {
        if (!silent) showToast('⚠️ تعذر الاتصال بالسحابة، يتم العمل محلياً');
      } finally {
        if (!silent) setSyncing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    syncFromCloud(true);
    const id = window.setInterval(() => syncFromCloud(true), 5000);
    const onFocus = () => syncFromCloud(true);
    const onVis = () => {
      if (!document.hidden) syncFromCloud(true);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [syncFromCloud]);

  // Derived active group data
  const currentGroupId = session?.groupId || null;
  const currentGroup = useMemo(
    () => (currentGroupId ? db.groups.find((g) => g.id === currentGroupId) || null : null),
    [db.groups, currentGroupId]
  );

  useEffect(() => {
    if (screen === 'app' && (!currentGroupId || !currentGroup)) {
      if (session?.role === 'head') setScreen('head');
      else {
        updateSession(null);
        setScreen('login');
      }
    }
  }, [screen, currentGroupId, currentGroup, session?.role, updateSession]);

  const groupMembers = useMemo(
    () => (currentGroupId ? db.members.filter((m) => m.groupId === currentGroupId) : []),
    [db.members, currentGroupId]
  );
  const listeningMembers = useMemo(() => groupMembers.filter((m) => !m.recitationOnly), [groupMembers]);
  const groupPartnerships = useMemo(
    () =>
      currentGroupId
        ? db.partnerships.filter((p) => p.groupId === currentGroupId).sort((a, b) => (a.number || 999) - (b.number || 999))
        : [],
    [db.partnerships, currentGroupId]
  );
  const followUpItems = useMemo(
    () => computeThreeDayAbsenceFollowUps(db, currentGroup, groupMembers, currentDate),
    [db, currentGroup, groupMembers, currentDate]
  );

  const dayRecord = useMemo(() => {
    const rec = db.attendance[currentDate];
    return {
      listening: rec?.listening || {},
      recitation: rec?.recitation || {},
    };
  }, [db.attendance, currentDate]);

  // Groups available for switching (for supervisors with multiple groups, or head supervisor)
  const switchableGroups = useMemo(() => {
    if (!session) return [];
    if (session.role === 'head') return db.groups;
    if (session.role === 'supervisor' && session.supervisorName) {
      const targetName = normalizeArabicText(session.supervisorName);
      const targetPw = normalizePassword(session.supervisorPassword || '');
      return db.groups.filter((g) =>
        (g.supervisors || []).some(
          (s) =>
            normalizeArabicText(s.name) === targetName &&
            (!targetPw || normalizePassword(s.password) === targetPw)
        )
      );
    }
    return [];
  }, [session, db.groups]);

  // 7-day thumb strip centered around currentDate
  const dateStrip = useMemo(() => {
    const offsets = [-3, -2, -1, 0, 1, 2, 3];
    return offsets.map((off) => shiftDateStr(currentDate, off));
  }, [currentDate]);

  // Sync dashboard month/custom defaults whenever group changes
  useEffect(() => {
    if (!currentGroupId) return;
    const allDates = getGroupAttendanceDates(db, groupMembers);
    if (allDates.length) {
      const todayYM = getTodayStr().slice(0, 7);
      if (!allDates.some((d) => d.startsWith(dashMonthValue))) {
        setDashMonthValue(allDates.some((d) => d.startsWith(todayYM)) ? todayYM : allDates[allDates.length - 1].slice(0, 7));
      }
      if (!dashCustomStart) setDashCustomStart(allDates[0]);
      if (!dashCustomEnd) setDashCustomEnd(allDates[allDates.length - 1]);
    } else {
      if (!dashCustomStart) setDashCustomStart(`${getTodayStr().slice(0, 7)}-01`);
      if (!dashCustomEnd) setDashCustomEnd(getTodayStr());
    }
  }, [currentGroupId]);

  /* ==================== Navigation & Auth Handlers ==================== */
  const handleLoginHead = () => {
    const nextSess: SessionData = { role: 'head', groupId: null };
    updateSession(nextSess);
    setScreen('head');
    showToast(`أهلاً بك يا ${db.headSupervisor.name}`);
  };

  const handleLoginGroup = (groupId: string) => {
    const g = db.groups.find((x) => x.id === groupId);
    if (!g) return;
    const nextSess: SessionData = {
      role: 'group',
      groupId: g.id,
      groupName: g.name,
    };
    updateSession(nextSess);
    setCurrentTab('listening');
    setScreen('app');
    showToast(`أهلاً بك في ${g.name}`);
  };

  const handleCreateGroupFromLogin = (groupName: string, supervisorName: string, password: string) => {
    const newG: Group = {
      id: uid('g'),
      name: groupName,
      supervisors: [{ id: uid('s'), name: supervisorName, password }],
      absenceStartDate: '',
    };
    commitDB((prev) => ({ ...prev, groups: [...prev.groups, newG] }));
    cloudSaveGroup(newG);
    const nextSess: SessionData = {
      role: 'group',
      groupId: newG.id,
      groupName: newG.name,
    };
    updateSession(nextSess);
    setCurrentTab('listening');
    setScreen('app');
    showToast(`تم إنشاء "${groupName}" وحفظه في السحابة!`);
  };

  const handleLogout = () => {
    setMoreMenuOpen(false);
    updateSession(null);
    setScreen('login');
  };

  const handleOpenSchedules = (targetGroupId: string | null, from: ScreenMode) => {
    setMoreMenuOpen(false);
    if (!schedUnlocked) {
      setPendingSchedTarget({ groupId: targetGroupId, from });
      setSchedAuthOpen(true);
      return;
    }
    setSchedReturnScreen(from);
    setSchedInitialGroupId(targetGroupId);
    setScreen('schedules');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  /* ==================== Attendance & Group Operations ==================== */
  const patchDayAttendanceLocal = (type: 'listening' | 'recitation', patch: Record<string, AttendanceStatus | null>) => {
    commitDB((prev) => {
      const prevDay = prev.attendance[currentDate] || { listening: {}, recitation: {} };
      const nextMap: Record<string, AttendanceStatus> = { ...(prevDay[type] || {}) };
      Object.entries(patch).forEach(([mId, st]) => {
        if (st === null) delete nextMap[mId];
        else nextMap[mId] = st;
      });
      return {
        ...prev,
        attendance: {
          ...prev.attendance,
          [currentDate]: {
            ...prevDay,
            [type]: nextMap,
          },
        },
      };
    });
    cloudPatchAttendance(currentDate, type, patch);
  };

  const handleSetListeningStatus = (memberId: string, status: AttendanceStatus) => {
    const cur = dayRecord.listening[memberId];
    const next = cur === status ? null : status;
    commitDB((prev) => {
      const prevDay = prev.attendance[currentDate] || { listening: {}, recitation: {} };
      const nextMap = { ...(prevDay.listening || {}) };
      if (next === null) delete nextMap[memberId];
      else nextMap[memberId] = next;
      return {
        ...prev,
        attendance: {
          ...prev.attendance,
          [currentDate]: { ...prevDay, listening: nextMap },
        },
      };
    });
    cloudSetAttendance(currentDate, 'listening', memberId, next);
  };

  const handleSetRecitationMemberStatus = (memberId: string, status: AttendanceStatus) => {
    const cur = dayRecord.recitation[memberId];
    const next = cur === status ? null : status;
    commitDB((prev) => {
      const prevDay = prev.attendance[currentDate] || { listening: {}, recitation: {} };
      const nextMap = { ...(prevDay.recitation || {}) };
      if (next === null) delete nextMap[memberId];
      else nextMap[memberId] = next;
      return {
        ...prev,
        attendance: {
          ...prev.attendance,
          [currentDate]: { ...prevDay, recitation: nextMap },
        },
      };
    });
    cloudSetAttendance(currentDate, 'recitation', memberId, next);
  };

  const handleTogglePartnership = (pId: string, markPresent: boolean) => {
    const p = groupPartnerships.find((x) => x.id === pId);
    if (!p) return;
    const patch: Record<string, AttendanceStatus | null> = {};
    (p.memberIds || []).forEach((id) => {
      patch[id] = markPresent ? 'present' : null;
    });
    patchDayAttendanceLocal('recitation', patch);
  };

  const handleMarkAllPresent = (type: 'listening' | 'recitation') => {
    const targets = type === 'listening' ? listeningMembers : groupMembers;
    if (!targets.length) return showToast('لا يوجد أعضاء في هذا الجروب بعد');
    const patch: Record<string, AttendanceStatus> = {};
    targets.forEach((m) => {
      patch[m.id] = 'present';
    });
    patchDayAttendanceLocal(type, patch);
    showToast(`تم تسجيل حضور جميع أعضاء ${type === 'listening' ? 'الاستماع' : 'التسميع'}`);
  };

  const handleMarkRemainingAbsent = (type: 'listening' | 'recitation') => {
    const targets = type === 'listening' ? listeningMembers : groupMembers;
    const map = dayRecord[type];
    const patch: Record<string, AttendanceStatus> = {};
    let changed = 0;
    targets.forEach((m) => {
      if (!map[m.id]) {
        patch[m.id] = 'absent';
        changed++;
      }
    });
    if (!changed) return showToast('جميع الأعضاء مسجلون بالفعل لهذا اليوم');
    patchDayAttendanceLocal(type, patch);
    showToast(`تم تسجيل ${changed} عضو غير مسجل كـ "غائب"`);
  };

  const handleClearDay = (type: 'listening' | 'recitation') => {
    const map = dayRecord[type];
    const label = type === 'listening' ? 'الاستماع' : 'التسميع';
    if (!Object.keys(map).length) return showToast(`لا يوجد تسجيل في ${label} لهذا اليوم`);
    setConfirmState({
      title: `مسح تسجيل ${label}`,
      message: `هل تريد مسح جميع تسجيلات ${label} ليوم (${toEnglishDigits(currentDate)})؟`,
      confirmLabel: 'نعم، مسح اليوم',
      danger: true,
      onConfirm: () => {
        const patch: Record<string, null> = {};
        groupMembers.forEach((m) => {
          patch[m.id] = null;
        });
        patchDayAttendanceLocal(type, patch);
        showToast(`تم مسح تسجيل ${label} لليوم`);
      },
    });
  };

  const handleApplyListeningBatch = (
    ids: string[],
    excusedIds: Set<string>,
    status: AttendanceStatus,
    autoRest: boolean
  ) => {
    if (!ids.length) return showToast('يرجى كتابة اسم واحد صحيح على الأقل');
    const idSet = new Set(ids);
    const patch: Record<string, AttendanceStatus> = {};
    let changed = 0;
    let excusedCount = 0;
    idSet.forEach((id) => {
      const targetSt: AttendanceStatus = excusedIds.has(id) ? 'excused' : status;
      if (targetSt === 'excused') excusedCount++;
      patch[id] = targetSt;
      changed++;
    });
    let restCount = 0;
    const opposite: AttendanceStatus = status === 'present' ? 'absent' : 'present';
    if (autoRest) {
      listeningMembers.forEach((m) => {
        if (!idSet.has(m.id) && !dayRecord.listening[m.id]) {
          patch[m.id] = opposite;
          restCount++;
        }
      });
    }
    patchDayAttendanceLocal('listening', patch);
    const statusLabel = status === 'present' ? 'حاضر' : status === 'excused' ? 'بعذر' : 'غائب';
    let msg = `تم تسجيل ${changed} كـ "${statusLabel}"`;
    if (excusedCount > 0 && status !== 'excused') msg += ` (منهم ${excusedCount} بعذر)`;
    if (restCount > 0) {
      msg += ` + الباقي (${restCount}) ${opposite === 'present' ? 'حضور' : 'غياب'}`;
    }
    showToast(msg);
  };

  const handleApplyOcr = (selectedIds: Set<string>, mode: 'present' | 'absent', markRestAbsent: boolean) => {
    const patch: Record<string, AttendanceStatus> = {};
    let changed = 0;
    let restChanged = 0;
    listeningMembers.forEach((m) => {
      if (selectedIds.has(m.id)) {
        patch[m.id] = mode;
        changed++;
      } else if (markRestAbsent && mode === 'present' && !dayRecord.listening[m.id]) {
        patch[m.id] = 'absent';
        restChanged++;
      }
    });
    patchDayAttendanceLocal('listening', patch);
    setOcrOpen(false);
    showToast(
      `✅ تم تسجيل ${changed} كـ "${mode === 'present' ? 'حاضر' : 'غائب'}"${
        restChanged > 0 ? ` + الباقي (${restChanged}) غياب` : ''
      }`
    );
  };

  const handleApplyRecitationUnified = (
    matchedIds: string[],
    excusedIds: Set<string>,
    status: AttendanceStatus,
    autoRest: boolean
  ) => {
    if (!matchedIds.length) return;
    const idSet = new Set(matchedIds);
    const patch: Record<string, AttendanceStatus> = {};
    let changed = 0;
    let excusedCount = 0;
    idSet.forEach((id) => {
      const targetSt: AttendanceStatus = excusedIds.has(id) ? 'excused' : status;
      if (targetSt === 'excused') excusedCount++;
      patch[id] = targetSt;
      changed++;
    });
    let restCount = 0;
    const opposite: AttendanceStatus = status === 'present' ? 'absent' : 'present';
    if (autoRest) {
      groupMembers.forEach((m) => {
        if (!idSet.has(m.id) && !dayRecord.recitation[m.id]) {
          patch[m.id] = opposite;
          restCount++;
        }
      });
    }
    patchDayAttendanceLocal('recitation', patch);
    const label = status === 'present' ? 'حضور' : status === 'excused' ? 'بعذر' : 'غياب';
    let msg = `تم تسجيل ${changed} عضو (${label})`;
    if (excusedCount > 0 && status !== 'excused') msg += ` (منهم ${excusedCount} بعذر)`;
    if (restCount > 0) msg += ` + تسجيل الباقي (${restCount}) ${opposite === 'present' ? 'حضور' : 'غياب'}`;
    showToast(msg);
  };

  const handleCopyAbsence = async (type: 'listening' | 'recitation') => {
    if (!currentGroupId) return;
    const text = buildAbsenceSection(db, currentGroupId, currentDate, type);
    const ok = await copyToClipboard(text);
    showToast(
      ok
        ? `✅ تم نسخ رسالة غياب ${type === 'listening' ? 'الاستماع' : 'التسميع'} بنجاح!`
        : 'تعذر النسخ التلقائي'
    );
  };

  /* ==================== Partnership CRUD ==================== */
  const handleCreatePartnership = (memberIds: string[], num: number) => {
    if (!currentGroupId) return;
    const newP: Partnership = {
      id: uid('p'),
      groupId: currentGroupId,
      number: num,
      memberIds,
    };
    commitDB((prev) => ({
      ...prev,
      partnerships: [...prev.partnerships, newP],
    }));
    cloudSavePartnership(newP);
    showToast(`تم حفظ كشف #${num} بنجاح`);
  };

  const handleUpdatePartnerNumber = (pId: string, num: number) => {
    const existing = db.partnerships.find((p) => p.id === pId);
    if (!existing) return;
    const updated = { ...existing, number: num };
    commitDB((prev) => ({
      ...prev,
      partnerships: prev.partnerships.map((p) => (p.id === pId ? updated : p)),
    }));
    cloudSavePartnership(updated);
    showToast(`تم تعديل الرقم إلى #${num}`);
  };

  const handleDissolvePartnership = (pId: string) => {
    commitDB((prev) => ({
      ...prev,
      partnerships: prev.partnerships.filter((p) => p.id !== pId),
    }));
    cloudDeletePartnership(pId);
    showToast('تم فك المجموعة');
  };

  const handleAssignSoloNumber = (memberId: string, num: number) => {
    if (!currentGroupId) return;
    const newP: Partnership = {
      id: uid('p'),
      groupId: currentGroupId,
      number: num,
      memberIds: [memberId],
    };
    commitDB((prev) => ({
      ...prev,
      partnerships: [...prev.partnerships, newP],
    }));
    cloudSavePartnership(newP);
    showToast(`تم تعيين رقم كشف #${num}`);
  };

  const handleAddPartnersToCard = (pId: string, addedMemberIds: string[]) => {
    const existing = db.partnerships.find((p) => p.id === pId);
    if (!existing) return;
    const updated: Partnership = {
      ...existing,
      memberIds: [...existing.memberIds, ...addedMemberIds].slice(0, 3),
    };
    commitDB((prev) => ({
      ...prev,
      partnerships: prev.partnerships.map((p) => (p.id === pId ? updated : p)),
    }));
    cloudSavePartnership(updated);
    showToast(`تمت إضافة ${addedMemberIds.length} للرفقاء`);
  };

  /* ==================== Member CRUD & Roster Sync ==================== */
  const handleAddSingleMember = (name: string, recitationOnly: boolean, phone?: string) => {
    if (!currentGroupId) return;
    const cleanPhone = (phone || '').trim();
    const newM: Member = {
      id: uid('m'),
      groupId: currentGroupId,
      name,
      recitationOnly,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
    };
    commitDB((prev) => ({ ...prev, members: [...prev.members, newM] }));
    cloudSaveMember(newM);
    showToast(`تمت إضافة "${name}"`);
  };

  const handleEditMember = (memberId: string, newName: string, recitationOnly?: boolean, phone?: string) => {
    const existing = db.members.find((m) => m.id === memberId);
    if (!existing) return;
    const cleanPhone = phone !== undefined ? phone.trim() : existing.phone || '';
    const { phone: _oldPhone, ...rest } = existing;
    const updated: Member = {
      ...rest,
      name: newName,
      recitationOnly: recitationOnly !== undefined ? recitationOnly : existing.recitationOnly,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
    };
    commitDB((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === memberId ? updated : m)),
    }));
    cloudSaveMember(updated);
    showToast('تم تعديل بيانات العضو بنجاح');
  };

  const handleSaveMemberPhone = (memberId: string, phone: string) => {
    const existing = db.members.find((m) => m.id === memberId);
    if (!existing) return;
    const cleanPhone = phone.trim();
    const { phone: _oldPhone, ...rest } = existing;
    const updated: Member = {
      ...rest,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
    };
    commitDB((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === memberId ? updated : m)),
    }));
    cloudSaveMember(updated);
    showToast(cleanPhone ? `تم حفظ رقم الواتساب لـ "${existing.name}"` : 'تم مسح رقم الهاتف');
  };

  const handleToggleRecitationOnly = (memberId: string) => {
    const existing = db.members.find((m) => m.id === memberId);
    if (!existing) return;
    const updated = { ...existing, recitationOnly: !existing.recitationOnly };
    commitDB((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === memberId ? updated : m)),
    }));
    cloudSaveMember(updated);
    showToast(updated.recitationOnly ? 'تم التعيين كـ تسميع فقط' : 'تم تفعيل الاستماع للعضو');
  };

  const handleDeleteMember = (memberId: string) => {
    const updatedPartnerships: Partnership[] = [];
    const deletedPIds: string[] = [];
    const nextPartnerships = db.partnerships
      .map((p) => {
        if (!p.memberIds.includes(memberId)) return p;
        const remaining = p.memberIds.filter((id) => id !== memberId);
        if (!remaining.length) {
          deletedPIds.push(p.id);
          return null;
        }
        const upd = { ...p, memberIds: remaining };
        updatedPartnerships.push(upd);
        return upd;
      })
      .filter((p): p is Partnership => p !== null);

    commitDB((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== memberId),
      partnerships: nextPartnerships,
    }));
    cloudDeleteMember(memberId, updatedPartnerships, deletedPIds);
    showToast('تم حذف العضو');
  };

  const handleDeleteAllMembers = () => {
    if (!currentGroupId) return;
    const deletedM = db.members.filter((m) => m.groupId === currentGroupId);
    const deletedP = db.partnerships.filter((p) => p.groupId === currentGroupId);
    commitDB((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.groupId !== currentGroupId),
      partnerships: prev.partnerships.filter((p) => p.groupId !== currentGroupId),
    }));
    if (deletedM.length) {
      const mPatch: Record<string, null> = {};
      deletedM.forEach((m) => (mPatch[m.id] = null));
      // Best effort cloud cleanup
      deletedM.forEach((m) => cloudDeleteMember(m.id, [], []));
    }
    deletedP.forEach((p) => cloudDeletePartnership(p.id));
    showToast('تم مسح جميع أسماء الجروب');
  };

  const handleResetAbsenceCounter = () => {
    if (!currentGroup) return;
    const updated: Group = { ...currentGroup, absenceStartDate: currentDate };
    commitDB((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === updated.id ? updated : g)),
    }));
    cloudSaveGroup(updated);
    showToast(`تم تصفير العداد ليبدأ من ${toEnglishDigits(currentDate)}`);
  };

  const handleApplyRosterSync = (
    parsedGroups: ReturnType<typeof parseBulkRosterGroups>,
    autoPair: boolean,
    leftoverMembers: Member[],
    deleteLeftover: boolean
  ) => {
    if (!currentGroupId) return;
    const oldPIds = db.partnerships.filter((p) => p.groupId === currentGroupId).map((p) => p.id);
    const newMembersToSave: Member[] = [];
    const updatedMembersMap = new Map<string, Member>();
    const newPartnerships: Partnership[] = [];

    parsedGroups.forEach((pg) => {
      const groupMemberIds: string[] = [];
      pg.items.forEach((it) => {
        if (it.matchedMember) {
          const updated: Member = {
            ...it.matchedMember,
            name: it.name,
            recitationOnly: it.recitationOnly || it.matchedMember.recitationOnly,
          };
          updatedMembersMap.set(updated.id, updated);
          newMembersToSave.push(updated);
          groupMemberIds.push(updated.id);
        } else {
          const newM: Member = {
            id: uid('m'),
            groupId: currentGroupId,
            name: it.name,
            recitationOnly: it.recitationOnly,
          };
          updatedMembersMap.set(newM.id, newM);
          newMembersToSave.push(newM);
          groupMemberIds.push(newM.id);
        }
      });
      if (autoPair && pg.number !== null && groupMemberIds.length > 0) {
        newPartnerships.push({
          id: uid('p'),
          groupId: currentGroupId,
          number: pg.number,
          memberIds: groupMemberIds.slice(0, 3),
        });
      }
    });

    const deleteSet = new Set(deleteLeftover ? leftoverMembers.map((m) => m.id) : []);

    commitDB((prev) => {
      const nextMembers = prev.members
        .filter((m) => !deleteSet.has(m.id))
        .map((m) => updatedMembersMap.get(m.id) || m);
      newMembersToSave.forEach((m) => {
        if (!nextMembers.some((x) => x.id === m.id)) nextMembers.push(m);
      });
      const nextPartnerships = [
        ...prev.partnerships.filter((p) => p.groupId !== currentGroupId),
        ...newPartnerships,
      ];
      return {
        ...prev,
        members: nextMembers,
        partnerships: nextPartnerships,
      };
    });

    oldPIds.forEach((pid) => cloudDeletePartnership(pid));
    if (deleteLeftover && leftoverMembers.length) {
      leftoverMembers.forEach((m) => cloudDeleteMember(m.id, [], []));
    }
    cloudSaveBulkMembersAndPartners(newMembersToSave, newPartnerships);
    showToast('✅ تم تحديث وترتيب الكشف بنجاح مع حفظ جميع السجلات!');
  };

  /* ==================== Head Supervisor Operations ==================== */
  const handleHeadSaveGroup = (updatedGroup: Group) => {
    commitDB((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === updatedGroup.id ? updatedGroup : g)),
    }));
    cloudSaveGroup(updatedGroup);
  };

  const handleHeadCreateGroup = (newGroup: Group) => {
    commitDB((prev) => ({
      ...prev,
      groups: [...prev.groups, newGroup],
    }));
    cloudSaveGroup(newGroup);
    showToast(`تم إنشاء "${newGroup.name}" بنجاح`);
  };

  const handleHeadDeleteGroup = (groupId: string) => {
    const delM = db.members.filter((m) => m.groupId === groupId).map((m) => m.id);
    const delP = db.partnerships.filter((p) => p.groupId === groupId).map((p) => p.id);
    commitDB((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== groupId),
      members: prev.members.filter((m) => m.groupId !== groupId),
      partnerships: prev.partnerships.filter((p) => p.groupId !== groupId),
    }));
    cloudDeleteGroup(groupId, delM, delP);
    showToast('تم حذف الجروب');
  };

  const handleHeadSaveCredentials = (headName: string, headPass: string, schedPass: string) => {
    const nextHead = { name: headName, password: headPass };
    commitDB((prev) => ({
      ...prev,
      headSupervisor: nextHead,
      schedulesPassword: schedPass,
    }));
    cloudSaveHead(nextHead);
    cloudSaveSchedulesPassword(schedPass);
    showToast('تم تحديث بيانات وكلمات المرور بنجاح');
  };

  /* ==================== Schedules Save Operations ==================== */
  const handleSaveSchedulesPassword = (newPw: string) => {
    commitDB((prev) => ({ ...prev, schedulesPassword: newPw }));
    cloudSaveSchedulesPassword(newPw);
    showToast('🔐 تم تحديث باسورد الجداول وحفظه في السحابة!');
  };

  const handleSaveGroupSchedule = (
    groupId: string,
    plan: SchedulePlan,
    monthKey: string,
    monthSched: MonthSchedule
  ) => {
    commitDB((prev) => {
      const existingEntry = prev.schedules?.[groupId] || { plan: null, months: {} };
      const updatedEntry = {
        plan,
        months: {
          ...(existingEntry.months || {}),
          [monthKey]: monthSched,
        },
      };
      cloudSaveGroupSchedule(groupId, updatedEntry);
      return {
        ...prev,
        schedules: {
          ...(prev.schedules || {}),
          [groupId]: updatedEntry,
        },
      };
    });
  };

  /* ==================== Render Active Screen ==================== */
  const listeningPresentCount = listeningMembers.filter((m) => dayRecord.listening[m.id] === 'present').length;
  const recitationPresentCount = groupMembers.filter((m) => dayRecord.recitation[m.id] === 'present').length;
  const supNamesLabel =
    currentGroup?.supervisors?.map((s) => s.name).filter(Boolean).join(' ، ') || 'غير محدد';

  const listeningPct = listeningMembers.length ? Math.round((listeningPresentCount / listeningMembers.length) * 100) : 0;
  const recitationPct = groupMembers.length ? Math.round((recitationPresentCount / groupMembers.length) * 100) : 0;

  return (
    <div dir="rtl" className="min-h-screen text-slate-900 dark:text-slate-100">
      {screen === 'login' && (
        <LoginScreen
          db={db}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onLoginHead={handleLoginHead}
          onLoginGroup={handleLoginGroup}
          onCreateGroup={handleCreateGroupFromLogin}
          onOpenSchedules={() => handleOpenSchedules(null, 'login')}
          onOpenDownload={() => setDownloadOpen(true)}
          showToast={showToast}
        />
      )}

      {screen === 'head' && (
        <HeadDashboard
          db={db}
          currentDate={currentDate}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onSync={() => syncFromCloud(false)}
          onOpenSchedules={() => handleOpenSchedules(null, 'head')}
          onOpenDownload={() => setDownloadOpen(true)}
          onLogout={handleLogout}
          onOpenGroup={(gId) => {
            updateSession({ role: 'head', groupId: gId });
            setCurrentTab('listening');
            setScreen('app');
          }}
          onSaveGroup={handleHeadSaveGroup}
          onCreateGroup={handleHeadCreateGroup}
          onDeleteGroup={handleHeadDeleteGroup}
          onSaveCredentials={handleHeadSaveCredentials}
          onConfirm={setConfirmState}
          showToast={showToast}
        />
      )}

      {screen === 'schedules' && (
        <SchedulesScreen
          db={db}
          initialGroupId={schedInitialGroupId ?? currentGroupId}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onBack={() => {
            if (schedReturnScreen === 'app' && currentGroupId && currentGroup) setScreen('app');
            else if (schedReturnScreen === 'head' && session?.role === 'head') setScreen('head');
            else setScreen('login');
          }}
          onLock={() => {
            setSchedUnlocked(false);
            if (schedReturnScreen === 'app' && currentGroupId && currentGroup) setScreen('app');
            else if (schedReturnScreen === 'head' && session?.role === 'head') setScreen('head');
            else setScreen('login');
            showToast('🔒 تم قفل جزئية الجداول');
          }}
          onSync={() => syncFromCloud(false)}
          onSaveSchedulesPassword={handleSaveSchedulesPassword}
          onSaveGroupSchedule={handleSaveGroupSchedule}
          showToast={showToast}
        />
      )}

      {screen === 'app' && currentGroup && (
        <div className="min-h-screen flex flex-col">
          {/* Compact Sticky Top Bar (56px) */}
          <header className="sticky top-0 z-30 bg-emerald-800 dark:bg-[#0d221b] text-white border-b border-emerald-700/60 dark:border-emerald-900/60 shadow-sm">
            <div className="max-w-5xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AppLogo size={36} subtle />
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-extrabold truncate leading-tight">
                    {toEnglishDigits(currentGroup.name)}
                  </h1>
                  <p className="text-[11px] text-emerald-100/85 truncate">المشرفات: {supNamesLabel}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => syncFromCloud(false)}
                  aria-label="تحديث البيانات"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  aria-label={darkMode ? 'الوضع النهاري' : 'الوضع الليلي المريح'}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenSchedules(currentGroup.id, 'app')}
                  className="hidden sm:inline-flex min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold items-center gap-1.5 cursor-pointer"
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>الجداول</span>
                </button>
                {session?.role === 'head' && (
                  <button
                    type="button"
                    onClick={() => {
                      updateSession({ role: 'head', groupId: null });
                      setScreen('head');
                    }}
                    className="hidden sm:inline-flex min-h-[40px] px-3 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 text-xs font-bold items-center gap-1.5 cursor-pointer"
                  >
                    <Crown className="w-4 h-4" />
                    <span>كل الجروبات</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen(true)}
                  aria-label="المزيد من الخيارات"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 inline-flex items-center justify-center gap-1 text-xs font-bold cursor-pointer"
                >
                  <MoreVertical className="w-4 h-4" />
                  <span className="hidden sm:inline">القائمة</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Workspace Container */}
          <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-5 pt-3.5 pb-24 md:pb-8 space-y-3.5">
            {/* Collapsible Quick Guide Card */}
            {!guideDismissed && (
              <section className="rounded-2xl p-3.5 bg-amber-50/85 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-200">
                    💡 طريقة الاستخدام في 3 خطوات بسيطة
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      setGuideDismissed(true);
                      try {
                        localStorage.setItem(GUIDE_STORAGE_KEY, '1');
                      } catch {
                        // ignore
                      }
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#131f1b] border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-900 dark:text-amber-200 cursor-pointer"
                  >
                    فهمت، إخفاء 👍
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#131f1b]/80 border border-amber-200/70 dark:border-amber-900/40">
                    <strong className="text-emerald-800 dark:text-emerald-300">1. الاستماع:</strong> صوّري استطلاع الواتساب أو اكتبي الأسماء دفعة واحدة، أو اضغطي أمام كل اسم.
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#131f1b]/80 border border-amber-200/70 dark:border-amber-900/40">
                    <strong className="text-emerald-800 dark:text-emerald-300">2. التسميع:</strong> استخدمي التسجيل السريع بأرقام الكشف (مثل <code>1 3 5</code>) أو الأسماء دفعة واحدة.
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#131f1b]/80 border border-amber-200/70 dark:border-amber-900/40">
                    <strong className="text-emerald-800 dark:text-emerald-300">3. رسالة الواتساب:</strong> انسخي رسالة الغياب جاهزة — والإنذارات 🔴 تُحسب تلقائياً.
                  </div>
                </div>
              </section>
            )}

            {/* Date Picker + Horizontal 7-Day Thumb Scroller + Today's Stats */}
            <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">تاريخ المتابعة</div>
                  <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                    {formatArabicDate(currentDate)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {currentDate !== getTodayStr() && (
                    <button
                      type="button"
                      onClick={() => setCurrentDate(getTodayStr())}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold cursor-pointer"
                    >
                      اليوم
                    </button>
                  )}
                  <div className="relative flex items-center">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none" />
                    <input
                      type="date"
                      value={currentDate}
                      onChange={(e) => {
                        if (e.target.value) setCurrentDate(e.target.value);
                      }}
                      className="min-h-[40px] pr-8 pl-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0f1916] text-xs font-bold tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* 7-day thumb strip */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentDate((d) => shiftDateStr(d, -1))}
                  aria-label="اليوم السابق"
                  className="min-h-[48px] min-w-[36px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0f1916] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="flex-1 grid grid-cols-7 gap-1 overflow-x-auto no-scrollbar">
                  {dateStrip.map((dStr) => {
                    const { dayName, dayNum } = getShortDayChipParts(dStr);
                    const active = dStr === currentDate;
                    const isToday = dStr === getTodayStr();
                    return (
                      <button
                        key={dStr}
                        type="button"
                        onClick={() => setCurrentDate(dStr)}
                        className={`min-h-[48px] px-1 py-1 rounded-xl flex flex-col items-center justify-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white shadow-sm'
                            : isToday
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-50 dark:bg-[#0f1916] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-emerald-950/30'
                        }`}
                      >
                        <span className="text-[10px] font-bold leading-tight truncate max-w-full">
                          {dayName.replace('ال', '')}
                        </span>
                        <span className="text-xs font-extrabold tabular-nums mt-0.5">{dayNum}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentDate((d) => shiftDateStr(d, 1))}
                  aria-label="اليوم التالي"
                  className="min-h-[48px] min-w-[36px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0f1916] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              {/* Today's 3-stat compact bar */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/50 text-center">
                  <div className="text-sm sm:text-base font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums">
                    {toEnglishDigits(listeningPresentCount)} / {toEnglishDigits(listeningMembers.length)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">حضور الاستماع</div>
                  <div className="h-1.5 rounded-full bg-emerald-200/70 dark:bg-emerald-950 mt-1.5 overflow-hidden">
                    <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${listeningPct}%` }} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-900/50 text-center">
                  <div className="text-sm sm:text-base font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
                    {toEnglishDigits(recitationPresentCount)} / {toEnglishDigits(groupMembers.length)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">حضور التسميع</div>
                  <div className="h-1.5 rounded-full bg-amber-200/70 dark:bg-amber-950 mt-1.5 overflow-hidden">
                    <div className="h-full bg-amber-600 rounded-full transition-all" style={{ width: `${recitationPct}%` }} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200/80 dark:border-emerald-900/50 text-center flex flex-col justify-center">
                  <div className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100 tabular-nums">
                    {toEnglishDigits(groupMembers.length)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">إجمالي الأعضاء</div>
                </div>
              </div>
            </section>

            {/* 3+ Day Absence Auto Follow-Up Alert */}
            {followUpItems.length > 0 && (
              <button
                type="button"
                onClick={() => setFollowUpOpen(true)}
                className="w-full rounded-2xl p-3.5 bg-gradient-to-l from-red-50 to-amber-50 dark:from-red-950/40 dark:to-amber-950/30 border border-red-200 dark:border-red-900/60 shadow-sm flex items-center justify-between gap-3 text-right hover:brightness-[0.98] transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-red-900 dark:text-red-200 truncate">
                      رسائل متابعة واتساب ({toEnglishDigits(followUpItems.length)} عضوة)
                    </div>
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                      متابعة الغياب (٣ متتالي / ٤ متفرق) والأعذار (٤+ أيام)
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-extrabold shrink-0">
                  فتح الرسائل
                </span>
              </button>
            )}

            {/* Desktop Horizontal Tabs */}
            <nav
              className="hidden md:grid grid-cols-4 gap-2 p-1.5 rounded-2xl bg-white dark:bg-[#131f1b] border border-slate-200/80 dark:border-emerald-900/50 shadow-sm"
              aria-label="أقسام المتابعة"
            >
              {(
                [
                  { id: 'listening', label: 'الاستماع', icon: Headphones },
                  { id: 'recitation', label: 'التسميع', icon: BookOpen },
                  { id: 'dashboard', label: 'الداشبورد', icon: BarChart3 },
                  { id: 'manage', label: 'الأعضاء', icon: Users },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = currentTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCurrentTab(tab.id)}
                    className={`min-h-[46px] rounded-xl font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Active Tab Panel */}
            {currentTab === 'listening' && (
              <ListeningTab
                listeningMembers={listeningMembers}
                dayListening={dayRecord.listening}
                getAbsCount={(mId) => getAbsenceCount(db, currentGroup.id, mId, 'listening', currentDate)}
                onSetStatus={handleSetListeningStatus}
                onMarkAllPresent={() => handleMarkAllPresent('listening')}
                onMarkRemainingAbsent={() => handleMarkRemainingAbsent('listening')}
                onClearDay={() => handleClearDay('listening')}
                onApplyBatch={handleApplyListeningBatch}
                onCopyAbsence={() => handleCopyAbsence('listening')}
                onOpenOcr={() => setOcrOpen(true)}
                onOpenMemberDetail={(memberId) => setMemberDetailState({ memberId, scope: 'all' })}
                onConfirm={setConfirmState}
                showToast={showToast}
              />
            )}

            {currentTab === 'recitation' && (
              <RecitationTab
                members={groupMembers}
                partnerships={groupPartnerships}
                dayRecitation={dayRecord.recitation}
                getAbsCount={(mId) => getAbsenceCount(db, currentGroup.id, mId, 'recitation', currentDate)}
                onSetMemberStatus={handleSetRecitationMemberStatus}
                onTogglePartnership={handleTogglePartnership}
                onMarkAllPresent={() => handleMarkAllPresent('recitation')}
                onMarkRemainingAbsent={() => handleMarkRemainingAbsent('recitation')}
                onClearDay={() => handleClearDay('recitation')}
                onApplyUnified={handleApplyRecitationUnified}
                onCopyAbsence={() => handleCopyAbsence('recitation')}
                onOpenMemberDetail={(memberId) => setMemberDetailState({ memberId, scope: 'all' })}
                onConfirm={setConfirmState}
                showToast={showToast}
              />
            )}

            {currentTab === 'dashboard' && (
              <DashboardTab
                db={db}
                group={currentGroup}
                members={groupMembers}
                partnerships={groupPartnerships}
                currentDate={currentDate}
                periodMode={dashPeriodMode}
                onPeriodModeChange={setDashPeriodMode}
                monthValue={dashMonthValue}
                onMonthValueChange={setDashMonthValue}
                customStart={dashCustomStart}
                customEnd={dashCustomEnd}
                onCustomRangeChange={(start, end) => {
                  setDashCustomStart(start);
                  setDashCustomEnd(end);
                }}
                onOpenMemberDetail={(memberId, scopeMode) => setMemberDetailState({ memberId, scope: scopeMode })}
                showToast={showToast}
              />
            )}

            {currentTab === 'manage' && (
              <ManageMembersTab
                group={currentGroup}
                members={groupMembers}
                partnerships={groupPartnerships}
                currentDate={currentDate}
                followUpCount={followUpItems.length}
                getAbsCount={(mId, type) => getAbsenceCount(db, currentGroup.id, mId, type, currentDate)}
                onAddSingleMember={handleAddSingleMember}
                onEditMember={handleEditMember}
                onToggleRecitationOnly={handleToggleRecitationOnly}
                onDeleteMember={handleDeleteMember}
                onDeleteAllMembers={handleDeleteAllMembers}
                onResetAbsenceCounter={handleResetAbsenceCounter}
                onApplyRosterSync={handleApplyRosterSync}
                onCreatePartnership={handleCreatePartnership}
                onUpdatePartnerNumber={handleUpdatePartnerNumber}
                onDissolvePartnership={handleDissolvePartnership}
                onAssignSoloNumber={handleAssignSoloNumber}
                onAddPartnersToCard={handleAddPartnersToCard}
                onCopyAbsence={handleCopyAbsence}
                onOpenWeeklyStars={() => setWeeklyStarsOpen(true)}
                onOpenFollowUp={() => setFollowUpOpen(true)}
                onConfirm={setConfirmState}
                showToast={showToast}
              />
            )}
          </main>

          {/* Mobile Fixed Bottom Tab Bar (Thumb Zone) */}
          <nav
            className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0f1916]/95 backdrop-blur-md border-t border-slate-200 dark:border-emerald-900/60 pb-safe shadow-[0_-4px_18px_rgba(0,0,0,0.06)]"
            aria-label="التنقل الرئيسي"
          >
            <div className="grid grid-cols-4 max-w-xl mx-auto">
              {(
                [
                  { id: 'listening', label: 'الاستماع', icon: Headphones },
                  { id: 'recitation', label: 'التسميع', icon: BookOpen },
                  { id: 'dashboard', label: 'الداشبورد', icon: BarChart3 },
                  { id: 'manage', label: 'الأعضاء', icon: Users },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = currentTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCurrentTab(tab.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`min-h-[58px] py-1.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                      active
                        ? 'text-emerald-700 dark:text-emerald-300 font-extrabold'
                        : 'text-slate-500 dark:text-slate-400 font-semibold'
                    }`}
                  >
                    <span
                      className={`px-3 py-1 rounded-xl transition-colors ${
                        active ? 'bg-emerald-100/90 dark:bg-emerald-900/60' : ''
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] leading-none">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Quick Actions Menu Bottom Sheet */}
          <BottomSheet
            open={moreMenuOpen}
            onClose={() => setMoreMenuOpen(false)}
            title="القائمة والإعدادات"
            subtitle={toEnglishDigits(currentGroup.name)}
            maxWidthClass="sm:max-w-md"
          >
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleOpenSchedules(currentGroup.id, 'app')}
                className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 font-bold text-sm flex items-center gap-3 cursor-pointer"
              >
                <CalendarDays className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
                <span>الجداول الشهرية الهجرية</span>
              </button>

              {switchableGroups.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setSwitchGroupOpen(true);
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 font-bold text-sm flex items-center gap-3 cursor-pointer"
                >
                  <Repeat className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
                  <span>تبديل الجروب</span>
                </button>
              )}

              {session?.role === 'head' && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    updateSession({ role: 'head', groupId: null });
                    setScreen('head');
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900/50 font-bold text-sm flex items-center gap-3 cursor-pointer"
                >
                  <Crown className="w-5 h-5 text-amber-600 dark:text-amber-300" />
                  <span>العودة للوحة المشرف الرئيسي</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setGuideDismissed((d) => {
                    const next = !d;
                    try {
                      if (next) localStorage.setItem(GUIDE_STORAGE_KEY, '1');
                      else localStorage.removeItem(GUIDE_STORAGE_KEY);
                    } catch {
                      // ignore
                    }
                    return next;
                  });
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 font-bold text-sm flex items-center gap-3 cursor-pointer"
              >
                <HelpCircle className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
                <span>{guideDismissed ? 'إظهار شرح الاستخدام' : 'إخفاء شرح الاستخدام'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setDownloadOpen(true);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 font-bold text-sm flex items-center gap-3 cursor-pointer"
              >
                <Smartphone className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
                <span>تثبيت التطبيق على الهاتف</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setDarkMode((d) => !d);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 font-bold text-sm flex items-center gap-3 cursor-pointer"
              >
                {darkMode ? (
                  <Sun className="w-5 h-5 text-amber-500" />
                ) : (
                  <Moon className="w-5 h-5 text-emerald-700" />
                )}
                <span>{darkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي المريح'}</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[48px] px-4 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 font-bold text-sm flex items-center gap-3 cursor-pointer"
              >
                <LogOut className="w-5 h-5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </BottomSheet>

          {/* Switch Group Bottom Sheet */}
          <BottomSheet
            open={switchGroupOpen}
            onClose={() => setSwitchGroupOpen(false)}
            title="تبديل الجروب"
            subtitle="اختاري الجروب الذي تريدين متابعته"
            maxWidthClass="sm:max-w-md"
          >
            <div className="space-y-2">
              {switchableGroups.map((g) => {
                const isCurrent = g.id === currentGroup.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSwitchGroupOpen(false);
                      if (session) {
                        updateSession({ ...session, groupId: g.id, groupName: g.name });
                      }
                      showToast(`تم التبديل إلى ${g.name}`);
                    }}
                    className={`w-full min-h-[48px] px-4 rounded-xl border text-right font-bold text-sm flex items-center justify-between cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-slate-50 dark:bg-[#0f1916] border-slate-200 dark:border-emerald-900/60 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <span>{toEnglishDigits(g.name)}</span>
                    {isCurrent && <span className="text-xs">الحالي</span>}
                  </button>
                );
              })}
            </div>
          </BottomSheet>

          {/* Feature Bottom Sheets */}
          <OcrBottomSheet
            open={ocrOpen}
            onClose={() => setOcrOpen(false)}
            listeningMembers={listeningMembers}
            onApply={handleApplyOcr}
            showToast={showToast}
          />

          <WeeklyStarsSheet
            open={weeklyStarsOpen}
            onClose={() => setWeeklyStarsOpen(false)}
            db={db}
            members={groupMembers}
            currentDate={currentDate}
            showToast={showToast}
          />

          <FollowUpWhatsAppSheet
            open={followUpOpen}
            onClose={() => setFollowUpOpen(false)}
            db={db}
            group={currentGroup}
            members={groupMembers}
            currentDate={currentDate}
            onSaveMemberPhone={handleSaveMemberPhone}
            showToast={showToast}
          />

          <MemberDetailSheet
            memberId={memberDetailState?.memberId || null}
            onClose={() => setMemberDetailState(null)}
            db={db}
            group={currentGroup}
            members={groupMembers}
            partnerships={groupPartnerships}
            currentDate={currentDate}
            initialScopeMode={memberDetailState?.scope || 'all'}
            dashPeriodMode={dashPeriodMode}
            dashMonthValue={dashMonthValue}
            dashCustomStart={dashCustomStart}
            dashCustomEnd={dashCustomEnd}
          />
        </div>
      )}

      {/* Shared App-wide Sheets */}
      <SchedulesAuthSheet
        open={schedAuthOpen}
        onClose={() => setSchedAuthOpen(false)}
        expectedPassword={db.schedulesPassword || '123'}
        onSuccess={() => {
          setSchedUnlocked(true);
          setSchedAuthOpen(false);
          setSchedReturnScreen(pendingSchedTarget.from);
          setSchedInitialGroupId(pendingSchedTarget.groupId);
          setScreen('schedules');
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }}
        showToast={showToast}
      />

      <DownloadSheet
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        deferredPrompt={deferredPrompt}
        onInstallClick={async () => {
          if (!deferredPrompt) return;
          await deferredPrompt.prompt();
          await deferredPrompt.userChoice;
          setDeferredPrompt(null);
        }}
      />

      <ConfirmSheet state={confirmState} onClose={() => setConfirmState(null)} />

      {/* Scroll-to-Top Floating Button */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="العودة للأعلى"
          className="no-print fixed left-4 bottom-20 md:bottom-6 z-30 w-11 h-11 rounded-full bg-emerald-800 dark:bg-emerald-700 text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] px-4 py-2.5 rounded-xl bg-slate-900/95 dark:bg-emerald-950/95 text-white border border-slate-700/60 dark:border-emerald-700/70 shadow-xl text-xs sm:text-sm font-bold text-center animate-fade-in pointer-events-none"
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
