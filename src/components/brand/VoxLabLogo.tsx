import { useId } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { VOXLAB_MARK_PATHS, buildVoxLabFaviconDataUri } from './voxlabGeometry';

export { VOXLAB_MARK_PATHS, buildVoxLabFaviconDataUri };

export interface VoxLabLogoColors {
  primary?: string;
  secondary?: string;
  text?: string;
  subtitle?: string;
}

export interface VoxLabLogoProps {
  /** `"mark"` renders the interlaced V monogram only; `"full"` includes VOXLAB + VOICE STUDIO. */
  variant?: 'mark' | 'full';
  /** Rendered width in pixels (defaults to 38 for `"mark"`, 168 for `"full"`). */
  size?: number;
  className?: string;
  /**
   * Optional explicit override for the subtle GPU-safe shimmer sweep.
   * By default automatically enabled only when Animated Theme is on,
   * Potato Mode is off, and the window is focused/visible.
   */
  animated?: boolean;
  /** Optional custom colors (defaults to active theme CSS variables). */
  colors?: VoxLabLogoColors;
  ariaLabel?: string;
}

export function VoxLabLogo({
  variant = 'full',
  size,
  className = '',
  animated,
  colors,
  ariaLabel = 'VOXLAB — Voice Studio',
}: VoxLabLogoProps) {
  const uid = useId().replace(/:/g, '');
  const animatedTheme = useAppStore((s) => s.config.animatedTheme);
  const potatoMode = useAppStore((s) => s.config.potatoMode);
  const isWindowActive = useAppStore((s) => s.isWindowActive);

  const shouldShimmer =
    animated !== undefined ? animated : animatedTheme && !potatoMode && isWindowActive;

  const primaryColor = colors?.primary ?? 'var(--accent-primary)';
  const secondaryColor = colors?.secondary ?? 'var(--accent-secondary)';
  const textColor = colors?.text ?? 'var(--text-primary)';
  const subtitleColor = colors?.subtitle ?? 'var(--text-muted)';

  const mainGradId = `voxlab-main-${uid}`;
  const waveGradId = `voxlab-wave-${uid}`;
  const shimmerGradId = `voxlab-shimmer-${uid}`;
  const clipId = `voxlab-clip-${uid}`;

  const renderMarkGroup = (transform?: string) => (
    <g transform={transform}>
      <path d={VOXLAB_MARK_PATHS.waveLeftToRight} fill={`url(#${waveGradId})`} />
      <path d={VOXLAB_MARK_PATHS.waveRightToLeft} fill={`url(#${waveGradId})`} />
      <path d={VOXLAB_MARK_PATHS.mainV} fill={`url(#${mainGradId})`} />

      {shouldShimmer && (
        <g clipPath={`url(#${clipId})`} aria-hidden="true">
          <rect
            x="-60"
            y="0"
            width="96"
            height="192"
            fill={`url(#${shimmerGradId})`}
            className="voxlab-logo-shimmer-band"
          />
        </g>
      )}
    </g>
  );

  const renderDefs = () => (
    <defs>
      <linearGradient id={mainGradId} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor={primaryColor} stopOpacity="0.92" />
        <stop offset="22%" stopColor={primaryColor} stopOpacity="1" />
        <stop offset="48%" stopColor={secondaryColor} stopOpacity="1" />
        <stop offset="74%" stopColor={primaryColor} stopOpacity="1" />
        <stop offset="100%" stopColor={primaryColor} stopOpacity="0.82" />
      </linearGradient>

      <linearGradient id={waveGradId} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor={primaryColor} stopOpacity="0.84" />
        <stop offset="50%" stopColor={secondaryColor} stopOpacity="0.92" />
        <stop offset="100%" stopColor={primaryColor} stopOpacity="0.76" />
      </linearGradient>

      {shouldShimmer && (
        <>
          <linearGradient id={shimmerGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={secondaryColor} stopOpacity="0" />
            <stop offset="50%" stopColor={secondaryColor} stopOpacity="0.62" />
            <stop offset="100%" stopColor={secondaryColor} stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={VOXLAB_MARK_PATHS.waveLeftToRight} />
            <path d={VOXLAB_MARK_PATHS.waveRightToLeft} />
            <path d={VOXLAB_MARK_PATHS.mainV} />
          </clipPath>
        </>
      )}
    </defs>
  );

  if (variant === 'mark') {
    const width = size ?? 38;
    const height = Math.round((width * 192) / 240);
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 240 192"
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
        className={`block shrink-0 select-none ${className}`.trim()}
      >
        {renderDefs()}
        {renderMarkGroup()}
      </svg>
    );
  }

  // Full stacked lockup matching the official VOXLAB / VOICE STUDIO proportions
  const width = size ?? 168;
  const height = Math.round((width * 276) / 320);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 320 276"
      width={width}
      height={height}
      role="img"
      aria-label={ariaLabel}
      className={`block shrink-0 select-none ${className}`.trim()}
    >
      {renderDefs()}
      {renderMarkGroup('translate(40, 4)')}

      <text
        x="160"
        y="230"
        dx="4.2"
        textAnchor="middle"
        fill={textColor}
        style={{
          fontFamily:
            '"Segoe UI Variable Display", "Segoe UI Light", "Inter", system-ui, -apple-system, sans-serif',
          fontSize: '42px',
          fontWeight: 300,
          letterSpacing: '0.2em',
        }}
      >
        VOXLAB
      </text>

      <text
        x="160"
        y="260"
        dx="2.2"
        textAnchor="middle"
        fill={subtitleColor}
        style={{
          fontFamily:
            '"Segoe UI Variable Text", "Segoe UI", "Inter", system-ui, -apple-system, sans-serif',
          fontSize: '12.5px',
          fontWeight: 400,
          letterSpacing: '0.35em',
        }}
      >
        VOICE STUDIO
      </text>
    </svg>
  );
}
