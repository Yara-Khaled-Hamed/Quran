import React, { useEffect } from 'react';

export const AppLogo: React.FC<{ size?: number; subtle?: boolean }> = ({ size = 44, subtle = false }) => (
  <svg viewBox="0 0 128 128" width={size} height={size} className="shrink-0" aria-hidden="true">
    <rect
      width="128"
      height="128"
      rx="28"
      fill={subtle ? 'rgba(255,255,255,0.16)' : '#065f46'}
      stroke={subtle ? 'rgba(251,191,36,0.7)' : 'none'}
      strokeWidth={subtle ? '3' : '0'}
    />
    {!subtle && (
      <rect
        x="8"
        y="8"
        width="112"
        height="112"
        rx="22"
        fill="none"
        stroke="#fbbf24"
        strokeWidth="3"
        opacity="0.65"
      />
    )}
    <path
      d="M64 42 C50 32 32 34 24 40 L24 88 C34 82 50 82 64 92 C78 82 94 82 104 88 L104 40 C96 34 78 32 64 42 Z"
      fill="#ffffff"
    />
    <path d="M64 42 L64 92" stroke="#d97706" strokeWidth="3" />
    {!subtle && (
      <path
        d="M34 52 H54 M34 62 H54 M34 72 H50 M74 52 H94 M74 62 H94 M78 72 H94"
        stroke="#065f46"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.45"
      />
    )}
    <circle cx="64" cy="24" r="5" fill="#fbbf24" />
  </svg>
);

export function usePwaSetup(): { icon192: string } {
  const [icon192, setIcon192] = React.useState('');

  useEffect(() => {
    try {
      const createPngIcon = (size: number) => {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        if (!ctx) return '';
        const r = size * 0.22;
        ctx.fillStyle = '#065f46';
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(size - r, 0);
        ctx.quadraticCurveTo(size, 0, size, r);
        ctx.lineTo(size, size - r);
        ctx.quadraticCurveTo(size, size, size - r, size);
        ctx.lineTo(r, size);
        ctx.quadraticCurveTo(0, size, 0, size - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.closePath();
        ctx.fill();
        const pad = size * 0.07;
        const r2 = size * 0.17;
        ctx.strokeStyle = 'rgba(251,191,36,0.65)';
        ctx.lineWidth = Math.max(2, size * 0.025);
        ctx.beginPath();
        ctx.moveTo(pad + r2, pad);
        ctx.lineTo(size - pad - r2, pad);
        ctx.quadraticCurveTo(size - pad, pad, size - pad, pad + r2);
        ctx.lineTo(size - pad, size - pad - r2);
        ctx.quadraticCurveTo(size - pad, size - pad, size - pad - r2, size - pad);
        ctx.lineTo(pad + r2, size - pad);
        ctx.quadraticCurveTo(pad, size - pad, pad, size - pad - r2);
        ctx.lineTo(pad, pad + r2);
        ctx.quadraticCurveTo(pad, pad, pad + r2, pad);
        ctx.stroke();
        const s = size / 128;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(64 * s, 42 * s);
        ctx.bezierCurveTo(50 * s, 32 * s, 32 * s, 34 * s, 24 * s, 40 * s);
        ctx.lineTo(24 * s, 88 * s);
        ctx.bezierCurveTo(34 * s, 82 * s, 50 * s, 82 * s, 64 * s, 92 * s);
        ctx.bezierCurveTo(78 * s, 82 * s, 94 * s, 82 * s, 104 * s, 88 * s);
        ctx.lineTo(104 * s, 40 * s);
        ctx.bezierCurveTo(96 * s, 34 * s, 78 * s, 32 * s, 64 * s, 42 * s);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = Math.max(2, 3 * s);
        ctx.beginPath();
        ctx.moveTo(64 * s, 42 * s);
        ctx.lineTo(64 * s, 92 * s);
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(64 * s, 24 * s, 5.5 * s, 0, Math.PI * 2);
        ctx.fill();
        return c.toDataURL('image/png');
      };

      const i192 = createPngIcon(192);
      const i512 = createPngIcon(512);
      setIcon192(i192);
      const appleLink = document.getElementById('apple-icon-link') as HTMLLinkElement | null;
      if (appleLink && i192) appleLink.href = i192;
      const manifestLink = document.getElementById('manifest-link') as HTMLLinkElement | null;
      if (manifestLink && i192 && i512) {
        const manifest = {
          name: 'جروبات تعاهدوا القرءان',
          short_name: 'تعاهدوا القرءان',
          start_url: '.',
          display: 'standalone',
          background_color: '#f3f7f5',
          theme_color: '#065f46',
          icons: [
            { src: i192, sizes: '192x192', type: 'image/png' },
            { src: i512, sizes: '512x512', type: 'image/png' },
          ],
        };
        manifestLink.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/json' }));
      }
    } catch {
      // ignore
    }
  }, []);

  return { icon192 };
}
