# Architecture — VOXLAB (`com.voxlab.studio`)

## 1. Vision & Principes directeurs

**VOXLAB** est une application desktop open-source pour **Windows 10/11** dédiée à la modification de voix en temps réel et au studio audio RP, conçue comme une alternative ultra-légère, modulaire et respectueuse des ressources à Voicemod.

### Règles architecturales non négociables

1. **Légèreté absolue (0 DSP en JavaScript)**
   - Interface légère rendue par **WebView2** via **Tauri v2**.
   - **Aucun traitement audio/DSP en JavaScript ni via WebAudio API**. Tout le flux audio, l'analyse RMS/Peak et (à partir du Jalon 2) le graphe DSP temps réel s'exécutent nativement en **Rust**.
2. **Séparation OS propre**
   - Cible de production : **Windows 10/11** (WASAPI, MMDevice, `IPropertyStore`, `winget`, élévation UAC).
   - Tout le code dépendant de Windows est isolé sous `#[cfg(target_os = "windows")]`, accompagné d'un module fallback propre sous `#[cfg(not(target_os = "windows"))]`. Cela garantit que `cargo check` compile sans erreur sur Linux comme sur Windows.
3. **Zéro fonctionnalité simulée dans l'app native**
   - En contexte Tauri natif (`__TAURI_INTERNALS__` présent), chaque contrôle déclenche une véritable commande IPC Rust.
   - Lors d'un lancement frontend hors Tauri (`npm run dev` dans un navigateur), l'adaptateur [`src/lib/tauriBridge.ts`](src/lib/tauriBridge.ts) bascule en mode **Aperçu Web** avec bandeau explicite afin de tester l'UI sans erreur.
4. **Mode Patate (Zero-Load) & Auto-Pause**
   - Les animations d'arrière-plan s'interrompent automatiquement sur `document.visibilitychange` (`hidden`) et `window.blur` (0 % GPU en arrière-plan).
   - Le **Mode Patate** désactive instantanément toute animation et abaisse la fréquence du vu-mètre à **10 Hz** (contre **30 Hz** en mode normal).

---

## 2. Stack Technique

### Frontend (`src/`)
- **Framework UI** : React 19 + TypeScript (mode strict)
- **Bundler** : Vite
- **Styling** : Tailwind CSS v4 (`@tailwindcss/vite`) + CSS custom properties pour 5 thèmes commutables à chaud (`Obsidian Gold` par défaut + `VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon`, `Minimal Dark`)
- **Identité visuelle** : [`VoxLabLogo.tsx`](src/components/brand/VoxLabLogo.tsx) 100 % SVG adaptatif aux variables CSS du thème (variantes `"mark"` / `"full"`, reflet lumineux GPU-safe auto-coupé) + favicon SVG adaptatif temps réel
- **Icônes** : `lucide-react` + pipeline vectoriel (`src-tauri/icons/voxlab-mark.svg`, `scripts/generate-icons.py`) générant les icônes app Windows 256×256 et System Tray 16×16 / 32×32
- **État global** : Zustand (`src/stores/useAppStore.ts`)
- **Internationalisation** : `i18next` + `react-i18next` (`fr.json`, `en.json`, bascule instantanée sans rechargement)
- **Visualisation audio** : `<canvas>` 2D piloté uniquement par les événements Rust `audio-level`

### Backend (`src-tauri/`)
- **Runtime Desktop** : Tauri v2 (`identifier: com.voxlab.studio`, System Tray natif, `tauri-plugin-opener`)
- **Audio & OS Windows (Jalon 1)** :
  - `windows` crate (COM, `IMMDeviceEnumerator`, `IMMDevice`, `IPropertyStore`, `PKEY_Device_FriendlyName`, `PKEY_Device_DeviceDesc`, `PKEY_DeviceInterface_FriendlyName`, `ShellExecuteExW` UAC)
  - `cpal` (WASAPI input capture pour le monitoring RMS/Peak dBFS lock-free côté Rust)
  - `directories` + détection `portable.flag` (`./data/config.json` vs `%APPDATA%\VoxLab\config.json`)
- **Pipeline DSP temps réel (Jalons 2–3)** :
  - `rtrb` (ring buffers SPSC lock-free entre threads audio)
  - `nnnoiseless` (suppression de bruit RNNoise en Rust)
  - `signalsmith-stretch` (pitch shifting & formants haute fidélité, modes `Live` 2048/512 ~42,7 ms et `Studio` ~100 ms)
  - `realfft` / `rustfft` (convolution FFT overlap-add partitionnée 512 samples)
  - `hound` (enregistreur `.wav` PCM 16-bit 48 kHz mono sur thread dédié)
  - `zip` + `flate2` + `base64` (packaging `.voxpack` sécurisé & partage `VoxCode` `VOX1:`)

