/**
 * VOXLAB — Streamlined 5-Voice GMod Showcase & Ready-to-Drop Avant/Après Samples
 *
 * Renders the 5 showcase voices crafted for Garry's Mod voice compression
 * plus a sober 6th card highlighting on-demand `.voxpack` packs inside the app.
 *
 * Audio preview slots (`website/assets/samples/*.mp3`) never trigger 404 requests
 * or show broken players while sample paths are `null`. Once paths are populated
 * in `website/data/preview-voices.json`, Avant / Après playback activates cleanly.
 */

import { getLang, t } from './i18n.js';

const SHOWCASE_DATA_URL = './data/preview-voices.json';

let packs = [];
let activeAudio = null;
let activePlayBtn = null;

const ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5L8 5.5Z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`,
  wave: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 12h2M8 8v8M12 5v14M16 9v6M20 12h-1"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
};

function localizedText(value, fallback = '') {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  const lang = getLang();
  return value[lang] || value.fr || value.en || fallback;
}

function stopCurrentAudio() {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore media reset errors
    }
    activeAudio = null;
  }
  if (activePlayBtn) {
    activePlayBtn.setAttribute('aria-pressed', 'false');
    const iconSpan = activePlayBtn.querySelector('[data-play-icon]');
    if (iconSpan) iconSpan.innerHTML = ICONS.play;
    activePlayBtn = null;
  }
}

/**
 * Builds an Avant / Après audio preview widget ONLY if local `.mp3` paths exist.
 * Otherwise renders a clean, zero-network-request placeholder pill.
 */
function buildSampleSlot(pack) {
  const samples = pack.samples || {};
  const hasBefore = typeof samples.before === 'string' && samples.before.trim().length > 0;
  const hasAfter = typeof samples.after === 'string' && samples.after.trim().length > 0;

  if (!hasBefore && !hasAfter) {
    const slot = document.createElement('div');
    slot.className = 'voice-sample voice-sample--pending';
    slot.innerHTML = `${ICONS.wave}<span></span>`;
    slot.querySelector('span').textContent = t('catalog.sampleSoon');
    return slot;
  }

  const slot = document.createElement('div');
  slot.className = 'voice-sample voice-sample--ready';

  let mode = hasAfter ? 'after' : 'before';
  const audio = document.createElement('audio');
  audio.preload = 'none';
  audio.src = mode === 'after' ? samples.after : samples.before;

  const toggleGroup = document.createElement('div');
  toggleGroup.className = 'sample-toggle';
  toggleGroup.setAttribute('role', 'group');

  const beforeBtn = document.createElement('button');
  beforeBtn.type = 'button';
  beforeBtn.className = 'sample-toggle__btn';
  beforeBtn.textContent = t('catalog.sampleBefore');
  beforeBtn.disabled = !hasBefore;
  beforeBtn.setAttribute('aria-pressed', String(mode === 'before'));

  const afterBtn = document.createElement('button');
  afterBtn.type = 'button';
  afterBtn.className = 'sample-toggle__btn';
  afterBtn.textContent = t('catalog.sampleAfter');
  afterBtn.disabled = !hasAfter;
  afterBtn.setAttribute('aria-pressed', String(mode === 'after'));

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'sample-play-btn';
  playBtn.setAttribute('aria-pressed', 'false');
  playBtn.setAttribute('aria-label', t('catalog.samplePlay'));
  playBtn.innerHTML = `<span data-play-icon>${ICONS.play}</span>`;

  function setMode(nextMode) {
    if (nextMode === 'before' && !hasBefore) return;
    if (nextMode === 'after' && !hasAfter) return;
    const wasPlaying = activeAudio === audio && !audio.paused;
    stopCurrentAudio();
    mode = nextMode;
    beforeBtn.setAttribute('aria-pressed', String(mode === 'before'));
    afterBtn.setAttribute('aria-pressed', String(mode === 'after'));
    audio.src = mode === 'after' ? samples.after : samples.before;
    if (wasPlaying) {
      triggerPlay();
    }
  }

  function triggerPlay() {
    if (activeAudio === audio && !audio.paused) {
      stopCurrentAudio();
      return;
    }
    stopCurrentAudio();
    activeAudio = audio;
    activePlayBtn = playBtn;
    playBtn.setAttribute('aria-pressed', 'true');
    const iconSpan = playBtn.querySelector('[data-play-icon]');
    if (iconSpan) iconSpan.innerHTML = ICONS.pause;

    audio.play().catch(() => {
      stopCurrentAudio();
    });
  }

  audio.addEventListener('ended', () => {
    if (activeAudio === audio) stopCurrentAudio();
  });

  // Hide broken player silently if a configured file fails to load
  audio.addEventListener('error', () => {
    if (activeAudio === audio) stopCurrentAudio();
    slot.className = 'voice-sample voice-sample--pending';
    slot.innerHTML = `${ICONS.wave}<span></span>`;
    slot.querySelector('span').textContent = t('catalog.sampleSoon');
  });

  beforeBtn.addEventListener('click', () => setMode('before'));
  afterBtn.addEventListener('click', () => setMode('after'));
  playBtn.addEventListener('click', triggerPlay);

  toggleGroup.appendChild(beforeBtn);
  toggleGroup.appendChild(afterBtn);
  slot.appendChild(playBtn);
  slot.appendChild(toggleGroup);
  return slot;
}

function buildMorePacksCard() {
  const card = document.createElement('article');
  card.className = 'glass-panel voice-card voice-card--more';

  const top = document.createElement('div');
  top.className = 'voice-card__more-icon';
  top.innerHTML = ICONS.plus;
  card.appendChild(top);

  const title = document.createElement('h3');
  title.className = 'voice-card__name';
  title.textContent = t('catalog.moreCard.title');
  card.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'voice-card__desc';
  desc.textContent = t('catalog.moreCard.desc');
  card.appendChild(desc);

  const footer = document.createElement('div');
  footer.className = 'voice-card__footer';

  const chip = document.createElement('span');
  chip.className = 'module-chip mono';
  chip.textContent = '.voxpack · SHA-256';
  footer.appendChild(chip);

  const suggestLink = document.createElement('a');
  suggestLink.className = 'voice-card__try';
  suggestLink.href = '#demander-une-voix';
  suggestLink.textContent = t('catalog.moreCard.cta');
  footer.appendChild(suggestLink);

  card.appendChild(footer);
  return card;
}

async function loadShowcaseVoices() {
  try {
    const res = await fetch(SHOWCASE_DATA_URL);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.packs) ? data.packs.slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function initCatalog({ gridContainer, onSelectCurve } = {}) {
  if (!gridContainer) return;

  function renderVoices() {
    stopCurrentAudio();
    gridContainer.innerHTML = '';

    packs.forEach((pack) => {
      const card = document.createElement('article');
      card.className = 'glass-panel voice-card';
      card.setAttribute('data-voice-id', pack.id || '');

      const top = document.createElement('div');
      top.className = 'voice-card__top';

      const name = document.createElement('h3');
      name.className = 'voice-card__name';
      name.textContent = localizedText(pack.name, pack.id || 'Voice');
      top.appendChild(name);

      const badges = document.createElement('div');
      badges.className = 'voice-card__badges';

      if (pack.builtIn) {
        const builtIn = document.createElement('span');
        builtIn.className = 'voice-badge voice-badge--builtin';
        builtIn.textContent = t('catalog.builtinBadge');
        badges.appendChild(builtIn);
      }

      const tierKey = pack.performanceTier || 'light';
      const tier = document.createElement('span');
      tier.className = 'voice-badge';
      tier.textContent = t(`catalog.tiers.${tierKey}`);
      badges.appendChild(tier);

      top.appendChild(badges);
      card.appendChild(top);

      const desc = document.createElement('p');
      desc.className = 'voice-card__desc';
      desc.textContent = localizedText(pack.description, '');
      card.appendChild(desc);

      if (pack.gmodTip) {
        const tip = document.createElement('p');
        tip.className = 'voice-card__tip';
        tip.textContent = localizedText(pack.gmodTip, '');
        card.appendChild(tip);
      }

      // Ready-to-drop Avant / Après audio preview slot
      card.appendChild(buildSampleSlot(pack));

      const footer = document.createElement('div');
      footer.className = 'voice-card__footer';

      const modulesWrap = document.createElement('div');
      modulesWrap.className = 'voice-card__modules';
      const modules = Array.isArray(pack.dspModules) ? pack.dspModules.slice(0, 3) : [];
      modules.forEach((mod) => {
        const chip = document.createElement('span');
        chip.className = 'module-chip mono';
        chip.textContent = String(mod);
        modulesWrap.appendChild(chip);
      });
      footer.appendChild(modulesWrap);

      if (pack.previewCurve && typeof onSelectCurve === 'function') {
        const tryBtn = document.createElement('button');
        tryBtn.type = 'button';
        tryBtn.className = 'voice-card__try';
        tryBtn.textContent = t('catalog.tryCurve');
        tryBtn.addEventListener('click', () => {
          onSelectCurve(pack.previewCurve);
        });
        footer.appendChild(tryBtn);
      }

      card.appendChild(footer);
      gridContainer.appendChild(card);
    });

    // Sober 6th card: "+ packs .voxpack à la demande dans l'app"
    gridContainer.appendChild(buildMorePacksCard());
  }

  loadShowcaseVoices().then((loaded) => {
    packs = loaded;
    renderVoices();
  });

  window.addEventListener('voxlab:langchange', renderVoices);
}
