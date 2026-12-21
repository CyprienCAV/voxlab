<p align="center">
  <img src="docs/assets/voxlab-banner.svg" alt="VOXLAB — Voice Studio" width="100%" />
</p>

# VOXLAB `v1.0.0`

**Studio audio RP, modificateur de voix temps réel et Soundboard natif open-source pour Windows 10/11.**

VOXLAB est conçu comme une alternative **ultra-légère**, **modulaire** et **100 % native** à Voicemod : interface minimaliste propulsée par **Tauri v2 + WebView2** et moteur audio écrit intégralement en **Rust** (zéro DSP ni mixage en JavaScript/WebAudio).

---

## Fonctionnalités clés (v1.0 Finale — Jalons 1 à 5)

Chaque outil avancé (Soundboard, Raccourcis globaux, Hold-to-Voice, Scènes RP, Mini-fenêtre, Mode Tray faible empreinte, Mises à jour) est **optionnel** et activable/désactivable sans alourdir l'usage simple.

- **Moteur Audio Temps Réel 48 kHz Lock-Free** :
  - **Clean Mic** (Gain sauvegardé par profil micro, HPF 80 Hz, suppression de bruit IA **RNNoise** sur CPU, Noise Gate, Limiteur anti-saturation `-1 dBFS`).
  - **Signalsmith Stretch** C++17 vendoré en mode **`Live`** (~42,7 ms interne) ou **`Studio`** (~100 ms), routage double **VB-CABLE + Retour casque (« M'écouter »)** et **Garde-fou Anti-Larsen** (détection boucle VB-CABLE + contrôle rapide 3 points).
  - Mode **Toggle** ou **Hold-to-Voice** optionnel (effets actifs uniquement tant que maintenu + clic radio optionnel) et bouton **Panique / HRP** (coupe instantanément les sons + Bypass HRP + bip privé casque uniquement).
- **Rack DSP Modulaire (13 modules) & Voice Lab** :
  - Jusqu'à 12 nœuds en série pré-alloués (`pitch_formant`, `harmonizer`, `eq_bandpass`, `saturation`, `bitcrusher`, `ring_mod`, `vocoder`, `convolver` FFT + 5 IR procédurales, `reverb`, `echo`, `modulation`, `pitch_quantizer`, `vocal_trigger`), transitions 80 ms (`crossfade` / `glitch_burst`), Macros Simple/Expert, boucle de test 4 s, enregistreur `.wav` lock-free, `.voxpack` & `VoxCode` (`VOX1:...`).
  - Presets intégrés et catalogue calibrés pour rester secs, nets et intelligibles après compression vocale en jeu (Garry's Mod / Steam / Discord).
- **Soundboard Natif Rust** :
  - Mixage 48 kHz lock-free jusqu'à **4 sons simultanés**, import local `.wav` / `.mp3` / `.ogg` (`symphonia`, décodé et normalisé hors thread audio), modes `once` / `loop` / `hold`, **ducking micro** optionnel, **pré-écoute casque isolée** (Shift+Clic ou icône casque — jamais envoyée dans VB-CABLE) et **7 sons RP/pirate originaux** générés procéduralement (sonnerie escargot, déclic combiné, cloche de navire, corne de brume, tonnerre/houle, squelch radio, bip censure `1 kHz`).
- **Raccourcis Clavier Globaux, Scènes RP & Mini-fenêtre Compacte** :
  - Capture interactive de touches (`Ctrl`/`Alt`/`Shift`), détection immédiate de doublons et alerte non bloquante sur les touches Push-to-Talk de Garry's Mod (`K`, `X`, `V`).
  - **Scènes RP rapides** (associe voix + page Soundboard + retour casque + HRP), **Mini-fenêtre Compacte Always-on-Top**, **Mode Tray faible empreinte** (télémétrie 2 Hz & animations coupées en Tray), **Sauvegarde complète `.zip`** et **Mises à jour optionnelles** (GitHub Releases `latest.json`).
- **Catalogue à la demande & Identité Adaptative** :
  - Téléchargement SHA-256 vérifié depuis `voxlab-catalog`, gestionnaire de stockage local, **5 thèmes adaptatifs** (`Obsidian Gold` par défaut + `VOXLAB Cyber`, `Obsidian Amber`, `Midnight Neon`, `Minimal Dark`), **Mode Patate**, **FR / EN** et page **Feedback GitHub**.

---

## Guide rapide : Garry's Mod / Steam & Discord (3 étapes)

1. **Installer & renommer VB-CABLE** :
   - Ouvrez **Paramètres → Assistant VB-CABLE**, cliquez sur **Installer via winget** (ou téléchargez sur `vb-audio.com`) puis cliquez sur **Renommer en VoxLab Microphone**.
   - Sélectionnez votre **vrai microphone physique** en entrée et votre **casque** en sortie monitoring (le garde-fou anti-larsen vérifie automatiquement l'absence de boucle).
2. **Sélectionner le micro dans Steam / Garry's Mod** :
   - Dans **Steam → Paramètres → Voix** (utilisé directement par Garry's Mod), choisissez **`VoxLab Microphone (VB-Audio Virtual Cable)`** comme périphérique d'entrée vocal.
   - Dans **Discord → Voix et vidéo**, sélectionnez également **`VoxLab Microphone`**.
3. **Tester et jouer** :
   - Dans **Voice Lab**, activez le moteur, vérifiez le **contrôle rapide en 3 points** (*Micro → Niveau OK → VB-CABLE prêt*) et utilisez la **boucle 4 s** pour régler votre voix sans spammer le vocal.
   - Assignez éventuellement un raccourci **Panique / HRP** dans **Paramètres → Raccourcis clavier** (en évitant les touches PTT GMod `K`, `X`, `V` seules).

---

## Mode Portable (Clé USB / Dossier autonome)

Téléchargez **`VOXLAB-Portable.zip`** depuis les [GitHub Releases](https://github.com/CyprienCAV/voxlab/releases) (qui inclut déjà un fichier vide `portable.flag` à côté de `voxlab.exe`), ou créez simplement un fichier vide nommé `portable.flag` dans le même dossier que `voxlab.exe` :
- `config.json`, `presets/`, `packs/`, `soundboard/`, `recordings/` et `exports/` sont alors stockés dans **`./data/`** sans toucher à `%APPDATA%\VoxLab\`.

---

## Développement & Build local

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

# Vérification & tests du backend Rust (31 tests unitaires)
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml

# Régénérer les icônes Windows (.png / .ico) & System Tray depuis les SVG sources
npm run icons:generate
```

Consultez [`ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/VOXPACK_SPEC.md`](docs/VOXPACK_SPEC.md) et [`docs/RELEASE_GUIDE.md`](docs/RELEASE_GUIDE.md) pour la conception détaillée, les spécifications `.voxpack` et la signature des releases Windows (`VOXLAB-Setup.exe`, `VOXLAB-Portable.zip`, `SHA256SUMS.txt`).

---

## Quick Overview (English)

**VOXLAB v1.0** is an open-source, ultra-lightweight real-time voice modifier, modular DSP studio, and native Soundboard for **Windows 10/11**, built with **Tauri v2 (Rust)** and **React 19 + TypeScript + Tailwind CSS v4** — with zero JavaScript/WebAudio DSP.

- **Lock-Free 48 kHz Rust Audio Engine**: Clean Mic (per-mic gain, 80 Hz HPF, RNNoise, Noise Gate, `-1 dBFS` limiter), vendored C++17 Signalsmith Stretch (`Live` ~42.7 ms / `Studio` ~100 ms), dual routing (VB-CABLE + headphone monitor), Anti-Larsen loopback guard, optional **Hold-to-Voice**, and **Panic / OOC** button with private headphone beep.
- **Modular 13-Module DSP Rack & Native Soundboard**: up to 12 chainable real-time effects, 4-slot lock-free Soundboard (`.wav`/`.mp3`/`.ogg` off-thread decoding, mic ducking, headphone-only preview, 7 built-in procedural RP sounds), Quick RP Scenes, reconfigurable global hotkeys (with GMod `K`/`X`/`V` warning), Always-on-Top Compact Window, Low-Footprint Tray Mode, full `.zip` backup/restore, and optional GitHub Releases updates.
- **Portable & Installer Builds**: official Windows releases publish `VOXLAB-Setup.exe`, `VOXLAB-Portable.zip` (with `portable.flag`), and `SHA256SUMS.txt`.

---

## Licence

Distribué sous licence **MIT**. Voir [`LICENSE`](LICENSE) et [`THIRD_PARTY_LICENSES.txt`](THIRD_PARTY_LICENSES.txt).
