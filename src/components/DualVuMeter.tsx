import { useCallback, useEffect, useRef } from 'react';
import { Activity } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

const MIN_DB = -60;
const MAX_DB = 0;
const SEGMENTS = 48;
const SCALE_MARKS = [-60, -48, -36, -24, -12, -6, -3, 0];

function dbToNorm(db: number): number {
  if (db <= MIN_DB) return 0;
  if (db >= MAX_DB) return 1;
  return (db - MIN_DB) / (MAX_DB - MIN_DB);
}

function formatDb(db: number): string {
  if (db <= -90) return '-∞ dB';
  return `${db.toFixed(1)} dB`;
}

function drawMeterBar(
  canvas: HTMLCanvasElement | null,
  rmsDb: number,
  peakDb: number,
): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0) return;

  const targetW = Math.floor(width * dpr);
  const targetH = Math.floor(height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const styles = getComputedStyle(document.documentElement);
  const bg = styles.getPropertyValue('--meter-bg').trim() || '#080b12';
  const green = styles.getPropertyValue('--meter-green').trim() || '#22c55e';
  const amber = styles.getPropertyValue('--meter-amber').trim() || '#f59e0b';
  const red = styles.getPropertyValue('--meter-red').trim() || '#ef4444';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const rmsNorm = dbToNorm(rmsDb);
  const peakNorm = dbToNorm(peakDb);

  const padX = 5;
  const padY = 5;
  const barW = width - padX * 2;
  const barH = height - padY * 2;
  const gap = 2;
  const segW = (barW - gap * (SEGMENTS - 1)) / SEGMENTS;

  for (let i = 0; i < SEGMENTS; i++) {
    const segNorm = (i + 1) / SEGMENTS;
    const segDb = MIN_DB + segNorm * (MAX_DB - MIN_DB);
    let litColor = green;
    if (segDb > -3) {
      litColor = red;
    } else if (segDb > -12) {
      litColor = amber;
    }

    const x = padX + i * (segW + gap);
    const isLit = segNorm <= rmsNorm;
    ctx.fillStyle = isLit ? litColor : 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(x, padY, Math.max(segW, 1), barH, 2);
    ctx.fill();
  }

  if (peakNorm > 0.01) {
    const peakX = padX + Math.min(peakNorm, 1) * barW;
    const peakColor = peakDb > -3 ? red : peakDb > -12 ? amber : '#f8fafc';
    ctx.fillStyle = peakColor;
    ctx.fillRect(Math.max(padX, peakX - 2), padY - 1, 2.5, barH + 2);
  }
}

