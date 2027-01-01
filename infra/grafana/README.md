# Grafana (Terraform)

Manage Grafana datasource/folder/dashboard/alerts via the `grafana/grafana` provider.

## Pattern

Uses `templatefile()` for the dashboard (`dashboards/omega.json.tftpl`) so the Prometheus datasource UID is injected from Terraform (`prom-omega`). This keeps the dashboard portable while avoiding UID drift.

## Apply

```bash
cd infra/grafana
export TF_VAR_grafana_auth="admin:admin"   # or service account token
terraform init
terraform apply
```

## Files

- `main.tf` – provider, Prometheus datasource (`prom-omega`), folder, dashboard (`templatefile` + `overwrite=true`), alert rule group, optional Slack contact point
- `variables.tf` – `grafana_url`, `grafana_auth`, `prometheus_url`, `slack_webhook`
- `dashboards/omega.json.tftpl` – dashboard template (datasource uid via `{{ .ds_uid }}`)
- `alerts/omega.rules.json` – alert rule reference

## Gotchas

- Keep panel IDs unique per dashboard.
- Keep `uid` in dashboard JSON.
- Use `overwrite = true` to prevent drift.
- Escape PromQL `{{ }}` as `{{{{ }}}}` inside `.tftpl` files.
