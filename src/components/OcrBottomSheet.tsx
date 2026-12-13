import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type { AttendanceStatus, Member } from '../types';
import { arabicIncludes, normalizeArabicText, uid } from '../utils/arabic';
import {
  callAttendanceOcrApiWithRetry,
  cleanOcrLineToShortName,
  createBandCropBlob,
  fileToOcrSlicesForGemini,
  matchExtractedLinesToMembers,
  sliceAndPreprocessImageForOcr,
} from '../utils/ocr';
import { BottomSheet } from './BottomSheet';

interface OcrFileItem {
  id: string;
  file: File;
  url: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  lines: string[];
}

interface OcrBottomSheetProps {
  open: boolean;
  onClose: () => void;
  listeningMembers: Member[];
  onApply: (selectedIds: Set<string>, mode: 'present' | 'absent', markRestAbsent: boolean) => void;
  showToast: (msg: string) => void;
}

declare const Tesseract:
  | {
      createWorker: (
        lang: string,
        oem: number,
        opts?: { logger?: (m: { status?: string; progress?: number }) => void }
      ) => Promise<{
        setParameters: (p: Record<string, string>) => Promise<void>;
        recognize: (img: Blob) => Promise<{
          data?: { text?: string; lines?: Array<{ text?: string; bbox?: { y0: number; y1: number } }> };
        }>;
        terminate: () => Promise<void>;
      }>;
    }
  | undefined;

