/**
 * VOXLAB — Interactive Studio Preview (Visual Mockup)
 *
 * Allows visitors to interactively adjust:
 *  - Pitch (-24 to +24 st) with quick presets (-12, -6, 0, +6, +12)
 *  - Formants (-12 to +12 st)
 *  - Preserve Formants toggle
 *  - Signalsmith Stretch mode (Live / Studio)
 *  - All 5 themes (synced via themes.js)
 *
 * Updates the reactive SVG harmonic spectrum & vocal formant envelope in real time.
 * Zero browser audio synthesis — transparently labeled as a visual preview.
 */

import { isAnimationsEnabled } from './acoustic-bg.js';
import { t } from './i18n.js';

const SVG_W = 560;
const SVG_H = 240;
const BASELINE_Y = 204;
const SAMPLES = 96;

const state = {
  pitch: -3.0,
  formant: -2.0,
  preserveFormants: true,
  mode: 'live',
  phase: 0,
};

function formatSignedSt(val) {
  const clean = Math.abs(val) < 0.05 ? 0 : val;
  const sign = clean > 0 ? '+' : '';
  return `${sign}${clean.toFixed(1)} ${t('studio.unitSt')}`;
}

/**
 * Generates an SVG path for a vocal harmonic curve shaped by pitch, formants,
 * latency windowing smoothness (Live vs Studio), and subtle breathing phase.
 */
