/**
 * VOXLAB — Full Bilingual FR / EN Localization Engine
 *
 * Detects browser language on first visit (defaults to FR) and switches
 * all DOM copy instantaneously without reloading.
 */

const STORAGE_KEY = 'voxlab_website_lang';

export const DICTIONARY = {
  fr: {
    meta: {
      title: 'VOXLAB — Studio vocal temps réel open-source pour Windows',
      description:
        'Modificateur de voix temps réel léger et open-source pour Windows 10/11. Moteur natif Rust + WASAPI, Signalsmith Stretch, Clean Mic RNNoise et packs .voxpack.',
    },
    nav: {
      features: 'Fonctionnalités',
      voices: 'Voix',
      install: 'Installation',
      faq: 'FAQ',
      themeLabel: 'Thème',
      langLabel: 'Langue',
      githubLabel: 'Dépôt GitHub VOXLAB',
      menuOpen: 'Ouvrir le menu',
      menuClose: 'Fermer le menu',
    },
    hero: {
      title: 'Votre voix, sculptée en temps réel.',
      subtitle:
        'Modificateur de voix temps réel et studio audio RP ultra-léger pour Windows 10/11. Conçu en Rust natif et WASAPI — zéro DSP JavaScript, zéro compte, 100 % open-source.',
      facts: {
        native: 'Moteur natif Rust 48 kHz',
        windows: 'Windows 10 / 11 (WASAPI)',
        license: 'Open-Source MIT · Zéro télémétrie',
      },
    },
    releases: {
      loadingBadge: 'Vérification des releases…',
      loadingDesc: 'Consultation de la dernière version publiée sur GitHub Releases.',
      devBadge: 'En développement — Aperçu',
      devMeta: 'Jalon 3 actif · Binaires v1.0 prévus au Jalon 5',
      devDesc:
        'Aucune release Windows compilée n’est encore publiée. Le moteur audio 48 kHz Rust, Signalsmith Stretch, Clean Mic et le rack 13 modules sont ouverts à la consultation et à la compilation sur GitHub.',
      ctaFollow: 'Suivre le développement sur GitHub',
      ctaReleases: 'Voir les Releases',
      ctaIssues: 'Issues & Roadmap',
      latestBadge: 'Dernière version',
      ctaDownloadWin: 'Télécharger pour Windows',
      ctaPortable: 'Version portable',
      notesToggle: 'Notes de version',
      sizeUnit: 'Mo',
      publishedOn: 'Publiée le',
      emptyNotes: 'Consultez la page GitHub de cette release pour les détails complets.',
    },
    studio: {
      eyebrow: 'Interface Studio',
      title: 'Précision spectrale, contrôle immédiat.',
      subtitle:
        'Manipulez la hauteur, les formants, le mode de latence et les 5 thèmes de VOXLAB pour explorer l’ergonomie du Voice Lab.',
      windowSub: 'Voice Lab · Custom Pitch & Formants',
      themeLabel: 'Thème',
      chain: {
        micLabel: 'Entrée',
        micValue: 'Micro WASAPI 48 kHz',
        cleanLabel: 'Clean Mic',
        cleanValue: 'HPF 80 Hz · RNNoise · Gate',
        dspLabel: 'Signalsmith Stretch',
        dspLive: 'Mode Live (~42,7 ms)',
        dspStudio: 'Mode Studio (~100 ms)',
        outLabel: 'Sortie Virtuelle',
        outValue: 'VoxLab Microphone',
      },
      vizTitle: 'Courbe harmonique & enveloppe de formants',
      vizRef: 'Voix d’origine',
      vizShifted: 'Signal sculpté',
      vizWindowLive: 'Fenêtre Live · 2048 / 512',
      vizWindowStudio: 'Fenêtre Studio · Haute fidélité',
      pitchLabel: 'Pitch (Hauteur)',
      formantLabel: 'Formants (Timbre vocal)',
      unitSt: 'st',
      latencyLabel: 'Mode Signalsmith Stretch',
      modeLiveTitle: 'Live',
      modeLiveMeta: '~42,7 ms interne · Jeu & RP',
      modeStudioTitle: 'Studio',
      modeStudioMeta: '~100 ms interne · Qualité max',
      preserveFormants: 'Préserver le timbre (formants liés)',
      reset: 'Réinitialiser',
      disclaimer:
        'Aperçu visuel interactif — aucune synthèse audio n’est exécutée dans le navigateur : le moteur WASAPI 48 kHz et Signalsmith Stretch tournent nativement en Rust dans l’application Windows.',
    },
    features: {
      eyebrow: 'Architecture',
      title: 'Pensé pour la légèreté, pas pour les compromis.',
      subtitle:
        'Chaque couche de VOXLAB est optimisée pour coexister sereinement avec vos jeux, Discord et OBS sans alourdir votre machine.',
      items: {
        rust: {
          title: 'Moteur natif Rust + WASAPI',
          desc: 'Pipeline lock-free 48 kHz basé sur des ring buffers SPSC (rtrb) et WebView2 via Tauri v2. Zéro DSP en JavaScript et zéro garbage collector dans la boucle audio.',
          meta: 'Tauri v2 · cpal · rtrb · 0 DSP JS',
        },
        pitch: {
          title: 'Custom Pitch & Formants',
          desc: 'Transposition spectrale temps réel via Signalsmith Stretch (C++17 natif) avec bascule à chaud entre mode Live (~42,7 ms interne) et mode Studio (~100 ms, fidélité max).',
          meta: 'Signalsmith Stretch · Live / Studio',
        },
        cleanmic: {
          title: 'Clean Mic intégré',
          desc: 'Chaîne pré-traitement 10 ms sans allocation : filtre passe-haut 80 Hz, suppression de bruit IA RNNoise, Noise Gate à hystérésis et limiteur anti-saturation -1 dBFS.',
          meta: 'RNNoise · HPF 80 Hz · Gate · Limiter',
        },
        packs: {
          title: 'Packs .voxpack & VoxCode',
          desc: 'Téléchargez ou supprimez vos voix à la demande en un clic (catalogue SHA-256 prévu au Jalon 4) et partagez instantanément une voix 100 % DSP sur Discord via un simple texte VOX1:.',
          meta: 'ZIP sécurisé · VoxCode VOX1:',
        },
        gaming: {
          title: 'Outils Gaming & RP',
          desc: 'Voice Lab avec boucle de test 4 s et enregistreur .wav, Mode Patate (10 Hz), raccourcis globaux et mode System Tray 0 % GPU (Jalon 5), plus overlay In-Game sans injection DLL prévu en V1.5.',
          meta: 'Boucle 4 s · Hotkeys · Tray · Overlay V1.5',
        },
        opensource: {
          title: 'Open-Source MIT & Anti-Cheat Safe',
          desc: 'Zéro compte utilisateur, zéro audio envoyé dans le cloud, zéro télémétrie. Le routage s’appuie sur VB-CABLE signé Microsoft afin de rester compatible avec les systèmes anti-cheats.',
          meta: 'Licence MIT · Local-only · VB-CABLE signé',
        },
      },
    },
    catalog: {
      eyebrow: 'Catalogue de voix',
      title: '15 voix conçues pour le RP et le vocal.',
      subtitle:
        'Architecture modulaire à 13 effets DSP : ne téléchargez que les packs dont vous avez besoin, ou façonnez les vôtres dans le Voice Lab.',
      badgePreview: 'Aperçu du catalogue de lancement',
      badgeLive: 'Catalogue en direct (voxlab-catalog)',
      builtinBadge: 'Intégrée J3',
      tryCurve: 'Voir la courbe',
      countLabel: '{count} voix',
      filters: {
        all: 'Toutes',
        radio: 'Radio',
        boss: 'Boss / Monstres',
        human: 'Humain',
        scifi: 'Sci-Fi',
        ambiance: 'Ambiance',
      },
      tiers: {
        'ultra-light': 'Ultra-léger',
        light: 'Léger',
        medium: 'Moyen',
        heavy: 'Intense',
      },
    },
    install: {
      eyebrow: 'Prise en main',
      title: 'Opérationnel en trois étapes.',
      subtitle:
        'Un assistant intégré vous guide de l’installation jusqu’à la sélection du micro virtuel dans vos jeux et logiciels vocaux.',
      steps: {
        s1: {
          title: 'Installer VOXLAB',
          desc: 'Installez la version Windows (.exe / .msi) ou décompressez l’archive Portable. Ajoutez un simple fichier vide portable.flag pour stocker la configuration dans ./data/config.json.',
          code: 'portable.flag -> ./data/config.json',
        },
        s2: {
          title: 'Configurer VB-CABLE',
          desc: 'Ouvrez l’assistant VB-CABLE intégré à VOXLAB pour installer le pilote signé Microsoft (via winget ou vb-audio.com) et renommer optionnellement la sortie en VoxLab Microphone.',
          code: 'CABLE Output -> VoxLab Microphone',
        },
        s3: {
          title: 'Sélectionner dans vos apps',
          desc: 'Choisissez VoxLab Microphone comme périphérique d’entrée dans Discord, Garry’s Mod, Steam ou OBS Studio. Votre voix traitée est prête en temps réel.',
          code: 'Discord · Garry’s Mod · Steam · OBS',
        },
      },
    },
    faq: {
      eyebrow: 'Questions fréquentes',
      title: 'Transparent sur l’architecture et la sécurité.',
      subtitle:
        'Les choix techniques derrière VOXLAB, expliqués sans jargon inutile ni promesses gonflées.',
      items: {
        q1: {
          q: 'Pourquoi passer par VB-CABLE plutôt qu’un pilote maison non signé ?',
          a: 'Windows 10/11 impose une signature numérique noyau (EV / attestation Microsoft WHQL) pour charger un pilote audio virtuel sans activer le mode Test de Windows. S’appuyer sur VB-CABLE (déjà signé par Microsoft et largement éprouvé) permet à VOXLAB de rester 100 % open-source, léger et sûr. L’assistant intégré détecte VB-CABLE automatiquement et propose son renommage propre en « VoxLab Microphone ».',
        },
        q2: {
          q: 'Est-ce sûr vis-à-vis des anti-cheats ?',
          a: 'Oui. VOXLAB n’injecte aucune DLL dans vos jeux et n’installe aucun pilote noyau personnalisé. Il traite l’audio strictement en espace utilisateur via l’API Windows standard WASAPI et envoie le flux vers VB-CABLE signé Microsoft — exactement comme un microphone matériel ou un routage OBS. L’overlay In-Game prévu en V1.5 est également conçu sans injection DLL.',
        },
        q3: {
          q: 'Est-ce vraiment gratuit et open-source ?',
          a: 'Oui : le code source complet de VOXLAB (interface et moteur DSP Rust) est publié sur GitHub sous licence MIT. Aucun abonnement, aucun compte obligatoire, aucun traitement cloud et aucune collecte de données. Notez simplement que VB-CABLE est un utilitaire tiers distribué gratuitement (donationware) par VB-Audio.',
        },
        q4: {
          q: 'Que faire si Windows SmartScreen affiche un avertissement ?',
          a: 'Les certificats de signature EV commerciaux coûtent plusieurs centaines d’euros par an et ne sont pas encore financés pour un projet open-source indépendant. Lors des premières versions, Windows SmartScreen peut donc afficher un écran préventif. Vous pourrez vérifier les empreintes SHA-256 et les builds GitHub Actions publics, cliquer sur « Informations complémentaires » puis « Exécuter quand même », ou compiler directement depuis le code source.',
        },
        q5: {
          q: 'Quel sera l’impact sur les performances en jeu ?',
          a: 'L’architecture vise une empreinte minimale sans promettre de chiffres artificiels avant les benchmarks v1.0 : WebView2 (Tauri v2) au lieu d’Electron, moteur audio 48 kHz 100 % Rust/C++17 sans allocation temps réel, mise en pause automatique des animations dès que la fenêtre perd le focus, Mode Patate (vu-mètre 10 Hz, zéro animation) et mode System Tray 0 % GPU prévu au Jalon 5.',
        },
      },
    },
    footer: {
      meta: 'Studio vocal open-source pour Windows 10/11 sous licence MIT. Zéro compte, zéro cookie, zéro télémétrie.',
      bug: 'Signaler un bug',
      idea: 'Proposer une idée',
      voice: 'Demander une voix',
      source: 'Code source GitHub',
      animOn: 'Animations : ON',
      animOff: 'Animations : OFF',
      copyright: 'VOXLAB · Licence MIT · Conçu par CyprienCAV',
    },
  },

  en: {
    meta: {
      title: 'VOXLAB — Open-Source Real-Time Voice Studio for Windows',
      description:
        'Ultra-lightweight open-source real-time voice modifier for Windows 10/11. Native Rust + WASAPI engine, Signalsmith Stretch, RNNoise Clean Mic, and modular .voxpack voices.',
    },
    nav: {
      features: 'Features',
      voices: 'Voices',
      install: 'Install',
      faq: 'FAQ',
      themeLabel: 'Theme',
      langLabel: 'Language',
      githubLabel: 'VOXLAB GitHub Repository',
      menuOpen: 'Open menu',
      menuClose: 'Close menu',
    },
    hero: {
      title: 'Your voice, sculpted in real time.',
      subtitle:
        'An ultra-lightweight real-time voice modifier and RP audio studio for Windows 10/11. Built natively in Rust and WASAPI — zero JavaScript DSP, zero accounts, 100% open-source.',
      facts: {
        native: 'Native 48 kHz Rust Engine',
        windows: 'Windows 10 / 11 (WASAPI)',
        license: 'MIT Open-Source · Zero Telemetry',
      },
    },
    releases: {
      loadingBadge: 'Checking releases…',
      loadingDesc: 'Querying the latest published release from GitHub Releases.',
      devBadge: 'In Development — Preview',
      devMeta: 'Milestone 3 active · Windows v1.0 binaries planned for Milestone 5',
      devDesc:
        'No compiled Windows release has been published yet. The native 48 kHz Rust engine, Signalsmith Stretch DSP, Clean Mic chain, and 13-module rack are publicly available to inspect and build on GitHub.',
      ctaFollow: 'Follow development on GitHub',
      ctaReleases: 'View Releases',
      ctaIssues: 'Issues & Roadmap',
      latestBadge: 'Latest release',
      ctaDownloadWin: 'Download for Windows',
      ctaPortable: 'Portable version',
      notesToggle: 'Release notes',
      sizeUnit: 'MB',
      publishedOn: 'Released on',
      emptyNotes: 'View this release on GitHub for the full changelog.',
    },
    studio: {
      eyebrow: 'Studio Interface',
      title: 'Spectral precision, immediate control.',
      subtitle:
        'Adjust pitch, formants, latency mode, and all 5 VOXLAB themes live to explore the Voice Lab ergonomics.',
      windowSub: 'Voice Lab · Custom Pitch & Formants',
      themeLabel: 'Theme',
      chain: {
        micLabel: 'Input',
        micValue: 'WASAPI Mic 48 kHz',
        cleanLabel: 'Clean Mic',
        cleanValue: '80 Hz HPF · RNNoise · Gate',
        dspLabel: 'Signalsmith Stretch',
        dspLive: 'Live Mode (~42.7 ms)',
        dspStudio: 'Studio Mode (~100 ms)',
        outLabel: 'Virtual Output',
        outValue: 'VoxLab Microphone',
      },
      vizTitle: 'Harmonic curve & formant envelope',
      vizRef: 'Original voice',
      vizShifted: 'Sculpted output',
      vizWindowLive: 'Live Window · 2048 / 512',
      vizWindowStudio: 'Studio Window · Max fidelity',
      pitchLabel: 'Pitch',
      formantLabel: 'Formants (Vocal Timbre)',
      unitSt: 'st',
      latencyLabel: 'Signalsmith Stretch Mode',
      modeLiveTitle: 'Live',
      modeLiveMeta: '~42.7 ms internal · Gaming & RP',
      modeStudioTitle: 'Studio',
      modeStudioMeta: '~100 ms internal · Max quality',
      preserveFormants: 'Preserve timbre (linked formants)',
      reset: 'Reset',
      disclaimer:
        'Interactive visual preview — no audio synthesis runs in your browser: the native 48 kHz WASAPI engine and Signalsmith Stretch DSP execute in Rust inside the Windows application.',
    },
    features: {
      eyebrow: 'Architecture',
      title: 'Engineered for lightness, not compromises.',
      subtitle:
        'Every layer of VOXLAB is built to run quietly alongside games, Discord, and OBS without competing for your system resources.',
      items: {
        rust: {
          title: 'Native Rust + WASAPI Engine',
          desc: 'Lock-free 48 kHz audio pipeline using SPSC ring buffers (rtrb) and Tauri v2 WebView2. Zero JavaScript DSP and zero garbage collector pauses in the audio path.',
          meta: 'Tauri v2 · cpal · rtrb · 0 JS DSP',
        },
        pitch: {
          title: 'Custom Pitch & Formants',
          desc: 'Real-time spectral transposition powered by native C++17 Signalsmith Stretch, hot-switching between Live mode (~42.7 ms internal) and Studio mode (~100 ms, maximum fidelity).',
          meta: 'Signalsmith Stretch · Live / Studio',
        },
        cleanmic: {
          title: 'Built-In Clean Mic',
          desc: 'Zero-allocation 10 ms vocal cleanup chain before effects: 80 Hz high-pass filter, RNNoise AI noise suppression, hysteresis Noise Gate, and -1 dBFS safety limiter.',
          meta: 'RNNoise · 80 Hz HPF · Gate · Limiter',
        },
        packs: {
          title: '.voxpack Bundles & VoxCode',
          desc: 'Install or remove voice packs on demand in one click (SHA-256 verified catalog planned for Milestone 4) and share 100% DSP presets over Discord as a compact VOX1: text code.',
          meta: 'Secure ZIP · VoxCode VOX1:',
        },
        gaming: {
          title: 'Gaming & RP Toolset',
          desc: 'Voice Lab 4s loop tester and quick .wav recorder, Potato Mode (10 Hz), global hotkeys & 0% GPU System Tray mode (Milestone 5), plus a DLL-free In-Game overlay planned for V1.5.',
          meta: '4s Loop · Hotkeys · Tray · V1.5 Overlay',
        },
        opensource: {
          title: 'MIT Open-Source & Anti-Cheat Safe',
          desc: 'Zero accounts, zero cloud voice processing, zero telemetry. Routing relies on Microsoft-signed VB-CABLE to remain safe alongside modern anti-cheat systems.',
          meta: 'MIT License · Local-Only · Signed VB-CABLE',
        },
      },
    },
    catalog: {
      eyebrow: 'Voice Catalog',
      title: '15 launch voices crafted for RP & voice chat.',
      subtitle:
        'Powered by a 13-module modular DSP rack: download only the packs you want, or design your own in Voice Lab.',
      badgePreview: 'Launch catalog preview',
      badgeLive: 'Live catalog (voxlab-catalog)',
      builtinBadge: 'Built-in M3',
      tryCurve: 'Preview curve',
      countLabel: '{count} voices',
      filters: {
        all: 'All',
        radio: 'Radio',
        boss: 'Boss / Monsters',
        human: 'Human',
        scifi: 'Sci-Fi',
        ambiance: 'Ambiance',
      },
      tiers: {
        'ultra-light': 'Ultra-light',
        light: 'Light',
        medium: 'Medium',
        heavy: 'Heavy',
      },
    },
    install: {
      eyebrow: 'Getting Started',
      title: 'Up and running in three steps.',
      subtitle:
        'A built-in setup assistant guides you from installation to selecting your virtual microphone across games and voice apps.',
      steps: {
        s1: {
          title: 'Install VOXLAB',
          desc: 'Run the Windows installer (.exe / .msi) or extract the Portable archive. Drop an empty portable.flag file beside voxlab.exe to keep settings inside ./data/config.json.',
          code: 'portable.flag -> ./data/config.json',
        },
        s2: {
          title: 'Set up VB-CABLE',
          desc: 'Use VOXLAB’s built-in VB-CABLE assistant to install the Microsoft-signed virtual audio cable (via winget or vb-audio.com) and optionally rename it to VoxLab Microphone.',
          code: 'CABLE Output -> VoxLab Microphone',
        },
        s3: {
          title: 'Select in your apps',
          desc: 'Pick VoxLab Microphone as your input device in Discord, Garry’s Mod, Steam, or OBS Studio. Your sculpted voice is live immediately.',
          code: 'Discord · Garry’s Mod · Steam · OBS',
        },
      },
    },
    faq: {
      eyebrow: 'Frequently Asked Questions',
      title: 'Clear answers on architecture and trust.',
      subtitle:
        'The engineering choices behind VOXLAB, explained honestly with zero hype.',
      items: {
        q1: {
          q: 'Why use VB-CABLE instead of a custom unsigned virtual driver?',
          a: 'Windows 10/11 requires an EV-signed / Microsoft WHQL kernel driver for virtual audio devices unless Windows Test Mode is enabled (which breaks games). Relying on VB-Audio’s established Microsoft-signed VB-CABLE keeps VOXLAB 100% open-source, lightweight, and reliable, while our built-in assistant handles detection and optional renaming to "VoxLab Microphone".',
        },
        q2: {
          q: 'Is VOXLAB safe with game anti-cheats?',
          a: 'Yes. VOXLAB never injects DLLs into games and never installs custom kernel drivers. It operates purely in user-space via standard Windows WASAPI streams routed into Microsoft-signed VB-CABLE — just like a regular microphone or OBS audio pipeline. Even the planned V1.5 In-Game overlay is designed without DLL injection.',
        },
        q3: {
          q: 'Is it genuinely free and open-source?',
          a: 'Yes — the entire VOXLAB codebase (UI and Rust DSP engine) is licensed under MIT on GitHub. Zero subscriptions, zero accounts, zero cloud voice uploads, and zero telemetry. Your audio never leaves your PC. (VB-CABLE itself is third-party donationware provided free of charge by VB-Audio.)',
        },
        q4: {
          q: 'What if Windows SmartScreen shows a warning?',
          a: 'Commercial EV code-signing certificates are expensive for an independent free open-source project, so Windows SmartScreen may show a warning on early builds. You will be able to verify SHA-256 checksums and public GitHub Actions builds, click "More info" → "Run anyway", or compile VOXLAB yourself directly from source.',
        },
        q5: {
          q: 'What will the in-game performance impact be?',
          a: 'Rather than publishing fabricated benchmark numbers ahead of v1.0, VOXLAB is architected from day one for minimal overhead: Tauri v2 (WebView2) instead of Electron, 48 kHz lock-free Rust/C++17 DSP with zero real-time allocations, automatic background animation pause, Potato Mode (10 Hz meter, zero animations), and a 0% GPU System Tray mode planned for Milestone 5.',
        },
      },
    },
    footer: {
      meta: 'Open-source voice studio for Windows 10/11 under the MIT License. Zero accounts, zero cookies, zero telemetry.',
      bug: 'Report a bug',
      idea: 'Suggest an idea',
      voice: 'Request a voice',
      source: 'GitHub Source',
      animOn: 'Animations: ON',
      animOff: 'Animations: OFF',
      copyright: 'VOXLAB · MIT License · Created by CyprienCAV',
    },
  },
};

