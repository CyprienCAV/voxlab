# Générateur du catalogue de lancement VOXLAB (15 voix)

Cet utilitaire reproductible compile les 15 archives `.voxpack` de lancement ainsi que l'index `catalog.json` (incluant les vrais checksums **SHA-256**, `sizeBytes` et `voxcode`) destinés au dépôt communautaire [`CyprienCAV/voxlab-catalog`](https://github.com/CyprienCAV/voxlab-catalog).

Chaque voix repose exclusivement sur les 13 modules DSP et les IR / triggers procéduraux natifs de VOXLAB (aucun asset tiers non libre).

## Exécution

Depuis la racine du dépôt `voxlab` :

```bash
cargo run --manifest-path src-tauri/Cargo.toml --bin generate_launch_catalog -- --output /tmp/voxlab-catalog-dist
```

Options disponibles :
- `--sources <chemin>` : fichier JSON source (par défaut `tools/generate_launch_catalog/voices.json`).
- `--output <dossier>` : dossier de sortie où écrire `catalog.json` et `packs/*.voxpack`.
- `--base-url <url>` : préfixe HTTPS GitHub pour les `downloadUrl` (par défaut `https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/packs`).

> **Note** : les binaires `.voxpack` générés ne doivent pas être committés dans le dépôt principal `voxlab` ; publiez le contenu du dossier de sortie dans `voxlab-catalog`.
