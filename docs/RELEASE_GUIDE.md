# Guide de Release & Signature Auto-Updater — VOXLAB

Ce guide explique comment publier une nouvelle version Windows de **VOXLAB** (`VOXLAB-Setup.exe`, `VOXLAB-Portable.zip`, `SHA256SUMS.txt`) et comment activer la signature cryptographique de l'auto-updater Tauri v2 (`latest.json`).

---

## 1. Valider la build Windows en mode Dry-Run (avant de poser un tag)

Avant de publier une release officielle (ex. `v1.0.0`), vous pouvez valider 100 % de la compilation Windows (frontend, tests Rust + Signalsmith C++17 MSVC, installateur NSIS, archive portable et empreintes SHA-256) **sans créer de tag ni publier de GitHub Release** :

1. Ouvrez **GitHub → Actions → Release Windows (Installer + Portable + SHA256SUMS)**.
2. Cliquez sur **Run workflow**.
3. Laissez **`dry_run` coché (`true` par défaut)** et lancez sur `main`.
4. Une fois le job vert, téléchargez l'artefact **`voxlab-windows-v1.0.0-dryrun-...`** directement depuis la page du run Actions pour tester `VOXLAB-Setup.exe` et `VOXLAB-Portable.zip` sur votre PC Windows + Garry's Mod.

---

## 2. Publier une release officielle sans signature auto-updater (immédiat)

Le workflow [`.github/workflows/release-windows.yml`](../.github/workflows/release-windows.yml) fonctionne **sans aucune clé secrète préalable** : `bundle.createUpdaterArtifacts` reste à `false` dans `src-tauri/tauri.conf.json` et le workflow ne l'active dynamiquement (via un fichier JSON temporaire passé à `--config`) que si **les deux** secrets `TAURI_SIGNING_PRIVATE_KEY` et `VOXLAB_UPDATER_PUBKEY` sont renseignés.

```bash
git tag v1.0.0
git push origin v1.0.0
```

Le workflow compile le frontend, exécute tous les tests Rust + Signalsmith C++17, génère :
- `VOXLAB-Setup.exe` (+ copie versionnée `VOXLAB-v1.0.0-Setup.exe`)
- `VOXLAB-Portable.zip` (`voxlab.exe` + `portable.flag` + `LICENSE.txt` + `THIRD_PARTY_LICENSES.txt`)
- `SHA256SUMS.txt` (empreintes SHA-256 UTF-8 sans BOM calculées via `Get-FileHash`)

Puis publie automatiquement la **GitHub Release** en injectant également le bloc d'empreintes SHA-256 directement dans le corps (body) de la Release afin que le site web puisse les afficher depuis `api.github.com` sans risque de blocage CORS.

---

## 3. Activer l'auto-updater signé (2 commandes)

Pour que l'installation automatique en un clic (`tauri-plugin-updater`) soit signée cryptographiquement :

### Étape 1 — Générer la paire de clés Minisign (en local, une seule fois)

```bash
npx tauri signer generate -w ~/.tauri/voxlab.key
```

Cette commande crée deux fichiers :
- `~/.tauri/voxlab.key` : **clé privée** (ne JAMAIS committer dans Git).
- `~/.tauri/voxlab.key.pub` : **clé publique** (chaîne base64 sur une ligne).

### Étape 2 — Ajouter les 3 secrets dans GitHub Actions

Dans **GitHub → Settings → Secrets and variables → Actions → New repository secret**, créez :

| Nom du secret | Valeur |
| :--- | :--- |
| `TAURI_SIGNING_PRIVATE_KEY` | Contenu complet de `~/.tauri/voxlab.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Mot de passe choisi lors de la génération (laisser vide si aucun) |
| `VOXLAB_UPDATER_PUBKEY` | Contenu complet de `~/.tauri/voxlab.key.pub` |

À partir du tag `v*` suivant :
1. La build Windows injecte automatiquement `VOXLAB_UPDATER_PUBKEY` dans la config updater Tauri et dans le binaire Rust.
2. Tauri active `bundle.createUpdaterArtifacts = true` et signe l'installateur NSIS (`VOXLAB-Setup.exe.sig`).
3. Le workflow génère et publie **`latest.json`** pointant vers `https://github.com/CyprienCAV/voxlab/releases/latest/download/latest.json`.
4. Les utilisateurs disposent alors de la vérification signée + mise à jour intégrée (optionnelle dans *Paramètres → Général*).

> **Note de sécurité build** : si un seul des deux secrets (`TAURI_SIGNING_PRIVATE_KEY` ou `VOXLAB_UPDATER_PUBKEY`) est présent, le workflow bascule proprement en build NSIS standard non signé avec un avertissement afin de ne jamais bloquer la publication.

---

## 4. Vérifier l'intégrité d'un téléchargement sous Windows

```powershell
Get-FileHash .\VOXLAB-Setup.exe -Algorithm SHA256
# Comparez le hash avec la ligne correspondante dans SHA256SUMS.txt (ou le bloc SHA-256 de la Release)
```
