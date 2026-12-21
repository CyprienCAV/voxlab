import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Layers,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  DspNode,
  DspNodeType,
  IrPreset,
  ModulationMode,
  QuantizerScale,
  RingModWaveform,
  TransitionMode,
  VocalTriggerMode,
} from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';

const MAX_NODES = 12;

const ALL_NODE_TYPES: DspNodeType[] = [
  'pitch_formant',
  'harmonizer',
  'eq_bandpass',
  'saturation',
  'bitcrusher',
  'ring_mod',
  'vocoder',
  'convolver',
  'reverb',
  'echo',
  'modulation',
  'pitch_quantizer',
  'vocal_trigger',
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function createDefaultNode(type: DspNodeType): DspNode {
  const id = `${type}_${Date.now().toString(36).slice(-4)}`;
  switch (type) {
    case 'pitch_formant':
      return {
        id,
        enabled: true,
        type,
        pitchSemitones: 0,
        formantSemitones: 0,
        preserveFormants: true,
        mix: 1.0,
      };
    case 'harmonizer':
      return {
        id,
        enabled: true,
        type,
        voice1Semitones: -12,
        voice1Mix: 0.45,
        voice2Semitones: -5,
        voice2Mix: 0.25,
        dryMix: 0.9,
      };
    case 'eq_bandpass':
      return {
        id,
        enabled: true,
        type,
        lowCutHz: 380,
        highCutHz: 3200,
        midFreqHz: 1450,
        midGainDb: 4.5,
        resonance: 1.4,
      };
    case 'saturation':
      return {
        id,
        enabled: true,
        type,
        drive: 0.35,
        tone: 0.6,
        outputGainDb: -1.0,
      };
    case 'bitcrusher':
      return {
        id,
        enabled: true,
        type,
        downsample: 3,
        bits: 10,
        mix: 0.5,
      };
    case 'ring_mod':
      return {
        id,
        enabled: true,
        type,
        freqHz: 55,
        waveform: 'sine',
        mix: 0.35,
      };
    case 'vocoder':
      return {
        id,
        enabled: true,
        type,
        carrierHz: 115,
        mix: 0.85,
      };
    case 'convolver':
      return {
        id,
        enabled: true,
        type,
        irPreset: 'tiny_speaker',
        irFile: null,
        wet: 0.5,
      };
    case 'reverb':
      return {
        id,
        enabled: true,
        type,
        roomSize: 0.55,
        damping: 0.45,
        wet: 0.28,
      };
    case 'echo':
      return {
        id,
        enabled: true,
        type,
        delayMs: 220,
        feedback: 0.35,
        toneHz: 4500,
        mix: 0.28,
      };
    case 'modulation':
      return {
        id,
        enabled: true,
        type,
        mode: 'chorus',
        rateHz: 1.8,
        depth: 0.5,
        mix: 0.5,
      };
    case 'pitch_quantizer':
      return {
        id,
        enabled: true,
        type,
        scale: 'chromatic',
        rootNote: 0,
        strength: 0.75,
      };
    case 'vocal_trigger':
      return {
        id,
        enabled: true,
        type,
        mode: 'radio_squelch',
        thresholdDb: -38,
        releaseMs: 180,
        sfxGainDb: -14,
        startSfxFile: null,
        endSfxFile: null,
      };
  }
}

interface ParamSliderProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}

function ParamSlider({
  label,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}: ParamSliderProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono font-semibold text-[var(--text-primary)]">
          {displayValue}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}

