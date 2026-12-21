# Architecture — VOXLAB (`com.voxlab.studio`, v1.0.0)

## 1. Vision & Principes directeurs

**VOXLAB** est une application desktop open-source pour **Windows 10/11** dédiée à la modification de voix en temps réel, au Soundboard RP et au studio audio vocal, conçue comme une alternative ultra-légère, modulaire et respectueuse des ressources à Voicemod.

### Règles architecturales non négociables

1. **Légèreté absolue (0 DSP ni mixage en JavaScript)**
   - Interface légère rendue par **WebView2** via **Tauri v2**.
   - **Aucun traitement audio/DSP ni mixage Soundboard en JavaScript ou WebAudio API**. Tout le flux audio, le mixage 4 slots Soundboard, le ducking micro, les signaux privés casque et le graphe DSP temps réel s'exécutent nativement en **Rust** sans aucune allocation ni verrou bloquant dans les callbacks temps réel.
2. **Séparation OS propre**
   - Cible de production : **Windows 10/11** (WASAPI, MMDevice, `IPropertyStore`, `winget`, élévation UAC, raccourcis globaux).
   - Tout le code dépendant de Windows est isolé sous `#[cfg(target_os = "windows")]`, accompagné d'un module fallback propre sous `#[cfg(not(target_os = "windows"))]`. `cargo check` et `cargo test` compilent et passent sur Linux comme sur la cible Windows (`x86_64-pc-windows-gnu` et `windows-latest` MSVC).
3. **Zéro fonctionnalité simulée dans l'app native & fonctionnalités avancées 100 % optionnelles**
   - En contexte Tauri natif (`__TAURI_INTERNALS__` présent), chaque contrôle déclenche une véritable commande IPC Rust.
   - Hors Tauri (`npm run dev`), l'adaptateur [`src/lib/tauriBridge.ts`](src/lib/tauriBridge.ts) passe en mode **Aperçu Web** avec bandeau explicite.
   - Soundboard, raccourcis globaux, Hold-to-Voice, Scènes RP, bip Panique, Mini-fenêtre compacte, Mode Tray faible empreinte et vérification de mises à jour sont tous activables/désactivables indépendamment.
4. **Mode Patate (Zero-Load), Auto-Pause & Mode Tray faible empreinte**
   - Les animations Canvas s'interrompent automatiquement sur `document.visibilitychange` (`hidden`), `window.blur` et lorsque la fenêtre principale est masquée dans le System Tray (`tray-mode-changed`).
   - Le **Mode Patate** coupe toutes les animations et passe la télémétrie de **30 Hz** à **10 Hz** ; le **Mode Tray faible empreinte** abaisse la télémétrie à **2 Hz** quand la fenêtre principale est réduite dans le Tray, tout en conservant le moteur audio, le Soundboard et les raccourcis actifs.

---

## 2. Stack Technique

### Frontend (`src/`)
- **Framework UI** : React 19 + TypeScript (mode strict)
- **Bundler** : Vite
- **Styling** : Tailwind CSS v4 (`@tailwindcss/vite`) + CSS custom properties pour 5 thèmes commutables à chaud (`Obsidian Gold` par défaut + `VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon`, `Minimal Dark`)
- **Identité visuelle** : [`VoxLabLogo.tsx`](src/components/brand/VoxLabLogo.tsx) 100 % SVG adaptatif + favicon SVG dynamique
- **État global** : Zustand (`src/stores/useAppStore.ts`) synchronisé multi-fenêtres (fenêtre principale + Mini-fenêtre Compacte `?compact=1`) via `voxlab-state-sync` et `tray-mode-changed`
- **Internationalisation** : `i18next` + `react-i18next` (`fr.json`, `en.json`)

