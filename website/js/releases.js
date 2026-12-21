/**
 * VOXLAB — Dynamic GitHub Releases Loader with Honest Pre-v1.0 Fallback
 *
 * Fetches `https://api.github.com/repos/CyprienCAV/voxlab/releases/latest`
 * with short sessionStorage caching (5 min) to spare GitHub API rate limits.
 *
 * - If a release exists: detects Windows installer (.exe / .msi) and portable
 *   archive (.zip), displays version, localized date, real MB size, primary
 *   download CTA, portable link, and expandable release notes accordion.
 * - If 404 or network error: displays an honest "In Development — Preview"
 *   fallback without fabricated download links or benchmark claims.
 */

import { getLang, t } from './i18n.js';

const REPO_URL = 'https://github.com/CyprienCAV/voxlab';
const RELEASES_API = 'https://api.github.com/repos/CyprienCAV/voxlab/releases/latest';
const CACHE_KEY = 'voxlab_github_release_cache_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

let latestState = { status: 'loading', release: null };
let notesExpanded = false;

const ICONS = {
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></svg>`,
  github: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.477 2 2 6.59 2 12.253c0 4.53 2.865 8.372 6.839 9.727.5.095.682-.222.682-.493 0-.243-.009-.887-.014-1.741-2.782.619-3.369-1.374-3.369-1.374-.454-1.182-1.11-1.497-1.11-1.497-.908-.636.069-.623.069-.623 1.004.072 1.532 1.057 1.532 1.057.892 1.566 2.341 1.114 2.91.852.092-.663.35-1.114.636-1.371-2.22-.259-4.555-1.138-4.555-5.065 0-1.119.39-2.033 1.029-2.75-.103-.259-.446-1.302.098-2.713 0 0 .84-.275 2.75 1.05A9.364 9.364 0 0 1 12 6.96c.85.004 1.705.118 2.504.345 1.909-1.325 2.747-1.05 2.747-1.05.546 1.411.202 2.454.1 2.713.64.717 1.028 1.631 1.028 2.75 0 3.937-2.339 4.803-4.566 5.057.359.317.678.943.678 1.901 0 1.372-.012 2.479-.012 2.816 0 .274.18.593.688.492C19.138 20.62 22 16.782 22 12.253 22 6.59 17.523 2 12 2Z"/></svg>`,
  chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  archive: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>`,
};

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

function formatSizeMb(bytes) {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  const locale = getLang() === 'en' ? 'en-US' : 'fr-FR';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(mb);
  return `${formatted} ${t('releases.sizeUnit')}`;
}

function formatReleaseDate(isoDate) {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const locale = getLang() === 'en' ? 'en-US' : 'fr-FR';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}

function pickWindowsAssets(assets) {
  if (!Array.isArray(assets)) {
    return { installer: null, portable: null };
  }

  const valid = assets.filter(
    (a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string',
  );

  // Prefer explicit Windows installer (.exe / .msi) not labeled portable
  const installer =
    valid.find((a) => /\.(exe|msi)$/i.test(a.name) && !/portable/i.test(a.name)) ||
    valid.find((a) => /\.(exe|msi)$/i.test(a.name)) ||
    null;

  // Prefer portable .zip or any .zip archive
  const portable =
    valid.find((a) => /portable.*\.zip$/i.test(a.name)) ||
    valid.find((a) => /\.zip$/i.test(a.name)) ||
    null;

  return { installer, portable };
}

/**
 * Safely converts plain GitHub release markdown notes into sanitized DOM elements
 * without injecting untrusted HTML.
 */
function appendSafeReleaseNotes(container, markdownText) {
  const source = typeof markdownText === 'string' ? markdownText.trim() : '';
  if (!source) {
    const p = document.createElement('p');
    p.textContent = t('releases.emptyNotes');
    container.appendChild(p);
    return;
  }

  const lines = source.split(/\r?\n/);
  let currentList = null;

  function flushList() {
    if (currentList) {
      container.appendChild(currentList);
      currentList = null;
    }
  }

  function appendInlineTokens(parent, text) {
    const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const token = match[0];
      if (token.startsWith('`') && token.endsWith('`')) {
        const code = document.createElement('code');
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith('**') && token.endsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const h4 = document.createElement('h4');
      h4.textContent = headingMatch[1];
      container.appendChild(h4);
      return;
    }

    const bulletMatch = line.match(/^[-*+]\s+(.*)$/);
    if (bulletMatch) {
      if (!currentList) {
        currentList = document.createElement('ul');
      }
      const li = document.createElement('li');
      appendInlineTokens(li, bulletMatch[1]);
      currentList.appendChild(li);
      return;
    }

    flushList();
    const p = document.createElement('p');
    appendInlineTokens(p, line);
    container.appendChild(p);
  });

  flushList();
}

function renderConsole(container) {
  if (!container) return;
  container.innerHTML = '';

  if (latestState.status === 'loading') {
    container.innerHTML = `
      <div class="release-console__top">
        <span class="tag tag--accent">${t('releases.loadingBadge')}</span>
      </div>
      <p class="release-console__desc">${t('releases.loadingDesc')}</p>
    `;
    return;
  }

  if (latestState.status === 'ready' && latestState.release) {
    const rel = latestState.release;
    const { installer, portable } = pickWindowsAssets(rel.assets);
    const version = rel.tag_name || rel.name || 'Release';
    const dateStr = formatReleaseDate(rel.published_at);
    const primaryAsset = installer || portable;
    const primaryHref = primaryAsset ? primaryAsset.browser_download_url : rel.html_url || `${REPO_URL}/releases`;
    const primarySize = primaryAsset ? formatSizeMb(primaryAsset.size) : null;
    const portableSize = portable ? formatSizeMb(portable.size) : null;

    const top = document.createElement('div');
    top.className = 'release-console__top';

    const badge = document.createElement('span');
    badge.className = 'tag tag--accent mono';
    badge.textContent = `${t('releases.latestBadge')} · ${version}`;
    top.appendChild(badge);

    const meta = document.createElement('div');
    meta.className = 'release-console__meta';
    const metaParts = [];
    if (dateStr) metaParts.push(`${t('releases.publishedOn')} ${dateStr}`);
    if (primarySize) metaParts.push(primarySize);
    metaParts.push('Windows 10/11 (x64)');
    metaParts.forEach((part, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'release-console__meta-sep';
        sep.textContent = '·';
        meta.appendChild(sep);
      }
      const span = document.createElement('span');
      if (part === primarySize) span.className = 'mono';
      span.textContent = part;
      meta.appendChild(span);
    });
    top.appendChild(meta);
    container.appendChild(top);

    const actions = document.createElement('div');
    actions.className = 'release-console__actions';

    const primaryBtn = document.createElement('a');
    primaryBtn.className = 'btn btn--primary';
    primaryBtn.href = primaryHref;
    primaryBtn.target = '_blank';
    primaryBtn.rel = 'noopener noreferrer';
    primaryBtn.innerHTML = `${ICONS.download}<span></span>`;
    primaryBtn.querySelector('span').textContent = primarySize
      ? `${t('releases.ctaDownloadWin')} (${primarySize})`
      : t('releases.ctaDownloadWin');
    actions.appendChild(primaryBtn);

    if (portable && portable !== primaryAsset) {
      const portableBtn = document.createElement('a');
      portableBtn.className = 'btn btn--secondary';
      portableBtn.href = portable.browser_download_url;
      portableBtn.target = '_blank';
      portableBtn.rel = 'noopener noreferrer';
      portableBtn.innerHTML = `${ICONS.archive}<span></span>`;
      portableBtn.querySelector('span').textContent = portableSize
        ? `${t('releases.ctaPortable')} (${portableSize})`
        : t('releases.ctaPortable');
      actions.appendChild(portableBtn);
    }

    const allReleasesLink = document.createElement('a');
    allReleasesLink.className = 'btn btn--ghost';
    allReleasesLink.href = rel.html_url || `${REPO_URL}/releases`;
    allReleasesLink.target = '_blank';
    allReleasesLink.rel = 'noopener noreferrer';
    allReleasesLink.textContent = t('releases.ctaReleases');
    actions.appendChild(allReleasesLink);

    container.appendChild(actions);

    // Expandable Release Notes accordion
    const notesWrap = document.createElement('div');
    notesWrap.className = 'release-notes';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'release-notes__trigger';
    toggleBtn.setAttribute('aria-expanded', String(notesExpanded));
    toggleBtn.setAttribute('aria-controls', 'release-notes-panel');
    toggleBtn.innerHTML = `<span></span>${ICONS.chevron}`;
    toggleBtn.querySelector('span').textContent = t('releases.notesToggle');

    const notesPanel = document.createElement('div');
    notesPanel.id = 'release-notes-panel';
    notesPanel.className = 'release-notes__body';
    notesPanel.hidden = !notesExpanded;
    appendSafeReleaseNotes(notesPanel, rel.body);

    toggleBtn.addEventListener('click', () => {
      notesExpanded = !notesExpanded;
      toggleBtn.setAttribute('aria-expanded', String(notesExpanded));
      notesPanel.hidden = !notesExpanded;
    });

    notesWrap.appendChild(toggleBtn);
    notesWrap.appendChild(notesPanel);
    container.appendChild(notesWrap);
    return;
  }

  // Honest Pre-v1.0 Fallback (404 / no release / offline)
  const top = document.createElement('div');
  top.className = 'release-console__top';

  const devBadge = document.createElement('span');
  devBadge.className = 'tag tag--accent';
  devBadge.textContent = t('releases.devBadge');
  top.appendChild(devBadge);

  const devMeta = document.createElement('span');
  devMeta.className = 'release-console__meta';
  devMeta.textContent = t('releases.devMeta');
  top.appendChild(devMeta);

  const desc = document.createElement('p');
  desc.className = 'release-console__desc';
  desc.textContent = t('releases.devDesc');

  const actions = document.createElement('div');
  actions.className = 'release-console__actions';

  const followBtn = document.createElement('a');
  followBtn.className = 'btn btn--primary';
  followBtn.href = REPO_URL;
  followBtn.target = '_blank';
  followBtn.rel = 'noopener noreferrer';
  followBtn.innerHTML = `${ICONS.github}<span></span>`;
  followBtn.querySelector('span').textContent = t('releases.ctaFollow');
  actions.appendChild(followBtn);

  const secondaryGroup = document.createElement('div');
  secondaryGroup.className = 'release-console__secondary-links';

  const releasesLink = document.createElement('a');
  releasesLink.className = 'btn btn--secondary';
  releasesLink.href = `${REPO_URL}/releases`;
  releasesLink.target = '_blank';
  releasesLink.rel = 'noopener noreferrer';
  releasesLink.textContent = t('releases.ctaReleases');
  secondaryGroup.appendChild(releasesLink);

  const issuesLink = document.createElement('a');
  issuesLink.className = 'btn btn--ghost';
  issuesLink.href = `${REPO_URL}/issues`;
  issuesLink.target = '_blank';
  issuesLink.rel = 'noopener noreferrer';
  issuesLink.textContent = t('releases.ctaIssues');
  secondaryGroup.appendChild(issuesLink);

  actions.appendChild(secondaryGroup);

  container.appendChild(top);
  container.appendChild(desc);
  container.appendChild(actions);
}

async function fetchLatestRelease() {
  const cached = readCache();
  if (cached) {
    return cached.status === 'ready'
      ? { status: 'ready', release: cached.release }
      : { status: 'fallback', release: null };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      writeCache({ status: 'fallback', release: null });
      return { status: 'fallback', release: null };
    }

    const data = await response.json();
    if (!data || typeof data !== 'object' || !data.tag_name) {
      writeCache({ status: 'fallback', release: null });
      return { status: 'fallback', release: null };
    }

    const compact = {
      tag_name: data.tag_name,
      name: data.name || data.tag_name,
      published_at: data.published_at || data.created_at || null,
      html_url: data.html_url || `${REPO_URL}/releases`,
      body: typeof data.body === 'string' ? data.body : '',
      assets: Array.isArray(data.assets)
        ? data.assets.map((a) => ({
            name: a.name,
            size: a.size,
            browser_download_url: a.browser_download_url,
          }))
        : [],
    };

    writeCache({ status: 'ready', release: compact });
    return { status: 'ready', release: compact };
  } catch {
    return { status: 'fallback', release: null };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function initReleases(container) {
  if (!container) return;

  renderConsole(container);

  fetchLatestRelease().then((result) => {
    latestState = result;
    renderConsole(container);
  });

  window.addEventListener('voxlab:langchange', () => {
    renderConsole(container);
  });
}
