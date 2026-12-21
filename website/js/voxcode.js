/**
 * VOXLAB — Client-Side VoxCode Inspector (`VOX1:<base64url>`)
 *
 * 100% local decoding inside the browser using Base64URL + native Web Streams
 * `DecompressionStream('deflate-raw')` (RFC 1951, matching Rust `flate2`),
 * with automatic fallback to `'deflate'` and a clear unsupported-browser notice.
 *
 * Strictly enforces VOXPACK_SPEC.md limits:
 *  - Mandatory `VOX1:` prefix
 *  - Max 32 KiB encoded payload
 *  - Max 128 KiB decompressed JSON (zip-bomb guard)
 *  - Schema v1, max 12 DSP nodes, max 3 macros
 */

import { t } from './i18n.js';

const VOXCODE_PREFIX = 'VOX1:';
const VOXCODE_MAX_CHARS = 32 * 1024;
const VOXCODE_MAX_JSON_BYTES = 128 * 1024;
const MAX_DSP_NODES = 12;
const MAX_MACROS = 3;

// Real spec-compliant VOX1: code (Escargophone GMod, RFC 1951 raw deflate + Base64URL no-pad)
export const EXAMPLE_VOXCODE =
  'VOX1:hVNRbhMxEL2KNd9OtNs2UPxHgQYkIlBBFRKKosl6smvhtbdjb9pSReIaHKE_XKI34STIyW6yCKr-Zcfz5r0383IHoaioxkviYLwDlUtomAJFUHdgNCigUCCXvqm8o1FZew0SHNYECt4MnsR0tn3SFAo2TdxOgwvUxgt0aH1prloSRYWtJoFrKkSFbRw1yJZaFrVxBmPLJCiKkh_ug7GWanJRrH2BVooCrVnywz2JxrcsmEIkFoVFwyRCy2KKzLe_f_wMYub1GCRgGyvPoODyw5f3L89AQoGRSs-3oICTNJAQsQygvkJnrS9zAxIawxgJ5hIa4pXnGl1Bnw2lmdaUVUx4RhdM8jvzOm2lYB_CCjWlRXlNaXq_y6tFP58cLi1pUJFbkhBvG9o1LNHpBkMACdZfv2rj2--gTo4yCZUpq-77OM8yCbXR50xXqZCfTHaFKRr3eglqMp5IYAreJc2g8vFkIzsZAeMTOkI6BW6PKEGzWROobHx8KiF6t_09mUjwbWza2DOOhhSFd-tFNO72UYrU4e2aGCQY_tiFDhJmERrCb93LubEEyrXWSrhOLYl7zxPZlAtNTpN7lGmbn0XqLLcz692dNLmEXISI0RTpkhVTqLzVWzfJLJMlDDQLoPLTTEJY3RzcnkgIETl-Wt0MNZLTf1U2cwk1plAcclAfSC0uyYKC6TDyIGGNtt0vOiKXFHcDUqTe_Wu9QcY6XW4vMcXBgRodnSYBN6BGz9La9vhhCnr07tQdMhvnkw6ajZ8fbeb7rdeDC_UGzvzDr2iIxUU382kHw5D0CtKJ_8f_4i_tgz9SDzxkv4PnHTbPNvPNfLP5Aw';

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function decodeBase64Url(payload) {
  if (!payload || !/^[A-Za-z0-9_-]+={0,2}$/.test(payload)) {
    throw new Error('INVALID_B64');
  }
  let normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  while (normalized.length % 4 !== 0) {
    normalized += '=';
  }
  let binary;
  try {
    binary = window.atob(normalized);
  } catch {
    throw new Error('INVALID_B64');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function decompressBytes(bytes, format) {
  const ds = new DecompressionStream(format);
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > VOXCODE_MAX_JSON_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel errors
        }
        throw new Error('TOO_LARGE');
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(out);
}

/**
 * Decodes and validates a `VOX1:...` string locally in the browser.
 * @param {string} rawInput
 * @returns {Promise<{ ok: true, manifest: object } | { ok: false, code: string }>}
 */
export async function decodeVoxCode(rawInput) {
  const cleaned = String(rawInput || '').replace(/\s+/g, '');
  if (!cleaned) {
    return { ok: false, code: 'EMPTY' };
  }
  if (!cleaned.startsWith(VOXCODE_PREFIX)) {
    return { ok: false, code: 'BAD_PREFIX' };
  }
  if (cleaned.length > VOXCODE_MAX_CHARS) {
    return { ok: false, code: 'TOO_LONG' };
  }
  if (typeof DecompressionStream !== 'function') {
    return { ok: false, code: 'UNSUPPORTED_BROWSER' };
  }

  let compressed;
  try {
    compressed = decodeBase64Url(cleaned.slice(VOXCODE_PREFIX.length));
  } catch {
    return { ok: false, code: 'INVALID_B64' };
  }

  let jsonText = null;
  // Primary: RFC 1951 raw Deflate (matching VOXLAB Rust engine), fallback: zlib deflate
  for (const format of ['deflate-raw', 'deflate']) {
    try {
      jsonText = await decompressBytes(compressed, format);
      break;
    } catch (err) {
      if (err && err.message === 'TOO_LARGE') {
        return { ok: false, code: 'TOO_LARGE' };
      }
    }
  }

  if (jsonText === null) {
    return { ok: false, code: 'INVALID_DEFLATE' };
  }

  let manifest;
  try {
    manifest = JSON.parse(jsonText);
  } catch {
    return { ok: false, code: 'INVALID_JSON' };
  }

  if (!manifest || typeof manifest !== 'object' || manifest.schemaVersion !== 1) {
    return { ok: false, code: 'BAD_SCHEMA' };
  }

  const preset = manifest.preset;
  if (!preset || typeof preset !== 'object' || typeof preset.name !== 'string') {
    return { ok: false, code: 'BAD_SCHEMA' };
  }

  const nodes = Array.isArray(preset.nodes) ? preset.nodes : [];
  if (nodes.length > MAX_DSP_NODES) {
    return { ok: false, code: 'TOO_MANY_NODES' };
  }

  const macros = Array.isArray(preset.macros) ? preset.macros.slice(0, MAX_MACROS) : [];

  return {
    ok: true,
    manifest: {
      schemaVersion: 1,
      preset: {
        ...preset,
        nodes,
        macros,
      },
    },
  };
}

function fmtNum(val, digits = 1) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(digits);
}