### Backend (`src-tauri/`)
- **Runtime Desktop** : Tauri v2 (`identifier: com.voxlab.studio`, v1.0.0, System Tray natif, `tauri-plugin-opener`, `tauri-plugin-global-shortcut`, `tauri-plugin-updater`)
- **Audio & OS Windows** :
  - `windows` crate (COM, `IMMDeviceEnumerator`, `IMMDevice`, `IPropertyStore`, `ShellExecuteExW` UAC)
  - `cpal` (WASAPI capture + double sortie virtuelle/casque)
  - `directories` + détection `portable.flag` (`./data/` vs `%APPDATA%\VoxLab\`)
- **Pipeline DSP & Soundboard temps réel** :
  - `rtrb` (ring buffers SPSC lock-free) + `crossbeam-channel` + atomiques
  - `nnnoiseless` (RNNoise 48 kHz / 480 samples)
  - `signalsmith-stretch` C++17 vendoré (modes `Live` 2048/512 ~42,7 ms et `Studio` ~100 ms)
  - `realfft` / `rustfft` (convolution FFT overlap-add partitionnée)
  - `symphonia` (décodage off-thread `.wav`, `.mp3`, `.ogg` vers PCM 48 kHz mono normalisé pour le Soundboard)
  - `hound` (enregistreur `.wav` PCM 16-bit 48 kHz mono sur thread dédié)
  - `zip` + `flate2` + `base64` + `sha2` + `reqwest` (`.voxpack`, `VoxCode`, catalogue GitHub vérifié SHA-256, sauvegarde complète `.zip`)

---

## 3. Architecture des modules (v1.0 Finale)

```text
voxlab/
├── .github/
│   ├── ISSUE_TEMPLATE/             # bug_report.yml, feature_request.yml, voice_request.yml
│   └── workflows/
│       ├── ci-windows.yml          # Build frontend + cargo check + cargo test (MSVC C++17)
│       ├── release-windows.yml     # Build NSIS Setup.exe + Portable.zip + latest.json + SHA256SUMS.txt
│       └── deploy-pages.yml        # Déploiement GitHub Pages (website/)
├── docs/
│   ├── VOXPACK_SPEC.md             # Spécification .voxpack v1, VoxCode (VOX1:) & catalog.json
│   ├── RELEASE_GUIDE.md            # Guide de publication v1.0 et signature Tauri Updater
│   └── assets/voxlab-banner.svg    # Bannière vectorielle README
├── scripts/
│   └── generate-icons.py           # Générateur reproductible SVG -> PNG/ICO (app & System Tray)
├── tools/
│   └── generate_launch_catalog/    # CLI Rust + voices.json (15 voix calibrées GMod RP + SHA-256)
├── src/                            # Frontend React 19 + TS + Tailwind v4
│   ├── components/
│   │   ├── brand/                  # VoxLabLogo.tsx & voxlabGeometry.ts
│   │   ├── AudioQuickCheck.tsx     # Alerte bloquante Anti-Larsen + contrôle rapide 3 points
│   │   ├── HotkeyRecorder.tsx      # Capture interactive Ctrl/Alt/Shift + touche
│   │   ├── HotkeysSettingsSection.tsx # Configuration raccourcis + détection doublons & PTT GMod
│   │   ├── QuickScenesBar.tsx      # Barre & éditeur de Scènes RP rapides
│   │   └── ...                     # AnimatedBackground, DspRackEditor, Sidebar, StatusBar, VuMeter, DualVuMeter
│   ├── i18n/                       # fr.json, en.json (FR/EN complet v1.0)
│   ├── lib/tauriBridge.ts          # Pont IPC strict Tauri v2 + fallback Aperçu Web
│   ├── pages/                      # StudioPage, VoicesPage, SoundboardPage, CatalogPage, SettingsPage, FeedbackPage, CompactWindow
│   ├── stores/useAppStore.ts       # Store Zustand + sync multi-fenêtres
│   └── themes/                     # 5 thèmes CSS variables (Obsidian Gold défaut)
└── src-tauri/                      # Backend natif Rust / Tauri v2 + FFI C++17
    ├── native/signalsmith/         # Headers MIT vendorés + wrapper.h/.cpp
    ├── capabilities/default.json   # Permissions Tauri v2 (main + compact, global-shortcut, updater)
    ├── icons/                      # SVG sources + PNG/ICO app & System Tray
    └── src/
        ├── main.rs                 # Entrée + utilitaire UAC (--elevated-rename-vbcable)
        ├── lib.rs                  # Tauri setup, System Tray, fenêtre compacte, commandes IPC v1.0
        ├── hotkeys.rs              # Raccourcis globaux (Pressed/Released, conflits, PTT GMod K/X/V, fallback Linux)
        ├── backup.rs               # Export/import sauvegarde complète .zip (anti-Zip-Slip strict)
        ├── updater.rs              # Vérification/installation optionnelle (tauri-plugin-updater + fallback HTTPS)
        ├── config/mod.rs           # Config portable/standard, profils micro, Scènes RP, raccourcis, modes Tray/Voix
        ├── packs/
        │   ├── mod.rs              # Presets locaux + 4 voix calibrées GMod + .voxpack & VoxCode
        │   └── catalog.rs          # Catalogue GitHub HTTPS, cache hors-ligne, SHA-256, stockage
        └── audio/
            ├── devices.rs          # WASAPI (GUID + adaptateur VB-CABLE) + garde-fou anti-larsen (is_loopback_risk)
            ├── vbcable.rs          # Statut VB-CABLE, winget/web, renommage IPropertyStore + UAC
            ├── monitor.rs          # Moniteur d'entrée micro
            ├── tools.rs            # LoopTester 4 s pré-alloué & WavRecorder lock-free
            ├── soundboard.rs       # Soundboard 4 slots lock-free, 7 sons RP procéduraux, décodeur symphonia, cues privés
            ├── engine.rs           # Moteur audio 48 kHz lock-free (bus virtuel/casque séparés, Hold-to-Voice, Panique/HRP)
            └── dsp/                # Clean Mic, Signalsmith Pitch/Formant, Harmonizer, Convolver FFT, VocalTrigger, 13 effets, Rack, Resampler
```

### Flux audio temps réel lock-free (v1.0)

```text
[Micro physique WASAPI (cpal)] (protégé par garde-fou Anti-Larsen avant démarrage)
      │ mono + StreamResampler (si != 48 kHz), 0 alloc / 0 Mutex
      ▼
[rtrb::RingBuffer SPSC 48 kHz]
      │ blocs fixes de 480 samples (10 ms)
      ▼
[Thread DSP dédié `voxlab-dsp-engine`]
  ├─ 1. Mic Mute (silencieux propre) -> Clean Mic (Gain -> HPF 80 Hz -> RNNoise -> Gate -> Limiteur -1 dBFS)
  ├─ 2. LoopTester 4 s (enregistrement post-CleanMic / lecture boucle avec mute VB-CABLE optionnel)
  ├─ 3. TransitionRack (jusqu'à 12 nœuds DSP, swap 80 ms Crossfade / GlitchBurst)
  │     ou Bypass HRP / Hold-to-Voice relâché (Clean Mic pur sans clic)
  └─ 4. SoundboardMixer (4 slots pré-alloués, ducking micro lissé, retraite Arc off-thread)
        + PrivateCueSynth (bip Panique casque uniquement / clics Hold-to-Voice)
          ├──► Bus Virtuel  ──► [rtrb] ──► [VB-CABLE / VoxLab Engine Input]  (jamais de pré-écoute ni de bip Panique)
          ├──► Bus Casque   ──► [rtrb] ──► [Sortie Casque « M'écouter »]     (voix si actif + pré-écoute + bip Panique)
          ├──► WAV Recorder ──► [rtrb] ──► [Thread .wav PCM 16-bit 48 kHz]
          └──► Atomics ──────► [Thread Télémétrie 30 Hz / 10 Hz Patate / 2 Hz Tray] ──► `engine-telemetry`
```

---

## 4. Feuille de route

### Jalons 1 à 5 (Terminés — `v1.0.0`)
- **Jalon 1** : Socle Tauri v2, mode portable `portable.flag`, System Tray, WASAPI GUID + assistant VB-CABLE UAC, vu-mètre Rust, thèmes + Mode Patate, FR/EN, page Feedback GitHub.
- **Jalon 2** : Signalsmith Stretch C++17 vendoré, Clean Mic 480 samples (RNNoise, Gate, Limiteur), pipeline 48 kHz lock-free, routage double, Vue Santé Audio.
- **Jalon 3** : Mode latence `Live` (~42,7 ms) vs `Studio`, Rack DSP modulaire 13 modules (max 12), transitions 80 ms, Macros Simple/Expert, boucle 4 s, enregistreur `.wav`, `.voxpack` & `VoxCode`.
- **Identité & Site Web** : Logo vectoriel adaptatif `VoxLabLogo`, 5ᵉ thème par défaut `Obsidian Gold`, icônes Windows/Tray générées, site vitrine GitHub Pages (`website/`).
- **Jalon 4** : Catalogue distant GitHub vérifié par SHA-256, cache hors-ligne, gestionnaire de stockage local et générateur CLI des 15 voix de lancement.
- **Jalon 5 (v1.0 Finale)** :
  - **Soundboard natif Rust** (4 slots lock-free, `.wav`/`.mp3`/`.ogg` via `symphonia`, ducking micro, pré-écoute casque isolée, 7 sons RP/pirate procéduraux originaux).
  - **Mode Hold-to-Voice**, **Panique / HRP** (avec bip privé casque), **Scènes RP rapides** et **garde-fou Anti-Larsen** + contrôle rapide 3 points.
  - **Raccourcis clavier globaux reconfigurables** (`tauri-plugin-global-shortcut`, capture interactive, alertes doublons et PTT GMod `K`/`X`/`V`).
  - **Mini-fenêtre compacte Always-on-Top**, **Mode Tray faible empreinte**, **sauvegarde complète `.zip`** (anti-Zip-Slip) et **mises à jour optionnelles** (`tauri-plugin-updater`).
  - **Calibration GMod RP** des presets + workflow Release Windows (`.github/workflows/release-windows.yml` produisant `VOXLAB-Setup.exe`, `VOXLAB-Portable.zip` et `SHA256SUMS.txt`).

### V1.5 (Prochaines évolutions)
- Overlay In-Game sans injection DLL (Mini-HUD + Roue radiale de sélection rapide).
- Auto-Profile automatique par processus actif (`gmod.exe`, `obs64.exe`).
- Synthèse vocale (TTS) routée à travers le Rack DSP.

### V2.0 (Extensions avancées)
- Module **Voix IA optionnel** (`ONNX Runtime + DirectML`, accélération GPU locale).
- **API WebSocket locale** pour intégrations externes (Stream Deck, scripts RP, bots).