export const OcrBottomSheet: React.FC<OcrBottomSheetProps> = ({
  open,
  onClose,
  listeningMembers,
  onApply,
  showToast,
}) => {
  const [mode, setMode] = useState<'present' | 'absent'>('present');
  const [forceInvert, setForceInvert] = useState(false);
  const [files, setFiles] = useState<OcrFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [hasResults, setHasResults] = useState(false);
  const [filterQ, setFilterQ] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [matchedReasons, setMatchedReasons] = useState<Record<string, string>>({});
  const [matchedScores, setMatchedScores] = useState<Record<string, number>>({});
  const [unmatchedLines, setUnmatchedLines] = useState<string[]>([]);
  const [ambiguousMatches, setAmbiguousMatches] = useState<Array<{ line: string; candidates: Member[] }>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<OcrFileItem[]>([]);
  filesRef.current = files;

  useEffect(() => {
    if (!open) {
      filesRef.current.forEach((f) => {
        try {
          URL.revokeObjectURL(f.url);
        } catch {
          // ignore
        }
      });
      setFiles([]);
      setIsProcessing(false);
      setProgressPct(0);
      setProgressText('');
      setExtractedText('');
      setHasResults(false);
      setFilterQ('');
      setSelectedIds(new Set());
      setMatchedReasons({});
      setMatchedScores({});
      setUnmatchedLines([]);
      setAmbiguousMatches([]);
      setForceInvert(false);
      setMode('present');
    }
  }, [open]);

  const runMatching = (text: string) => {
    const res = matchExtractedLinesToMembers(text, listeningMembers);
    setSelectedIds(res.selectedIds);
    setMatchedReasons(res.matchedReasons);
    setMatchedScores(res.matchedScores);
    setUnmatchedLines(res.unmatchedLines);
    setAmbiguousMatches(res.ambiguousMatches);
  };

  const rebuildTextFromFiles = (items: OcrFileItem[]) => {
    const uniqueLines: string[] = [];
    const seen = new Set<string>();
    items.forEach((it) => {
      it.lines.forEach((l) => {
        const n = normalizeArabicText(l);
        if (n && !seen.has(n)) {
          seen.add(n);
          uniqueLines.push(l);
        }
      });
    });
    const joined = uniqueLines.join('\n');
    setExtractedText(joined);
    setHasResults(true);
    runMatching(joined);
  };

  const processPending = async (incomingFiles: OcrFileItem[], useInvert: boolean) => {
    if (isProcessing) return;
    const pending = incomingFiles.filter((f) => f.status === 'pending');
    if (!pending.length) return;
    setIsProcessing(true);
    setProgressPct(8);
    setProgressText('جاري تجهيز الصور للقراءة الذكية...');

    const working = [...incomingFiles];
    const updateStatus = (id: string, patch: Partial<OcrFileItem>) => {
      const idx = working.findIndex((x) => x.id === id);
      if (idx > -1) {
        working[idx] = { ...working[idx], ...patch };
        setFiles([...working]);
      }
    };

    try {
      const tesseractItems: OcrFileItem[] = [];
      if (!useInvert) {
        for (let i = 0; i < pending.length; i++) {
          const item = pending[i];
          updateStatus(item.id, { status: 'processing' });
          try {
            const slices = await fileToOcrSlicesForGemini(item.file);
            if (slices.length > 0) {
              const collectedNames: string[] = [];
              let anyOk = false;
              for (let sIdx = 0; sIdx < slices.length; sIdx++) {
                const pct = Math.max(
                  10,
                  Math.min(92, Math.round(((i + (sIdx + 0.5) / slices.length) / pending.length) * 90))
                );
                setProgressPct(pct);
                setProgressText(
                  slices.length > 1
                    ? `قراءة الجزء ${sIdx + 1} من ${slices.length} من الصورة...`
                    : pending.length > 1
                      ? `قراءة صورة ${i + 1} من ${pending.length}...`
                      : 'جاري قراءة الأسماء من الصورة...'
                );
                const res = await callAttendanceOcrApiWithRetry(slices[sIdx]);
                if (res.ok) {
                  anyOk = true;
                  res.names.forEach((n) => collectedNames.push(n));
                }
              }
              if (anyOk && collectedNames.length > 0) {
                const lines = collectedNames
                  .map((n) => cleanOcrLineToShortName(n) || String(n || '').trim())
                  .filter(Boolean);
                updateStatus(item.id, { status: 'done', lines });
                continue;
              }
            }
          } catch {
            // fallback to Tesseract
          }
          updateStatus(item.id, { status: 'pending' });
          tesseractItems.push(item);
        }
      } else {
        tesseractItems.push(...pending);
      }

      if (tesseractItems.length > 0) {
        if (typeof Tesseract === 'undefined') {
          tesseractItems.forEach((it) => updateStatus(it.id, { status: 'error' }));
          if (tesseractItems.length === pending.length) {
            showToast('⚠️ تعذر تحميل أداة قراءة الصور، تأكدي من الاتصال بالإنترنت');
            return;
          }
        } else {
          let curFileIdx = 0;
          let curSliceIdx = 0;
          let curSliceCount = 1;
          const worker = await Tesseract.createWorker('ara', 1, {
            logger: (m) => {
              if (m?.status === 'recognizing text') {
                const pct = Math.max(
                  8,
                  Math.min(
                    96,
                    Math.round(
                      ((curFileIdx + (curSliceIdx + (m.progress || 0)) / Math.max(1, curSliceCount)) /
                        tesseractItems.length) *
                        92
                    )
                  )
                );
                setProgressPct(pct);
                setProgressText(`جاري استخراج الأسماء... (${pct}%)`);
              } else if (m?.status) {
                setProgressText('جاري تجهيز القاموس العربي...');
              }
            },
          });

          const pass2Queue: Array<{
            fIdx: number;
            prep: Awaited<ReturnType<typeof sliceAndPreprocessImageForOcr>>;
            band: { y0: number; y1: number; x0: number; x1: number; veryDarkRatio: number };
          }> = [];
          const itemEntries: Array<Array<{ y: number; text: string }>> = tesseractItems.map(() => []);

          for (let fIdx = 0; fIdx < tesseractItems.length; fIdx++) {
            const item = tesseractItems[fIdx];
            curFileIdx = fIdx;
            updateStatus(item.id, { status: 'processing' });
            try {
              const prep = await sliceAndPreprocessImageForOcr(item.file, useInvert);
              curSliceCount = prep.slices.length;
              const coveredLines: Array<{ y0: number; y1: number }> = [];
              for (let sIdx = 0; sIdx < prep.slices.length; sIdx++) {
                curSliceIdx = sIdx;
                const sl = prep.slices[sIdx];
                const { data } = await worker.recognize(sl.blob);
                if (data && Array.isArray(data.lines) && data.lines.length) {
                  data.lines.forEach((l) => {
                    const txt = (l.text || '').trim();
                    if (!txt) return;
                    const ly0 = l.bbox ? sl.yStart - prep.pad + l.bbox.y0 : sl.yStart;
                    const ly1 = l.bbox ? sl.yStart - prep.pad + l.bbox.y1 : sl.yStart;
                    itemEntries[fIdx].push({ y: ly0, text: txt });
                    const arCount = (txt.match(/[\u0621-\u064A]/g) || []).length;
                    if (arCount >= 3 && l.bbox) coveredLines.push({ y0: ly0, y1: ly1 });
                  });
                } else {
                  String(data?.text || '')
                    .split(/\r?\n/)
                    .forEach((l, li) => {
                      if (l.trim()) itemEntries[fIdx].push({ y: sl.yStart + li, text: l });
                    });
                }
              }

              if (prep.fullCanvas && prep.bands.length) {
                const maxGapForSub = Math.max(28, Math.round(prep.targetH * 0.012));
                for (let bi = 0; bi < prep.bands.length; bi++) {
                  const b = prep.bands[bi];
                  const isCovered = coveredLines.some((cl) => Math.min(b.y1, cl.y1) - Math.max(b.y0, cl.y0) >= 8);
                  if (isCovered) continue;
                  const prevB = bi > 0 ? prep.bands[bi - 1] : null;
                  const isSubTimestamp =
                    prevB &&
                    b.y0 - prevB.y1 <= maxGapForSub &&
                    b.y1 - b.y0 < (prevB.y1 - prevB.y0) * 0.85 &&
                    b.x1 - b.x0 < 260 &&
                    b.veryDarkRatio < 0.25 &&
                    b.veryDarkRatio < prevB.veryDarkRatio * 0.45;
                  if (!isSubTimestamp) pass2Queue.push({ fIdx, prep, band: b });
                }
              }
              if (!pass2Queue.some((q) => q.fIdx === fIdx)) {
                itemEntries[fIdx].sort((a, b) => a.y - b.y);
                const lines = itemEntries[fIdx].map((e) => cleanOcrLineToShortName(e.text)).filter(Boolean);
                updateStatus(item.id, { status: 'done', lines });
              }
            } catch {
              updateStatus(item.id, { status: 'error' });
            }
          }

          if (pass2Queue.length) {
            setProgressText(`استعادة ${pass2Queue.length} سطر إضافي بدقة عالية...`);
            setProgressPct(96);
            await worker.setParameters({ tessedit_pageseg_mode: '7' });
            for (const q of pass2Queue) {
              if (!q.prep.fullCanvas) continue;
              const blob = await createBandCropBlob(q.prep.fullCanvas, q.band, 40);
              if (!blob) continue;
              const { data } = await worker.recognize(blob);
              const txt = (data?.text || '').trim();
              if (txt) itemEntries[q.fIdx].push({ y: q.band.y0, text: txt });
            }
            const touched = new Set(pass2Queue.map((q) => q.fIdx));
            touched.forEach((fIdx) => {
              const item = tesseractItems[fIdx];
              itemEntries[fIdx].sort((a, b) => a.y - b.y);
              const lines = itemEntries[fIdx].map((e) => cleanOcrLineToShortName(e.text)).filter(Boolean);
              updateStatus(item.id, { status: item.status === 'error' ? 'error' : 'done', lines });
            });
          }
          await worker.terminate();
        }
      }

      setProgressPct(100);
      rebuildTextFromFiles(working);
    } catch {
      showToast('❌ حدث خطأ أثناء قراءة الصور، تأكدي من وضوح الصور');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (!picked.length) return;
    const added: OcrFileItem[] = picked.map((file) => ({
      id: uid('img'),
      file,
      url: URL.createObjectURL(file),
      status: 'pending',
      lines: [],
    }));
    const next = [...files, ...added];
    setFiles(next);
    processPending(next, forceInvert);
  };

  const handleRemoveFile = (id: string) => {
    if (isProcessing) return showToast('انتظري حتى تنتهي القراءة الجارية أولاً');
    const target = files.find((f) => f.id === id);
    if (target) {
      try {
        URL.revokeObjectURL(target.url);
      } catch {
        // ignore
      }
    }
    const next = files.filter((f) => f.id !== id);
    setFiles(next);
    if (!next.length) {
      setExtractedText('');
      setHasResults(false);
      setSelectedIds(new Set());
      setMatchedReasons({});
      setMatchedScores({});
      setUnmatchedLines([]);
      setAmbiguousMatches([]);
    } else {
      rebuildTextFromFiles(next);
    }
  };

  const handleClearAll = () => {
    if (isProcessing) return showToast('انتظري حتى تنتهي القراءة الجارية أولاً');
    files.forEach((f) => {
      try {
        URL.revokeObjectURL(f.url);
      } catch {
        // ignore
      }
    });
    setFiles([]);
    setExtractedText('');
    setHasResults(false);
    setSelectedIds(new Set());
    setMatchedReasons({});
    setMatchedScores({});
    setUnmatchedLines([]);
    setAmbiguousMatches([]);
  };

  const sortedChecklist = useMemo(() => {
    return [...listeningMembers]
      .filter((m) => arabicIncludes(m.name, filterQ))
      .sort(
        (a, b) =>
          (selectedIds.has(a.id) ? 0 : 1) - (selectedIds.has(b.id) ? 0 : 1) ||
          normalizeArabicText(a.name).localeCompare(normalizeArabicText(b.name), 'ar')
      );
  }, [listeningMembers, filterQ, selectedIds]);

  const pickAmbiguous = (memberId: string, lineText: string) => {
    setSelectedIds((prev) => new Set(prev).add(memberId));
    setMatchedReasons((prev) => ({ ...prev, [memberId]: lineText }));
    setMatchedScores((prev) => ({ ...prev, [memberId]: 1 }));
    const normL = normalizeArabicText(lineText);
    setAmbiguousMatches((prev) => prev.filter((a) => normalizeArabicText(a.line) !== normL));
  };

  const toggleMember = (mId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(mId)) next.delete(mId);
      else next.add(mId);
      return next;
    });
  };

  const footerContent = hasResults ? (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => {
          if (!selectedIds.size) return showToast('حددي اسماً واحداً على الأقل للاعتماد');
          onApply(selectedIds, mode, false);
        }}
        className={`w-full min-h-[48px] rounded-xl font-extrabold text-sm text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer ${
          mode === 'present' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-red-600 hover:bg-red-700'
        }`}
      >
        <Check className="w-4 h-4" />
        <span>
          {mode === 'present'
            ? `اعتماد المحددين كـ حاضر (${selectedIds.size})`
            : `اعتماد المحددين كـ غائب (${selectedIds.size})`}
        </span>
      </button>
      {mode === 'present' && (
        <button
          type="button"
          onClick={() => onApply(selectedIds, 'present', true)}
          className="w-full min-h-[44px] rounded-xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60 font-bold text-xs cursor-pointer"
        >
          اعتماد المحددين كـ حاضر + تسجيل الباقي غياب
        </button>
      )}
    </div>
  ) : null;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="قراءة أسماء الاستماع من الصور"
      subtitle="صور استطلاعات الواتساب (عربي، إنجليزي، والوضع الليلي)"
      maxWidthClass="sm:max-w-xl"
      footer={footerContent}
    >
      <div className="space-y-3.5">
        <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60">
          <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300 mb-2">
            نوع الأسماء الموجودة في الصور:
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('present')}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                mode === 'present'
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                  : 'bg-white dark:bg-[#131f1b] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
              }`}
            >
              ✅ أسماء الحاضرين
            </button>
            <button
              type="button"
              onClick={() => setMode('absent')}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                mode === 'absent'
                  ? 'bg-red-600 text-white border-red-600 shadow-sm'
                  : 'bg-white dark:bg-[#131f1b] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
              }`}
            >
              ❌ أسماء الغائبين
            </button>
          </div>
        </div>

        <div className="flex gap-2 items-center">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" />
            <span>اختيار صور (صورة أو أكثر)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFilesSelected}
          />
          {files.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="min-h-[48px] px-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-900/60 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>مسح</span>
            </button>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer min-h-[36px]">
          <input
            type="checkbox"
            checked={forceInvert}
            onChange={(e) => {
              const next = e.target.checked;
              setForceInvert(next);
              if (files.length && !isProcessing) {
                const reset = files.map((f) => ({ ...f, status: 'pending' as const, lines: [] }));
                setFiles(reset);
                processPending(reset, next);
              }
            }}
            className="w-4 h-4 accent-emerald-700"
          />
          <span>فرض الوضع الليلي (عكس ألوان الصورة يدوياً)</span>
        </label>

        {files.length > 0 && (
          <div>
            <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1.5">
              الصور المضافة: {files.length} (تمت قراءة {files.filter((f) => f.status === 'done').length} من{' '}
              {files.length})
            </div>
            <div className="flex gap-2.5 overflow-x-auto py-1">
              {files.map((item, idx) => (
                <div
                  key={item.id}
                  className={`relative shrink-0 w-20 h-24 rounded-xl overflow-hidden border-2 bg-slate-100 dark:bg-slate-800 ${
                    item.status === 'done'
                      ? 'border-emerald-500'
                      : item.status === 'processing'
                        ? 'border-amber-500'
                        : 'border-slate-200 dark:border-emerald-900'
                  }`}
                >
                  <img src={item.url} alt={`صورة ${idx + 1}`} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 right-1 bg-black/75 text-white text-[10px] font-bold px-1.5 rounded-full">
                    {idx + 1}
                  </span>
                  <span className="absolute bottom-1 left-1 bg-white/90 text-xs px-1 rounded-full">
                    {item.status === 'done'
                      ? '✅'
                      : item.status === 'processing'
                        ? '⚙️'
                        : item.status === 'error'
                          ? '⚠️'
                          : '⏳'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(item.id)}
                    aria-label="حذف الصورة"
                    className="absolute top-1 left-1 w-6 h-6 rounded-full bg-red-600/90 text-white flex items-center justify-center text-xs font-bold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {isProcessing && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <Camera className="w-4 h-4 animate-pulse" />
              <span>{progressText}</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {hasResults && (
          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                الأسماء المستخرجة (يمكنك التعديل ثم إعادة المطابقة):
              </label>
              <textarea
                dir="rtl"
                rows={4}
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
              />
              <button
                type="button"
                onClick={() => runMatching(extractedText)}
                className="mt-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>إعادة مطابقة الأسماء</span>
              </button>
            </div>

            <div className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
              تمت مطابقة {selectedIds.size} عضوة من أصل {listeningMembers.length}
            </div>

            {(ambiguousMatches.length > 0 || unmatchedLines.length > 0) && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 space-y-2 text-xs">
                {ambiguousMatches.map((a, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="font-bold text-amber-900 dark:text-amber-200">
                      ⚠️ «{a.line}» يطابق أكثر من عضوة — اضغطي للاختيار:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {a.candidates.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => pickAmbiguous(c.id, a.line)}
                          className="min-h-[36px] px-3 rounded-full bg-white dark:bg-[#131f1b] border border-amber-400 text-amber-900 dark:text-amber-200 font-bold cursor-pointer"
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                {unmatchedLines.length > 0 && (
                  <div>
                    <div className="font-bold text-amber-900 dark:text-amber-200 mb-1.5">
                      أسماء لم تطابق تلقائياً ({unmatchedLines.length}):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {unmatchedLines.map((line, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-full bg-white dark:bg-[#131f1b] border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 font-bold"
                        >
                          «{line}»
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterQ}
                onChange={(e) => setFilterQ(e.target.value)}
                placeholder="ابحث في القائمة للتأكد أو التحديد اليدوي..."
                className="w-full min-h-[44px] pr-9 pl-9 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0f1916] text-sm"
              />
              {filterQ && (
                <button
                  type="button"
                  onClick={() => setFilterQ('')}
                  aria-label="مسح البحث"
                  className="absolute left-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-emerald-900/50 rounded-xl p-2 space-y-1.5">
              {sortedChecklist.map((m) => {
                const isChecked = selectedIds.has(m.id);
                const reason = matchedReasons[m.id];
                const sc = matchedScores[m.id] || 1;
                return (
                  <label
                    key={m.id}
                    className={`min-h-[48px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700 text-emerald-950 dark:text-emerald-100'
                        : 'bg-white dark:bg-[#0f1916] border-slate-200 dark:border-emerald-900/40'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 text-sm font-bold">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleMember(m.id)}
                        className="w-4 h-4 accent-emerald-700"
                      />
                      <span>{m.name}</span>
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        reason && sc < 0.85 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {reason ? (sc < 0.85 ? `تأكدي: ${reason}` : `طابق: ${reason}`) : ''}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
