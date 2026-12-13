import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronDown,
  Copy,
  Hash,
  Headphones,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ConfirmDialogState, Group, Member, Partnership } from '../types';
import {
  arabicIncludes,
  buildRosterCopyText,
  compareArabic,
  copyToClipboard,
  nameSimilarity,
  normalizeArabicText,
  parseBulkRosterGroups,
  parseMemberNameAndFlags,
  toEnglishDigits,
} from '../utils/arabic';

interface PendingRosterSync {
  parsedGroups: ReturnType<typeof parseBulkRosterGroups>;
  autoPair: boolean;
  leftoverMembers: Member[];
  matchedCount: number;
  renamedItems: Array<{ oldName: string; newName: string }>;
  newItemsCount: number;
  newNamesPreview: string[];
  dupNums: string[];
}

interface ManageMembersTabProps {
  group: Group;
  members: Member[];
  partnerships: Partnership[];
  currentDate: string;
  followUpCount: number;
  getAbsCount: (memberId: string, type: 'listening' | 'recitation') => number;
  onAddSingleMember: (name: string, recitationOnly: boolean, phone?: string) => void;
  onEditMember: (memberId: string, newName: string, recitationOnly?: boolean, phone?: string) => void;
  onToggleRecitationOnly: (memberId: string) => void;
  onDeleteMember: (memberId: string) => void;
  onDeleteAllMembers: () => void;
  onResetAbsenceCounter: () => void;
  onApplyRosterSync: (
    parsedGroups: ReturnType<typeof parseBulkRosterGroups>,
    autoPair: boolean,
    leftoverMembers: Member[],
    deleteLeftover: boolean
  ) => void;
  onCreatePartnership: (memberIds: string[], num: number) => void;
  onUpdatePartnerNumber: (pId: string, num: number) => void;
  onDissolvePartnership: (pId: string) => void;
  onAssignSoloNumber: (memberId: string, num: number) => void;
  onAddPartnersToCard: (pId: string, addedMemberIds: string[]) => void;
  onCopyAbsence: (type: 'listening' | 'recitation') => void;
  onOpenWeeklyStars: () => void;
  onOpenFollowUp: () => void;
  onConfirm: (cfg: ConfirmDialogState) => void;
  showToast: (msg: string) => void;
}

