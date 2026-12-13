import type { Member } from '../types';
import {
  extractFirstTwoArabicNames,
  nameSimilarity,
  normalizeArabicText,
  stripArabicDots,
  toEnglishDigits,
} from './arabic';

const OCR_HEADER_STOP_WORDS_RE =
  /(^|\s)(تفاصيل|استطلاع|الاستطلاع|الراي|التصويت|المصوتون|المصوتين|اصوات|صوت|صوتا|اجابات|خيارات|الخيارات)|استطلاع\s*الراي|تفاصيل\s*استطلاع/;
const OCR_MONTH_WORDS = [
  'يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو',
  'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر',
];
const OCR_INLINE_TIME_WORDS = new Set([
  'امس', 'امسء', 'اليوم', 'الان', 'منذ', 'دقيقه', 'دقائق', 'ساعه', 'ساعات', 'ثانيه', 'ثواني',
  'صباحا', 'مساء', ...OCR_MONTH_WORDS,
  'الاثنين', 'الثلاثاء', 'الاربعاء', 'الخميس', 'الجمعه', 'السبت', 'الاحد',
  'غياب', 'الاستماع', 'التسميع', 'ليوم', 'انذار', 'بالحذف', 'الحذف', 'تسميع', 'فقط',
  'مثابرات', 'الاسبوع', 'اسبوع', 'الجميله', 'الجروب', 'مجموعه', 'رساله', 'حذف',
]);

function isFuzzyMonthWord(normWord: string): boolean {
  if (!normWord || normWord.length < 4) return false;
  return OCR_MONTH_WORDS.some((m) => nameSimilarity(normWord, m) >= 0.72);
}

