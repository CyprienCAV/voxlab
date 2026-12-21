<p align="center">
  <img src="docs/assets/voxlab-banner.svg" alt="VOXLAB — Voice Studio" width="100%" />
</p>

# VOXLAB

**Studio audio RP & modificateur de voix temps réel open-source pour Windows 10/11.**

VOXLAB est conçu comme une alternative **ultra-légère**, **modulaire** et **100 % native** à Voicemod : interface minimaliste propulsée par **Tauri v2 + WebView2** et moteur audio écrit intégralement en **Rust** (zéro DSP en JavaScript/WebAudio).

---

## État actuel : Jalon 3 + Identité Visuelle Adaptative

Le dépôt implémente les **Jalons 1 à 3** (`v0.1.0`, `com.voxlab.studio`) :

- **Identité visuelle vectorielle & 5 thèmes adaptatifs** :
  - Monogramme **VOXLAB** en SVG pur (`VoxLabLogo`) automatiquement adapté aux variables CSS du thème actif, avec reflet lumineux GPU-safe coupé automatiquement en Mode Patate ou lorsque la fenêtre perd le focus.
  - **Obsidian Gold** (thème par défaut : noir obsidienne `#0B0D12` & or champagne `#D8B88C` / `#F4E4CB`) + `VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon` et `Minimal Dark`.
  - Favicon SVG adaptatif au thème actif et icônes Windows / System Tray dédiées (`npm run icons:generate`).
- **Socle Windows WASAPI & VB-CABLE** :
  - Mode Portable automatique (`portable.flag` → `./data/config.json`, sinon `%APPDATA%\VoxLab\config.json`), System Tray natif, énumération WASAPI par Endpoint GUID, détection et renommage UAC propre en **`VoxLab Microphone`** / **`VoxLab Engine Input`**.
- **Moteur Audio Temps Réel 48 kHz Lock-Free** :
  - Chaîne **Clean Mic** (Gain par profil micro, HPF 80 Hz, RNNoise `nnnoiseless`, Noise Gate, Limiteur `-1 dBFS`), **Signalsmith Stretch** C++17 vendoré en mode **`Live`** (~42,7 ms interne) ou **`Studio`** (~100 ms), routage double **VB-CABLE + Retour casque (« M'écouter »)** et Bypass HRP sans clic.
- **Rack DSP Modulaire (13 modules) & Voice Lab** :
  - Jusqu'à 12 nœuds en série pré-alloués (`pitch_formant`, `harmonizer`, `eq_bandpass`, `saturation`, `bitcrusher`, `ring_mod`, `vocoder`, `convolver` FFT + 5 IR procédurales, `reverb`, `echo`, `modulation`, `pitch_quantizer`, `vocal_trigger`), transitions 80 ms (`crossfade` / `glitch_burst`), Macros Simple/Expert.
  - **Boucle de test 4 s** avec garde mute VB-CABLE, enregistreur rapide `.wav` lock-free (`hound`), 4 voix intégrées, export/import `.voxpack` sécurisé et partage `VoxCode` (`VOX1:...`).
- **Multilingue FR / EN**, **Mode Patate (Zero-Load)** et page **Feedback GitHub** avec diagnostic système anonymisé.

Consultez [`ARCHITECTURE.md`](ARCHITECTURE.md) et [`docs/VOXPACK_SPEC.md`](docs/VOXPACK_SPEC.md) pour la conception détaillée et la feuille de route complète (Jalons 1 à 5, V1.5 et V2.0).

---

## Démarrage rapide (Développement)

### Prérequis
- **Node.js 22+** et **npm**
- **Rust (stable)** et **Cargo**
- Sur Windows : **Microsoft Visual Studio C++ Build Tools** et **WebView2** (inclus dans Windows 10/11)

### Commandes

```bash
# Installer les dépendances frontend
npm install

# Aperçu Web UI uniquement (sans moteur Windows / Tauri)
npm run dev

# Lancer l'application desktop Tauri v2 en mode développement
npm run tauri dev

# Vérification TypeScript + build frontend
npx tsc --noEmit
npm run build

# Vérification & tests du backend Rust
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml

# Régénérer les icônes Windows (.png / .ico) & System Tray depuis les SVG sources
npm run icons:generate
```

### Mode Portable
Créez un fichier vide nommé `portable.flag` dans le même dossier que `voxlab.exe` : la configuration, les presets et les enregistrements seront stockés dans `./data/`.

---

## Quick Overview (English)

**VOXLAB** is an open-source, ultra-lightweight real-time voice modifier and RP audio studio for **Windows 10/11**, built with **Tauri v2 (Rust)** and **React 19 + TypeScript + Tailwind CSS v4** — with zero JavaScript/WebAudio DSP.

- **Adaptive Vector Identity & 5 Themes**: pure-SVG `VoxLabLogo` dynamically bound to CSS theme variables, defaulting to **Obsidian Gold** (`#0B0D12` & champagne gold `#D8B88C` / `#F4E4CB`) alongside `VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon`, and `Minimal Dark`, with Potato Mode (Zero-Load) and auto-pausing visuals.
- **Lock-Free 48 kHz Rust Audio Engine**: Clean Mic (per-mic gain, 80 Hz HPF, RNNoise, Noise Gate, `-1 dBFS` limiter), vendored C++17 Signalsmith Stretch (`Live` ~42.7 ms / `Studio` ~100 ms), dual routing (VB-CABLE + headphone monitor), and click-free OOC Bypass.
- **Modular 13-Module DSP Rack & Voice Lab**: pre-allocated chainable effects, 80 ms crossfade/glitch transitions, Simple/Expert macros, 4 s loop tester, lock-free `.wav` recorder, `.voxpack` secure bundles, and `VoxCode` (`VOX1:...`) sharing.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the full technical design and roadmap.

---

## Licence

Distribué sous licence **MIT**. Voir [`LICENSE`](LICENSE).
