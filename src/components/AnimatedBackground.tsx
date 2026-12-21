import { useEffect, useRef } from 'react';
import { useAppStore } from '../stores/useAppStore';

function readCssRgb(varName: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  return value || fallback;
}

export function AnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const theme = useAppStore((s) => s.config.theme);
  const animatedTheme = useAppStore((s) => s.config.animatedTheme);
  const potatoMode = useAppStore((s) => s.config.potatoMode);
  const isWindowActive = useAppStore((s) => s.isWindowActive);
  const traySleeping = useAppStore((s) => s.traySleeping);
  const setWindowActive = useAppStore((s) => s.setWindowActive);

  // Track window focus & visibility to auto-pause animations at 0% GPU in background.
  useEffect(() => {
    const syncActive = () => {
      setWindowActive(!document.hidden && document.hasFocus());
    };
    const handleVisibility = () => syncActive();
    const handleBlur = () => setWindowActive(false);
    const handleFocus = () => setWindowActive(!document.hidden);

    syncActive();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [setWindowActive]);

  const shouldAnimate = animatedTheme && !potatoMode && isWindowActive && !traySleeping;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    if (!animatedTheme || potatoMode) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let accent1 = readCssRgb('--accent-rgb', '216, 184, 140');
    let accent2 = readCssRgb('--accent-2-rgb', '244, 228, 203');

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (timeSec: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      // Subtle architectural studio grid
      const gridStep = 44;
      ctx.strokeStyle = `rgba(${accent1}, 0.042)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= w; x += gridStep) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y <= h; y += gridStep) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();

      // Primary drifting ambient halo
      const x1 = w * (0.28 + Math.sin(timeSec * 0.22) * 0.14);
      const y1 = h * (0.22 + Math.cos(timeSec * 0.18) * 0.12);
      const r1 = Math.max(w, h) * 0.42;
      const grad1 = ctx.createRadialGradient(x1, y1, 0, x1, y1, r1);
      grad1.addColorStop(0, `rgba(${accent1}, 0.12)`);
      grad1.addColorStop(0.55, `rgba(${accent1}, 0.03)`);
      grad1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad1;
      ctx.fillRect(0, 0, w, h);

      // Secondary drifting ambient halo
      const x2 = w * (0.78 + Math.cos(timeSec * 0.16) * 0.12);
      const y2 = h * (0.76 + Math.sin(timeSec * 0.21) * 0.12);
      const r2 = Math.max(w, h) * 0.36;
      const grad2 = ctx.createRadialGradient(x2, y2, 0, x2, y2, r2);
      grad2.addColorStop(0, `rgba(${accent2}, 0.085)`);
      grad2.addColorStop(0.6, `rgba(${accent2}, 0.02)`);
      grad2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad2;
      ctx.fillRect(0, 0, w, h);
    };

    resize();
    // Re-read theme variables after DOM theme attribute updates.
    accent1 = readCssRgb('--accent-rgb', accent1);
    accent2 = readCssRgb('--accent-2-rgb', accent2);

    const handleResize = () => {
      resize();
      drawFrame(performance.now() * 0.001);
    };
    window.addEventListener('resize', handleResize);

    if (!shouldAnimate) {
      // Draw one frozen frame and stop RAF completely when paused.
      drawFrame(performance.now() * 0.001);
      return () => {
        window.removeEventListener('resize', handleResize);
      };
    }

    let rafId = 0;
    let lastDraw = 0;
    const minFrameMs = 33; // ~30 fps cap for ultra-low GPU footprint

    const loop = (now: number) => {
      if (now - lastDraw >= minFrameMs) {
        drawFrame(now * 0.001);
        lastDraw = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [theme, animatedTheme, potatoMode, shouldAnimate]);

  if (!animatedTheme || potatoMode) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