export function cleanOcrLineToShortName(line: string): string {
  let s = toEnglishDigits(String(line || ''))
    .replace(/\d{1,2}\s*:\s*\d{2}\s*(ص|م|AM|PM)?/gi, ' ')
    .replace(/\+?\d[\d\s\-().\/]{3,}/g, ' ')
    .replace(/[^\u0600-\u06FF\s]/g, ' ')
    .replace(/[\u060C\u061B\u061F\u0640\u0660-\u0669\u06F0-\u06F9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  const normCheck = normalizeArabicText(s);
  if (/^(نعم|لا|ص|م|ا|و|تم|الكل)$/.test(normCheck) || OCR_HEADER_STOP_WORDS_RE.test(normCheck)) return '';
  if (/^(امس|امسء|اليوم|منذ)(\s+\S+){0,2}$/.test(normCheck)) return '';
  s = s.replace(/تعاهدوا(\s*القر[ءاآ]ن)?/g, ' ').replace(/\s+/g, ' ').trim();
  const words = s.split(' ').filter((w) => {
    const normW = normalizeArabicText(w);
    const nw = normW.replace(/ء$/, '');
    return w.length >= 2 && !OCR_INLINE_TIME_WORDS.has(nw) && !OCR_INLINE_TIME_WORDS.has(normW) && !isFuzzyMonthWord(normW);
  });
  if (!words.length) return '';
  const shortName = extractFirstTwoArabicNames(words.join(' '), true);
  const finalWords = shortName.split(' ').filter(Boolean);
  const totalChars = finalWords.join('').length;
  if (finalWords.length === 1 && totalChars < 3) return '';
  if (finalWords.length >= 2 && (totalChars < 4 || !finalWords.some((w) => w.length >= 3))) return '';
  return shortName;
}

export function fileToOcrSlicesForGemini(file: File): Promise<Array<{ imageBase64: string; mimeType: string }>> {
  return new Promise((resolve) => {
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        const targetW = Math.min(origW, 1280);
        const scale = targetW / Math.max(1, origW);
        const targetH = Math.max(1, Math.round(origH * scale));

        if (targetH <= 1850) {
          const c = document.createElement('canvas');
          c.width = targetW;
          c.height = targetH;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, origW, origH, 0, 0, targetW, targetH);
          }
          const dataUrl = c.toDataURL('image/jpeg', 0.92);
          URL.revokeObjectURL(imgUrl);
          resolve([{ imageBase64: dataUrl, mimeType: 'image/jpeg' }]);
          return;
        }

        const probeW = Math.min(320, Math.max(40, origW));
        const probeH = Math.min(4000, Math.max(100, origH));
        const pCanvas = document.createElement('canvas');
        pCanvas.width = probeW;
        pCanvas.height = probeH;
        const pCtx = pCanvas.getContext('2d');
        if (!pCtx) throw new Error('no ctx');
        pCtx.drawImage(img, 0, 0, origW, origH, 0, 0, probeW, probeH);
        const pData = pCtx.getImageData(0, 0, probeW, probeH).data;
        const probeQuiet = new Uint8Array(probeH);
        const xStart = Math.floor(probeW * 0.2);
        const xEnd = Math.floor(probeW * 0.82);
        for (let py = 0; py < probeH; py++) {
          let minL = 255;
          let maxL = 0;
          const off = py * probeW * 4;
          for (let px = xStart; px <= xEnd; px += 2) {
            const i = off + px * 4;
            const lum = 0.299 * pData[i] + 0.587 * pData[i + 1] + 0.114 * pData[i + 2];
            if (lum < minL) minL = lum;
            if (lum > maxL) maxL = lum;
          }
          if (maxL - minL <= 16) probeQuiet[py] = 1;
        }

        const SLICE_TARGET_H = 1400;
        const slices: Array<{ imageBase64: string; mimeType: string }> = [];
        let curY = 0;
        while (curY < targetH) {
          let endY = Math.min(targetH, curY + SLICE_TARGET_H);
          let usedSafeCut = false;
          if (endY < targetH) {
            const yWinStart = Math.max(curY + 850, endY - 320);
            const yWinEnd = Math.min(targetH - 1, endY + 120);
            const pStart = Math.max(0, Math.floor((yWinStart / targetH) * probeH));
            const pEnd = Math.min(probeH - 1, Math.ceil((yWinEnd / targetH) * probeH));
            let bestStart = -1;
            let bestLen = 0;
            let runStart = -1;
            for (let py = pStart; py <= pEnd; py++) {
              if (probeQuiet[py]) {
                if (runStart === -1) runStart = py;
              } else if (runStart !== -1) {
                const len = py - runStart;
                if (len > bestLen) {
                  bestLen = len;
                  bestStart = runStart;
                }
                runStart = -1;
              }
            }
            if (runStart !== -1) {
              const len = pEnd - runStart + 1;
              if (len > bestLen) {
                bestLen = len;
                bestStart = runStart;
              }
            }
            if (bestStart !== -1 && bestLen >= 2) {
              const midP = bestStart + bestLen / 2;
              const safeY = Math.round((midP / probeH) * targetH);
              if (safeY > curY + 500 && safeY < targetH) {
                endY = safeY;
                usedSafeCut = true;
              }
            }
          }

          const srcY0 = Math.max(0, Math.floor((curY / targetH) * origH));
          const srcY1 = Math.min(origH, Math.ceil((endY / targetH) * origH));
          const srcSliceH = Math.max(1, srcY1 - srcY0);
          const dstSliceH = Math.max(1, Math.round(srcSliceH * scale));
          const sc = document.createElement('canvas');
          sc.width = targetW;
          sc.height = dstSliceH;
          const sCtx = sc.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#ffffff';
            sCtx.fillRect(0, 0, targetW, dstSliceH);
            sCtx.imageSmoothingEnabled = true;
            sCtx.imageSmoothingQuality = 'high';
            sCtx.drawImage(img, 0, srcY0, origW, srcSliceH, 0, 0, targetW, dstSliceH);
          }
          slices.push({ imageBase64: sc.toDataURL('image/jpeg', 0.92), mimeType: 'image/jpeg' });
          if (endY >= targetH) break;
          curY = usedSafeCut ? Math.max(curY + 1, endY - 36) : Math.max(curY + 1, endY - 220);
        }
        URL.revokeObjectURL(imgUrl);
        resolve(slices);
      } catch {
        URL.revokeObjectURL(imgUrl);
        const reader = new FileReader();
        reader.onload = () => resolve([{ imageBase64: String(reader.result || ''), mimeType: file.type || 'image/png' }]);
        reader.onerror = () => resolve([]);
        reader.readAsDataURL(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      resolve([]);
    };
    img.src = imgUrl;
  });
}

