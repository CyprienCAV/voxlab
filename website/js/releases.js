/**
 * VOXLAB — Direct Windows Installer Loader, OS Detector, SmartScreen & What's New
 *
 * Fetches `https://api.github.com/repos/CyprienCAV/voxlab/releases/latest`
 * with short sessionStorage caching (5 min):
 * - If a release with an `.exe` exists: targets `VOXLAB-Setup.exe` (or first `.exe`)
 *   directly via `browser_download_url` without redirecting the player to GitHub,
 *   plus a discreet secondary link for `VOXLAB-Portable.zip` if present.
 * - After clicking download: reveals a concise 2-step post-download box.
 * - Pre-v1.0 fallback (404 / no `.exe` / network error): displays a disabled
 *   "Installateur .exe — v1.0 bientôt disponible" button (no fake link, no GitHub redirect).
 * - Discreet non-Windows / mobile banner inviting visitors to open the page on Windows 10/11
 *   with a "Copy link" button.
 * - `#smartscreen` accordion: explains SmartScreen in 3 lines and displays SHA256SUMS.txt
 *   checksums when present in the latest release.
 * - `#whats-new` panel: fed from the release notes (honest pre-v1.0 state before release).
 */

import { getLang, t } from './i18n.js';

const REPO_URL = 'https://github.com/CyprienCAV/voxlab';
const ACTIONS_URL = `${REPO_URL}/actions`;
const RELEASES_API = 'https://api.github.com/repos/CyprienCAV/voxlab/releases/latest';
const CACHE_KEY = 'voxlab_github_release_cache_v3';
const CACHE_TTL_MS = 5 * 60 * 1000;

let latestState = { status: 'loading', release: null, checksumsText: null, checksumsUrl: null };
let downloadStarted = false;
let copyLinkTimer = 0;

const ICONS = {
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  archive: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  windows: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.5 10.8 4.4v7.1H3V5.5Zm8.9-1.3L21 3v8.5h-9.1V4.2ZM3 12.6h7.8v7.1L3 18.6v-6Zm8.9 0H21V21l-9.1-1.3v-7.1Z"/></svg>`,
};