export function DualVuMeter() {
  const { t } = useTranslation();
  const telemetry = useAppStore((s) => s.engineTelemetry);
  const potatoMode = useAppStore((s) => s.config.potatoMode);
  const theme = useAppStore((s) => s.config.theme);

  const inCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const inDispRef = useRef(-96);
  const inPeakHoldRef = useRef(-96);
  const inPeakFramesRef = useRef(0);

  const outDispRef = useRef(-96);
  const outPeakHoldRef = useRef(-96);
  const outPeakFramesRef = useRef(0);

  const redraw = useCallback(() => {
    drawMeterBar(inCanvasRef.current, inDispRef.current, inPeakHoldRef.current);
    drawMeterBar(outCanvasRef.current, outDispRef.current, outPeakHoldRef.current);
  }, []);

  useEffect(() => {
    const updateTrack = (
      rmsDb: number,
      peakDb: number,
      dispRef: React.MutableRefObject<number>,
      peakHoldRef: React.MutableRefObject<number>,
      peakFramesRef: React.MutableRefObject<number>,
    ) => {
      const prev = dispRef.current;
      dispRef.current = potatoMode
        ? rmsDb
        : rmsDb >= prev
          ? rmsDb
          : Math.max(rmsDb, prev - 2.6);

      if (peakDb >= peakHoldRef.current) {
        peakHoldRef.current = peakDb;
        peakFramesRef.current = potatoMode ? 8 : 22;
      } else if (peakFramesRef.current > 0) {
        peakFramesRef.current -= 1;
      } else {
        peakHoldRef.current = Math.max(peakDb, peakHoldRef.current - 2.2);
      }
    };

    updateTrack(
      telemetry.inputRmsDb,
      telemetry.inputPeakDb,
      inDispRef,
      inPeakHoldRef,
      inPeakFramesRef,
    );
    updateTrack(
      telemetry.outputRmsDb,
      telemetry.outputPeakDb,
      outDispRef,
      outPeakHoldRef,
      outPeakFramesRef,
    );
    redraw();
  }, [
    telemetry.inputRmsDb,
    telemetry.inputPeakDb,
    telemetry.outputRmsDb,
    telemetry.outputPeakDb,
    potatoMode,
    theme,
    redraw,
  ]);

  useEffect(() => {
    redraw();
    window.addEventListener('resize', redraw);
    return () => window.removeEventListener('resize', redraw);
  }, [redraw]);

  const inClip = telemetry.inputPeakDb >= -0.15;
  const outClip = telemetry.outputPeakDb >= -0.15;

  return (
    <section className="studio-panel flex flex-col gap-3.5 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[var(--accent-primary)]" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('studio.meters.title')}
          </h2>
        </div>
        <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
          {potatoMode ? t('studio.meters.ratePotato') : t('studio.meters.rateNormal')}
        </span>
      </div>

      {/* Track 1: Raw Input (IN) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">
            {t('studio.meters.inputLabel')}
          </span>
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span className="text-[var(--text-muted)]">
              {t('studio.meters.rms')}:{' '}
              <strong className="text-[var(--text-primary)]">
                {formatDb(telemetry.inputRmsDb)}
              </strong>
            </span>
            <span className="text-[var(--text-muted)]">
              {t('studio.meters.peak')}:{' '}
              <strong
                className={
                  telemetry.inputPeakDb > -3
                    ? 'text-[var(--status-danger)]'
                    : telemetry.inputPeakDb > -12
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--text-primary)]'
                }
              >
                {formatDb(telemetry.inputPeakDb)}
              </strong>
            </span>
            {inClip && (
              <span className="rounded bg-[var(--status-danger)]/20 px-1.5 py-0.5 font-bold text-[var(--status-danger)]">
                {t('studio.meters.clip')}
              </span>
            )}
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)]">
          <canvas
            ref={inCanvasRef}
            aria-label="Raw input level meter"
            className="block h-6 w-full"
          />
        </div>
      </div>

      {/* Track 2: Processed Output (OUT) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--accent-secondary)]">
            {t('studio.meters.outputLabel')}
          </span>
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span className="text-[var(--text-muted)]">
              {t('studio.meters.rms')}:{' '}
              <strong className="text-[var(--text-primary)]">
                {formatDb(telemetry.outputRmsDb)}
              </strong>
            </span>
            <span className="text-[var(--text-muted)]">
              {t('studio.meters.peak')}:{' '}
              <strong
                className={
                  telemetry.outputPeakDb > -3
                    ? 'text-[var(--status-danger)]'
                    : telemetry.outputPeakDb > -12
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--text-primary)]'
                }
              >
                {formatDb(telemetry.outputPeakDb)}
              </strong>
            </span>
            {outClip && (
              <span className="rounded bg-[var(--status-danger)]/20 px-1.5 py-0.5 font-bold text-[var(--status-danger)]">
                {t('studio.meters.clip')}
              </span>
            )}
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)]">
          <canvas
            ref={outCanvasRef}
            aria-label="Processed output level meter"
            className="block h-6 w-full"
          />
        </div>
      </div>

      {/* Shared dBFS Scale */}
      <div className="flex items-center justify-between px-1 font-mono text-[10px] text-[var(--text-muted)]">
        {SCALE_MARKS.map((mark) => (
          <span key={mark}>{mark === 0 ? '0 dB' : mark}</span>
        ))}
      </div>
    </section>
  );
}
