import { useMemo, useState } from 'react';
import {
  Bug,
  Check,
  Copy,
  ExternalLink,
  Lightbulb,
  Mic,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { openExternalUrl } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';

type FeedbackKind = 'bug' | 'enhancement' | 'voice-request';

const GITHUB_ISSUES_BASE = 'https://github.com/CyprienCAV/voxlab/issues/new';

const FEEDBACK_TYPES: Array<{
  id: FeedbackKind;
  prefix: string;
  icon: typeof Bug;
}> = [
  { id: 'bug', prefix: '[Bug] ', icon: Bug },
  { id: 'enhancement', prefix: '[Feature] ', icon: Lightbulb },
  { id: 'voice-request', prefix: '[Voice] ', icon: Mic },
];

export function FeedbackPage() {
  const { t } = useTranslation();
  const appInfo = useAppStore((s) => s.appInfo);
  const devices = useAppStore((s) => s.devices);
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const config = useAppStore((s) => s.config);

  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [includeDiagnostic, setIncludeDiagnostic] = useState(true);
  const [copiedDiagnostic, setCopiedDiagnostic] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Privacy-safe diagnostic block: ZERO usernames, ZERO local paths.
  const diagnosticText = useMemo(() => {
    const version = appInfo?.version ?? '0.1.0';
    const osLine = appInfo ? `${appInfo.os} (${appInfo.arch})` : 'Unknown';
    const portableLine = appInfo?.isPortable ? 'Yes (portable.flag)' : 'No';

    let vbState = 'Not installed';
    if (vbCableStatus && !vbCableStatus.platformSupported) {
      vbState = 'Unsupported platform (non-Windows)';
    } else if (vbCableStatus?.installed) {
      const captureName = vbCableStatus.captureDeviceName ?? 'none';
      const renderName = vbCableStatus.renderDeviceName ?? 'none';
      vbState = vbCableStatus.isRenamedToVoxlab
        ? `Installed & renamed to VoxLab (Capture: ${captureName} | Render: ${renderName})`
        : `Installed (Capture: ${captureName} | Render: ${renderName})`;
    }

    const inputList = devices
      .filter((d) => d.direction === 'input')
      .map((d) => `  - [Input] ${d.name}${d.isDefault ? ' (default)' : ''}${d.isVbcable ? ' [VB-CABLE]' : ''}`);
    const outputList = devices
      .filter((d) => d.direction === 'output')
      .map((d) => `  - [Output] ${d.name}${d.isDefault ? ' (default)' : ''}${d.isVbcable ? ' [VB-CABLE]' : ''}`);

    const deviceLines =
      inputList.length + outputList.length > 0
        ? [...inputList, ...outputList].join('\n')
        : '  - (None detected)';

    return [
      '### VOXLAB System Diagnostic',
      `- **VOXLAB Version**: v${version}`,
      `- **OS**: ${osLine}`,
      `- **Portable Mode**: ${portableLine}`,
      `- **Theme / Potato Mode**: ${config.theme} / ${config.potatoMode ? 'ON (10 Hz)' : 'OFF (30 Hz)'}`,
      `- **VB-CABLE**: ${vbState}`,
      '- **Detected Audio Devices**:',
      deviceLines,
    ].join('\n');
  }, [appInfo, devices, vbCableStatus, config.theme, config.potatoMode]);

  const handleCopyDiagnostic = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticText);
      setCopiedDiagnostic(true);
      window.setTimeout(() => setCopiedDiagnostic(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleOpenGithub = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError(t('feedback.missingTitleError'));
      return;
    }
    setValidationError(null);

    const meta = FEEDBACK_TYPES.find((item) => item.id === kind);
    const prefixedTitle =
      meta && !trimmedTitle.startsWith('[') ? `${meta.prefix}${trimmedTitle}` : trimmedTitle;

    const bodyParts: string[] = [];
    if (description.trim()) {
      bodyParts.push(description.trim());
    }
    if (includeDiagnostic) {
      bodyParts.push(diagnosticText);
    }

    const params = new URLSearchParams({
      labels: kind,
      title: prefixedTitle,
      body: bodyParts.join('\n\n---\n\n'),
    });

    const url = `${GITHUB_ISSUES_BASE}?${params.toString()}`;
    await openExternalUrl(url);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 pb-4">
      {/* Header */}
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {t('feedback.title')}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {t('feedback.subtitle')}
        </p>
      </header>

      {/* Main Feedback Form */}
      <section className="studio-panel flex flex-col gap-5 rounded-2xl p-5">
        {/* Type selector */}
        <div>
          <p className="mb-2.5 text-xs font-semibold text-[var(--text-secondary)]">
            {t('feedback.typeLabel')}
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {FEEDBACK_TYPES.map((item) => {
              const Icon = item.icon;
              const selected = kind === item.id;
              return (
                <button
                  key={item.id}
                  id={`feedback-type-${item.id}`}
                  type="button"
                  onClick={() => setKind(item.id)}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3.5 text-left transition-colors ${
                    selected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70 hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon
                      className={`h-4 w-4 ${
                        selected ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {item.id}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {t(`feedback.types.${item.id}.label`)}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {t(`feedback.types.${item.id}.desc`)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Title */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="feedback-title"
            className="text-xs font-semibold text-[var(--text-secondary)]"
          >
            {t('feedback.titleLabel')}
          </label>
          <input
            id="feedback-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder={t(`feedback.titlePlaceholders.${kind}`)}
            className="studio-input w-full"
          />
          {validationError && (
            <p className="text-xs text-[var(--status-danger)]">{validationError}</p>
          )}
        </div>

        {/* Description */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="feedback-description"
            className="text-xs font-semibold text-[var(--text-secondary)]"
          >
            {t('feedback.descLabel')}
          </label>
          <textarea
            id="feedback-description"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t(`feedback.descPlaceholders.${kind}`)}
            className="studio-input w-full resize-y leading-relaxed"
          />
        </div>

        {/* Include diagnostic checkbox */}
        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-primary)]">
          <input
            id="feedback-include-diagnostic"
            type="checkbox"
            checked={includeDiagnostic}
            onChange={(e) => setIncludeDiagnostic(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-[var(--accent-primary)]"
          />
          <span>{t('feedback.includeDiagnostic')}</span>
        </label>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          <button
            id="feedback-copy-diagnostic-btn"
            type="button"
            onClick={() => void handleCopyDiagnostic()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            {copiedDiagnostic ? (
              <>
                <Check className="h-4 w-4 text-[var(--status-success)]" />
                <span>{t('feedback.copiedDiagnostic')}</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>{t('feedback.copyDiagnostic')}</span>
              </>
            )}
          </button>

          <button
            id="feedback-open-github-btn"
            type="button"
            onClick={() => void handleOpenGithub()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
          >
            <span>{t('feedback.openGithub')}</span>
            <ExternalLink className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Diagnostic Preview Panel */}
      <section className="studio-panel flex flex-col gap-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--status-success)]" />
            <span>{t('feedback.diagnosticTitle')}</span>
          </h2>
        </div>

        <p className="text-xs text-[var(--text-secondary)]">
          {t('feedback.diagnosticPrivacyNote')}
        </p>

        <pre className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
          {diagnosticText}
        </pre>
      </section>
    </div>
  );
}
