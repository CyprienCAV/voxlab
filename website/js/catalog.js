/**
 * VOXLAB — Voice Catalog Preview (Live GitHub Catalog + Clean Local Fallback)
 *
 * Attempts to fetch `https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json`.
 * Falls back cleanly to `./data/preview-voices.json` (the 15 planned launch voices)
 * until Milestone 4 publishes `voxlab-catalog`.
 */

import { getLang, t } from './i18n.js';

const REMOTE_CATALOG_URL =
  'https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json';
const FALLBACK_CATALOG_URL = './data/preview-voices.json';
const CACHE_KEY = 'voxlab_catalog_cache_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

const CATEGORIES = ['all', 'radio', 'boss', 'human', 'scifi', 'ambiance'];

let activeCategory = 'all';
let catalogState = {
  isLive: false,
  packs: [],
};

function normalizeCategory(raw) {
  const key = String(raw || '').toLowerCase().trim();
  if (key === 'radio') return 'radio';
  if (key === 'boss' || key === 'monster' || key === 'monsters' || key === 'creature') return 'boss';
  if (key === 'human' || key === 'humain' || key === 'character' || key === 'voice') return 'human';
  if (key === 'scifi' || key === 'sci-fi' || key === 'robot' || key === 'cyber') return 'scifi';
  if (key === 'ambiance' || key === 'ambient' || key === 'atmosphere' || key === 'utility') {
    return 'ambiance';
  }
  return 'ambiance';
}

function localizedText(value, fallback = '') {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  const lang = getLang();
  return value[lang] || value.fr || value.en || fallback;
}

function readCache() {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(payload) {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), ...payload }));
  } catch {
    // Ignore sessionStorage restrictions
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = await res.json();
    return json && Array.isArray(json.packs) ? json : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadCatalogData() {
  const cached = readCache();
  if (cached && Array.isArray(cached.packs) && cached.packs.length > 0) {
    return { isLive: Boolean(cached.isLive), packs: cached.packs };
  }

  const remote = await fetchJsonWithTimeout(REMOTE_CATALOG_URL, 4000);
  if (remote && remote.packs.length > 0) {
    const result = { isLive: true, packs: remote.packs };
    writeCache(result);
    return result;
  }

  const local = await fetchJsonWithTimeout(FALLBACK_CATALOG_URL, 4000);
  const packs = local && Array.isArray(local.packs) ? local.packs : [];
  const result = { isLive: false, packs };
  writeCache(result);
  return result;
}

export function initCatalog({ filtersContainer, statusBadge, countEl, gridContainer, onSelectCurve }) {
  if (!gridContainer) return;

  function renderFilters() {
    if (!filtersContainer) return;
    filtersContainer.innerHTML = '';

    CATEGORIES.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-pill';
      btn.setAttribute('data-catalog-filter', cat);
      btn.setAttribute('aria-pressed', String(cat === activeCategory));
      btn.textContent = t(`catalog.filters.${cat}`);
      btn.addEventListener('click', () => {
        activeCategory = cat;
        renderFilters();
        renderVoices();
      });
      filtersContainer.appendChild(btn);
    });
  }

  function renderVoices() {
    const filtered = catalogState.packs.filter((pack) => {
      if (activeCategory === 'all') return true;
      return normalizeCategory(pack.category) === activeCategory;
    });

    if (statusBadge) {
      statusBadge.textContent = catalogState.isLive
        ? t('catalog.badgeLive')
        : t('catalog.badgePreview');
    }

    if (countEl) {
      countEl.textContent = t('catalog.countLabel', { count: filtered.length });
    }

    gridContainer.innerHTML = '';

    filtered.forEach((pack) => {
      const card = document.createElement('article');
      card.className = 'glass-panel voice-card';
      card.setAttribute('data-voice-category', normalizeCategory(pack.category));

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

      const footer = document.createElement('div');
      footer.className = 'voice-card__footer';

      const modulesWrap = document.createElement('div');
      modulesWrap.className = 'voice-card__modules';
      const modules = Array.isArray(pack.dspModules) && pack.dspModules.length
        ? pack.dspModules
        : Array.isArray(pack.tags)
          ? pack.tags.slice(0, 3)
          : [];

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
  }

  renderFilters();

  loadCatalogData().then((data) => {
    catalogState = data;
    renderVoices();
  });

  window.addEventListener('voxlab:langchange', () => {
    renderFilters();
    renderVoices();
  });
}
