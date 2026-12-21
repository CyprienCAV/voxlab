/**
 * VOXLAB — Interactive Audio Routing Diagram for Garry's Mod (`#guide-gmod`)
 *
 * Clickable chain: Micro -> Clean Mic -> Rack DSP / Soundboard -> VoxLab Mic -> Steam / GMod
 * Includes an interactive HRP bypass toggle showing how the DSP Rack is skipped
 * instantaneously when speaking out-of-character.
 */

import { t } from './i18n.js';

const STAGES = ['mic', 'clean', 'dsp', 'vbcable', 'gmod'];

export function initAudioFlow(root) {
  if (!root) return;

  const nodes = Array.from(root.querySelectorAll('[data-flow-stage]'));
  const hrpToggle = root.querySelector('#audio-flow-hrp-btn');
  const stageBadge = root.querySelector('#audio-flow-stage-badge');
  const stageTitle = root.querySelector('#audio-flow-stage-title');
  const stageDesc = root.querySelector('#audio-flow-stage-desc');
  const stageHrpNote = root.querySelector('#audio-flow-hrp-note');

  if (!nodes.length) return;

  let activeStage = 'dsp';
  let hrpBypass = false;

  function render() {
    root.classList.toggle('is-hrp-bypass', hrpBypass);

    nodes.forEach((btn) => {
      const stage = btn.getAttribute('data-flow-stage');
      const isSelected = stage === activeStage;
      const isBypassed = hrpBypass && stage === 'dsp';
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.classList.toggle('is-active', isSelected);
      btn.classList.toggle('is-bypassed', isBypassed);
    });

    if (hrpToggle) {
      hrpToggle.setAttribute('aria-pressed', String(hrpBypass));
    }

    const index = STAGES.indexOf(activeStage) + 1;
    if (stageBadge) {
      stageBadge.textContent = hrpBypass && activeStage === 'dsp'
        ? t('guide.flow.bypassBadge')
        : t('guide.flow.stepBadge', { index, total: STAGES.length });
    }
    if (stageTitle) {
      stageTitle.textContent = t(`guide.flow.stages.${activeStage}.title`);
    }
    if (stageDesc) {
      stageDesc.textContent = hrpBypass && activeStage === 'dsp'
        ? t('guide.flow.stages.dsp.hrpDesc')
        : t(`guide.flow.stages.${activeStage}.desc`);
    }
    if (stageHrpNote) {
      stageHrpNote.textContent = hrpBypass
        ? t('guide.flow.hrpActiveNote')
        : t('guide.flow.hrpHint');
    }
  }

  nodes.forEach((btn) => {
    btn.addEventListener('click', () => {
      const stage = btn.getAttribute('data-flow-stage');
      if (stage && STAGES.includes(stage)) {
        activeStage = stage;
        render();
      }
    });
  });

  hrpToggle?.addEventListener('click', () => {
    hrpBypass = !hrpBypass;
    if (hrpBypass) {
      activeStage = 'dsp';
    }
    render();
  });

  window.addEventListener('voxlab:langchange', render);
  render();
}