export async function callAttendanceOcrApiWithRetry(payload: {
  imageBase64: string;
  mimeType: string;
}): Promise<{ ok: boolean; names: string[] }> {
  for (let retry = 0; retry < 2; retry++) {
    try {
      const resp = await fetch('/api/parse-attendance-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { names?: unknown };
        if (Array.isArray(json.names)) return { ok: true, names: json.names.map(String) };
      }
    } catch {
      // retry once
    }
    if (retry === 0) await new Promise((r) => setTimeout(r, 350));
  }
  return { ok: false, names: [] };
}

function detectImageBackgroundAndCrop(img: HTMLImageElement, origW: number, origH: number) {
  const probeW = Math.max(20, Math.min(300, origW));
  const probeH = Math.max(40, Math.min(600, origH));
  const c = document.createElement('canvas');
  c.width = probeW;
  c.height = probeH;
  const ctx = c.getContext('2d');
  if (!ctx) return { bgLum: 255, cropStartPct: 0, cropEndPct: 1 };
  ctx.drawImage(img, 0, 0, origW, origH, 0, 0, probeW, probeH);
  const data = ctx.getImageData(0, 0, probeW, probeH).data;

  const hist: Record<string, number> = {};
  let bestKey = '0,0,0';
  let bestCount = 0;
  const yMin = Math.floor(probeH * 0.12);
  const yMax = Math.floor(probeH * 0.94);
  for (let y = yMin; y < yMax; y += 2) {
    for (let x = 0; x < probeW; x += 2) {
      const i = (y * probeW + x) * 4;
      const k = `${data[i] >> 3},${data[i + 1] >> 3},${data[i + 2] >> 3}`;
      hist[k] = (hist[k] || 0) + 1;
      if (hist[k] > bestCount) {
        bestCount = hist[k];
        bestKey = k;
      }
    }
  }
  const [bqr, bqg, bqb] = bestKey.split(',').map(Number);
  const bgR = (bqr << 3) + 4;
  const bgG = (bqg << 3) + 4;
  const bgB = (bqb << 3) + 4;
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

  const NUM_BANDS = 24;
  const bandH = Math.max(1, Math.floor((yMax - yMin) / NUM_BANDS));
  const bandDensity = Array.from({ length: NUM_BANDS }, () => new Float32Array(probeW));
  let activeBands: number[] = [];

  for (let b = 0; b < NUM_BANDS; b++) {
    const by0 = yMin + b * bandH;
    const by1 = b === NUM_BANDS - 1 ? yMax : Math.min(yMax, by0 + bandH);
    const rowsInBand = Math.max(1, by1 - by0);
    let activeColsInBand = 0;
    for (let x = 0; x < probeW; x++) {
      let nonBg = 0;
      for (let y = by0; y < by1; y++) {
        const i = (y * probeW + x) * 4;
        const dR = Math.abs(data[i] - bgR);
        const dG = Math.abs(data[i + 1] - bgG);
        const dB = Math.abs(data[i + 2] - bgB);
        if (dR + dG + dB > 28 || Math.max(dR, dG, dB) > 14) nonBg++;
      }
      const dens = nonBg / rowsInBand;
      bandDensity[b][x] = dens;
      if (dens > 0.15) activeColsInBand++;
    }
    if (activeColsInBand >= Math.max(4, Math.floor(probeW * 0.06))) activeBands.push(b);
  }
  if (activeBands.length < 2) activeBands = Array.from({ length: NUM_BANDS }, (_, idx) => idx);

  const colDensity = new Float32Array(probeW);
  const colQuiet = new Float32Array(probeW);
  const actCount = activeBands.length;
  for (let x = 0; x < probeW; x++) {
    let sumD = 0;
    let quietC = 0;
    for (let k = 0; k < actCount; k++) {
      const d = bandDensity[activeBands[k]][x];
      sumD += d;
      if (d <= 0.05) quietC++;
    }
    colDensity[x] = sumD / actCount;
    colQuiet[x] = quietC / actCount;
  }

  const analyzeSide = (isRtl: boolean): { score: number; cropPct?: number } => {
    if (!isRtl) {
      let peakX = Math.floor(probeW * 0.09);
      let avPeak = 0;
      for (let x = Math.floor(probeW * 0.02); x <= Math.floor(probeW * 0.18); x++) {
        if (colDensity[x] > avPeak) {
          avPeak = colDensity[x];
          peakX = x;
        }
      }
      if (avPeak < 0.12) return { score: 0 };
      const gSearchStart = Math.max(peakX + 2, Math.floor(probeW * 0.1));
      const gSearchEnd = Math.floor(probeW * 0.27);
      if (gSearchStart >= gSearchEnd) return { score: 0 };

      let bestGapStart = -1;
      let bestGapEnd = -1;
      let curStart = -1;
      let bestGapQuality = 0;
      for (let x = gSearchStart; x <= gSearchEnd; x++) {
        const isGutter = colQuiet[x] >= 0.85 && colDensity[x] <= Math.max(0.06, avPeak * 0.22);
        if (isGutter) {
          if (curStart === -1) curStart = x;
        } else if (curStart !== -1) {
          const len = x - curStart;
          if (len >= 3 && (bestGapStart === -1 || len > bestGapEnd - bestGapStart + 1)) {
            bestGapStart = curStart;
            bestGapEnd = x - 1;
          }
          curStart = -1;
        }
      }
      if (curStart !== -1 && gSearchEnd - curStart + 1 >= 3 && (bestGapStart === -1 || gSearchEnd - curStart + 1 > bestGapEnd - bestGapStart + 1)) {
        bestGapStart = curStart;
        bestGapEnd = gSearchEnd;
      }
      if (bestGapStart === -1) return { score: 0 };
      const cutX = Math.round(bestGapStart + (bestGapEnd - bestGapStart) * 0.6);
      if (cutX < Math.floor(probeW * 0.05)) return { score: 0 };
      for (let x = bestGapStart; x <= bestGapEnd; x++) bestGapQuality = Math.max(bestGapQuality, colQuiet[x]);
      let textMax = 0;
      const tEnd = Math.min(probeW - 1, cutX + Math.floor(probeW * 0.25));
      for (let x = cutX + 2; x <= tEnd; x++) if (colDensity[x] > textMax) textMax = colDensity[x];
      if (textMax < 0.08) return { score: 0 };
      return { score: avPeak * Math.max(0.4, bestGapQuality), cropPct: cutX / probeW };
    }

    let peakX = Math.floor(probeW * 0.91);
    let avPeak = 0;
    for (let x = Math.floor(probeW * 0.98); x >= Math.floor(probeW * 0.84); x--) {
      if (colDensity[x] > avPeak) {
        avPeak = colDensity[x];
        peakX = x;
      }
    }
    if (avPeak < 0.12) return { score: 0 };
    const gSearchStart = Math.min(peakX - 2, Math.floor(probeW * 0.9));
    const gSearchEnd = Math.floor(probeW * 0.8);
    if (gSearchStart <= gSearchEnd) return { score: 0 };

    let bestGapStart = -1;
    let bestGapEnd = -1;
    let curStart = -1;
    let bestGapQuality = 0;
    for (let x = gSearchStart; x >= gSearchEnd; x--) {
      const isGutter = colQuiet[x] >= 0.85 && colDensity[x] <= Math.max(0.06, avPeak * 0.22);
      if (isGutter) {
        if (curStart === -1) curStart = x;
      } else if (curStart !== -1) {
        const len = curStart - x;
        if (len >= 3 && (bestGapStart === -1 || len > bestGapStart - bestGapEnd + 1)) {
          bestGapStart = curStart;
          bestGapEnd = x + 1;
        }
        curStart = -1;
      }
    }
    if (curStart !== -1 && curStart - gSearchEnd + 1 >= 3 && (bestGapStart === -1 || curStart - gSearchEnd + 1 > bestGapStart - bestGapEnd + 1)) {
      bestGapStart = curStart;
      bestGapEnd = gSearchEnd;
    }
    if (bestGapStart === -1) return { score: 0 };
    const cutX = Math.round(bestGapStart - (bestGapStart - bestGapEnd) * 0.6);
    if (probeW - cutX < Math.floor(probeW * 0.05)) return { score: 0 };
    for (let x = bestGapStart; x >= bestGapEnd; x--) bestGapQuality = Math.max(bestGapQuality, colQuiet[x]);
    let textMax = 0;
    const tStart = Math.max(0, cutX - Math.floor(probeW * 0.25));
    for (let x = cutX - 2; x >= tStart; x--) if (colDensity[x] > textMax) textMax = colDensity[x];
    if (textMax < 0.08) return { score: 0 };
    return { score: avPeak * Math.max(0.4, bestGapQuality), cropPct: cutX / probeW };
  };

  const leftRes = analyzeSide(false);
  const rightRes = analyzeSide(true);
  let cropStartPct = 0.0;
  let cropEndPct = 1.0;

  if (leftRes.score > 0.1 && leftRes.score >= rightRes.score && leftRes.cropPct !== undefined) {
    cropStartPct = Math.min(0.2, Math.max(0.0, leftRes.cropPct));
    cropEndPct = 1.0;
  } else if (rightRes.score > 0.1 && rightRes.cropPct !== undefined) {
    cropStartPct = 0.0;
    cropEndPct = Math.max(0.8, Math.min(1.0, rightRes.cropPct));
  }
  return { bgLum, cropStartPct, cropEndPct };
}

