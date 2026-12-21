/**
 * VOXLAB — Subtle Harmonic Acoustic Background Canvas
 *
 * Renders delicate interlaced harmonic waves driven by active theme CSS tokens.
 * - GPU-safe (~30 fps cap, DPR capped at 1.5)
 * - Auto-pauses completely on `document.visibilitychange` (hidden) and `window.blur`
 * - Strictly respects `prefers-reduced-motion: reduce`
 * - User-controllable via discreet "Animations" ON/OFF toggle persisted in localStorage
 */

const STORAGE_KEY = 'voxlab_website_animations';

const WAVE_LAYERS = [
  { freq: 1.0, ampRatio: 0.042, speed: 0.24, yRatio: 0.24, phase: 0.0, alpha: 0.16, width: 1.35, useSecondary: false },
  { freq: 1.45, ampRatio: 0.032, speed: -0.19, yRatio: 0.26, phase: 1.7, alpha: 0.11, width: 1.0, useSecondary: true },
  { freq: 0.82, ampRatio: 0.052, speed: 0.16, yRatio: 0.62, phase: 3.1, alpha: 0.13, width: 1.25, useSecondary: false },
  { freq: 1.25, ampRatio: 0.028, speed: -0.14, yRatio: 0.65, phase: 4.5, alpha: 0.09, width: 0.9, useSecondary: true },
];

let animationsEnabled = true;

function readCssRgb(varName, fallback) {
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val || fallback;
}

function getInitialAnimationsState() {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'on') return !reducedMotion;
    if (saved === 'off') return false;
  } catch {
    // Ignore storage access errors
  }
  return !reducedMotion;
}

export function isAnimationsEnabled() {
  return animationsEnabled;
}

export function initAcousticBackground(canvas) {
  if (!canvas) {
    return {
      setEnabled() {},
      toggle() {
        return false;
      },
    };
  }

  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    return {
      setEnabled() {},
      toggle() {
        return false;
      },
    };
  }

  const reducedMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let isPageActive = !document.hidden;
  let rafId = 0;
  let lastFrame = 0;
  let phaseSec = 0;
  let width = 0;
  let height = 0;
  let accent1 = readCssRgb('--accent-rgb', '216, 184, 140');
  let accent2 = readCssRgb('--accent-2-rgb', '244, 228, 203');

  function refreshColors() {
    accent1 = readCssRgb('--accent-rgb', '216, 184, 140');
    accent2 = readCssRgb('--accent-2-rgb', '244, 228, 203');
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawFrame(tSec) {
    ctx.clearRect(0, 0, width, height);
    if (width <= 0 || height <= 0) return;

    const segments = Math.max(48, Math.min(110, Math.round(width / 16)));
    const stepX = width / segments;

    for (let i = 0; i < WAVE_LAYERS.length; i += 1) {
      const layer = WAVE_LAYERS[i];
      const rgb = layer.useSecondary ? accent2 : accent1;
      const baseY = height * layer.yRatio;
      const amp = Math.min(54, height * layer.ampRatio);

      const grad = ctx.createLinearGradient(0, baseY, width, baseY);
      grad.addColorStop(0, `rgba(${rgb}, 0)`);
      grad.addColorStop(0.18, `rgba(${rgb}, ${layer.alpha})`);
      grad.addColorStop(0.5, `rgba(${rgb}, ${(layer.alpha * 1.3).toFixed(3)})`);
      grad.addColorStop(0.82, `rgba(${rgb}, ${layer.alpha})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);

      ctx.beginPath();
      ctx.strokeStyle = grad;
      ctx.lineWidth = layer.width;

      for (let s = 0; s <= segments; s += 1) {
        const x = s * stepX;
        const norm = s / segments;
        const envelope = Math.sin(norm * Math.PI);
        const y =
          baseY +
          Math.sin(norm * Math.PI * 2 * layer.freq + tSec * layer.speed + layer.phase) *
            amp *
            envelope +
          Math.sin(norm * Math.PI * 4.2 * layer.freq - tSec * layer.speed * 0.65) *
            (amp * 0.24) *
            envelope;

        if (s === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }

      ctx.stroke();
    }
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function shouldRun() {
    return animationsEnabled && isPageActive && !(reducedMedia && reducedMedia.matches);
  }

  function tick(now) {
    if (!shouldRun()) {
      stopLoop();
      return;
    }

    if (now - lastFrame >= 33) {
      const dt = lastFrame ? Math.min(0.08, (now - lastFrame) / 1000) : 0.033;
      phaseSec += dt;
      drawFrame(phaseSec);
      lastFrame = now;
    }

    rafId = window.requestAnimationFrame(tick);
  }

  function syncLoop() {
    if (shouldRun()) {
      if (!rafId) {
        lastFrame = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
      drawFrame(phaseSec);
    }
  }

  function setEnabled(next, { persist = true } = {}) {
    animationsEnabled = Boolean(next);
    document.documentElement.setAttribute('data-animations', animationsEnabled ? 'on' : 'off');
    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, animationsEnabled ? 'on' : 'off');
      } catch {
        // Ignore storage errors
      }
    }
    syncLoop();
    window.dispatchEvent(
      new CustomEvent('voxlab:animchange', { detail: { enabled: animationsEnabled } }),
    );
  }

  // Event listeners for auto-pause & responsive repaint
  document.addEventListener('visibilitychange', () => {
    isPageActive = !document.hidden;
    syncLoop();
  });

  window.addEventListener('blur', () => {
    isPageActive = false;
    syncLoop();
  });

  window.addEventListener('focus', () => {
    isPageActive = !document.hidden;
    syncLoop();
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resize();
      drawFrame(phaseSec);
    }, 80);
  });

  window.addEventListener('voxlab:themechange', () => {
    // Allow CSS custom properties to settle before reading computed RGB triplets
    window.requestAnimationFrame(() => {
      refreshColors();
      drawFrame(phaseSec);
    });
  });

  if (reducedMedia && typeof reducedMedia.addEventListener === 'function') {
    reducedMedia.addEventListener('change', (ev) => {
      if (ev.matches) {
        setEnabled(false, { persist: false });
      }
    });
  }

  resize();
  refreshColors();
  setEnabled(getInitialAnimationsState(), { persist: false });

  return {
    setEnabled,
    toggle() {
      const next = !animationsEnabled;
      setEnabled(next, { persist: true });
      return next;
    },
  };
}
