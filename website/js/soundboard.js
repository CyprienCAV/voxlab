/**
 * VOXLAB — Interactive Soundboard Visual Preview (4 Pads)
 *
 * Zero external audio dependencies: provides tactile visual feedback showing
 * how hotkeys, headphone-only pre-listening, Hold-to-Voice, and Panic / HRP
 * behave inside the native Windows VOXLAB app.
 */

import { t } from './i18n.js';

const PADS = [
  { id: 'snail', key: 'F6', durationMs: 1400 },
  { id: 'bell', key: 'F7', durationMs: 1500 },
  { id: 'horn', key: 'F8', durationMs: 1700 },
  { id: 'squelch', key: 'F9', durationMs: 1100 },
];

export function initSoundboard(root) {
  if (!root) return;

  const padsGrid = root.querySelector('#soundboard-pads');
  const statusEl = root.querySelector('#soundboard-status');
  const prelistenBtn = root.querySelector('#soundboard-prelisten-btn');
  const holdBtn = root.querySelector('#soundboard-hold-btn');
  const panicBtn = root.querySelector('#soundboard-panic-btn');

  if (!padsGrid) return;

  let activePadId = null;
  let prelistenOnly = false;
  let holdToVoice = false;
  let activeTimer = 0;

  function updateStatus() {
    if (!statusEl) return;
    if (!activePadId) {
      statusEl.textContent = t('soundboard.previewIdle');
      return;
    }
    const pad = PADS.find((p) => p.id === activePadId);
    const padName = t(`soundboard.pads.${activePadId}.name`);
    const routeKey = prelistenOnly
      ? 'soundboard.previewRouteHeadphones'
      : holdToVoice
        ? 'soundboard.previewRouteHold'
        : 'soundboard.previewRouteGmod';

    statusEl.textContent = t('soundboard.previewActive', {
      name: padName,
      key: pad ? pad.key : '',
      route: t(routeKey),
    });
  }

  function clearActivePad() {
    window.clearTimeout(activeTimer);
    activePadId = null;
    padsGrid.querySelectorAll('.sb-pad').forEach((el) => {
      el.classList.remove('is-playing');
      el.setAttribute('aria-pressed', 'false');
    });
    updateStatus();
  }

  function triggerPad(pad) {
    window.clearTimeout(activeTimer);
    activePadId = pad.id;

    padsGrid.querySelectorAll('.sb-pad').forEach((el) => {
      const isTarget = el.getAttribute('data-pad-id') === pad.id;
      el.classList.toggle('is-playing', isTarget);
      el.setAttribute('aria-pressed', String(isTarget));
    });

    updateStatus();
    activeTimer = window.setTimeout(() => {
      clearActivePad();
    }, pad.durationMs);
  }

  function renderPads() {
    padsGrid.innerHTML = '';

    PADS.forEach((pad) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sb-pad';
      btn.setAttribute('data-pad-id', pad.id);
      btn.setAttribute('aria-pressed', String(activePadId === pad.id));
      if (activePadId === pad.id) {
        btn.classList.add('is-playing');
      }

      const top = document.createElement('div');
      top.className = 'sb-pad__top';

      const kbd = document.createElement('kbd');
      kbd.className = 'sb-pad__key mono';
      kbd.textContent = pad.key;
      top.appendChild(kbd);

      const bars = document.createElement('span');
      bars.className = 'sb-pad__bars';
      bars.setAttribute('aria-hidden', 'true');
      bars.innerHTML = '<i></i><i></i><i></i><i></i>';
      top.appendChild(bars);

      const title = document.createElement('span');
      title.className = 'sb-pad__name';
      title.textContent = t(`soundboard.pads.${pad.id}.name`);

      const sub = document.createElement('span');
      sub.className = 'sb-pad__meta';
      sub.textContent = t(`soundboard.pads.${pad.id}.meta`);

      btn.appendChild(top);
      btn.appendChild(title);
      btn.appendChild(sub);

      btn.addEventListener('click', () => triggerPad(pad));
      padsGrid.appendChild(btn);
    });

    if (prelistenBtn) prelistenBtn.setAttribute('aria-pressed', String(prelistenOnly));
    if (holdBtn) holdBtn.setAttribute('aria-pressed', String(holdToVoice));
    updateStatus();
  }

  prelistenBtn?.addEventListener('click', () => {
    prelistenOnly = !prelistenOnly;
    prelistenBtn.setAttribute('aria-pressed', String(prelistenOnly));
    updateStatus();
  });

  holdBtn?.addEventListener('click', () => {
    holdToVoice = !holdToVoice;
    holdBtn.setAttribute('aria-pressed', String(holdToVoice));
    updateStatus();
  });

  panicBtn?.addEventListener('click', () => {
    clearActivePad();
    if (statusEl) {
      statusEl.textContent = t('soundboard.previewPanic');
    }
  });

  window.addEventListener('voxlab:langchange', renderPads);
  renderPads();
}