export interface TesseractPreprocessResult {
  slices: Array<{ blob: Blob; yStart: number; yEnd: number }>;
  fullCanvas: HTMLCanvasElement | null;
  targetW: number;
  targetH: number;
  bands: Array<{ y0: number; y1: number; x0: number; x1: number; veryDarkRatio: number }>;
  pad: number;
}

export function sliceAndPreprocessImageForOcr(file: File, forceInvert: boolean): Promise<TesseractPreprocessResult> {
  return new Promise((resolve) => {
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        const { bgLum, cropStartPct, cropEndPct } = detectImageBackgroundAndCrop(img, origW, origH);
        const srcX = Math.round(origW * cropStartPct);
        const srcCropW = Math.max(1, Math.round(origW * (cropEndPct - cropStartPct)));
        let targetW = srcCropW;
        if (srcCropW < 1150) targetW = Math.round(srcCropW * Math.min(2.3, 1150 / srcCropW));
        else if (srcCropW > 1700) targetW = 1500;
        const scale = targetW / srcCropW;
        const targetH = Math.max(1, Math.round(origH * scale));
        const shouldInvert = forceInvert || bgLum < 120;

        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = targetW;
        fullCanvas.height = targetH;
        const fCtx = fullCanvas.getContext('2d');
        if (!fCtx) throw new Error('no ctx');
        fCtx.fillStyle = '#ffffff';
        fCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
        fCtx.imageSmoothingEnabled = true;
        fCtx.imageSmoothingQuality = 'high';
        fCtx.drawImage(img, srcX, 0, srcCropW, origH, 0, 0, targetW, targetH);

        const fullImgData = fCtx.getImageData(0, 0, targetW, targetH);
        const fd = fullImgData.data;
        const rowIsBlank = new Uint8Array(targetH);
        for (let y = 0; y < targetH; y++) {
          let darkPixels = 0;
          const rowOff = y * targetW * 4;
          for (let x = 0; x < targetW; x++) {
            const i = rowOff + x * 4;
            let lum = 0.299 * fd[i] + 0.587 * fd[i + 1] + 0.114 * fd[i + 2];
            if (shouldInvert) lum = 255 - lum;
            lum = Math.max(0, Math.min(255, (lum - 128) * 1.4 + 128));
            fd[i] = fd[i + 1] = fd[i + 2] = lum;
            if (lum < 190) darkPixels++;
          }
          if (darkPixels <= Math.max(2, Math.floor(targetW * 0.003))) rowIsBlank[y] = 1;
        }
        fCtx.putImageData(fullImgData, 0, 0);

        const bands: Array<{ y0: number; y1: number; x0: number; x1: number; veryDarkRatio: number }> = [];
        let by = 0;
        while (by < targetH) {
          if (!rowIsBlank[by]) {
            const y0 = by;
            let gap = 0;
            while (by < targetH) {
              if (!rowIsBlank[by]) gap = 0;
              else {
                gap++;
                if (gap > 8) break;
              }
              by++;
            }
            const y1 = by - gap;
            if (y1 - y0 >= 14) {
              let minX = targetW;
              let maxX = -1;
              let darkC = 0;
              let veryDarkC = 0;
              for (let yy = y0; yy < y1; yy++) {
                const rowOff = yy * targetW * 4;
                for (let xx = 0; xx < targetW; xx++) {
                  const lum = fd[rowOff + xx * 4];
                  if (lum < 190) {
                    darkC++;
                    if (lum < 100) veryDarkC++;
                    if (xx < minX) minX = xx;
                    if (xx > maxX) maxX = xx;
                  }
                }
              }
              if (maxX - minX >= 25 && darkC > 0) {
                bands.push({ y0, y1, x0: minX, x1: maxX, veryDarkRatio: veryDarkC / darkC });
              }
            }
          }
          by++;
        }

        const sliceTargetH = 1350;
        const pad = 24;
        const slices: Array<{ blob: Blob; yStart: number; yEnd: number }> = [];
        let curY = 0;
        while (curY < targetH) {
          let endY = Math.min(targetH, curY + sliceTargetH);
          let foundSafeCut = false;
          if (endY < targetH) {
            const searchMin = Math.max(curY + Math.floor(sliceTargetH * 0.65), endY - 360);
            let bestCutY = -1;
            let bestRunLen = 0;
            let runStart = -1;
            for (let y = endY; y >= searchMin; y--) {
              if (rowIsBlank[y]) {
                if (runStart === -1) runStart = y;
              } else if (runStart !== -1) {
                const len = runStart - y;
                if (len > bestRunLen) {
                  bestRunLen = len;
                  bestCutY = y + 1 + Math.floor(len / 2);
                }
                runStart = -1;
                if (bestRunLen >= 18) break;
              }
            }
            if (runStart !== -1) {
              const len = runStart - searchMin + 1;
              if (len > bestRunLen) {
                bestRunLen = len;
                bestCutY = searchMin + Math.floor(len / 2);
              }
            }
            if (bestCutY !== -1 && bestRunLen >= 5) {
              endY = bestCutY;
              foundSafeCut = true;
            }
          }

          const hSlice = Math.max(1, endY - curY);
          const canvas = document.createElement('canvas');
          canvas.width = targetW + pad * 2;
          canvas.height = hSlice + pad * 2;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(fullCanvas, 0, curY, targetW, hSlice, pad, pad, targetW, hSlice);
          }
          const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/png'));
          if (blob) slices.push({ blob, yStart: curY, yEnd: endY });
          if (endY >= targetH) break;
          curY = foundSafeCut ? Math.max(curY + 1, endY - 12) : Math.max(curY + 1, endY - 180);
        }
        URL.revokeObjectURL(imgUrl);
        resolve(
          slices.length
            ? { slices, fullCanvas, targetW, targetH, bands, pad }
            : { slices: [{ blob: file, yStart: 0, yEnd: 0 }], fullCanvas: null, targetW: 0, targetH: 0, bands: [], pad }
        );
      } catch {
        URL.revokeObjectURL(imgUrl);
        resolve({ slices: [{ blob: file, yStart: 0, yEnd: 0 }], fullCanvas: null, targetW: 0, targetH: 0, bands: [], pad: 24 });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      resolve({ slices: [{ blob: file, yStart: 0, yEnd: 0 }], fullCanvas: null, targetW: 0, targetH: 0, bands: [], pad: 24 });
    };
    img.src = imgUrl;
  });
}

