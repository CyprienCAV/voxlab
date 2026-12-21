import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Activity } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  startInputMonitor,
  stopInputMonitor,
  subscribeAudioLevel,
  type AudioLevelPayload,
} from '../lib/tauriBridge';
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

export function VuMeter() {
  const { t } = useTranslation();
  const inputDeviceId = useAppStore((s) => s.config.inputDeviceId);
  const potatoMode = useAppStore((s) => s.config.potatoMode);
  const isTauri = useAppStore((s) => s.isTauri);
  const vbSupported = useAppStore((s) => s.vbCableStatus?.platformSupported ?? false);
  const engineRunning = useAppStore((s) => s.engineTelemetry.isRunning);

  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [monitorError, setMonitorError] = useState<string | null>(null);
  const [readout, setReadout] = useState<AudioLevelPayload>({
    rmsDb: -96,
    peakDb: -96,
    rmsLinear: 0,
    peakLinear: 0,
    clipping: false,
    active: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayRmsRef = useRef(-96);
  const peakHoldDbRef = useRef(-96);
  const peakHoldFramesRef = useRef(0);

  const refreshHz = potatoMode ? 10 : 30;

  const drawMeter = useCallback((rmsDb: number, peakDb: number) => {
    const canvas = canvasRef.current;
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

    const padX = 6;
    const padY = 6;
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
  }, []);

  useEffect(() => {
    drawMeter(displayRmsRef.current, peakHoldDbRef.current);
    const onResize = () => drawMeter(displayRmsRef.current, peakHoldDbRef.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawMeter]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    const startOrStop = async () => {
      if (!monitoringEnabled || document.hidden) {
        await stopInputMonitor().catch(() => {});
        return;
      }
      setMonitorError(null);
      try {
        await startInputMonitor(inputDeviceId, refreshHz);
      } catch (err) {
        if (!disposed) {
          setMonitorError(typeof err === 'string' ? err : String(err));
        }
      }
    };

    void subscribeAudioLevel((payload) => {
      if (disposed) return;

      const prev = displayRmsRef.current;
      const nextDisplay = potatoMode
        ? payload.rmsDb
        : payload.rmsDb >= prev
          ? payload.rmsDb
          : Math.max(payload.rmsDb, prev - 2.4);
      displayRmsRef.current = nextDisplay;

      if (payload.peakDb >= peakHoldDbRef.current) {
        peakHoldDbRef.current = payload.peakDb;
        peakHoldFramesRef.current = potatoMode ? 8 : 24;
      } else if (peakHoldFramesRef.current > 0) {
        peakHoldFramesRef.current -= 1;
      } else {
        peakHoldDbRef.current = Math.max(payload.peakDb, peakHoldDbRef.current - 2.0);
      }

      drawMeter(displayRmsRef.current, peakHoldDbRef.current);
      setReadout(payload);
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    void startOrStop();

    const handleVisibility = () => {
      void startOrStop();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (unlisten) unlisten();
      void stopInputMonitor().catch(() => {});
    };
  }, [inputDeviceId, refreshHz, monitoringEnabled, potatoMode, engineRunning, drawMeter]);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[var(--accent-primary)]" />
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {t('settings.vuMeter.title')}
          </span>
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
            {potatoMode ? t('settings.vuMeter.ratePotato') : t('settings.vuMeter.rateNormal')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {readout.clipping && (
            <span className="rounded-md bg-[var(--status-danger)]/20 px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--status-danger)]">
              {t('settings.vuMeter.clip')}
            </span>
          )}
          <button
            id="vumeter-toggle-btn"
            type="button"
            disabled={engineRunning}
            onClick={() => setMonitoringEnabled((prev) => !prev)}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-default disabled:opacity-70"
          >
            {engineRunning ? (
              <>
                <Mic className="h-3.5 w-3.5 text-[var(--status-success)]" />
                <span>{t('settings.vuMeter.activeEngine')}</span>
              </>
            ) : monitoringEnabled ? (
              <>
                <MicOff className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>{t('settings.vuMeter.stop')}</span>
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>{t('settings.vuMeter.start')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)]">
        <canvas
          ref={canvasRef}
          aria-label="Microphone real-time RMS and Peak level meter"
          className="block h-8 w-full"
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between px-1 font-mono text-[10px] text-[var(--text-muted)]">
        {SCALE_MARKS.map((mark) => (
          <span key={mark}>{mark === 0 ? '0 dB' : mark}</span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
        <div className="flex items-center gap-4 font-mono">
          <span className="text-[var(--text-muted)]">
            {t('settings.vuMeter.rms')}:{' '}
            <strong className="text-[var(--text-primary)]">{formatDb(readout.rmsDb)}</strong>
          </span>
          <span className="text-[var(--text-muted)]">
            {t('settings.vuMeter.peak')}:{' '}
            <strong
              className={
                readout.peakDb > -3
                  ? 'text-[var(--status-danger)]'
                  : readout.peakDb > -12
                    ? 'text-[var(--status-warning)]'
                    : 'text-[var(--text-primary)]'
              }
            >
              {formatDb(readout.peakDb)}
            </strong>
          </span>
        </div>

        <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
          <span
            className={`h-2 w-2 rounded-full ${
              readout.active || engineRunning
                ? 'bg-[var(--status-success)]'
                : 'bg-[var(--text-muted)]'
            }`}
          />
          {engineRunning
            ? t('settings.vuMeter.activeEngine')
            : readout.active
              ? t('settings.vuMeter.active')
              : t('settings.vuMeter.inactive')}
        </span>
      </div>

      {monitorError && (
        <p className="mt-2 rounded-lg border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/10 px-3 py-2 text-xs text-[var(--status-danger)]">
          {monitorError}
        </p>
      )}

      {!isTauri && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {t('settings.vuMeter.webPreviewHint')}
        </p>
      )}

      {isTauri && !vbSupported && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {t('settings.vuMeter.nonWindowsHint')}
        </p>
      )}
    </div>
  );
}