function fmtPct(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0%';
  return `${Math.round(num * 100)}%`;
}

function formatNodeParams(node) {
  const type = String(node.type || '');
  switch (type) {
    case 'pitch_formant':
      return [
        `Pitch ${Number(node.pitchSemitones) > 0 ? '+' : ''}${fmtNum(node.pitchSemitones)} st`,
        `Formants ${Number(node.formantSemitones) > 0 ? '+' : ''}${fmtNum(node.formantSemitones)} st`,
        `Mix ${fmtPct(node.mix ?? 1)}`,
      ];
    case 'harmonizer':
      return [
        `V1 ${fmtNum(node.voice1Semitones)} st (${fmtPct(node.voice1Mix ?? 0)})`,
        `V2 ${fmtNum(node.voice2Semitones)} st (${fmtPct(node.voice2Mix ?? 0)})`,
        `Dry ${fmtPct(node.dryMix ?? 1)}`,
      ];
    case 'eq_bandpass':
      return [
        `${fmtNum(node.lowCutHz, 0)} Hz – ${fmtNum(node.highCutHz, 0)} Hz`,
        `Mid ${fmtNum(node.midFreqHz, 0)} Hz (${Number(node.midGainDb) > 0 ? '+' : ''}${fmtNum(node.midGainDb)} dB)`,
        `Q ${fmtNum(node.resonance)}`,
      ];
    case 'saturation':
      return [
        `Drive ${fmtPct(node.drive)}`,
        `Tone ${fmtPct(node.tone)}`,
        `Out ${fmtNum(node.outputGainDb)} dB`,
      ];
    case 'bitcrusher':
      return [
        `Downsample ×${fmtNum(node.downsample, 0)}`,
        `${fmtNum(node.bits, 0)} bits`,
        `Mix ${fmtPct(node.mix)}`,
      ];
    case 'ring_mod':
      return [
        `${fmtNum(node.freqHz, 0)} Hz`,
        String(node.waveform || 'sine'),
        `Mix ${fmtPct(node.mix)}`,
      ];
    case 'vocoder':
      return [`Carrier ${fmtNum(node.carrierHz, 0)} Hz`, `Mix ${fmtPct(node.mix)}`];
    case 'convolver':
      return [`IR ${String(node.irPreset || 'custom')}`, `Wet ${fmtPct(node.wet)}`];
    case 'reverb':
      return [
        `Room ${fmtPct(node.roomSize)}`,
        `Damp ${fmtPct(node.damping)}`,
        `Wet ${fmtPct(node.wet)}`,
      ];
    case 'echo':
      return [
        `${fmtNum(node.delayMs, 0)} ms`,
        `Feedback ${fmtPct(node.feedback)}`,
        `Mix ${fmtPct(node.mix)}`,
      ];
    case 'modulation':
      return [
        String(node.mode || 'chorus'),
        `${fmtNum(node.rateHz)} Hz`,
        `Depth ${fmtPct(node.depth)}`,
      ];
    case 'pitch_quantizer':
      return [
        String(node.scale || 'chromatic'),
        `Strength ${fmtPct(node.strength)}`,
      ];
    case 'vocal_trigger':
      return [
        String(node.mode || 'radio_squelch'),
        `Seuil ${fmtNum(node.thresholdDb, 0)} dB`,
        `Gain ${fmtNum(node.sfxGainDb, 0)} dB`,
      ];
    default:
      return [];
  }
}

