/**
 * VOXLAB — Voice & Sound Suggestions (Discord + Email) & Footer Share Kit
 *
 * Centralized contact settings below — email is assembled dynamically at runtime
 * so the raw address never sits in plain HTML, and zero Discord webhook URLs
 * are ever included client-side.
 */

import { t } from './i18n.js';

export const CONTACT_CONFIG = {
  CONTACT_EMAIL_USER: 'uulcram',
  CONTACT_EMAIL_DOMAIN: 'gmail.com',
  DISCORD_USERNAME: 'the_ulcram',
  DISCORD_USER_ID: '',
  DISCORD_INVITE_URL: '',
  FORM_ENDPOINT: '',
};

export function getContactEmail() {
  return `${CONTACT_CONFIG.CONTACT_EMAIL_USER}@${CONTACT_CONFIG.CONTACT_EMAIL_DOMAIN}`;
}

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

function flashButtonLabel(btn, copiedText, defaultKey) {
  if (!btn) return;
  const span = btn.querySelector('[data-btn-label]') || btn;
  span.textContent = copiedText;
  btn.classList.add('is-copied');
  window.clearTimeout(Number(btn.dataset.resetTimer || 0));
  const timer = window.setTimeout(() => {
    span.textContent = t(defaultKey);
    btn.classList.remove('is-copied');
  }, 2100);
  btn.dataset.resetTimer = String(timer);
}

function buildSuggestionText({ pseudo, kind, description }) {
  const cleanPseudo = pseudo || t('contact.form.anon');
  const kindLabel = kind === 'soundboard' ? t('contact.form.typeSoundboard') : t('contact.form.typeVoice');
  const subject = '[VOXLAB] Suggestion de voix / son';
  const bodyLines = [
    `${t('contact.form.mailPseudo')} : ${cleanPseudo}`,
    `${t('contact.form.mailType')} : ${kindLabel}`,
    '',
    `${t('contact.form.mailDesc')} :`,
    description || t('contact.form.mailDescPlaceholder'),
  ];
  return {
    subject,
    body: bodyLines.join('\n'),
  };
}