export function createBandCropBlob(
  fullCanvas: HTMLCanvasElement,
  band: { y0: number; y1: number; x0: number; x1: number },
  pad = 40
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const bw = Math.max(1, band.x1 - band.x0 + 1);
      const bh = Math.max(1, band.y1 - band.y0);
      const safePad = Math.max(36, pad || 40);
      const c = document.createElement('canvas');
      c.width = bw + safePad * 2;
      c.height = bh + safePad * 2;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(fullCanvas, band.x0, band.y0, bw, bh, safePad, safePad, bw, bh);
      }
      c.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

export function matchExtractedLinesToMembers(rawText: string, targetMembers: Member[]) {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => cleanOcrLineToShortName(l.trim()) || extractFirstTwoArabicNames(l.trim(), true))
    .filter(Boolean);

  const selectedIds = new Set<string>();
  const matchedReasons: Record<string, string> = {};
  const matchedScores: Record<string, number> = {};
  const ambiguousMatches: Array<{ line: string; candidates: Member[] }> = [];
  const rawUnmatched: string[] = [];
  const matchedLineNorms: string[] = [];
  const firstWordCounts: Record<string, number> = {};

  targetMembers.forEach((m) => {
    const fw = normalizeArabicText(m.name).split(' ')[0];
    if (fw) firstWordCounts[fw] = (firstWordCounts[fw] || 0) + 1;
  });

  rawLines.forEach((line) => {
    const normLine = normalizeArabicText(line);
    const normLineWords = normLine.split(' ').filter(Boolean);
    const normLineNoSpace = normLine.replace(/\s+/g, '');
    let bestMember: Member | null = null;
    let bestScore = 0;
    const dotlessLine = stripArabicDots(normLine);
    let handledAmbiguous = false;

    if (normLineWords.length === 1) {
      const fw = normLineWords[0];
      const exactSolo = targetMembers.filter((m) => {
        const mw = normalizeArabicText(m.name).split(' ').filter(Boolean);
        return mw.length === 1 && mw[0] === fw;
      });
      if (exactSolo.length === 1) {
        bestMember = exactSolo[0];
        bestScore = 1.0;
      } else {
        const firstMatches = targetMembers.filter((m) => normalizeArabicText(m.name).split(' ')[0] === fw);
        if (firstMatches.length === 1) {
          bestMember = firstMatches[0];
          bestScore = 0.96;
        } else if (firstMatches.length > 1) {
          ambiguousMatches.push({ line, candidates: firstMatches });
          handledAmbiguous = true;
        }
      }
    }

    if (!handledAmbiguous && bestScore < 0.96) {
      targetMembers.forEach((m) => {
        const normMShort = normalizeArabicText(extractFirstTwoArabicNames(m.name));
        const normMFull = normalizeArabicText(m.name);
        const normMShortNoSpace = normMShort.replace(/\s+/g, '');
        const normMFullNoSpace = normMFull.replace(/\s+/g, '');
        const mFullWords = normMFull.split(' ').filter(Boolean);
        let score = 0;

        if (normLine === normMShort || normLineNoSpace === normMShortNoSpace || normLineNoSpace === normMFullNoSpace) {
          score = 1.0;
        } else if (
          normMFull.startsWith(normLine) ||
          normLine.startsWith(normMShort) ||
          normMFullNoSpace.startsWith(normLineNoSpace) ||
          normLineNoSpace.startsWith(normMShortNoSpace)
        ) {
          score = 0.95;
        } else {
          const sim = Math.max(nameSimilarity(normLine, normMShort), nameSimilarity(normLine, normMFull));
          const dotSim = Math.max(
            nameSimilarity(dotlessLine, stripArabicDots(normMShort)),
            nameSimilarity(dotlessLine, stripArabicDots(normMFull))
          );
          score = dotSim >= 0.85 ? 0.6 * sim + 0.4 * dotSim : sim >= 0.5 ? 0.68 * sim + 0.32 * dotSim : sim;
          if (normLineWords.length >= 2 && mFullWords.length >= 2) {
            const sFirst = nameSimilarity(normLineWords[0], mFullWords[0]);
            const sLast = Math.max(...mFullWords.slice(1).map((w) => nameSimilarity(normLineWords[1], w)));
            if (sFirst < 0.45 && nameSimilarity(stripArabicDots(normLineWords[0]), stripArabicDots(mFullWords[0])) < 0.6) {
              score = Math.min(score, 0.55);
            } else if (sFirst >= 0.72 && sLast >= 0.72) {
              score = Math.max(score, 0.92 * (0.65 * sFirst + 0.35 * sLast));
            }
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestMember = m;
        }
      });

      if (bestScore < 0.85 && (normLineWords.length === 1 || normLineNoSpace.length >= 4)) {
        const fw = normLineWords.length === 1 ? normLineWords[0] : normLineNoSpace;
        if (firstWordCounts[fw] === 1) {
          const uniqueM = targetMembers.find((m) => normalizeArabicText(m.name).split(' ')[0] === fw);
          if (uniqueM && 0.92 > bestScore) {
            bestMember = uniqueM;
            bestScore = 0.92;
          }
        } else if (normLineWords.length === 1) {
          const candidates: Array<{ m: Member; sc: number }> = [];
          targetMembers.forEach((m) => {
            const mFw = normalizeArabicText(m.name).split(' ')[0];
            if (!mFw) return;
            const sim = nameSimilarity(fw, mFw);
            const dotSim = nameSimilarity(stripArabicDots(fw), stripArabicDots(mFw));
            const sc = dotSim >= 0.85 ? 0.55 * sim + 0.45 * dotSim : sim >= 0.55 ? 0.72 * sim + 0.28 * dotSim : sim;
            if (sc >= 0.72) candidates.push({ m, sc });
          });
          candidates.sort((a, b) => b.sc - a.sc);
          if (candidates.length === 1 || (candidates.length > 1 && candidates[0].sc - candidates[1].sc >= 0.12)) {
            if (candidates[0].sc > bestScore) {
              bestMember = candidates[0].m;
              bestScore = candidates[0].sc;
            }
          } else if (candidates.length > 1) {
            ambiguousMatches.push({ line, candidates: candidates.slice(0, 5).map((c) => c.m) });
            handledAmbiguous = true;
          }
        }
      }

      if (!handledAmbiguous && bestScore < 0.7 && normLineWords.length >= 2) {
        for (let wi = 0; wi < normLineWords.length; wi++) {
          const w = normLineWords[wi];
          if (w.length < 3) continue;
          if (firstWordCounts[w] === 1) {
            const uniqueM = targetMembers.find((m) => normalizeArabicText(m.name).split(' ')[0] === w);
            if (uniqueM) {
              bestMember = uniqueM;
              bestScore = 0.88;
              break;
            }
          } else if ((firstWordCounts[w] || 0) > 1) {
            const multiM = targetMembers.filter((m) => normalizeArabicText(m.name).split(' ')[0] === w);
            ambiguousMatches.push({ line, candidates: multiM.slice(0, 5) });
            handledAmbiguous = true;
            break;
          } else if (w.length >= 4) {
            const candidates: Array<{ m: Member; sc: number }> = [];
            targetMembers.forEach((m) => {
              const mFw = normalizeArabicText(m.name).split(' ')[0];
              if (!mFw) return;
              const sim = nameSimilarity(w, mFw);
              const dotSim = nameSimilarity(stripArabicDots(w), stripArabicDots(mFw));
              const sc = dotSim >= 0.85 ? 0.55 * sim + 0.45 * dotSim : sim;
              if (sc >= 0.78) candidates.push({ m, sc });
            });
            candidates.sort((a, b) => b.sc - a.sc);
            if (candidates.length === 1 || (candidates.length > 1 && candidates[0].sc - candidates[1].sc >= 0.12)) {
              bestMember = candidates[0].m;
              bestScore = candidates[0].sc;
              break;
            }
          }
        }
      }
    }

    if (handledAmbiguous) return;
    if (bestMember && bestScore >= 0.7) {
      const m = bestMember as Member;
      selectedIds.add(m.id);
      if (!matchedScores[m.id] || bestScore > matchedScores[m.id]) {
        matchedReasons[m.id] = line;
        matchedScores[m.id] = bestScore;
      }
      matchedLineNorms.push(normLine);
    } else {
      rawUnmatched.push(line);
    }
  });

  const unmatchedLines = rawUnmatched.filter((line) => {
    const n = normalizeArabicText(line);
    return !matchedLineNorms.some((m) => m.includes(n) || nameSimilarity(n, m) >= 0.8);
  });

  return { selectedIds, matchedReasons, matchedScores, unmatchedLines, ambiguousMatches };
}
