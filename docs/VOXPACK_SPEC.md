# Spécification VOXLAB — `.voxpack`, `VoxCode` & `catalog.json` (v1)

Ce document définit les formats ouverts, légers et sécurisés utilisés par **VOXLAB** (`com.voxlab.studio`) pour stocker, partager et distribuer des presets vocaux modulaires.

---

## 1. Format d'archive `.voxpack` (ZIP sécurisé)

Un fichier `.voxpack` est une archive **ZIP** standard (compression Deflate ou Store) contenant un manifeste JSON à la racine et, de manière optionnelle, des ressources audio légères (réponses impulsionnelles `.wav` pour le `convolver` ou effets courts `.wav` / `.ogg` pour `vocal_trigger`).

### Structure attendue

```text
mon-preset.voxpack (ZIP)
├── manifest.json             # Obligatoire — schéma v1
└── assets/                   # Optionnel — uniquement fichiers plats dans assets/
    ├── my_ir.wav             # Réponse impulsionnelle mono/stéréo (<= 2 s)
    └── squelch_end.wav       # Effet court vocal_trigger
```

### Règles de sécurité strictes (validées avant toute extraction)

VOXLAB rejette immédiatement toute archive ne respectant pas l'ensemble des contraintes suivantes :

| Contrainte | Limite stricte | Objectif |
| :--- | :--- | :--- |
| Taille de l'archive compressée | **10 Mo max** (`10 485 760` octets) | Légèreté et anti-DoS |
| Taille totale décompressée | **24 Mo max** (`25 165 824` octets) | Protection anti zip-bomb |
| Nombre de nœuds DSP | **12 nœuds max** (`MAX_DSP_NODES = 12`) | Garantie temps réel 48 kHz |
| Nombre de macros | **3 macros max** (`MAX_MACROS = 3`) | Ergonomie Simple Mode |
| Chemins de fichiers | Rejet strict de `..`, `/`, `\`, `:`, octets nuls | Zéro path traversal (Zip Slip) |
| Emplacements autorisés | `manifest.json` ou `assets/<nom_fichier>` uniquement | Surface d'attaque minimale |
| Extensions d'assets | `.wav`, `.ogg`, `.png`, `.jpg`, `.webp` | Aucun exécutable / script |

---

## 2. Schéma `manifest.json` (Version 1)

```json
{
  "schemaVersion": 1,
  "preset": {
    "id": "escargophone",
    "name": "Escargophone",
    "description": "Transmission radio analogique type Den-Den Mushi.",
    "author": "VOXLAB",
    "category": "radio",
    "tags": ["radio", "rp", "one-piece", "retro"],
    "performanceTier": "light",
    "transitionMode": "crossfade",
    "nodes": [
      {
        "id": "eq1",
        "enabled": true,
        "type": "eq_bandpass",
        "lowCutHz": 420.0,
        "highCutHz": 3100.0,
        "midFreqHz": 1450.0,
        "midGainDb": 5.5,
        "resonance": 1.4
      },
      {
        "id": "sat1",
        "enabled": true,
        "type": "saturation",
        "drive": 0.38,
        "tone": 0.55,
        "outputGainDb": -1.5
      },
      {
        "id": "conv1",
        "enabled": true,
        "type": "convolver",
        "irPreset": "tiny_speaker",
        "irFile": null,
        "wet": 0.55
      },
      {
        "id": "trig1",
        "enabled": true,
        "type": "vocal_trigger",
        "mode": "den_den_static",
        "thresholdDb": -38.0,
        "releaseMs": 180.0,
        "sfxGainDb": -14.0
      }
    ],
    "macros": [
      {
        "id": "m1",
        "label": "Grésillement",
        "value": 0.5,
        "targets": [
          { "nodeId": "trig1", "param": "sfxGainDb", "min": -28.0, "max": -6.0 },
          { "nodeId": "sat1", "param": "drive", "min": 0.15, "max": 0.72 }
        ]
      }
    ]
  }
}
```

### Types de nœuds DSP supportés (`type`, `#[serde(tag = "type")]`)