async function copyTextToClipboard(text) {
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
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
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

function pickReleaseAssets(assets) {
  if (!Array.isArray(assets)) {
    return { installer: null, portable: null, checksums: null };
  }

  const valid = assets.filter(
    (a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string',
  );

  // Target VOXLAB-Setup.exe first, then first non-portable .exe, then any .exe
  const installer =
    valid.find((a) => /^voxlab-setup\.exe$/i.test(a.name)) ||
    valid.find((a) => /\.exe$/i.test(a.name) && !/portable/i.test(a.name)) ||
    valid.find((a) => /\.exe$/i.test(a.name)) ||
    null;

  // Target VOXLAB-Portable.zip first, then any portable .zip, then any .zip
  const portable =
    valid.find((a) => /^voxlab-portable\.zip$/i.test(a.name)) ||
    valid.find((a) => /portable.*\.zip$/i.test(a.name)) ||
    valid.find((a) => /\.zip$/i.test(a.name)) ||
    null;

  const checksums =
    valid.find((a) => /^sha256sums\.txt$/i.test(a.name)) ||
    valid.find((a) => /sha256.*\.txt$/i.test(a.name)) ||
    null;

  return { installer, portable, checksums };
}

/**
 * Detects whether the current visitor is on non-Windows desktop or mobile.
 * Returns { isNonWindows: boolean, osKind: 'mobile' | 'mac' | 'linux' | 'other' | 'windows' }.
 */
function detectVisitorPlatform() {
  const ua = String(navigator.userAgent || '');
  const platform = String(navigator.userAgentData?.platform || navigator.platform || '');
  const isMobileUa =
    Boolean(navigator.userAgentData?.mobile) ||
    /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isIpadDesktopMode = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;

  if (isMobileUa || isIpadDesktopMode) {
    return { isNonWindows: true, osKind: 'mobile' };
  }
  if (/Win/i.test(platform) || /Windows NT/i.test(ua)) {
    return { isNonWindows: false, osKind: 'windows' };
  }
  if (/Mac/i.test(platform) || /Macintosh|Mac OS X/i.test(ua)) {
    return { isNonWindows: true, osKind: 'mac' };
  }
  if (/Linux|X11|CrOS/i.test(platform) || /Linux|X11|CrOS/i.test(ua)) {
    return { isNonWindows: true, osKind: 'linux' };
  }
  return { isNonWindows: true, osKind: 'other' };
}

/**
 * Extracts standard `<64-hex>  <filename>` SHA-256 lines directly from the GitHub Release body
 * (fetched via `api.github.com` with full CORS support), avoiding cross-origin errors when
 * attempting to fetch `SHA256SUMS.txt` from `objects.githubusercontent.com`.
 */
export function extractChecksumsFromReleaseBody(body) {
  if (typeof body !== 'string' || !body.trim()) return null;
  const normalized = body.replace(/^\uFEFF/, '');
  const seen = new Set();
  const matches = [];

  for (const rawLine of normalized.split(/\r?\n/)) {
    const trimmed = rawLine.trim().replace(/^[-*+]\s+/, '').replace(/^`+|`+$/g, '').trim();
    const m = trimmed.match(/^([0-9a-fA-F]{64})\s+\*?([A-Za-z0-9][A-Za-z0-9._-]*)$/);
    if (!m) continue;
    const entry = `${m[1].toLowerCase()}  ${m[2]}`;
    if (!seen.has(entry)) {
      seen.add(entry);
      matches.push(entry);
    }
  }

  return matches.length > 0 ? matches.join('\n') : null;
}

/**
 * Safely renders GitHub release markdown notes using DOM nodes only.
 */
function appendSafeReleaseNotes(container, markdownText) {
  const source = typeof markdownText === 'string' ? markdownText.trim() : '';
  if (!source) {
    const p = document.createElement('p');
    p.textContent = t('whatsNew.emptyNotes');
    container.appendChild(p);
    return;
  }

  const lines = source.split(/\r?\n/);
  let currentList = null;
  let inCodeFence = false;
  let codeLines = [];

  function flushList() {
    if (currentList) {
      container.appendChild(currentList);
      currentList = null;
    }
  }

  function flushCodeBlock() {
    if (codeLines.length > 0) {
      const pre = document.createElement('pre');
      pre.className = 'smartscreen-checksum__pre mono';
      const code = document.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.appendChild(code);
      container.appendChild(pre);
      codeLines = [];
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

    if (line.startsWith('```')) {
      flushList();
      if (inCodeFence) {
        flushCodeBlock();
        inCodeFence = false;
      } else {
        inCodeFence = true;
        codeLines = [];
      }
      return;
    }

    if (inCodeFence) {
      codeLines.push(rawLine);
      return;
    }

    if (!line) {
      flushList();
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const h4 = document.createElement('h4');
      appendInlineTokens(h4, headingMatch[1]);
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

  if (inCodeFence) {
    flushCodeBlock();
  }
  flushList();
}

function renderOsBanner(bannerEl) {
  if (!bannerEl) return;
  const { isNonWindows, osKind } = detectVisitorPlatform();

  if (!isNonWindows) {
    bannerEl.hidden = true;
    bannerEl.innerHTML = '';
    return;
  }

  bannerEl.hidden = false;
  bannerEl.innerHTML = '';

  const textWrap = document.createElement('div');
  textWrap.className = 'os-banner__text';

  const icon = document.createElement('span');
  icon.className = 'os-banner__icon';
  icon.innerHTML = ICONS.windows;
  textWrap.appendChild(icon);

  const msg = document.createElement('span');
  msg.textContent =
    osKind === 'mobile' ? t('releases.osBannerMobile') : t('releases.osBannerDesktop');
  textWrap.appendChild(msg);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'os-banner__copy';
  copyBtn.innerHTML = `${ICONS.copy}<span></span>`;
  copyBtn.querySelector('span').textContent = t('releases.osCopyLink');

  copyBtn.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(window.location.href);
    const labelSpan = copyBtn.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = ok ? t('releases.osCopied') : t('releases.osCopyLink');
    }
    copyBtn.classList.toggle('is-copied', ok);
    window.clearTimeout(copyLinkTimer);
    copyLinkTimer = window.setTimeout(() => {
      const span = copyBtn.querySelector('span');
      if (span) span.textContent = t('releases.osCopyLink');
      copyBtn.classList.remove('is-copied');
    }, 2200);
  });

  bannerEl.appendChild(textWrap);
  bannerEl.appendChild(copyBtn);
}

function renderPostDownloadBox(container) {
  const box = document.createElement('div');
  box.className = 'post-download-box';
  box.setAttribute('role', 'status');

  const header = document.createElement('div');
  header.className = 'post-download-box__title';
  header.innerHTML = `${ICONS.check}<span></span>`;
  header.querySelector('span').textContent = t('releases.postDownloadTitle');
  box.appendChild(header);

  const list = document.createElement('ol');
  list.className = 'post-download-box__steps';

  const s1 = document.createElement('li');
  s1.textContent = t('releases.postDownloadStep1');
  list.appendChild(s1);

  const s2 = document.createElement('li');
  s2.textContent = t('releases.postDownloadStep2');
  list.appendChild(s2);

  box.appendChild(list);

  const guideLink = document.createElement('a');
  guideLink.className = 'post-download-box__link';
  guideLink.href = '#guide-gmod';
  guideLink.textContent = t('releases.postDownloadGuide');
  box.appendChild(guideLink);

  container.appendChild(box);
}

function renderConsole(container) {
  if (!container) return;
  container.innerHTML = '';

  if (latestState.status === 'loading') {
    const top = document.createElement('div');
    top.className = 'release-console__top';
    const badge = document.createElement('span');
    badge.className = 'tag tag--accent';
    badge.textContent = t('releases.loadingBadge');
    top.appendChild(badge);
    container.appendChild(top);

    const desc = document.createElement('p');
    desc.className = 'release-console__desc';
    desc.textContent = t('releases.loadingDesc');
    container.appendChild(desc);
    return;
  }

  const release = latestState.status === 'ready' ? latestState.release : null;
  const { installer, portable } = pickReleaseAssets(release?.assets);

  if (release && installer) {
    const version = release.tag_name || release.name || 'v1.0';
    const dateStr = formatReleaseDate(release.published_at);
    const installerSize = formatSizeMb(installer.size);
    const portableSize = portable ? formatSizeMb(portable.size) : null;

    const top = document.createElement('div');
    top.className = 'release-console__top';

    const badge = document.createElement('span');
    badge.className = 'tag tag--accent mono';
    badge.textContent = `${t('releases.latestBadge')} · ${version}`;
    top.appendChild(badge);

    const meta = document.createElement('div');
    meta.className = 'release-console__meta';
    const parts = [];
    if (dateStr) parts.push(`${t('releases.publishedOn')} ${dateStr}`);
    if (installerSize) parts.push(installerSize);
    parts.push('Windows 10 / 11 (64-bit)');

    parts.forEach((part, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'release-console__meta-sep';
        sep.textContent = '·';
        meta.appendChild(sep);
      }
      const span = document.createElement('span');
      if (part === installerSize) span.className = 'mono';
      span.textContent = part;
      meta.appendChild(span);
    });
    top.appendChild(meta);
    container.appendChild(top);

    const actions = document.createElement('div');
    actions.className = 'release-console__actions';

    // Direct .exe download link — does NOT redirect the player to GitHub
    const primaryBtn = document.createElement('a');
    primaryBtn.className = 'btn btn--primary';
    primaryBtn.href = installer.browser_download_url;
    primaryBtn.setAttribute('download', installer.name || 'VOXLAB-Setup.exe');
    primaryBtn.innerHTML = `${ICONS.download}<span></span>`;
    primaryBtn.querySelector('span').textContent = installerSize
      ? `${t('releases.ctaInstallExe')} (${installerSize})`
      : t('releases.ctaInstallExe');
    primaryBtn.addEventListener('click', () => {
      downloadStarted = true;
      renderConsole(container);
    });
    actions.appendChild(primaryBtn);

    if (portable) {
      const portableLink = document.createElement('a');
      portableLink.className = 'btn btn--ghost release-console__portable';
      portableLink.href = portable.browser_download_url;
      portableLink.setAttribute('download', portable.name || 'VOXLAB-Portable.zip');
      portableLink.innerHTML = `${ICONS.archive}<span></span>`;
      portableLink.querySelector('span').textContent = portableSize
        ? `${t('releases.ctaPortable')} (${portableSize})`
        : t('releases.ctaPortable');
      portableLink.addEventListener('click', () => {
        downloadStarted = true;
        renderConsole(container);
      });
      actions.appendChild(portableLink);
    }

    container.appendChild(actions);

    if (downloadStarted) {
      renderPostDownloadBox(container);
    }

    return;
  }

  // Honest Pre-v1.0 Fallback (404 / no .exe / offline):
  // Disabled .exe button — NO fake link, NO forced GitHub redirect to install.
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
  container.appendChild(top);

  const desc = document.createElement('p');
  desc.className = 'release-console__desc';
  desc.textContent = t('releases.devDesc');
  container.appendChild(desc);

  const actions = document.createElement('div');
  actions.className = 'release-console__actions';

  const disabledBtn = document.createElement('button');
  disabledBtn.type = 'button';
  disabledBtn.className = 'btn btn--primary btn--disabled';
  disabledBtn.disabled = true;
  disabledBtn.setAttribute('aria-disabled', 'true');
  disabledBtn.innerHTML = `${ICONS.clock}<span></span>`;
  disabledBtn.querySelector('span').textContent = t('releases.ctaSoon');
  actions.appendChild(disabledBtn);

  const guideBtn = document.createElement('a');
  guideBtn.className = 'btn btn--secondary';
  guideBtn.href = '#guide-gmod';
  guideBtn.textContent = t('releases.ctaPreviewGuide');
  actions.appendChild(guideBtn);

  container.appendChild(actions);
}

function renderSmartScreenChecksums(checksumContainer) {
  if (!checksumContainer) return;
  checksumContainer.innerHTML = '';

  const label = document.createElement('div');
  label.className = 'smartscreen-checksum__header';
  label.textContent = t('smartscreen.checksumTitle');
  checksumContainer.appendChild(label);

  if (latestState.checksumsText) {
    const pre = document.createElement('pre');
    pre.className = 'smartscreen-checksum__pre mono';
    pre.textContent = latestState.checksumsText.trim();
    checksumContainer.appendChild(pre);

    if (latestState.checksumsUrl) {
      const link = document.createElement('a');
      link.className = 'smartscreen-checksum__link mono';
      link.href = latestState.checksumsUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = t('smartscreen.checksumDownload');
      checksumContainer.appendChild(link);
    }
    return;
  }

  if (latestState.checksumsUrl) {
    const link = document.createElement('a');
    link.className = 'smartscreen-checksum__link mono';
    link.href = latestState.checksumsUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = t('smartscreen.checksumDownload');
    checksumContainer.appendChild(link);
    return;
  }

  const note = document.createElement('p');
  note.className = 'smartscreen-checksum__empty';
  note.textContent = t('smartscreen.checksumPending');
  checksumContainer.appendChild(note);
}

function renderWhatsNew(whatsNewContainer) {
  if (!whatsNewContainer) return;
  whatsNewContainer.innerHTML = '';

  const release = latestState.status === 'ready' ? latestState.release : null;
  const header = document.createElement('div');
  header.className = 'whats-new__header';

  const title = document.createElement('h3');
  title.className = 'whats-new__title';
  title.textContent = t('whatsNew.title');
  header.appendChild(title);

  if (release) {
    const version = release.tag_name || release.name || 'v1.0';
    const dateStr = formatReleaseDate(release.published_at);
    const metaTag = document.createElement('span');
    metaTag.className = 'tag tag--accent mono';
    metaTag.textContent = dateStr ? `${version} · ${dateStr}` : version;
    header.appendChild(metaTag);
    whatsNewContainer.appendChild(header);

    const body = document.createElement('div');
    body.className = 'release-notes__body whats-new__body';
    appendSafeReleaseNotes(body, release.body);
    whatsNewContainer.appendChild(body);
    return;
  }

  // Clean initial pre-v1.0 state
  const pendingTag = document.createElement('span');
  pendingTag.className = 'tag';
  pendingTag.textContent = t('whatsNew.preReleaseBadge');
  header.appendChild(pendingTag);
  whatsNewContainer.appendChild(header);

  const empty = document.createElement('p');
  empty.className = 'whats-new__empty';
  empty.textContent = t('whatsNew.preReleaseDesc');
  whatsNewContainer.appendChild(empty);
}

function initSmartScreenAccordion(smartScreenEl) {
  if (!smartScreenEl) return;
  const trigger = smartScreenEl.querySelector('.smartscreen__trigger');
  if (!trigger) return;

  function setOpen(open) {
    smartScreenEl.setAttribute('data-open', String(open));
    trigger.setAttribute('aria-expanded', String(open));
  }

  trigger.addEventListener('click', () => {
    const isOpen = smartScreenEl.getAttribute('data-open') === 'true';
    setOpen(!isOpen);
  });

  function checkHash() {
    if (window.location.hash === '#smartscreen') {
      setOpen(true);
    }
  }

  window.addEventListener('hashchange', checkHash);
  checkHash();
}

async function fetchTextWithTimeout(url, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const text = await res.text();
    return text && text.trim().length > 0 ? text.slice(0, 8192) : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchLatestRelease() {
  const cached = readCache();
  if (cached) {
    return {
      status: cached.status === 'ready' ? 'ready' : 'fallback',
      release: cached.release || null,
      checksumsText: cached.checksumsText || null,
      checksumsUrl: cached.checksumsUrl || null,
    };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5500);

  try {
    const response = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      const fb = { status: 'fallback', release: null, checksumsText: null, checksumsUrl: null };
      writeCache(fb);
      return fb;
    }

    const data = await response.json();
    if (!data || typeof data !== 'object' || !data.tag_name) {
      const fb = { status: 'fallback', release: null, checksumsText: null, checksumsUrl: null };
      writeCache(fb);
      return fb;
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

    const { checksums } = pickReleaseAssets(compact.assets);
    const checksumsUrl = checksums ? checksums.browser_download_url : null;

    // Prefer SHA-256 lines embedded in release.body (CORS-free via api.github.com).
    // Only fall back to fetching SHA256SUMS.txt asset if the body does not carry them.
    let checksumsText = extractChecksumsFromReleaseBody(compact.body);
    if (!checksumsText && checksumsUrl) {
      checksumsText = await fetchTextWithTimeout(checksumsUrl, 3500);
    }

    const result = { status: 'ready', release: compact, checksumsText, checksumsUrl };
    writeCache(result);
    return result;
  } catch {
    return { status: 'fallback', release: null, checksumsText: null, checksumsUrl: null };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function initReleases({
  consoleEl,
  osBannerEl,
  smartScreenEl,
  checksumsEl,
  whatsNewEl,
} = {}) {
  renderOsBanner(osBannerEl);
  initSmartScreenAccordion(smartScreenEl);

  // Wire SmartScreen links defensively
  if (smartScreenEl) {
    const srcLink = smartScreenEl.querySelector('[data-smartscreen-source]');
    const actionsLink = smartScreenEl.querySelector('[data-smartscreen-actions]');
    if (srcLink) srcLink.href = REPO_URL;
    if (actionsLink) actionsLink.href = ACTIONS_URL;
  }

  renderConsole(consoleEl);
  renderSmartScreenChecksums(checksumsEl);
  renderWhatsNew(whatsNewEl);

  fetchLatestRelease().then((result) => {
    latestState = result;
    renderConsole(consoleEl);
    renderSmartScreenChecksums(checksumsEl);
    renderWhatsNew(whatsNewEl);
  });

  window.addEventListener('voxlab:langchange', () => {
    renderOsBanner(osBannerEl);
    renderConsole(consoleEl);
    renderSmartScreenChecksums(checksumsEl);
    renderWhatsNew(whatsNewEl);
  });
}