---

## 3. Architecture des modules (Jalon 4)

```text
voxlab/
├── .github/
│   ├── ISSUE_TEMPLATE/             # bug_report.yml, feature_request.yml, voice_request.yml
│   └── workflows/
│       ├── ci-windows.yml          # Build frontend + cargo check + cargo test (MSVC C++17)
│       └── deploy-pages.yml        # Déploiement GitHub Pages (website/)
├── docs/
│   ├── VOXPACK_SPEC.md             # Spécification .voxpack v1, VoxCode (VOX1:) & catalog.json
│   └── assets/voxlab-banner.svg    # Bannière vectorielle README (Obsidian Gold)
├── public/
│   └── favicon.svg                 # Favicon SVG par défaut (adapté dynamiquement au thème actif)
├── scripts/
│   └── generate-icons.py           # Générateur reproductible SVG -> PNG/ICO (app & System Tray)
├── tools/
│   └── generate_launch_catalog/    # CLI Rust + voices.json générant les 15 .voxpack + catalog.json (SHA-256)
├── src/                            # Frontend React 19 + TS + Tailwind v4
│   ├── components/
│   │   ├── brand/                  # VoxLabLogo.tsx (SVG pur adaptatif) & voxlabGeometry.ts
│   │   └── ...                     # AnimatedBackground, DspRackEditor, Sidebar, StatusBar, VuMeter, DualVuMeter, WebPreviewBanner
│   ├── i18n/                       # Configuration i18next, fr.json, en.json
│   ├── lib/
│   │   └── tauriBridge.ts          # Pont IPC strict Tauri v2 + fallback Aperçu Web
│   ├── pages/                      # StudioPage (J3), VoicesPage (J3–J4), CatalogPage (J4), SettingsPage (J1+J4), FeedbackPage (J1)
│   ├── stores/                     # useAppStore.ts (Zustand)
│   └── themes/                     # themes.css & themes.ts (5 thèmes CSS variables, défaut Obsidian Gold)
└── src-tauri/                      # Backend natif Rust / Tauri v2 + FFI C++17
    ├── native/signalsmith/         # Headers MIT vendorés (signalsmith-stretch + signalsmith-linear) + wrapper.h/.cpp
    ├── capabilities/               # Permissions Tauri v2 (default.json)
    ├── icons/                      # voxlab-mark.svg, voxlab-app-icon.svg, voxlab-tray.svg + PNG/ICO app & Tray
    ├── build.rs                    # Compilation C++17 (-O3 / /O2) via cc + tauri-build
    └── src/
        ├── main.rs                 # Point d'entrée + mode utilitaire élevé UAC (--elevated-rename-vbcable)
        ├── lib.rs                  # Initialisation Tauri, System Tray, CatalogState, seeding presets & commandes IPC J1–J4
        ├── config/mod.rs           # Détection portable.flag, config.json, catalogUrl, profils micro, favoris/récents, mode latence
        ├── packs/
        │   ├── mod.rs              # Presets locaux + 4 voix intégrées + packs catalogue, export/import .voxpack sécurisé, VoxCode
        │   └── catalog.rs          # Client reqwest HTTPS GitHub, cache hors-ligne, vérif SHA-256, stockage disque & cache
        └── audio/
            ├── devices.rs          # Énumération WASAPI (GUID + adaptateur + détection VB-CABLE)
            ├── vbcable.rs          # Statut VB-CABLE, install winget/web, renommage IPropertyStore + UAC
            ├── monitor.rs          # Moniteur d'entrée micro (réutilise le moteur si actif)
            ├── tools.rs            # LoopTester 4 s pré-alloué & WavRecorder lock-free (hound + rtrb)
            ├── engine.rs           # Moteur audio temps réel 48 kHz lock-free (rtrb, TransitionRack, dual routing, télémétrie)
            └── dsp/
                ├── mod.rs          # Constantes 48 kHz / 480 samples (10 ms), LatencyMode & mesures dBFS
                ├── clean_mic.rs    # Gain lissé -> HPF 80 Hz -> RNNoise (nnnoiseless) -> Noise Gate -> Limiteur -1 dBFS
                ├── pitch_formant.rs# Wrapper Rust sûr Signalsmith Stretch (modes Live/Studio + lissage + latence réelle)
                ├── harmonizer.rs   # Harmonizer 1–2 voix parallèles (Signalsmith) pré-alloué
                ├── convolver.rs    # Convolution FFT overlap-add 48 kHz + 5 IR procédurales + .wav
                ├── vocal_trigger.rs# Suiveur d'enveloppe + SFX début/fin + grésillement (radio_squelch / den_den_static / .wav)
                ├── effects.rs      # EQ/Bandpass, Saturation, Bitcrusher, Ring Mod, Vocoder 14 bandes, Reverb, Echo, Modulation, Pitch Quantizer
                ├── rack.rs         # Rack DSP modulaire 13 nœuds (max 12), Macros & TransitionRack (Crossfade / GlitchBurst 80 ms)
                └── resampler.rs    # Rééchantillonneur Hermite cubique lock-free (44.1/96 kHz <-> 48 kHz)
```

