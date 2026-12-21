/**
 * VOXLAB — Reusable SVG Brand Emblem & Wordmark
 *
 * Sculptural fluid "V" monogram composed of interlaced harmonic sound waves,
 * paired with a thin geometric "VOXLAB" wordmark and "VOICE STUDIO" subtitle.
 * All gradient stops follow the active theme's CSS custom properties live.
 */

let instanceCounter = 0;

function nextUid(prefix = 'voxlogo') {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

/**
 * Shared harmonic V monogram geometry centered in a 120×92 coordinate frame.
 */
function buildMonogramMarkup(gradMainId, gradSoftId, gradGlowId) {
  return `
    <g class="vox-monogram" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <!-- Subtle soft harmonic halo behind the apex -->
      <path
        d="M16 18 C32 18, 43 52, 60 80 C77 52, 88 18, 104 18"
        stroke="url(#${gradGlowId})"
        stroke-width="11"
        opacity="0.22"
      />
      <!-- Primary outer fluid V ribbon -->
      <path
        d="M14 17 C31 17, 42.5 51, 60 80.5 C77.5 51, 89 17, 106 17"
        stroke="url(#${gradMainId})"
        stroke-width="4.4"
      />
      <!-- Interlaced harmonic wave ribbon 2 (weaving gently across the arms) -->
      <path
        d="M21 15 C34.5 29, 42.5 59.5, 60 73.5 C77.5 59.5, 85.5 29, 99 15"
        stroke="url(#${gradSoftId})"
        stroke-width="2.55"
      />
      <!-- Counter-phased harmonic wave ribbon 3 -->
      <path
        d="M27.5 20.5 C38 35, 45.5 57.5, 60 66.5 C74.5 57.5, 82 35, 92.5 20.5"
        stroke="url(#${gradMainId})"
        stroke-width="1.65"
        opacity="0.82"
      />
      <!-- Fine acoustic overtone filament -->
      <path
        d="M35 25 C43.5 38.5, 49.5 52, 60 58.2 C70.5 52, 76.5 38.5, 85 25"
        stroke="url(#${gradSoftId})"
        stroke-width="1.15"
        opacity="0.7"
      />
      <!-- Central harmonic resonance crest -->
      <path
        d="M46.5 33.5 C51.5 27, 55.5 39.5, 60 32.5 C64.5 25.5, 68.5 38, 73.5 33.5"
        stroke="url(#${gradMainId})"
        stroke-width="1.35"
        opacity="0.88"
      />
    </g>
  `;
}

function buildDefs(gradMainId, gradSoftId, gradGlowId) {
  return `
    <defs>
      <linearGradient id="${gradMainId}" x1="12" y1="14" x2="108" y2="82" gradientUnits="userSpaceOnUse">
        <stop offset="0%" style="stop-color: var(--logo-stop-1, var(--accent-primary))" />
        <stop offset="50%" style="stop-color: var(--logo-stop-2, var(--accent-secondary))" />
        <stop offset="100%" style="stop-color: var(--logo-stop-3, var(--accent-primary))" />
      </linearGradient>
      <linearGradient id="${gradSoftId}" x1="20" y1="12" x2="100" y2="76" gradientUnits="userSpaceOnUse">
        <stop offset="0%" style="stop-color: var(--logo-stop-2, var(--accent-secondary)); stop-opacity: 0.42" />
        <stop offset="50%" style="stop-color: var(--logo-stop-2, var(--accent-secondary)); stop-opacity: 0.96" />
        <stop offset="100%" style="stop-color: var(--logo-stop-1, var(--accent-primary)); stop-opacity: 0.42" />
      </linearGradient>
      <linearGradient id="${gradGlowId}" x1="16" y1="18" x2="104" y2="80" gradientUnits="userSpaceOnUse">
        <stop offset="0%" style="stop-color: var(--logo-stop-1, var(--accent-primary)); stop-opacity: 0.1" />
        <stop offset="50%" style="stop-color: var(--logo-stop-2, var(--accent-secondary)); stop-opacity: 0.9" />
        <stop offset="100%" style="stop-color: var(--logo-stop-3, var(--accent-primary)); stop-opacity: 0.1" />
      </linearGradient>
    </defs>
  `;
}

/**
 * Generates an inline SVG string for VOXLAB logo variants.
 * @param {object} options
 * @param {'full' | 'horizontal' | 'mark'} [options.variant='horizontal']
 * @param {string} [options.className='']
 * @param {string} [options.ariaLabel='VOXLAB Voice Studio']
 */
export function renderLogoSVG({
  variant = 'horizontal',
  className = '',
  ariaLabel = 'VOXLAB Voice Studio',
} = {}) {
  const uid = nextUid(`vox-${variant}`);
  const gradMainId = `${uid}-main`;
  const gradSoftId = `${uid}-soft`;
  const gradGlowId = `${uid}-glow`;
  const cls = className ? ` class="${className}"` : '';

  if (variant === 'mark') {
    return `
      <svg${cls} xmlns="http://www.w3.org/2000/svg" viewBox="8 8 104 80" role="img" aria-label="${ariaLabel}">
        ${buildDefs(gradMainId, gradSoftId, gradGlowId)}
        ${buildMonogramMarkup(gradMainId, gradSoftId, gradGlowId)}
      </svg>
    `.trim();
  }

  if (variant === 'full') {
    return `
      <svg${cls} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 184" role="img" aria-label="${ariaLabel}">
        ${buildDefs(gradMainId, gradSoftId, gradGlowId)}
        <g transform="translate(100, 4)">
          ${buildMonogramMarkup(gradMainId, gradSoftId, gradGlowId)}
        </g>
        <!-- Hairline acoustic horizon -->
        <line
          x1="78" y1="106" x2="242" y2="106"
          stroke="url(#${gradSoftId})"
          stroke-width="0.9"
          opacity="0.45"
        />
        <!-- Thin widely-tracked VOXLAB wordmark -->
        <text
          x="160"
          y="142"
          text-anchor="middle"
          font-family="'SF Pro Display', 'Segoe UI Variable Display', 'Segoe UI', -apple-system, sans-serif"
          font-size="33"
          font-weight="200"
          letter-spacing="11.5"
          style="fill: var(--text-primary)"
        >VOXLAB</text>
        <!-- Precision micro-tracked VOICE STUDIO subtitle -->
        <text
          x="160"
          y="168"
          text-anchor="middle"
          font-family="'SF Pro Display', 'Segoe UI Variable Text', 'Segoe UI', -apple-system, sans-serif"
          font-size="10.2"
          font-weight="500"
          letter-spacing="5.8"
          style="fill: var(--accent-primary)"
        >VOICE STUDIO</text>
      </svg>
    `.trim();
  }

  // Default: compact horizontal lockup (Navbar & Footer)
  return `
    <svg${cls} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 218 46" role="img" aria-label="${ariaLabel}">
      ${buildDefs(gradMainId, gradSoftId, gradGlowId)}
      <g transform="translate(2, 2) scale(0.45)">
        ${buildMonogramMarkup(gradMainId, gradSoftId, gradGlowId)}
      </g>
      <text
        x="62"
        y="30"
        font-family="'SF Pro Display', 'Segoe UI Variable Display', 'Segoe UI', -apple-system, sans-serif"
        font-size="20.5"
        font-weight="300"
        letter-spacing="6.2"
        style="fill: var(--text-primary)"
      >VOXLAB</text>
    </svg>
  `.trim();
}

/**
 * Hydrates every element bearing `[data-vox-logo]` with its matching SVG variant.
 */
export function mountLogos(root = document) {
  const slots = root.querySelectorAll('[data-vox-logo]');
  slots.forEach((slot) => {
    const variant = slot.getAttribute('data-vox-logo') || 'horizontal';
    slot.innerHTML = renderLogoSVG({ variant });
  });
}