export function DspRackEditor() {
  const { t } = useTranslation();
  const nodes = useAppStore((s) => s.engineState?.dspNodes ?? []);
  const transitionMode = useAppStore(
    (s) => s.engineState?.transitionMode ?? 'crossfade',
  );
  const setDspChain = useAppStore((s) => s.setDspChain);

  const [selectedType, setSelectedType] = useState<DspNodeType>('eq_bandpass');

  const handleAdd = () => {
    if (nodes.length >= MAX_NODES) return;
    const next = [...nodes, createDefaultNode(selectedType)];
    void setDspChain(next);
  };

  const handleUpdate = (index: number, updated: DspNode) => {
    const next = nodes.map((n, i) => (i === index ? updated : n));
    void setDspChain(next);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= nodes.length) return;
    const next = [...nodes];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    void setDspChain(next);
  };

  const handleRemove = (index: number) => {
    const next = nodes.filter((_, i) => i !== index);
    void setDspChain(next);
  };

  const handleTransitionChange = (mode: TransitionMode) => {
    void setDspChain(nodes, mode);
  };

  const renderNodeControls = (node: DspNode, index: number) => {
    switch (node.type) {
      case 'pitch_formant':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <ParamSlider
              label="Pitch"
              value={node.pitchSemitones}
              displayValue={`${node.pitchSemitones > 0 ? '+' : ''}${node.pitchSemitones.toFixed(1)} st`}
              min={-24}
              max={24}
              step={0.1}
              onChange={(v) => handleUpdate(index, { ...node, pitchSemitones: v })}
            />
            <ParamSlider
              label="Formants"
              value={node.formantSemitones}
              displayValue={`${node.formantSemitones > 0 ? '+' : ''}${node.formantSemitones.toFixed(1)} st`}
              min={-12}
              max={12}
              step={0.1}
              onChange={(v) => handleUpdate(index, { ...node, formantSemitones: v })}
            />
            <ParamSlider
              label="Mix"
              value={node.mix}
              displayValue={`${Math.round(node.mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, mix: v })}
            />
            <label className="flex cursor-pointer items-center gap-2 self-end pb-1 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={node.preserveFormants}
                onChange={(e) =>
                  handleUpdate(index, { ...node, preserveFormants: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
              />
              <span>{t('studio.pitch.preserveFormants')}</span>
            </label>
          </div>
        );

      case 'harmonizer':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <ParamSlider
              label="Voice 1 Pitch"
              value={node.voice1Semitones}
              displayValue={`${node.voice1Semitones > 0 ? '+' : ''}${node.voice1Semitones.toFixed(1)} st`}
              min={-24}
              max={24}
              step={0.5}
              onChange={(v) => handleUpdate(index, { ...node, voice1Semitones: v })}
            />
            <ParamSlider
              label="Voice 1 Mix"
              value={node.voice1Mix}
              displayValue={`${Math.round(node.voice1Mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, voice1Mix: v })}
            />
            <ParamSlider
              label="Voice 2 Pitch"
              value={node.voice2Semitones}
              displayValue={`${node.voice2Semitones > 0 ? '+' : ''}${node.voice2Semitones.toFixed(1)} st`}
              min={-24}
              max={24}
              step={0.5}
              onChange={(v) => handleUpdate(index, { ...node, voice2Semitones: v })}
            />
            <ParamSlider
              label="Voice 2 Mix"
              value={node.voice2Mix}
              displayValue={`${Math.round(node.voice2Mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, voice2Mix: v })}
            />
            <ParamSlider
              label="Dry Mix"
              value={node.dryMix}
              displayValue={`${Math.round(node.dryMix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, dryMix: v })}
            />
          </div>
        );

      case 'eq_bandpass':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <ParamSlider
              label="Low Cut"
              value={node.lowCutHz}
              displayValue={`${Math.round(node.lowCutHz)} Hz`}
              min={20}
              max={3000}
              step={10}
              onChange={(v) => handleUpdate(index, { ...node, lowCutHz: v })}
            />
            <ParamSlider
              label="High Cut"
              value={node.highCutHz}
              displayValue={`${Math.round(node.highCutHz)} Hz`}
              min={800}
              max={18000}
              step={50}
              onChange={(v) => handleUpdate(index, { ...node, highCutHz: v })}
            />
            <ParamSlider
              label="Mid Freq"
              value={node.midFreqHz}
              displayValue={`${Math.round(node.midFreqHz)} Hz`}
              min={200}
              max={6000}
              step={25}
              onChange={(v) => handleUpdate(index, { ...node, midFreqHz: v })}
            />
            <ParamSlider
              label="Mid Gain"
              value={node.midGainDb}
              displayValue={`${node.midGainDb > 0 ? '+' : ''}${node.midGainDb.toFixed(1)} dB`}
              min={-15}
              max={15}
              step={0.5}
              onChange={(v) => handleUpdate(index, { ...node, midGainDb: v })}
            />
            <ParamSlider
              label="Resonance (Q)"
              value={node.resonance}
              displayValue={node.resonance.toFixed(2)}
              min={0.4}
              max={5.0}
              step={0.1}
              onChange={(v) => handleUpdate(index, { ...node, resonance: v })}
            />
          </div>
        );

      case 'saturation':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <ParamSlider
              label="Drive"
              value={node.drive}
              displayValue={`${Math.round(node.drive * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, drive: v })}
            />
            <ParamSlider
              label="Tone"
              value={node.tone}
              displayValue={`${Math.round(node.tone * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, tone: v })}
            />
            <ParamSlider
              label="Output"
              value={node.outputGainDb}
              displayValue={`${node.outputGainDb > 0 ? '+' : ''}${node.outputGainDb.toFixed(1)} dB`}
              min={-12}
              max={12}
              step={0.5}
              onChange={(v) => handleUpdate(index, { ...node, outputGainDb: v })}
            />
          </div>
        );

      case 'bitcrusher':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <ParamSlider
              label="Downsample"
              value={node.downsample}
              displayValue={`${node.downsample}x`}
              min={1}
              max={24}
              step={1}
              onChange={(v) => handleUpdate(index, { ...node, downsample: v })}
            />
            <ParamSlider
              label="Bit Depth"
              value={node.bits}
              displayValue={`${node.bits.toFixed(1)} bit`}
              min={2}
              max={16}
              step={0.5}
              onChange={(v) => handleUpdate(index, { ...node, bits: v })}
            />
            <ParamSlider
              label="Mix"
              value={node.mix}
              displayValue={`${Math.round(node.mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, mix: v })}
            />
          </div>
        );

      case 'ring_mod':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <ParamSlider
              label="Frequency"
              value={node.freqHz}
              displayValue={`${Math.round(node.freqHz)} Hz`}
              min={15}
              max={500}
              step={1}
              onChange={(v) => handleUpdate(index, { ...node, freqHz: v })}
            />
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Waveform</span>
              <select
                value={node.waveform}
                onChange={(e) =>
                  handleUpdate(index, {
                    ...node,
                    waveform: e.target.value as RingModWaveform,
                  })
                }
                className="studio-select py-1 text-xs"
              >
                <option value="sine">Sine</option>
                <option value="triangle">Triangle</option>
              </select>
            </div>
            <ParamSlider
              label="Mix"
              value={node.mix}
              displayValue={`${Math.round(node.mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, mix: v })}
            />
          </div>
        );

      case 'vocoder':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <ParamSlider
              label="Carrier Pitch"
              value={node.carrierHz}
              displayValue={`${Math.round(node.carrierHz)} Hz`}
              min={55}
              max={320}
              step={1}
              onChange={(v) => handleUpdate(index, { ...node, carrierHz: v })}
            />
            <ParamSlider
              label="Mix"
              value={node.mix}
              displayValue={`${Math.round(node.mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, mix: v })}
            />
          </div>
        );

      case 'convolver':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">IR Preset</span>
              <select
                value={node.irPreset}
                onChange={(e) =>
                  handleUpdate(index, {
                    ...node,
                    irPreset: e.target.value as IrPreset,
                  })
                }
                className="studio-select py-1 text-xs"
              >
                <option value="tiny_speaker">Tiny Speaker (Escargophone)</option>
                <option value="megaphone">Megaphone</option>
                <option value="helmet">Helmet / Armor Visor</option>
                <option value="cave">Cave / Cavern</option>
                <option value="large_hall">Large Hall / Cathedral</option>
                {node.irFile && <option value="custom">Custom ({node.irFile})</option>}
              </select>
            </div>
            <ParamSlider
              label="Wet"
              value={node.wet}
              displayValue={`${Math.round(node.wet * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, wet: v })}
            />
          </div>
        );

      case 'reverb':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <ParamSlider
              label="Room Size"
              value={node.roomSize}
              displayValue={`${Math.round(node.roomSize * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, roomSize: v })}
            />
            <ParamSlider
              label="Damping"
              value={node.damping}
              displayValue={`${Math.round(node.damping * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, damping: v })}
            />
            <ParamSlider
              label="Wet"
              value={node.wet}
              displayValue={`${Math.round(node.wet * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, wet: v })}
            />
          </div>
        );

      case 'echo':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <ParamSlider
              label="Delay"
              value={node.delayMs}
              displayValue={`${Math.round(node.delayMs)} ms`}
              min={20}
              max={1000}
              step={10}
              onChange={(v) => handleUpdate(index, { ...node, delayMs: v })}
            />
            <ParamSlider
              label="Feedback"
              value={node.feedback}
              displayValue={`${Math.round(node.feedback * 100)}%`}
              min={0}
              max={0.85}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, feedback: v })}
            />
            <ParamSlider
              label="Tone"
              value={node.toneHz}
              displayValue={`${Math.round(node.toneHz)} Hz`}
              min={800}
              max={14000}
              step={100}
              onChange={(v) => handleUpdate(index, { ...node, toneHz: v })}
            />
            <ParamSlider
              label="Mix"
              value={node.mix}
              displayValue={`${Math.round(node.mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, mix: v })}
            />
          </div>
        );

      case 'modulation':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Mode</span>
              <select
                value={node.mode}
                onChange={(e) =>
                  handleUpdate(index, {
                    ...node,
                    mode: e.target.value as ModulationMode,
                  })
                }
                className="studio-select py-1 text-xs"
              >
                <option value="chorus">Chorus</option>
                <option value="flanger">Flanger</option>
                <option value="tremolo">Tremolo (Vieux Sage ~5.5 Hz)</option>
              </select>
            </div>
            <ParamSlider
              label="Rate"
              value={node.rateHz}
              displayValue={`${node.rateHz.toFixed(1)} Hz`}
              min={0.2}
              max={14}
              step={0.1}
              onChange={(v) => handleUpdate(index, { ...node, rateHz: v })}
            />
            <ParamSlider
              label="Depth"
              value={node.depth}
              displayValue={`${Math.round(node.depth * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, depth: v })}
            />
            <ParamSlider
              label="Mix"
              value={node.mix}
              displayValue={`${Math.round(node.mix * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, mix: v })}
            />
          </div>
        );

      case 'pitch_quantizer':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Scale</span>
              <select
                value={node.scale}
                onChange={(e) =>
                  handleUpdate(index, {
                    ...node,
                    scale: e.target.value as QuantizerScale,
                  })
                }
                className="studio-select py-1 text-xs"
              >
                <option value="chromatic">Chromatic</option>
                <option value="major">Major</option>
                <option value="minor">Minor</option>
                <option value="monotone">Monotone</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Root Note</span>
              <select
                value={node.rootNote}
                onChange={(e) =>
                  handleUpdate(index, { ...node, rootNote: Number(e.target.value) })
                }
                className="studio-select py-1 text-xs"
              >
                {NOTE_NAMES.map((note, idx) => (
                  <option key={note} value={idx}>
                    {note}
                  </option>
                ))}
              </select>
            </div>
            <ParamSlider
              label="Strength"
              value={node.strength}
              displayValue={`${Math.round(node.strength * 100)}%`}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => handleUpdate(index, { ...node, strength: v })}
            />
          </div>
        );

      case 'vocal_trigger':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">SFX Mode</span>
              <select
                value={node.mode}
                onChange={(e) =>
                  handleUpdate(index, {
                    ...node,
                    mode: e.target.value as VocalTriggerMode,
                  })
                }
                className="studio-select py-1 text-xs"
              >
                <option value="radio_squelch">Radio Squelch (VHF)</option>
                <option value="den_den_static">Den-Den Static (Escargophone)</option>
                {(node.startSfxFile || node.endSfxFile) && (
                  <option value="custom">Custom .voxpack SFX</option>
                )}
              </select>
            </div>
            <ParamSlider
              label="Threshold"
              value={node.thresholdDb}
              displayValue={`${Math.round(node.thresholdDb)} dB`}
              min={-60}
              max={-15}
              step={1}
              onChange={(v) => handleUpdate(index, { ...node, thresholdDb: v })}
            />
            <ParamSlider
              label="Release"
              value={node.releaseMs}
              displayValue={`${Math.round(node.releaseMs)} ms`}
              min={50}
              max={800}
              step={10}
              onChange={(v) => handleUpdate(index, { ...node, releaseMs: v })}
            />
            <ParamSlider
              label="SFX Gain"
              value={node.sfxGainDb}
              displayValue={`${node.sfxGainDb > 0 ? '+' : ''}${node.sfxGainDb.toFixed(1)} dB`}
              min={-34}
              max={4}
              step={0.5}
              onChange={(v) => handleUpdate(index, { ...node, sfxGainDb: v })}
            />
          </div>
        );
    }
  };

  return (
    <section className="studio-panel flex flex-col gap-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Layers className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>{t('studio.rack.title')}</span>
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/80 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {nodes.length} / {MAX_NODES}
            </span>
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {t('studio.rack.subtitle')}
          </p>
        </div>

        {/* Transition Mode Selector */}
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/80 p-1 text-xs">
          <span className="px-2 text-[11px] font-medium text-[var(--text-muted)]">
            {t('studio.rack.transitionLabel')}:
          </span>
          <button
            type="button"
            onClick={() => handleTransitionChange('crossfade')}
            className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors ${
              transitionMode === 'crossfade'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t('studio.rack.transitionCrossfade')}
          </button>
          <button
            type="button"
            onClick={() => handleTransitionChange('glitch_burst')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
              transitionMode === 'glitch_burst'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Zap className="h-3 w-3" />
            {t('studio.rack.transitionGlitch')}
          </button>
        </div>
      </div>

      {/* Add Module Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="rack-add-module-select"
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value as DspNodeType)}
          className="studio-select min-w-[240px] flex-1"
        >
          {ALL_NODE_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`studio.rack.types.${type}`)}
            </option>
          ))}
        </select>

        <button
          id="rack-add-module-btn"
          type="button"
          disabled={nodes.length >= MAX_NODES}
          onClick={handleAdd}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Plus className="h-4 w-4" />
          <span>
            {nodes.length >= MAX_NODES
              ? t('studio.rack.limitReached')
              : t('studio.rack.addBtn')}
          </span>
        </button>
      </div>

      {/* Module Stack */}
      {nodes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-app)]/50 p-6 text-center text-xs text-[var(--text-secondary)]">
          {t('studio.rack.emptyRack')}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {nodes.map((node, index) => (
            <article
              key={node.id}
              className={`rounded-xl border p-4 transition-colors ${
                node.enabled
                  ? 'border-[var(--border-strong)] bg-[var(--bg-app)]/75'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/35 opacity-65'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent-soft)] font-mono text-[11px] font-bold text-[var(--accent-secondary)]">
                    {index + 1}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {t(`studio.rack.types.${node.type}`)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => handleMove(index, -1)}
                    title={t('studio.rack.moveUp')}
                    className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === nodes.length - 1}
                    onClick={() => handleMove(index, 1)}
                    title={t('studio.rack.moveDown')}
                    className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={node.enabled}
                    onClick={() => handleUpdate(index, { ...node, enabled: !node.enabled })}
                    className={`relative mx-1 inline-flex h-5 w-9 cursor-pointer items-center rounded-full border transition-colors ${
                      node.enabled
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full transition-transform ${
                        node.enabled
                          ? 'translate-x-4.5 bg-[var(--accent-contrast)]'
                          : 'translate-x-1 bg-[var(--text-secondary)]'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemove(index)}
                    title={t('studio.rack.remove')}
                    className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-muted)] hover:border-[var(--status-danger)]/40 hover:text-[var(--status-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {renderNodeControls(node, index)}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
