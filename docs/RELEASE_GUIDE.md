# Guide de Release & Signature Auto-Updater — VOXLAB

Ce guide explique comment publier une nouvelle version Windows de **VOXLAB** (`VOXLAB-Setup.exe`, `VOXLAB-Portable.zip`, `SHA256SUMS.txt`) et comment activer la signature cryptographique de l'auto-updater Tauri v2 (`latest.json`).

---

## 1. Publier une release sans signature auto-updater (immédiat)

Le workflow [`.github/workflows/release-windows.yml`](../.github/workflows/release-windows.yml) fonctionne **sans aucune clé secrète préalable** :

```bash
git tag v1.0.0
git push origin v1.0.0
```

Le workflow compile le frontend, exécute tous les tests Rust + Signalsmith C++17, génère :
- `VOXLAB-Setup.exe` (+ copie versionnée `VOXLAB-v1.0.0-Setup.exe`)
- `VOXLAB-Portable.zip` (`voxlab.exe` + `portable.flag` + `LICENSE.txt` + `THIRD_PARTY_LICENSES.txt`)
- `SHA256SUMS.txt` (empreintes SHA-256 calculées via `Get-FileHash`)

Puis publie automatiquement la **GitHub Release**.

---

## 2. Activer l'auto-updater signé (2 commandes)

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
1. La build Windows injecte automatiquement `VOXLAB_UPDATER_PUBKEY` à la compilation dans le binaire Rust.
2. Tauri signe l'installateur NSIS (`VOXLAB-Setup.exe.sig`).
3. Le workflow génère et publie **`latest.json`** pointant vers `https://github.com/CyprienCAV/voxlab/releases/latest/download/latest.json`.
4. Les utilisateurs disposent alors de la vérification signée + mise à jour intégrée (optionnelle dans *Paramètres → Général*).

---

## 3. Vérifier l'intégrité d'un téléchargement sous Windows

```powershell
Get-FileHash .\VOXLAB-Setup.exe -Algorithm SHA256
# Comparez le hash avec la ligne correspondante dans SHA256SUMS.txt
```