export function initVoxCodeInspector(root) {
  if (!root) return;

  const inputEl = root.querySelector('#voxcode-input');
  const inspectBtn = root.querySelector('#voxcode-inspect-btn');
  const exampleBtn = root.querySelector('#voxcode-example-btn');
  const copyBtn = root.querySelector('#voxcode-copy-btn');
  const clearBtn = root.querySelector('#voxcode-clear-btn');
  const outputEl = root.querySelector('#voxcode-output');

  if (!inputEl || !outputEl) return;

  let lastResult = null;
  let debounceTimer = 0;
  let copyResetTimer = 0;

  function renderIdle() {
    outputEl.innerHTML = '';
    outputEl.className = 'voxcode-output voxcode-output--idle';

    const p = document.createElement('p');
    p.className = 'voxcode-output__hint';
    p.textContent = t('voxcode.idleHint');
    outputEl.appendChild(p);
  }

  function renderError(errorCode) {
    outputEl.innerHTML = '';
    outputEl.className = 'voxcode-output voxcode-output--error';

    const title = document.createElement('div');
    title.className = 'voxcode-output__err-title';
    title.textContent = t('voxcode.errorTitle');
    outputEl.appendChild(title);

    const msg = document.createElement('p');
    msg.className = 'voxcode-output__err-msg';
    msg.textContent = t(`voxcode.errors.${errorCode}`);
    outputEl.appendChild(msg);
  }

  function renderDecoded(manifest) {
    const preset = manifest.preset;
    outputEl.innerHTML = '';
    outputEl.className = 'voxcode-output voxcode-output--ready';

    // Header: Name + Author + Badges
    const head = document.createElement('div');
    head.className = 'voxcode-result__head';

    const titleGroup = document.createElement('div');
    const name = document.createElement('h3');
    name.className = 'voxcode-result__name';
    name.textContent = preset.name || preset.id || 'Preset';
    titleGroup.appendChild(name);

    const meta = document.createElement('div');
    meta.className = 'voxcode-result__meta';
    const metaItems = [];
    if (preset.author) metaItems.push(`${t('voxcode.by')} ${preset.author}`);
    if (preset.category) metaItems.push(String(preset.category));
    metaItems.push(
      preset.transitionMode === 'glitch_burst'
        ? t('voxcode.transitionGlitch')
        : t('voxcode.transitionCrossfade'),
    );
    meta.textContent = metaItems.join(' · ');
    titleGroup.appendChild(meta);
    head.appendChild(titleGroup);

    const badges = document.createElement('div');
    badges.className = 'voxcode-result__badges';

    const tierKey = ['ultra-light', 'light', 'medium', 'heavy'].includes(preset.performanceTier)
      ? preset.performanceTier
      : 'light';
    const tierBadge = document.createElement('span');
    tierBadge.className = 'tag tag--accent';
    tierBadge.textContent = t(`catalog.tiers.${tierKey}`);
    badges.appendChild(tierBadge);

    const countBadge = document.createElement('span');
    countBadge.className = 'tag mono';
    countBadge.textContent = t('voxcode.nodesCount', { count: preset.nodes.length });
    badges.appendChild(countBadge);

    head.appendChild(badges);
    outputEl.appendChild(head);

    if (preset.description) {
      const desc = document.createElement('p');
      desc.className = 'voxcode-result__desc';
      desc.textContent = preset.description;
      outputEl.appendChild(desc);
    }

    // Macros (if present)
    if (preset.macros.length > 0) {
      const macrosWrap = document.createElement('div');
      macrosWrap.className = 'voxcode-result__section';

      const mLabel = document.createElement('div');
      mLabel.className = 'voxcode-result__label';
      mLabel.textContent = t('voxcode.macrosTitle');
      macrosWrap.appendChild(mLabel);

      const mRow = document.createElement('div');
      mRow.className = 'voxcode-macros';
      preset.macros.forEach((macro) => {
        const pill = document.createElement('span');
        pill.className = 'voxcode-macro-pill';
        const valPct = Math.round((Number(macro.value) || 0) * 100);
        pill.textContent = `${macro.label || macro.id || 'Macro'} · ${valPct}%`;
        mRow.appendChild(pill);
      });
      macrosWrap.appendChild(mRow);
      outputEl.appendChild(macrosWrap);
    }

    // DSP Effects List
    const nodesWrap = document.createElement('div');
    nodesWrap.className = 'voxcode-result__section';

    const nLabel = document.createElement('div');
    nLabel.className = 'voxcode-result__label';
    nLabel.textContent = t('voxcode.effectsTitle');
    nodesWrap.appendChild(nLabel);

    if (preset.nodes.length === 0) {
      const emptyNodes = document.createElement('p');
      emptyNodes.className = 'voxcode-result__desc';
      emptyNodes.textContent = t('voxcode.noEffects');
      nodesWrap.appendChild(emptyNodes);
    } else {
      const list = document.createElement('ol');
      list.className = 'voxcode-nodes';

      preset.nodes.forEach((node) => {
        const li = document.createElement('li');
        li.className = 'voxcode-node';
        if (node.enabled === false) {
          li.classList.add('is-disabled');
        }

        const topRow = document.createElement('div');
        topRow.className = 'voxcode-node__head';

        const effectName = document.createElement('span');
        effectName.className = 'voxcode-node__name';
        const typeKey = String(node.type || 'unknown');
        const localizedName = t(`voxcode.nodeTypes.${typeKey}`);
        effectName.textContent =
          localizedName !== `voxcode.nodeTypes.${typeKey}` ? localizedName : typeKey;
        topRow.appendChild(effectName);

        const statePill = document.createElement('span');
        statePill.className = 'voxcode-node__state mono';
        statePill.textContent = node.enabled === false ? 'OFF' : 'ON';
        topRow.appendChild(statePill);
        li.appendChild(topRow);

        const params = formatNodeParams(node);
        if (params.length > 0) {
          const paramsRow = document.createElement('div');
          paramsRow.className = 'voxcode-node__params';
          params.forEach((pText) => {
            const chip = document.createElement('span');
            chip.className = 'module-chip mono';
            chip.textContent = pText;
            paramsRow.appendChild(chip);
          });
          li.appendChild(paramsRow);
        }

        list.appendChild(li);
      });

      nodesWrap.appendChild(list);
    }

    outputEl.appendChild(nodesWrap);
  }

  async function runInspect() {
    const raw = inputEl.value.trim();
    if (!raw) {
      lastResult = null;
      renderIdle();
      return;
    }

    const result = await decodeVoxCode(raw);
    lastResult = result;
    if (result.ok) {
      renderDecoded(result.manifest);
    } else {
      renderError(result.code);
    }
  }

  inspectBtn?.addEventListener('click', () => {
    runInspect();
  });

  exampleBtn?.addEventListener('click', () => {
    inputEl.value = EXAMPLE_VOXCODE;
    runInspect();
  });

  copyBtn?.addEventListener('click', async () => {
    const valueToCopy = inputEl.value.trim() || EXAMPLE_VOXCODE;
    if (!inputEl.value.trim()) {
      inputEl.value = EXAMPLE_VOXCODE;
      runInspect();
    }
    const ok = await copyText(valueToCopy);
    const labelEl = copyBtn.querySelector('[data-copy-label]') || copyBtn;
    labelEl.textContent = ok ? t('voxcode.copied') : t('voxcode.copy');
    copyBtn.classList.toggle('is-copied', ok);
    window.clearTimeout(copyResetTimer);
    copyResetTimer = window.setTimeout(() => {
      labelEl.textContent = t('voxcode.copy');
      copyBtn.classList.remove('is-copied');
    }, 2000);
  });

  clearBtn?.addEventListener('click', () => {
    inputEl.value = '';
    lastResult = null;
    renderIdle();
    inputEl.focus();
  });

  inputEl.addEventListener('input', () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(runInspect, 260);
  });

  window.addEventListener('voxlab:langchange', () => {
    if (!lastResult) {
      renderIdle();
    } else if (lastResult.ok) {
      renderDecoded(lastResult.manifest);
    } else {
      renderError(lastResult.code);
    }
  });

  renderIdle();
}
