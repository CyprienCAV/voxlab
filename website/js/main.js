/**
 * VOXLAB Website — Application Bootstrap & Interactions
 * Zero-build ES module entry point.
 */

import { initAcousticBackground, isAnimationsEnabled } from './acoustic-bg.js';
import { initAudioFlow } from './audio-flow.js';
import { initCatalog } from './catalog.js';
import { initContactSection, initShareKit } from './contact.js';
import { initI18n, t } from './i18n.js';
import { mountLogos } from './logo.js';
import { initReleases } from './releases.js';
import { initSoundboard } from './soundboard.js';
import { initStudioPreview } from './studio-preview.js';
import { initThemes } from './themes.js';
import { initVoxCodeInspector } from './voxcode.js';

function initMobileDrawer() {
  const menuBtn = document.getElementById('mobile-menu-btn');
  const drawer = document.getElementById('mobile-drawer');
  if (!menuBtn || !drawer) return;

  function setOpen(open) {
    drawer.classList.toggle('is-open', open);
    drawer.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? t('nav.menuClose') : t('nav.menuOpen'));
  }

  menuBtn.addEventListener('click', () => {
    const isOpen = drawer.classList.contains('is-open');
    setOpen(!isOpen);
  });

  drawer.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false));
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && drawer.classList.contains('is-open')) {
      setOpen(false);
      menuBtn.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 980 && drawer.classList.contains('is-open')) {
      setOpen(false);
    }
  });

  window.addEventListener('voxlab:langchange', () => {
    const isOpen = drawer.classList.contains('is-open');
    menuBtn.setAttribute('aria-label', isOpen ? t('nav.menuClose') : t('nav.menuOpen'));
  });
}

function initFaqAccordion() {
  const items = document.querySelectorAll('.faq-item');
  items.forEach((item) => {
    const trigger = item.querySelector('.faq-trigger');
    if (!trigger) return;

    trigger.addEventListener('click', () => {
      const isOpen = item.getAttribute('data-open') === 'true';
      items.forEach((other) => {
        if (other !== item) {
          other.setAttribute('data-open', 'false');
          const otherBtn = other.querySelector('.faq-trigger');
          if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
        }
      });

      const next = !isOpen;
      item.setAttribute('data-open', String(next));
      trigger.setAttribute('aria-expanded', String(next));
    });
  });
}

function initScrollReveal() {
  const elements = document.querySelectorAll('.reveal');
  if (!elements.length) return;

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.06, rootMargin: '0px 0px -24px 0px' },
  );

  elements.forEach((el) => observer.observe(el));
}

function initActiveNavSpy() {
  const navLinks = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
  if (!navLinks.length || !('IntersectionObserver' in window)) return;

  const sections = navLinks
    .map((link) => {
      const id = link.getAttribute('href')?.slice(1);
      const section = id ? document.getElementById(id) : null;
      return section ? { link, section } : null;
    })
    .filter(Boolean);

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        sections.forEach(({ link, section }) => {
          link.classList.toggle('is-active', section === entry.target);
        });
      });
    },
    { rootMargin: '-30% 0px -58% 0px', threshold: 0 },
  );

  sections.forEach(({ section }) => observer.observe(section));
}

function initAnimationsToggle(bgController) {
  const toggleBtn = document.getElementById('animations-toggle');
  if (!toggleBtn) return;

  const labelEl = toggleBtn.querySelector('[data-anim-label]');

  function syncButton() {
    const enabled = isAnimationsEnabled();
    toggleBtn.setAttribute('aria-pressed', String(enabled));
    if (labelEl) {
      labelEl.textContent = enabled ? t('footer.animOn') : t('footer.animOff');
    }
  }

  toggleBtn.addEventListener('click', () => {
    bgController.toggle();
    syncButton();
  });

  window.addEventListener('voxlab:animchange', syncButton);
  window.addEventListener('voxlab:langchange', syncButton);
  syncButton();
}

function boot() {
  mountLogos();
  initThemes();
  initI18n();

  const canvas = document.getElementById('acoustic-bg');
  const bgController = initAcousticBackground(canvas);

  initReleases({
    consoleEl: document.getElementById('release-console'),
    osBannerEl: document.getElementById('os-banner'),
    smartScreenEl: document.getElementById('smartscreen'),
    checksumsEl: document.getElementById('smartscreen-checksums'),
    whatsNewEl: document.getElementById('whats-new-card'),
  });

  const studioSection = document.getElementById('studio-preview');
  const studioController = initStudioPreview(studioSection);

  initCatalog({
    gridContainer: document.getElementById('voices-grid'),
    onSelectCurve(curve) {
      studioController.applyPreset(curve);
      studioSection?.scrollIntoView({
        behavior: isAnimationsEnabled() ? 'smooth' : 'auto',
        block: 'center',
      });
    },
  });

  initSoundboard(document.getElementById('soundboard'));
  initAudioFlow(document.getElementById('audio-flow'));
  initVoxCodeInspector(document.getElementById('voxcode'));
  initContactSection(document.getElementById('demander-une-voix'));
  initShareKit();

  initMobileDrawer();
  initFaqAccordion();
  initScrollReveal();
  initActiveNavSpy();
  initAnimationsToggle(bgController);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
