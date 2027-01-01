# Grafana (Terraform)

Manage Grafana datasource/folder/dashboard/alerts via the `grafana/grafana` provider.

## Pattern

Uses Terraform `templatefile()` for the dashboard (`dashboards/omega.json.tftpl`) so datasource UID, dashboard UID, env, and refresh are injected from Terraform. Datasource UID is pinned to `prom-omega`.

## Apply

```bash
cd infra/grafana
export TF_VAR_grafana_auth="admin:admin"   # or service account token
terraform init
terraform apply -var="env=prod"
```

## Files

- `main.tf` – provider, Prometheus datasource (`prom-omega`), folder, dashboard (`templatefile` + `overwrite=true`), alert rule group, optional Slack contact point
- `variables.tf` – `grafana_url`, `grafana_auth`, `prometheus_url`, `slack_webhook`, `env`, `refresh`
- `dashboards/omega.json.tftpl` – dashboard template (Terraform `${...}` interpolation)
- `alerts/omega.rules.json` – alert rule reference

## Gotchas

- Terraform `templatefile()` uses `${var}` (not Go `{{ .var }}`); escape a literal `${` as `$${`.
- Keep panel IDs unique per dashboard.
- `overwrite = true` keeps Terraform authoritative but will clobber manual UI edits.
- Avoid PromQL/template collisions by not embedding `${...}` in queries unless escaped.

## Git Sync (optional)

`git_sync.tf` can provision a Grafana Git Sync repository connection (Terraform-managed) so Grafana pulls dashboards from `grafana/dashboards/` in the repo.

- Enable with `-var="enable_git_sync=true"` (requires provider/support in Grafana).
- Ownership rule: a dashboard is owned by exactly one tool (Terraform **or** Git Sync). Use different UIDs.
- Infra (datasources/alerts/folders/contact points) stays in Terraform; dashboard JSON can be Git Sync-managed.
- Git Sync requires a UID in every dashboard JSON (`uid` for classic, `metadata.name` for CRD). Keep `_folder.json` stable (immutable folder UID).