### Flux audio temps réel lock-free (Jalon 3)

```text
[Micro physique WASAPI (cpal)]
      │ mono + StreamResampler (si != 48 kHz), 0 alloc / 0 Mutex
      ▼
[rtrb::RingBuffer SPSC 48 kHz]
      │ blocs fixes de 480 samples (10 ms)
      ▼
[Thread DSP dédié `voxlab-dsp-engine`]
  ├─ 1. Clean Mic : Input Gain -> HPF 80 Hz -> RNNoise -> Noise Gate -> Limiteur -1 dBFS
  ├─ 2. LoopTester 4 s (enregistrement post-CleanMic / lecture en boucle avec mute VB-CABLE optionnel)
  └─ 3. TransitionRack (jusqu'à 12 nœuds DSP compilés hors-thread, swap 80 ms Crossfade / GlitchBurst,
        retrait off-thread sur thread télémétrie) ou Bypass HRP sans clic
      ├──► [rtrb::RingBuffer] ──► [Sortie Virtuelle VB-CABLE (Master Volume)]
      ├──► [rtrb::RingBuffer] ──► [Sortie Casque « M'écouter » (Toggle à chaud + Volume)]
      ├──► [rtrb::RingBuffer] ──► [Thread Enregistreur .wav PCM 16-bit 48 kHz]
      └──► [Atomics -> Thread Télémétrie 30 Hz / 10 Hz] ──► Event `engine-telemetry` & `audio-level`
```

### Stratégie de détection et renommage VB-CABLE

- **Détection fiable après renommage** : la détection ne repose pas sur le nom affiché (`CABLE Output`), mais sur la propriété d'interface matériel `PKEY_DeviceInterface_FriendlyName` contenant `"VB-Audio Virtual Cable"`.
- **Renommage propre** :
  - `CABLE Output` (Capture / Enregistrement) → **`VoxLab Microphone`**
  - `CABLE Input` (Render / Lecture) → **`VoxLab Engine Input`**
  - Tentative directe via `IMMDevice::OpenPropertyStore(STGM_READWRITE)` et `PKEY_Device_DeviceDesc` ; en cas d'accès refusé (utilisateur standard), relance ciblée avec élévation UAC (`ShellExecuteExW` avec verbe `runas`) et gestion explicite d'un refus UAC (`ERROR_CANCELLED`).

---

## 4. Feuille de route complète

### Jalon 1 (Terminé) — Socle Studio & Audio Windows
- Socle Tauri v2 (`com.voxlab.studio`, v0.1.0), fenêtre sombre native, build CI `windows-latest`.
- Configuration JSON persistante + détection automatique du mode portable (`portable.flag`).
- System Tray natif (*Afficher VOXLAB* / *Quitter*) et réduction optionnelle dans le Tray à la fermeture.
- Énumération réelle des périphériques WASAPI (GUID Endpoint + adaptateur) et détection fiable de VB-CABLE même après renommage.
- Assistant VB-CABLE : statut temps réel, installation guidée (`winget` / site officiel), renommage `VoxLab Microphone` / `VoxLab Engine Input` et restauration des noms d'origine.
- Vu-mètre RMS & Peak en dBFS temps réel côté Rust (`cpal` WASAPI -> `audio-level`, 30 Hz normal / 10 Hz Mode Patate).
- 5 thèmes CSS variables (`Obsidian Gold` par défaut, `VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon`, `Minimal Dark`), option **Thème animé** avec auto-pause sur perte de focus/visibilité, **Mode Patate (Zero-Load)**.
- Multilingue complet **FR / EN** et page **Feedback GitHub** avec diagnostic système anonymisé.

### Jalon 2 (Terminé) — Pipeline Audio Lock-Free 48 kHz
- Intégration C++17 vendorée de **Signalsmith Stretch** (`presetCheaper`, `splitComputation = false`, `setFormantBase(180/48000)`, lissage des paramètres, `latency_samples()`).
- Chaîne **Clean Mic** sans allocation (480 samples / 10 ms) : Input Gain par profil micro (`micProfiles`), HPF Biquad 80 Hz, RNNoise (`nnnoiseless`), Noise Gate avec hystérésis et voyant d'ouverture, Compresseur / Limiteur `-1.0 dBFS`.
- Moteur audio temps réel lock-free (`rtrb` + `crossbeam-channel` + atomiques) avec rééchantillonnage automatique (44.1 / 96 kHz ↔ 48 kHz), garde-fou contre le drift horloge, Bypass HRP sans clic et routage double (VB-CABLE + retour casque à chaud).
- Studio **Custom Pitch & Formants**, bandeau **Santé Audio** (latence réelle en ms, CPU Audio %, xruns) et double vu-mètre Canvas IN / OUT.