1. `pitch_formant` : `pitchSemitones` (`-24..24`), `formantSemitones` (`-12..12`), `preserveFormants` (`bool`), `mix` (`0..1`)
2. `harmonizer` : `voice1Semitones` (`-24..24`), `voice1Mix` (`0..1`), `voice2Semitones` (`-24..24`), `voice2Mix` (`0..1`), `dryMix` (`0..1`)
3. `eq_bandpass` : `lowCutHz` (`20..4000`), `highCutHz` (`800..20000`), `midFreqHz` (`200..6000`), `midGainDb` (`-18..18`), `resonance` (`0.4..6.0`)
4. `saturation` : `drive` (`0..1`), `tone` (`0..1`), `outputGainDb` (`-18..12`)
5. `bitcrusher` : `downsample` (`1..32`), `bits` (`2..16`), `mix` (`0..1`)
6. `ring_mod` : `freqHz` (`15..500`), `waveform` (`"sine" | "triangle"`), `mix` (`0..1`)
7. `vocoder` : `carrierHz` (`50..400`), `mix` (`0..1`)
8. `convolver` : `irPreset` (`"tiny_speaker" | "megaphone" | "helmet" | "cave" | "large_hall" | "custom"`), `irFile` (`string | null`), `wet` (`0..1`)
9. `reverb` : `roomSize` (`0..1`), `damping` (`0..1`), `wet` (`0..1`)
10. `echo` : `delayMs` (`10..1000`), `feedback` (`0..0.9`), `toneHz` (`600..16000`), `mix` (`0..1`)
11. `modulation` : `mode` (`"chorus" | "flanger" | "tremolo"`), `rateHz` (`0.1..20`), `depth` (`0..1`), `mix` (`0..1`)
12. `pitch_quantizer` : `scale` (`"chromatic" | "major" | "minor" | "monotone"`), `rootNote` (`0..11`), `strength` (`0..1`)
13. `vocal_trigger` : `mode` (`"radio_squelch" | "den_den_static" | "custom"`), `thresholdDb` (`-60..-10`), `releaseMs` (`40..1000`), `sfxGainDb` (`-36..6`), `startSfxFile` (`string | null`), `endSfxFile` (`string | null`)

### Modes de transition (`transitionMode`)
- `"crossfade"` : fondu enchaîné doux (80 ms) entre l'ancien et le nouveau rack DSP (zéro clic).
- `"glitch_burst"` : micro-salve glitch numérique (80 ms) durant le fondu (idéal pour Cyborg / Sci-Fi).

---

## 3. Format de partage rapide `VoxCode` (`VOX1:<base64url>`)

Un **VoxCode** permet de partager une voix 100 % DSP (y compris IR et triggers procéduraux) en un simple copier-coller sur Discord, sans héberger de fichier.

### Pipeline d'encodage
1. Sérialisation du preset en **JSON minifié** (`schemaVersion: 1`, sans assets binaires externes).
2. Compression **Deflate brute** (`RFC 1951`, niveau maximal).
3. Encodage **Base64URL sans padding** (`RFC 4648 §5`, alphabet `-` et `_`, sans `=`).
4. Préfixe de version : `VOX1:`.

```text
VOX1:eJyrVkrOSS1OLcpLzE1VslIKy0_JScpMUdJRKk7OSU0uTkxO...
```

### Limites de décodage sécurisé
- Préfixe obligatoire `VOX1:`.
- Longueur maximale du code encodé : **32 Ko**.
- Taille maximale après décompression Deflate : **128 Ko** (prévention zip-bomb).
- Validation complète du schéma (`<= 12` nœuds DSP, `<= 3` macros, bornage de tous les flottants).

---

## 4. Futur format `catalog.json` (Jalon 4 — `voxlab-catalog`)

Le catalogue communautaire à la demande reposera sur un index JSON statique hébergé sur GitHub :

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-21T00:00:00Z",
  "packs": [
    {
      "id": "tactical-radio-v1",
      "name": "Radio Tactique MilSim",
      "author": "Community",
      "version": "1.0.0",
      "category": "radio",
      "tags": ["milsim", "radio", "squad"],
      "performanceTier": "light",
      "sizeBytes": 148200,
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "downloadUrl": "https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/packs/tactical-radio-v1.voxpack",
      "previewUrl": "https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/previews/tactical-radio-v1.ogg",
      "voxcode": "VOX1:..."
    }
  ]
}
```