export function buildMailtoHref(fields) {
  const email = getContactEmail();
  const { subject, body } = buildSuggestionText(fields);
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Generates a standalone SVG string of the VOXLAB logo with resolved hex colors
 * from the active theme so it renders properly in Discord, editors, or Figma.
 */
function buildStandaloneLogoSvg() {
  const styles = window.getComputedStyle(document.documentElement);
  const stop1 = styles.getPropertyValue('--logo-stop-1').trim() || '#D8B88C';
  const stop2 = styles.getPropertyValue('--logo-stop-2').trim() || '#F4E4CB';
  const stop3 = styles.getPropertyValue('--logo-stop-3').trim() || '#BFA074';
  const textCol = styles.getPropertyValue('--text-primary').trim() || '#F2EDE7';
  const accent = styles.getPropertyValue('--accent-primary').trim() || '#D8B88C';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 184" width="320" height="184">
  <defs>
    <linearGradient id="vox-main" x1="12" y1="14" x2="108" y2="82" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${stop1}"/>
      <stop offset="50%" stop-color="${stop2}"/>
      <stop offset="100%" stop-color="${stop3}"/>
    </linearGradient>
    <linearGradient id="vox-soft" x1="20" y1="12" x2="100" y2="76" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${stop2}" stop-opacity="0.42"/>
      <stop offset="50%" stop-color="${stop2}" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="${stop1}" stop-opacity="0.42"/>
    </linearGradient>
  </defs>
  <g transform="translate(100, 4)" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M14 17 C31 17, 42.5 51, 60 80.5 C77.5 51, 89 17, 106 17" stroke="url(#vox-main)" stroke-width="4.4"/>
    <path d="M21 15 C34.5 29, 42.5 59.5, 60 73.5 C77.5 59.5, 85.5 29, 99 15" stroke="url(#vox-soft)" stroke-width="2.55"/>
    <path d="M27.5 20.5 C38 35, 45.5 57.5, 60 66.5 C74.5 57.5, 82 35, 92.5 20.5" stroke="url(#vox-main)" stroke-width="1.65" opacity="0.82"/>
    <path d="M35 25 C43.5 38.5, 49.5 52, 60 58.2 C70.5 52, 76.5 38.5, 85 25" stroke="url(#vox-soft)" stroke-width="1.15" opacity="0.7"/>
    <path d="M46.5 33.5 C51.5 27, 55.5 39.5, 60 32.5 C64.5 25.5, 68.5 38, 73.5 33.5" stroke="url(#vox-main)" stroke-width="1.35" opacity="0.88"/>
  </g>
  <line x1="78" y1="106" x2="242" y2="106" stroke="url(#vox-soft)" stroke-width="0.9" opacity="0.45"/>
  <text x="160" y="142" text-anchor="middle" font-family="'Segoe UI', -apple-system, sans-serif" font-size="33" font-weight="200" letter-spacing="11.5" fill="${textCol}">VOXLAB</text>
  <text x="160" y="168" text-anchor="middle" font-family="'Segoe UI', -apple-system, sans-serif" font-size="10.2" font-weight="500" letter-spacing="5.8" fill="${accent}">VOICE STUDIO</text>
</svg>`;
}

export function initContactSection(root) {
  if (!root) return;

  // --- Discord Card ---
  const discordHandleEl = root.querySelector('#contact-discord-handle');
  const discordCopyBtn = root.querySelector('#contact-discord-copy');
  const discordDirectSlot = root.querySelector('#contact-discord-direct');

  if (discordHandleEl) {
    discordHandleEl.textContent = CONTACT_CONFIG.DISCORD_USERNAME;
  }

  discordCopyBtn?.addEventListener('click', async () => {
    const ok = await copyText(CONTACT_CONFIG.DISCORD_USERNAME);
    if (ok) {
      flashButtonLabel(discordCopyBtn, t('contact.discord.copied'), 'contact.discord.copyBtn');
    }
  });

  function renderOptionalDiscordLink() {
    if (!discordDirectSlot) return;
    discordDirectSlot.innerHTML = '';

    const inviteUrl = CONTACT_CONFIG.DISCORD_INVITE_URL.trim();
    const userId = CONTACT_CONFIG.DISCORD_USER_ID.trim();

    if (inviteUrl) {
      const a = document.createElement('a');
      a.className = 'btn btn--secondary';
      a.href = inviteUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = t('contact.discord.joinServer');
      discordDirectSlot.appendChild(a);
    } else if (userId) {
      const a = document.createElement('a');
      a.className = 'btn btn--secondary';
      a.href = `https://discord.com/users/${encodeURIComponent(userId)}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = t('contact.discord.openProfile');
      discordDirectSlot.appendChild(a);
    }
  }

  // --- Email Form Card ---
  const form = root.querySelector('#contact-email-form');
  const pseudoInput = root.querySelector('#contact-pseudo');
  const descInput = root.querySelector('#contact-desc');
  const emailDisplay = root.querySelector('#contact-email-display');
  const copyEmailBtn = root.querySelector('#contact-copy-email');
  const copyMsgBtn = root.querySelector('#contact-copy-msg');
  const feedbackEl = root.querySelector('#contact-form-feedback');

  function getSelectedKind() {
    const checked = form?.querySelector('input[name="suggestion-kind"]:checked');
    return checked ? checked.value : 'voice';
  }

  function readFields() {
    return {
      pseudo: pseudoInput ? pseudoInput.value.trim() : '',
      kind: getSelectedKind(),
      description: descInput ? descInput.value.trim() : '',
    };
  }

  // Assemble address dynamically at runtime (never present in static HTML)
  if (emailDisplay) {
    emailDisplay.textContent = getContactEmail();
  }

  form?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fields = readFields();

    if (!fields.description) {
      if (feedbackEl) {
        feedbackEl.textContent = t('contact.form.emptyDesc');
        feedbackEl.className = 'contact-feedback is-error';
      }
      descInput?.focus();
      return;
    }

    const endpoint = CONTACT_CONFIG.FORM_ENDPOINT.trim();
    if (endpoint) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            pseudo: fields.pseudo || 'Anonyme',
            type: fields.kind,
            description: fields.description,
          }),
        });
        if (res.ok) {
          if (feedbackEl) {
            feedbackEl.textContent = t('contact.form.sentOk');
            feedbackEl.className = 'contact-feedback is-ok';
          }
          form.reset();
          return;
        }
      } catch {
        // Fall through to mailto:
      }
    }

    const mailtoHref = buildMailtoHref(fields);
    form.setAttribute('data-last-mailto', mailtoHref);

    if (feedbackEl) {
      feedbackEl.textContent = t('contact.form.mailtoReady');
      feedbackEl.className = 'contact-feedback is-ok';
    }

    // Trigger user's default mail client cleanly via an ephemeral anchor
    const link = document.createElement('a');
    link.href = mailtoHref;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  });

  copyEmailBtn?.addEventListener('click', async () => {
    const ok = await copyText(getContactEmail());
    if (ok) {
      flashButtonLabel(copyEmailBtn, t('contact.form.emailCopied'), 'contact.form.copyEmail');
    }
  });

  copyMsgBtn?.addEventListener('click', async () => {
    const { subject, body } = buildSuggestionText(readFields());
    const ok = await copyText(`${subject}\n\n${body}`);
    if (ok) {
      flashButtonLabel(copyMsgBtn, t('contact.form.msgCopied'), 'contact.form.copyMsg');
    }
  });

  window.addEventListener('voxlab:langchange', renderOptionalDiscordLink);
  renderOptionalDiscordLink();
}

export function initShareKit() {
  const toggleBtn = document.getElementById('share-kit-toggle');
  const panel = document.getElementById('share-kit-panel');
  const copySvgBtn = document.getElementById('share-kit-copy-svg');
  const copyDescBtn = document.getElementById('share-kit-copy-desc');

  if (!toggleBtn || !panel) return;

  toggleBtn.addEventListener('click', () => {
    const isOpen = !panel.hidden;
    panel.hidden = isOpen;
    toggleBtn.setAttribute('aria-expanded', String(!isOpen));
  });

  copySvgBtn?.addEventListener('click', async () => {
    const ok = await copyText(buildStandaloneLogoSvg());
    if (ok) {
      flashButtonLabel(copySvgBtn, t('shareKit.copied'), 'shareKit.copySvg');
    }
  });

  copyDescBtn?.addEventListener('click', async () => {
    const ok = await copyText(t('shareKit.descText'));
    if (ok) {
      flashButtonLabel(copyDescBtn, t('shareKit.copied'), 'shareKit.copyDesc');
    }
  });
}