### Jalon 3 (Terminé) — Rack DSP Modulaire, Voice Lab, `.voxpack` & `VoxCode`
- Spécification complète [`docs/VOXPACK_SPEC.md`](docs/VOXPACK_SPEC.md) (`.voxpack` ZIP sécurisé, `VoxCode` `VOX1:`, `catalog.json`).
- Modes de latence Signalsmith commutables à chaud : **`Live`** (2048/512, ~42,7 ms interne, ~63–75 ms pipeline total) et **`Studio`** (~100 ms interne, qualité maximale).
- Rack DSP modulaire pré-alloué (13 types de nœuds, jusqu'à 12 en série, zéro allocation temps réel) : `pitch_formant`, `harmonizer`, `eq_bandpass`, `saturation`, `bitcrusher`, `ring_mod`, `vocoder`, `convolver` (FFT + 5 IR procédurales + `.wav`), `reverb`, `echo`, `modulation`, `pitch_quantizer`, `vocal_trigger`.
- Transitions 80 ms sans clic (`crossfade` / `glitch_burst`) avec désallocation hors thread audio + système de **Macros** (1 à 3 macro-curseurs multi-cibles) et bascule **Simple / Expert**.
- **Voice Lab** : boucle d'enregistrement locale 4 s (`LoopTester`) avec garde mute VB-CABLE + enregistreur rapide `.wav` lock-free (`hound`).
- Gestionnaire de presets locaux + 4 voix intégrées (`original`, `escargophone`, `demon-boss`, `cyborg-pacifista`), page **Mes Voix** (recherche, filtres, Favoris, Récents), export/import `.voxpack` (anti-Zip-Slip, max 10 Mo, max 12 nœuds) et partage `VoxCode` avec prévisualisation.

### Jalon 4 (Actuel) — Catalogue GitHub à la demande, Vérification SHA-256 & Stockage
- Client asynchrone `reqwest` (`src-tauri/src/packs/catalog.rs`) avec source configurable dans `config.json` (`catalogUrl`), validation stricte HTTPS + liste blanche de domaines GitHub, et cache mémoire + disque (`cache/catalog.json`) pour le mode hors-ligne.
- Téléchargement en streaming avec suivi en temps réel (`catalog-download-progress`), vérification cryptographique **SHA-256** obligatoire avant extraction, audit anti-Zip-Slip / limites `VOXPACK_SPEC.md` et nettoyage garanti des fichiers temporaires en cas d'échec.
- Installation dans `packs/` (`%APPDATA%\VoxLab\packs\` ou `./data/packs/` en mode portable), intégration transparente dans **Mes Voix** (badge `Catalogue`, favoris et récents), pré-écoute `<audio>` native (0 DSP JS) et suppression propre avec retour sur `original`.
- **Gestionnaire de stockage** dans `SettingsPage.tsx` : calcul réel (`packs/`, `presets/`, `recordings/`, `cache/`), vidage ciblé du cache (`clear_cache`) et suppression rapide d'un pack en 1 clic.
- Générateur CLI reproductible `tools/generate_launch_catalog/` validant et construisant les 15 voix de lancement (FR/EN, 1–3 macros, `ultra-light`, 100 % DSP/IR procéduraux).

### Jalon 5 — Hotkeys, Performance Tray & Distribution
- Raccourcis globaux (Toggle voix, Push-to-Voice, HRP Bypass, Bip censure 1 kHz) avec bip privé dans le casque.
- Mode Tray **0 % GPU** (suspension complète de la WebView lorsque réduite).
- Auto-updater sécurisé et builds de distribution Windows (installateur + archive Portable).

### V1.5 — Outils RP & In-Game
- Overlay In-Game sans injection DLL (Mini-HUD + Roue radiale de sélection rapide).
- Scènes / Cast RP pour regrouper personnages et presets.
- **Auto-Profile** par processus actif (`gmod.exe`, `obs64.exe`, etc.).
- Soundboard & Ambiances avec trigger vocal et auto-ducking.
- Alerte anti-oubli HRP.
- Synthèse vocale (TTS) routée à travers le moteur d'effets.

### V2.0 — Extensions avancées
- Module **Voix IA optionnel** (`ONNX Runtime + DirectML`, accélération GPU locale).
- **API WebSocket locale** pour intégrations externes (Stream Deck, scripts RP, bots).
