# Grafana Dashboards (Git Sync scope)

This directory is the Git Sync `path` (`grafana/dashboards`).

## Rules

- Only dashboards/folders under this path are synced.
- Every dashboard JSON must have a UID (`uid` for classic JSON, `metadata.name` for CRD).
- Filename is cosmetic; Grafana uses JSON content.
- `_folder.json` defines a stable folder UID/display name. Renaming a directory without updating `_folder.json` breaks folder identity.
- Subdirectories become Grafana subfolders.

## Ownership

- Dashboards here: **Git Sync** owns them (do not manage the same dashboard UID in Terraform).
- Datasources/alerts/contact points/folders (infra): **Terraform** owns them (`infra/grafana/`).

## Formats

- **Classic** (UI export): top-level `uid`, `title`, `panels`.
- **CRD** (preferred for new/migrated dashboards): `apiVersion: dashboard.grafana.app/v1`, `metadata.name` as UID, `spec`.