export const ManageMembersTab: React.FC<ManageMembersTabProps> = ({
  group,
  members,
  partnerships,
  currentDate,
  followUpCount,
  getAbsCount,
  onAddSingleMember,
  onEditMember,
  onToggleRecitationOnly,
  onDeleteMember,
  onDeleteAllMembers,
  onResetAbsenceCounter,
  onApplyRosterSync,
  onCreatePartnership,
  onUpdatePartnerNumber,
  onDissolvePartnership,
  onAssignSoloNumber,
  onAddPartnersToCard,
  onCopyAbsence,
  onOpenWeeklyStars,
  onOpenFollowUp,
  onConfirm,
  showToast,
}) => {
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkAutoPair, setBulkAutoPair] = useState(true);
  const [pendingSync, setPendingSync] = useState<PendingRosterSync | null>(null);
  const [deleteLeftover, setDeleteLeftover] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [editPhoneVal, setEditPhoneVal] = useState('');

  // Partner builder & management state (moved from RecitationTab)
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedForPartner, setSelectedForPartner] = useState<string[]>([]);
  const [builderNum, setBuilderNum] = useState('');
  const [partnersManageOpen, setPartnersManageOpen] = useState(false);
  const [editingPartnerNumId, setEditingPartnerNumId] = useState<string | null>(null);
  const [editPartnerNumVal, setEditPartnerNumVal] = useState('');
  const [addingPartnerPId, setAddingPartnerPId] = useState<string | null>(null);
  const [addingSelectedIds, setAddingSelectedIds] = useState<string[]>([]);
  const [addingSearchQ, setAddingSearchQ] = useState('');
  const [assigningSoloId, setAssigningSoloId] = useState<string | null>(null);
  const [soloNumVal, setSoloNumVal] = useState('');

  const sortedPartnerships = useMemo(
    () => [...partnerships].sort((a, b) => (a.number || 999) - (b.number || 999)),
    [partnerships]
  );

  const memberMap = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members]);

  const { numberedIds, multiPairedIds, soloNumByMemberId, nextNum } = useMemo(() => {
    const validIds = new Set(members.map((m) => m.id));
    const nIds = new Set<string>();
    const mIds = new Set<string>();
    const sNum: Record<string, number> = {};
    let maxN = 0;
    sortedPartnerships.forEach((p, idx) => {
      const pNum = p.number || idx + 1;
      if (pNum > maxN) maxN = pNum;
      const valid = (p.memberIds || []).filter((id) => validIds.has(id));
      valid.forEach((id) => nIds.add(id));
      if (valid.length >= 2) valid.forEach((id) => mIds.add(id));
      else if (valid.length === 1) sNum[valid[0]] = pNum;
    });
    return { numberedIds: nIds, multiPairedIds: mIds, soloNumByMemberId: sNum, nextNum: maxN + 1 };
  }, [members, sortedPartnerships]);

  const noPartnerMembers = useMemo(
    () => members.filter((m) => !multiPairedIds.has(m.id)).sort((a, b) => compareArabic(a.name, b.name)),
    [members, multiPairedIds]
  );

  const unnumberedMembers = useMemo(
    () => members.filter((m) => !numberedIds.has(m.id)).sort((a, b) => compareArabic(a.name, b.name)),
    [members, numberedIds]
  );

  const pNumMap = useMemo(() => {
    const map: Record<string, { n: number; c: number; mIdx: number }> = {};
    sortedPartnerships.forEach((p, idx) => {
      const n = p.number || idx + 1;
      const c = (p.memberIds || []).length;
      (p.memberIds || []).forEach((id, mIdx) => {
        map[id] = { n, c, mIdx };
      });
    });
    return map;
  }, [sortedPartnerships]);

  const orderedMembers = useMemo(() => {
    return [...members].sort((a, b) => {
      const pa = pNumMap[a.id];
      const pb = pNumMap[b.id];
      if (pa && pb) return pa.n - pb.n || pa.mIdx - pb.mIdx;
      if (pa) return -1;
      if (pb) return 1;
      return 0;
    });
  }, [members, pNumMap]);

  const visibleMembers = useMemo(
    () => (searchQ.trim() ? orderedMembers.filter((m) => arabicIncludes(m.name, searchQ)) : orderedMembers),
    [orderedMembers, searchQ]
  );

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseMemberNameAndFlags(newName);
    if (!parsed.name) return showToast('اكتب اسم العضو أولاً');
    onAddSingleMember(parsed.name, parsed.recitationOnly, newPhone.trim());
    setNewName('');
    setNewPhone('');
  };

  const handlePreviewSync = () => {
    if (!bulkText.trim()) return showToast('الصق الكشف المعدّل أولاً');
    const parsedGroups = parseBulkRosterGroups(bulkText, bulkAutoPair, 1);
    const allItems = parsedGroups.flatMap((pg) => pg.items);
    if (!allItems.length) return showToast('لم يتم العثور على أسماء صالحة في الكشف');

    const usedIds = new Set<string>();
    allItems.forEach((it) => {
      const normNew = normalizeArabicText(it.name);
      const exact = members.find((m) => !usedIds.has(m.id) && normalizeArabicText(m.name) === normNew);
      if (exact) {
        it.matchedMember = exact;
        usedIds.add(exact.id);
      }
    });

    allItems.forEach((it) => {
      if (it.matchedMember) return;
      const normNew = normalizeArabicText(it.name);
      const newWords = normNew.split(' ').filter(Boolean);
      let bestM: Member | null = null;
      let bestScore = 0;
      let secondScore = 0;
      members.forEach((m) => {
        if (usedIds.has(m.id)) return;
        const normOld = normalizeArabicText(m.name);
        const oldWords = normOld.split(' ').filter(Boolean);
        let sc = nameSimilarity(normNew, normOld);
        if (newWords.length >= 2 && oldWords.length >= 2) {
          const minLen = Math.min(newWords.length, oldWords.length);
          if (newWords.slice(0, minLen).every((w, i) => w === oldWords[i])) sc = Math.max(sc, 0.9);
        }
        if (sc > bestScore) {
          secondScore = bestScore;
          bestScore = sc;
          bestM = m;
        } else if (sc > secondScore) {
          secondScore = sc;
        }
      });
      if (bestM && bestScore >= 0.86 && (bestScore - secondScore >= 0.08 || bestScore >= 0.94)) {
        const chosen = bestM as Member;
        it.matchedMember = chosen;
        usedIds.add(chosen.id);
      }
    });

    const matchedItems = allItems.filter((it) => it.matchedMember);
    const renamedItems = matchedItems
      .filter((it) => it.name !== it.matchedMember?.name)
      .map((it) => ({ oldName: it.matchedMember?.name || '', newName: it.name }));
    const newItems = allItems.filter((it) => !it.matchedMember);
    const leftoverMembers = members.filter((m) => !usedIds.has(m.id));
    const numCounts: Record<number, number> = {};
    parsedGroups.forEach((pg) => {
      if (pg.number !== null) numCounts[pg.number] = (numCounts[pg.number] || 0) + 1;
    });
    const dupNums = Object.keys(numCounts).filter((k) => numCounts[Number(k)] > 1);

    setDeleteLeftover(false);
    setPendingSync({
      parsedGroups,
      autoPair: bulkAutoPair,
      leftoverMembers,
      matchedCount: matchedItems.length,
      renamedItems,
      newItemsCount: newItems.length,
      newNamesPreview: newItems.map((it) => it.name),
      dupNums,
    });
  };

  const confirmApplySync = () => {
    if (!pendingSync) return;
    const exec = () => {
      onApplyRosterSync(pendingSync.parsedGroups, pendingSync.autoPair, pendingSync.leftoverMembers, deleteLeftover);
      setBulkText('');
      setPendingSync(null);
    };
    if (deleteLeftover && pendingSync.leftoverMembers.length) {
      onConfirm({
        title: 'حذف العضوات غير المذكورات',
        message: `سيتم حذف ${pendingSync.leftoverMembers.length} عضوة غير مذكورة في الكشف الجديد نهائياً. هل أنتِ متأكدة؟`,
        confirmLabel: 'نعم، حذف وتحديث',
        danger: true,
        onConfirm: exec,
      });
    } else {
      exec();
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Export Messages, WhatsApp Follow-Up & Weekly Stars */}
      <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-2.5">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
          رسائل الغياب ومتابعة الغائبات ومثابرات الإسبوع
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onCopyAbsence('listening')}
            className="min-h-[46px] px-4 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>نسخ غياب الاستماع</span>
          </button>
          <button
            type="button"
            onClick={() => onCopyAbsence('recitation')}
            className="min-h-[46px] px-4 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>نسخ غياب التسميع</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenFollowUp}
          className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>رسائل واتساب للغائبات (٣ متتالي / ٤ متفرق) والأعذار (٤+ أيام)</span>
          {followUpCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-500 text-white text-xs font-extrabold tabular-nums">
              {toEnglishDigits(followUpCount)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenWeeklyStars}
          className="w-full min-h-[48px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <Award className="w-4 h-4" />
          <span>مثابرات الإسبوع (الملتزمات طوال الأسبوع)</span>
        </button>
      </section>

      {/* Partner Builder & Management (Moved from RecitationTab) */}
      <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              تكوين وإدارة الرفقاء في التسميع
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              كوّني مجموعات رفقاء جدد (ثنائي أو ثلاثي) أو عدّلي أرقام الكشف من هنا.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !builderOpen;
              setBuilderOpen(next);
              if (next) {
                setSelectedForPartner([]);
                setBuilderNum(String(nextNum));
              }
            }}
            className={`min-h-[44px] px-4 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer ${
              builderOpen
                ? 'bg-emerald-900 text-white'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>تكوين رفقاء جدد</span>
          </button>
        </div>

        {/* Partner Builder */}
        {builderOpen && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 space-y-2.5 animate-fade-in">
            <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
              حددي 1 (فردي برقم كشف) أو 2 أو 3 أفراد (المحدد حالياً: {selectedForPartner.length} / 3):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-1">
              {!noPartnerMembers.length ? (
                <p className="col-span-full text-xs text-slate-500">جميع الأعضاء لديهم رفقاء بالفعل.</p>
              ) : (
                noPartnerMembers.map((m) => {
                  const isSel = selectedForPartner.includes(m.id);
                  const soloNum = soloNumByMemberId[m.id];
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (isSel) setSelectedForPartner((prev) => prev.filter((id) => id !== m.id));
                        else if (selectedForPartner.length >= 3) showToast('الحد الأقصى هو 3 أفراد');
                        else setSelectedForPartner((prev) => [...prev, m.id]);
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-right text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                        isSel
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-white dark:bg-[#0f1916] border-slate-200 dark:border-emerald-900/60'
                      }`}
                    >
                      <span className="truncate">
                        {isSel ? '☑️ ' : '⬜ '}
                        {m.name}
                      </span>
                      {soloNum && (
                        <span className={`text-[11px] ${isSel ? 'text-emerald-100' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          #{soloNum}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-emerald-900 dark:text-emerald-300">رقم الكشف:</label>
              <input
                type="number"
                min={1}
                value={builderNum}
                onChange={(e) => setBuilderNum(e.target.value)}
                className="w-24 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm font-bold"
              />
              <button
                type="button"
                onClick={() => {
                  if (selectedForPartner.length < 1 || selectedForPartner.length > 3) {
                    return showToast('حددي عضواً واحداً (فردي) أو 2 إلى 3 رفقاء');
                  }
                  const val = builderNum.trim() ? parseInt(toEnglishDigits(builderNum), 10) : nextNum;
                  if (!val || val < 1) return showToast('أدخل رقم كشف صحيح');
                  const oldSoloIds = new Set(
                    sortedPartnerships
                      .filter((p) => (p.memberIds || []).length <= 1 && p.memberIds.some((id) => selectedForPartner.includes(id)))
                      .map((p) => p.id)
                  );
                  if (sortedPartnerships.some((p) => !oldSoloIds.has(p.id) && Number(p.number) === val)) {
                    return showToast(`رقم ${val} مستخدم بالفعل في الكشف، اختاري رقماً آخر`);
                  }
                  onCreatePartnership(selectedForPartner, val);
                  setBuilderOpen(false);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white font-bold text-xs cursor-pointer"
              >
                حفظ الرقم / الرفقاء
              </button>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Existing Partnerships Management Accordion */}
        <div className="pt-1 border-t border-slate-100 dark:border-emerald-900/40">
          <button
            type="button"
            onClick={() => setPartnersManageOpen((v) => !v)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                إدارة الرفقاء الحاليين ({toEnglishDigits(sortedPartnerships.length)})
                {unnumberedMembers.length > 0 ? ` · بدون رقم كشف: ${toEnglishDigits(unnumberedMembers.length)}` : ''}
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${partnersManageOpen ? 'rotate-180' : ''}`} />
          </button>

          {partnersManageOpen && (
            <div className="mt-2.5 space-y-2.5 animate-fade-in">
              {sortedPartnerships.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-3">لا توجد مجموعات رفقاء مكونة بعد.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {sortedPartnerships.map((p, idx) => {
                    const pNum = p.number || idx + 1;
                    const valid = (p.memberIds || []).map((id) => memberMap[id]).filter(Boolean);
                    if (!valid.length) return null;
                    const isSolo = valid.length === 1;
                    const isEditingNum = editingPartnerNumId === p.id;
                    const isAdding = isSolo && addingPartnerPId === p.id;

                    const addCandidates = isAdding
                      ? members
                          .filter(
                            (m) =>
                              !multiPairedIds.has(m.id) &&
                              !(p.memberIds || []).includes(m.id) &&
                              arabicIncludes(m.name, addingSearchQ)
                          )
                          .sort((a, b) => compareArabic(a.name, b.name))
                      : [];

                    return (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-slate-50/80 dark:bg-[#0f1916] border border-slate-200 dark:border-emerald-900/50 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          {isEditingNum ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                value={editPartnerNumVal}
                                onChange={(e) => setEditPartnerNumVal(e.target.value)}
                                className="w-20 min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const v = parseInt(toEnglishDigits(editPartnerNumVal), 10);
                                  if (!v || v < 1) return showToast('أدخل رقماً صحيحاً');
                                  if (sortedPartnerships.some((x) => x.id !== p.id && Number(x.number) === v)) {
                                    return showToast(`رقم ${v} مستخدم بالفعل في الكشف`);
                                  }
                                  onUpdatePartnerNumber(p.id, v);
                                  setEditingPartnerNumId(null);
                                }}
                                className="min-h-[36px] px-2.5 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                              >
                                حفظ
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPartnerNumId(null)}
                                className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-800 text-white text-xs font-extrabold tabular-nums">
                                <Hash className="w-3 h-3" />
                                <span>{isSolo ? `رقم ${pNum}` : `رفقاء ${pNum}`}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingPartnerPId(null);
                                  setEditingPartnerNumId(p.id);
                                  setEditPartnerNumVal(String(pNum));
                                }}
                                className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>رقم</span>
                              </button>
                              {isSolo && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isAdding) setAddingPartnerPId(null);
                                    else {
                                      setEditingPartnerNumId(null);
                                      setAddingPartnerPId(p.id);
                                      setAddingSelectedIds([]);
                                      setAddingSearchQ('');
                                    }
                                  }}
                                  className="min-h-[32px] px-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <UserPlus className="w-3 h-3" />
                                  <span>إضافة رفيقة</span>
                                </button>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onConfirm({
                                title: isSolo ? 'إزالة رقم الكشف' : 'فك ارتباط الرفقاء',
                                message: isSolo
                                  ? 'هل تريد إزالة رقم الكشف عن هذا العضو؟'
                                  : 'هل تريد فك ارتباط هؤلاء الرفقاء؟',
                                confirmLabel: 'نعم',
                                danger: true,
                                onConfirm: () => {
                                  if (addingPartnerPId === p.id) setAddingPartnerPId(null);
                                  onDissolvePartnership(p.id);
                                },
                              })
                            }
                            className="min-h-[32px] px-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 text-[11px] font-bold cursor-pointer"
                          >
                            {isSolo ? 'إزالة الرقم' : 'فك'}
                          </button>
                        </div>

                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {valid.map((m) => m.name).join(' · ')}
                        </div>

                        {isAdding && (
                          <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
                            <input
                              type="text"
                              value={addingSearchQ}
                              onChange={(e) => setAddingSearchQ(e.target.value)}
                              placeholder="ابحث بالاسم لإضافتها..."
                              className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-xs"
                            />
                            <div className="grid grid-cols-1 gap-1 max-h-36 overflow-y-auto">
                              {!addCandidates.length ? (
                                <p className="text-xs text-slate-500">لا توجد عضوات بدون رفقاء حالياً.</p>
                              ) : (
                                addCandidates.map((m) => {
                                  const isSel = addingSelectedIds.includes(m.id);
                                  return (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() => {
                                        const maxAdd = Math.max(1, 3 - (p.memberIds || []).length);
                                        if (isSel) setAddingSelectedIds((prev) => prev.filter((id) => id !== m.id));
                                        else if (addingSelectedIds.length >= maxAdd) showToast('الحد الأقصى هو 3 أفراد');
                                        else setAddingSelectedIds((prev) => [...prev, m.id]);
                                      }}
                                      className={`min-h-[36px] px-2.5 rounded-lg border text-right text-xs font-bold flex items-center justify-between cursor-pointer ${
                                        isSel
                                          ? 'bg-emerald-700 text-white border-emerald-700'
                                          : 'bg-white dark:bg-[#0f1916] border-slate-200 dark:border-emerald-800'
                                      }`}
                                    >
                                      <span className="truncate">
                                        {isSel ? '☑️ ' : '⬜ '}
                                        {m.name}
                                      </span>
                                      {soloNumByMemberId[m.id] && <span>#{soloNumByMemberId[m.id]}</span>}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!addingSelectedIds.length) return showToast('اختاري عضوة واحدة على الأقل');
                                  onAddPartnersToCard(p.id, addingSelectedIds);
                                  setAddingPartnerPId(null);
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                              >
                                حفظ الإضافة ({addingSelectedIds.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setAddingPartnerPId(null)}
                                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {unnumberedMembers.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2">
                  <div className="text-xs font-extrabold text-amber-900 dark:text-amber-300">
                    أعضاء بدون رقم كشف حالياً ({toEnglishDigits(unnumberedMembers.length)}):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {unnumberedMembers.map((m) => (
                      <div
                        key={m.id}
                        className="p-2 rounded-lg bg-white dark:bg-[#131f1b] border border-amber-200/80 dark:border-emerald-900/50 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-bold truncate">{m.name}</span>
                        {assigningSoloId === m.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="number"
                              min={1}
                              value={soloNumVal}
                              onChange={(e) => setSoloNumVal(e.target.value)}
                              className="w-16 min-h-[32px] px-1.5 rounded-lg border border-slate-300 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-xs font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const v = soloNumVal ? parseInt(toEnglishDigits(soloNumVal), 10) : nextNum;
                                if (!v || v < 1) return showToast('أدخل رقم كشف صحيح');
                                if (sortedPartnerships.some((p) => Number(p.number) === v)) {
                                  return showToast(`رقم ${v} مستخدم بالفعل`);
                                }
                                onAssignSoloNumber(m.id, v);
                                setAssigningSoloId(null);
                              }}
                              className="min-h-[32px] px-2 rounded-lg bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setAssigningSoloId(null)}
                              className="min-h-[32px] px-2 rounded-lg border border-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAssigningSoloId(m.id);
                              setSoloNumVal(String(nextNum));
                            }}
                            className="min-h-[32px] px-2.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            إعطاء رقم كشف
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Add & Roster Sync */}
      <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
          إضافة أعضاء جدد وتحديث الكشف
        </h2>
        <form onSubmit={handleAddSingle} className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="اكتب اسم العضو الجديد..."
            className="min-w-0 min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
          />
          <input
            type="tel"
            dir="ltr"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="رقم الواتساب (اختياري)"
            className="min-w-0 min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm tabular-nums"
          />
          <button
            type="submit"
            className="min-h-[46px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة</span>
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 dark:border-emerald-900/40 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
              تحديث وترتيب كشف الأسماء دفعة واحدة:
            </span>
            <button
              type="button"
              onClick={async () => {
                if (!members.length) return showToast('لا يوجد أعضاء في الكشف الحالي لنسخهم');
                const ok = await copyToClipboard(buildRosterCopyText(members, sortedPartnerships));
                showToast(ok ? '✅ تم نسخ الكشف الحالي بنجاح!' : 'تعذر النسخ التلقائي');
              }}
              className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>نسخ الكشف الحالي</span>
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            الصق الكشف المرقّم مباشرة (مثل <code>1 🌹الاسم / 🍃الاسم</code>) لإعادة الترتيب أو إضافة الجدد مع الحفاظ على سجل الحضور والغياب وأرقام الهواتف.
          </p>
          <textarea
            dir="rtl"
            rows={4}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder="الصق الكشف هنا..."
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
          />
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[36px]">
            <input
              type="checkbox"
              checked={bulkAutoPair}
              onChange={(e) => setBulkAutoPair(e.target.checked)}
              className="w-4 h-4 accent-emerald-700"
            />
            <span>تكوين الرفقاء تلقائياً بأرقامهم (ثنائي / ثلاثي)</span>
          </label>
          <button
            type="button"
            onClick={handlePreviewSync}
            className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
          >
            معاينة وتحديث الكشف الحالي
          </button>

          {pendingSync && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0f1916] border border-slate-300 dark:border-emerald-800 space-y-2.5 text-xs">
              <div className="font-extrabold text-emerald-900 dark:text-emerald-300 text-sm">
                معاينة تحديث الكشف:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2 rounded-lg bg-white dark:bg-[#131f1b] border border-slate-200 dark:border-emerald-900/50">
                  مطابقة (يُحفظ سجلها): <strong>{pendingSync.matchedCount}</strong>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-[#131f1b] border border-slate-200 dark:border-emerald-900/50">
                  أسماء جديدة: <strong>{pendingSync.newItemsCount}</strong>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-[#131f1b] border border-slate-200 dark:border-emerald-900/50">
                  أرقام مجموعات:{' '}
                  <strong>
                    {pendingSync.autoPair ? pendingSync.parsedGroups.filter((pg) => pg.number !== null).length : 0}
                  </strong>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-[#131f1b] border border-slate-200 dark:border-emerald-900/50">
                  غير مذكورة بالكشف: <strong>{pendingSync.leftoverMembers.length}</strong>
                </div>
              </div>

              {pendingSync.dupNums.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 text-amber-900 dark:text-amber-200">
                  ⚠️ تنبيه: تكرار في أرقام الكشف ({pendingSync.dupNums.join('، ')}).
                </div>
              )}
              {pendingSync.newNamesPreview.length > 0 && (
                <div className="text-emerald-800 dark:text-emerald-300">
                  <strong>الأسماء الجديدة:</strong> {pendingSync.newNamesPreview.slice(0, 10).join('، ')}
                  {pendingSync.newNamesPreview.length > 10 ? ` (+${pendingSync.newNamesPreview.length - 10})` : ''}
                </div>
              )}
              {pendingSync.leftoverMembers.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-1.5 text-amber-950 dark:text-amber-200">
                  <div>
                    <strong>عضوات غير مذكورات ({pendingSync.leftoverMembers.length}):</strong>{' '}
                    {pendingSync.leftoverMembers.slice(0, 8).map((m) => m.name).join('، ')}
                    {pendingSync.leftoverMembers.length > 8 ? ` (+${pendingSync.leftoverMembers.length - 8})` : ''}
                  </div>
                  <label className="flex items-center gap-2 font-bold text-red-700 dark:text-red-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteLeftover}
                      onChange={(e) => setDeleteLeftover(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    <span>حذف العضوات غير المذكورات نهائياً (وإلا سيبقين بدون رقم كشف مع حفظ سجلهن)</span>
                  </label>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={confirmApplySync}
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  تأكيد وتحديث الكشف الآن
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSync(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-emerald-800 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Member List */}
      <section className="bg-white dark:bg-[#131f1b] rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-900/50 shadow-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
            قائمة أعضاء الجروب ({members.length})
          </h2>
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  title: 'تصفير عداد الغياب',
                  message: `هل تريد بدء حساب عداد الغياب (🔴) من تاريخ (${toEnglishDigits(currentDate)})؟`,
                  confirmLabel: 'تصفير العداد',
                  onConfirm: onResetAbsenceCounter,
                })
              }
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تصفير العداد</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!members.length) return showToast('القائمة فارغة بالفعل');
                onConfirm({
                  title: 'مسح جميع الأسماء',
                  message: `هل أنت متأكد من مسح جميع الأسماء في "${toEnglishDigits(group.name)}" (${members.length} عضو) نهائياً؟`,
                  confirmLabel: 'نعم، مسح الجميع',
                  danger: true,
                  onConfirm: onDeleteAllMembers,
                });
              }}
              className="min-h-[40px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح الجميع</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="ابحث عن اسم لتعديله أو إضافة رقمه..."
            className="w-full min-h-[44px] pr-9 pl-9 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
          />
          {searchQ && (
            <button
              type="button"
              onClick={() => setSearchQ('')}
              aria-label="مسح البحث"
              className="absolute left-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {group.absenceStartDate
            ? `يتم حساب الغياب المتتابع بدءاً من: ${toEnglishDigits(group.absenceStartDate)}`
            : 'يتم حساب الغياب المتتابع (يتصفر تلقائياً عند الحضور).'}
        </p>

        {!members.length ? (
          <div className="py-8 text-center text-sm text-slate-500 font-semibold">
            لا يوجد أعضاء في هذا الجروب بعد.
          </div>
        ) : !visibleMembers.length ? (
          <div className="py-8 text-center text-sm text-slate-500 font-semibold">
            لا توجد نتائج مطابقة للبحث «{searchQ}».
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-emerald-900/40">
            {visibleMembers.map((m, i) => {
              const lAbs = getAbsCount(m.id, 'listening');
              const rAbs = getAbsCount(m.id, 'recitation');
              const pInfo = pNumMap[m.id];

              if (editingId === m.id) {
                const saveEdit = () => {
                  const parsed = parseMemberNameAndFlags(editVal);
                  if (!parsed.name) return showToast('اكتب الاسم الجديد');
                  onEditMember(m.id, parsed.name, parsed.recitationOnly || undefined, editPhoneVal.trim());
                  setEditingId(null);
                };

                return (
                  <div key={m.id} className="py-3">
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 grid grid-cols-1 sm:grid-cols-[1fr_180px_auto_auto] gap-2">
                      <input
                        type="text"
                        autoFocus
                        value={editVal}
                        onChange={(e) => setEditVal(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit();
                        }}
                        placeholder="الاسم..."
                        className="min-w-0 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-sm font-bold"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={editPhoneVal}
                        onChange={(e) => setEditPhoneVal(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit();
                        }}
                        placeholder="رقم الواتساب (010...)"
                        className="min-w-0 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#0f1916] text-sm font-bold tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 bg-white dark:bg-[#131f1b] text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-slate-100">
                      {i + 1}. {m.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {pInfo ? (
                        <span>{pInfo.c === 1 ? `رقم كشف #${pInfo.n}` : `رفقاء #${pInfo.n}`}</span>
                      ) : null}
                      {m.recitationOnly ? (
                        <span className="text-amber-700 dark:text-amber-300 font-bold">· تسميع فقط</span>
                      ) : (
                        <span>
                          · استماع: {lAbs > 0 ? '🔴'.repeat(lAbs) : '0'} {lAbs > 2 ? '⚠️' : ''}
                        </span>
                      )}
                      <span>
                        · تسميع: {rAbs > 0 ? '🔴'.repeat(rAbs) : '0'} {rAbs > 2 ? '⚠️' : ''}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          m.phone ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <Phone className="w-3 h-3" />
                        <span dir="ltr">{m.phone ? toEnglishDigits(m.phone) : 'بدون رقم'}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(m.id);
                        setEditVal(m.name);
                        setEditPhoneVal(m.phone || '');
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>تعديل / رقم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleRecitationOnly(m.id)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {m.recitationOnly ? (
                        <>
                          <Headphones className="w-3.5 h-3.5" />
                          <span>تفعيل الاستماع</span>
                        </>
                      ) : (
                        <>
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>تسميع فقط</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirm({
                          title: 'حذف العضو',
                          message: `هل تريد حذف "${m.name}" من الجروب نهائياً؟`,
                          confirmLabel: 'نعم، حذف',
                          danger: true,
                          onConfirm: () => onDeleteMember(m.id),
                        })
                      }
                      aria-label={`حذف ${m.name}`}
                      className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-900/60 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