function buildHarmonicPaths({ pitch, formant, preserveFormants, mode, phase, isReference = false }) {
  const pitchFactor = isReference ? 1 : Math.pow(2, pitch / 24);
  const effectiveFormant = isReference
    ? 0
    : preserveFormants
      ? formant
      : formant + pitch * 0.35;

  // Three vocal resonance peaks (F1, F2, F3) positioned along normalized X (0..1)
  const formantShift = Math.max(-0.22, Math.min(0.24, effectiveFormant * 0.0155));
  const f1 = Math.max(0.11, Math.min(0.45, 0.23 + formantShift * 0.85));
  const f2 = Math.max(0.32, Math.min(0.74, 0.50 + formantShift * 1.05));
  const f3 = Math.max(0.56, Math.min(0.90, 0.76 + formantShift * 0.9));

  const studioClarity = mode === 'studio' ? 1.06 : 0.96;
  const rippleDensity = 6.2 * Math.max(0.42, Math.min(2.3, pitchFactor));

  const points = [];
  for (let i = 0; i <= SAMPLES; i += 1) {
    const u = i / SAMPLES;
    const x = 14 + u * (SVG_W - 28);

    // Gaussian formant envelope (vocal tract resonance contour)
    const g1 = Math.exp(-Math.pow((u - f1) / 0.105, 2)) * 1.0;
    const g2 = Math.exp(-Math.pow((u - f2) / 0.125, 2)) * 0.74;
    const g3 = Math.exp(-Math.pow((u - f3) / 0.105, 2)) * 0.44;
    const envelope = Math.min(1.22, (g1 + g2 + g3) * studioClarity);

    // Edge fade so curves rest gracefully on the acoustic horizon
    const windowFade = Math.sin(u * Math.PI);

    // Harmonic carrier wave modulated by pitch density
    const harmonicOsc = isReference
      ? Math.sin(u * Math.PI * 10) * 0.07
      : Math.sin(u * Math.PI * rippleDensity * 2 + phase) * (mode === 'studio' ? 0.12 : 0.16) +
        Math.cos(u * Math.PI * rippleDensity * 3.5 - phase * 0.65) *
          (mode === 'studio' ? 0.045 : 0.08);

    const energy = Math.max(0, envelope * (0.86 + harmonicOsc) * windowFade);
    const y = BASELINE_Y - energy * 144;
    points.push([x, y]);
  }

  let lineD = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = ((prev[0] + curr[0]) / 2).toFixed(1);
    const midY = ((prev[1] + curr[1]) / 2).toFixed(1);
    lineD += ` Q ${prev[0].toFixed(1)} ${prev[1].toFixed(1)} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  lineD += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;

  const areaD = `${lineD} L ${(SVG_W - 14).toFixed(1)} ${BASELINE_Y} L 14 ${BASELINE_Y} Z`;

  return {
    lineD,
    areaD,
    peaks: [
      { label: 'F1', x: 14 + f1 * (SVG_W - 28) },
      { label: 'F2', x: 14 + f2 * (SVG_W - 28) },
      { label: 'F3', x: 14 + f3 * (SVG_W - 28) },
    ],
  };
}

function updateSliderFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const val = Number(input.value);
  const pct = ((val - min) / (max - min)) * 100;
  input.style.setProperty('--slider-fill', `${pct.toFixed(1)}%`);
}

export function initStudioPreview(root) {
  if (!root) {
    return { applyPreset() {} };
  }

  const pitchSlider = root.querySelector('#studio-pitch');
  const formantSlider = root.querySelector('#studio-formant');
  const pitchOut = root.querySelector('#studio-pitch-value');
  const formantOut = root.querySelector('#studio-formant-value');
  const preserveBtn = root.querySelector('#studio-preserve-btn');
  const resetBtn = root.querySelector('#studio-reset-btn');
  const modeButtons = root.querySelectorAll('[data-studio-mode]');
  const pitchPresetButtons = root.querySelectorAll('[data-pitch-preset]');

  const refPath = root.querySelector('#studio-curve-ref');
  const liveLine = root.querySelector('#studio-curve-live');
  const liveArea = root.querySelector('#studio-curve-area');
  const peakMarkers = root.querySelector('#studio-formant-markers');
  const metricWindow = root.querySelector('#studio-metric-window');
  const chainDspValue = root.querySelector('#studio-chain-dsp');

  let rafId = 0;
  let lastTs = 0;
  let isVisible = true;
  let isPageActive = !document.hidden;
  const reducedMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function renderCurve() {
    if (refPath) {
      const ref = buildHarmonicPaths({ ...state, isReference: true });
      refPath.setAttribute('d', ref.lineD);
    }

    const live = buildHarmonicPaths({ ...state, isReference: false });
    if (liveLine) liveLine.setAttribute('d', live.lineD);
    if (liveArea) liveArea.setAttribute('d', live.areaD);

    if (peakMarkers) {
      peakMarkers.innerHTML = live.peaks
        .map(
          (p) => `
            <g transform="translate(${p.x.toFixed(1)}, 0)">
              <line x1="0" y1="36" x2="0" y2="${BASELINE_Y}" stroke="currentColor" stroke-opacity="0.14" stroke-dasharray="2 4" />
              <text x="0" y="26" text-anchor="middle" font-size="9.5" letter-spacing="0.08em" fill="currentColor" opacity="0.65">${p.label}</text>
            </g>
          `,
        )
        .join('');
    }
  }

  function syncUi() {
    if (pitchSlider) {
      pitchSlider.value = String(state.pitch);
      updateSliderFill(pitchSlider);
    }
    if (formantSlider) {
      formantSlider.value = String(state.formant);
      updateSliderFill(formantSlider);
    }
    if (pitchOut) pitchOut.textContent = formatSignedSt(state.pitch);
    if (formantOut) formantOut.textContent = formatSignedSt(state.formant);
    if (preserveBtn) preserveBtn.setAttribute('aria-pressed', String(state.preserveFormants));

    modeButtons.forEach((btn) => {
      const active = btn.getAttribute('data-studio-mode') === state.mode;
      btn.setAttribute('aria-pressed', String(active));
    });

    pitchPresetButtons.forEach((btn) => {
      const val = Number(btn.getAttribute('data-pitch-preset'));
      const active = Math.abs(val - state.pitch) < 0.05;
      btn.setAttribute('aria-pressed', String(active));
    });

    if (metricWindow) {
      metricWindow.textContent =
        state.mode === 'studio' ? t('studio.vizWindowStudio') : t('studio.vizWindowLive');
    }

    if (chainDspValue) {
      chainDspValue.textContent =
        state.mode === 'studio' ? t('studio.chain.dspStudio') : t('studio.chain.dspLive');
    }

    renderCurve();
  }

  function shouldAnimate() {
    return (
      isAnimationsEnabled() &&
      isPageActive &&
      isVisible &&
      !(reducedMedia && reducedMedia.matches)
    );
  }

  function stopAnim() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function tick(ts) {
    if (!shouldAnimate()) {
      stopAnim();
      return;
    }
    if (ts - lastTs >= 40) {
      const dt = lastTs ? Math.min(0.08, (ts - lastTs) / 1000) : 0.04;
      state.phase += dt * (state.mode === 'live' ? 1.9 : 1.15);
      renderCurve();
      lastTs = ts;
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function syncAnim() {
    if (shouldAnimate()) {
      if (!rafId) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    } else {
      stopAnim();
    }
  }

  // Control event bindings
  pitchSlider?.addEventListener('input', (ev) => {
    state.pitch = Number(ev.target.value);
    syncUi();
  });

  formantSlider?.addEventListener('input', (ev) => {
    state.formant = Number(ev.target.value);
    syncUi();
  });

  preserveBtn?.addEventListener('click', () => {
    state.preserveFormants = !state.preserveFormants;
    syncUi();
  });

  resetBtn?.addEventListener('click', () => {
    state.pitch = 0;
    state.formant = 0;
    state.preserveFormants = true;
    state.mode = 'live';
    syncUi();
  });

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.getAttribute('data-studio-mode');
      if (nextMode === 'live' || nextMode === 'studio') {
        state.mode = nextMode;
        syncUi();
      }
    });
  });

  pitchPresetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pitch = Number(btn.getAttribute('data-pitch-preset')) || 0;
      syncUi();
    });
  });

  // Pause Studio SVG animation when out of viewport or page unfocused
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        syncAnim();
      },
      { threshold: 0.05 },
    );
    observer.observe(root);
  }

  document.addEventListener('visibilitychange', () => {
    isPageActive = !document.hidden;
    syncAnim();
  });
  window.addEventListener('blur', () => {
    isPageActive = false;
    syncAnim();
  });
  window.addEventListener('focus', () => {
    isPageActive = !document.hidden;
    syncAnim();
  });
  window.addEventListener('voxlab:animchange', syncAnim);
  window.addEventListener('voxlab:langchange', syncUi);

  syncUi();
  syncAnim();

  return {
    applyPreset({ pitch = 0, formant = 0, mode = 'live' } = {}) {
      state.pitch = Math.max(-24, Math.min(24, Number(pitch) || 0));
      state.formant = Math.max(-12, Math.min(12, Number(formant) || 0));
      state.mode = mode === 'studio' ? 'studio' : 'live';
      syncUi();
    },
  };
}
