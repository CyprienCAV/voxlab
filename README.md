# VOXLAB

**Studio audio RP & modificateur de voix temps réel open-source pour Windows 10/11.**

VOXLAB est conçu comme une alternative **ultra-légère**, **modulaire** et **100 % native** à Voicemod : interface minimaliste propulsée par **Tauri v2 + WebView2** et moteur audio écrit intégralement en **Rust** (zéro DSP en JavaScript/WebAudio).

---

## État actuel : Jalon 1 (Socle & Audio Windows)

Le dépôt implémente le **Jalon 1** (`v0.1.0`, `com.voxlab.studio`) :

- **Socle Tauri v2 + React 19 + TypeScript + Tailwind CSS v4** avec séparation OS stricte (`#[cfg(target_os = "windows")]` + fallback non-Windows).
- **Mode Portable automatique** : la présence d'un fichier `portable.flag` à côté de l'exécutable bascule le stockage dans `./data/config.json` (sinon `%APPDATA%\VoxLab\config.json`).
- **System Tray natif** : menu contextuel *Afficher VOXLAB* / *Quitter* et réduction optionnelle dans la barre des tâches à la fermeture.
- **Périphériques WASAPI & Assistant VB-CABLE** :
  - Énumération réelle des périphériques WASAPI (Endpoint GUID + adaptateur) via la crate `windows`.
  - Détection fiable de **VB-CABLE** (`VB-Audio Virtual Cable`), même après renommage.
  - Installation guidée (`winget` ou lien officiel), renommage en **`VoxLab Microphone`** (`CABLE Output`) et **`VoxLab Engine Input`** (`CABLE Input`) via `IPropertyStore` + élévation UAC propre, et restauration des noms par défaut.
- **Vu-mètre RMS / Peak temps réel** calculé côté Rust (`cpal` WASAPI, lock-free) et transmis par événement Tauri `audio-level` (30 Hz normal, 10 Hz en Mode Patate).
- **4 thèmes commutables en direct** (`VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon`, `Minimal Dark`), option **Thème animé** avec auto-pause sur perte de visibilité/focus, et **Mode Patate (Zero-Load)**.
- **Multilingue FR / EN** instantané et page **Feedback GitHub** avec diagnostic système sans données personnelles.

Consultez [`ARCHITECTURE.md`](ARCHITECTURE.md) pour la stack détaillée et la feuille de route complète (Jalons 1 à 5, V1.5 et V2.0).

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

# Vérification du backend Rust
cargo check --manifest-path src-tauri/Cargo.toml
```

### Mode Portable
Créez un fichier vide nommé `portable.flag` dans le même dossier que `voxlab.exe` : la configuration sera alors stockée dans `./data/config.json`.

---

## Quick Overview (English)

**VOXLAB** is an open-source, ultra-lightweight real-time voice modifier and RP audio studio for **Windows 10/11**, built with **Tauri v2 (Rust)** and **React 19 + TypeScript + Tailwind CSS v4** — with zero JavaScript/WebAudio DSP.

**Milestone 1 (`v0.1.0`)** establishes the native desktop foundation:
- Persistent JSON config with automatic `portable.flag` detection
- Native System Tray with optional minimize-to-tray on close
- Real Windows WASAPI device enumeration (`IMMDeviceEnumerator` + Endpoint GUID)
- Guided **VB-CABLE** detection, installation (`winget` / official download), and UAC-elevated renaming (`VoxLab Microphone` / `VoxLab Engine Input`)
- Lock-free Rust `cpal` WASAPI input RMS/Peak monitor (30 Hz standard / 10 Hz Potato Mode)
- 4 live themes, auto-pausing animated background, Potato Mode (Zero-Load), FR/EN localization, and privacy-safe GitHub Feedback diagnostic tool.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the full technical design and roadmap.

---

## Licence

Distribué sous licence **MIT**. Voir [`LICENSE`](LICENSE).
