/**
 * VOXLAB — 5-Theme Switcher & Persistence
 *
 * Themes:
 *  - obsidian-gold (default)
 *  - voxlab-cyber
 *  - obsidian-amber
 *  - midnight-neon
 *  - minimal-dark
 */

const STORAGE_KEY = 'voxlab_website_theme';
export const DEFAULT_THEME = 'obsidian-gold';

export const THEMES = [
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    swatch: 'linear-gradient(135deg, #F4E4CB 0%, #D8B88C 58%, #0B0D12 100%)',
    metaColor: '#0B0D12',
  },
  {
    id: 'voxlab-cyber',
    label: 'VOXLAB Cyber',
    swatch: 'linear-gradient(135deg, #C4B5FD 0%, #8B5CF6 60%, #0B0E17 100%)',
    metaColor: '#0B0E17',
  },
  {
    id: 'obsidian-amber',
    label: 'Obsidian Amber',
    swatch: 'linear-gradient(135deg, #FCD34D 0%, #F59E0B 60%, #0A0A0C 100%)',
    metaColor: '#0A0A0C',
  },
  {
    id: 'midnight-neon',
    label: 'Midnight Neon',
    swatch: 'linear-gradient(135deg, #06B6D4 0%, #EC4899 68%, #070B14 100%)',
    metaColor: '#070B14',
  },
  {
    id: 'minimal-dark',
    label: 'Minimal Dark',
    swatch: 'linear-gradient(135deg, #FAFAFA 0%, #A1A1AA 62%, #111214 100%)',
    metaColor: '#111214',
  },
];

const VALID_IDS = new Set(THEMES.map((t) => t.id));
let activeTheme = DEFAULT_THEME;

function readSavedTheme() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_IDS.has(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
  return DEFAULT_THEME;
}

function saveTheme(themeId) {
  try {
    window.localStorage.setItem(STORAGE_KEY, themeId);
  } catch {
    // Ignore storage access errors
  }
}

function syncThemeButtons() {
  const buttons = document.querySelectorAll('[data-theme-choice]');
  buttons.forEach((btn) => {
    const isSelected = btn.getAttribute('data-theme-choice') === activeTheme;
    btn.setAttribute('aria-pressed', String(isSelected));
  });
}

function updateThemeMetaColor(themeId) {
  const meta = document.querySelector('meta[name="theme-color"]');
  const def = THEMES.find((t) => t.id === themeId);
  if (meta && def) {
    meta.setAttribute('content', def.metaColor);
  }
}

export function getTheme() {
  return activeTheme;
}

export function setTheme(themeId, { persist = true } = {}) {
  const next = VALID_IDS.has(themeId) ? themeId : DEFAULT_THEME;
  activeTheme = next;
  document.documentElement.setAttribute('data-theme', next);
  updateThemeMetaColor(next);
  syncThemeButtons();
  if (persist) {
    saveTheme(next);
  }
  window.dispatchEvent(new CustomEvent('voxlab:themechange', { detail: { theme: next } }));
}

/**
 * Renders 5 discrete theme swatch buttons inside every `[data-theme-switcher]` container.
 */
export function initThemes() {
  const initial = readSavedTheme();
  const containers = document.querySelectorAll('[data-theme-switcher]');

  containers.forEach((container) => {
    container.innerHTML = '';
    THEMES.forEach((theme) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-swatch';
      btn.setAttribute('data-theme-choice', theme.id);
      btn.setAttribute('aria-label', theme.label);
      btn.setAttribute('title', theme.label);
      btn.setAttribute('aria-pressed', String(theme.id === initial));
      btn.style.setProperty('--swatch-bg', theme.swatch);
      btn.addEventListener('click', () => setTheme(theme.id));
      container.appendChild(btn);
    });
  });

  setTheme(initial, { persist: false });
}