let currentLang = 'fr';

function detectInitialLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }

  const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || 'fr'];

  const first = String(browserLangs[0] || 'fr').toLowerCase();
  if (first.startsWith('fr')) return 'fr';
  if (first.startsWith('en')) return 'en';
  return 'fr';
}

function resolveKey(dict, path) {
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), dict);
}

export function getLang() {
  return currentLang;
}

export function t(key, vars = null) {
  const value =
    resolveKey(DICTIONARY[currentLang], key) ??
    resolveKey(DICTIONARY.fr, key) ??
    key;

  if (typeof value !== 'string') return key;
  if (!vars) return value;

  return value.replace(/\{(\w+)\}/g, (_, name) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`,
  );
}

export function applyTranslations(root = document) {
  document.documentElement.lang = currentLang;
  document.title = t('meta.title');

  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta) descMeta.setAttribute('content', t('meta.description'));

  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });

  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (key) el.setAttribute('aria-label', t(key));
  });

  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key));
  });

  document.querySelectorAll('[data-lang-choice]').forEach((btn) => {
    const selected = btn.getAttribute('data-lang-choice') === currentLang;
    btn.setAttribute('aria-pressed', String(selected));
  });
}

export function setLang(lang, { persist = true } = {}) {
  const next = lang === 'en' ? 'en' : 'fr';
  currentLang = next;

  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }

  applyTranslations();
  window.dispatchEvent(new CustomEvent('voxlab:langchange', { detail: { lang: next } }));
}

export function initI18n() {
  const initial = detectInitialLang();

  document.querySelectorAll('[data-lang-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choice = btn.getAttribute('data-lang-choice');
      if (choice && choice !== currentLang) {
        setLang(choice);
      }
    });
  });

  setLang(initial, { persist: false });
}
