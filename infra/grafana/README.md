# Grafana (Terraform)

Manage Grafana datasource/folder/dashboard/alerts via the `grafana/grafana` provider.

## Apply

```bash
cd infra/grafana
export TF_VAR_grafana_auth="admin:admin"   # or service account token
terraform init
terraform apply
```

## Files

- `main.tf` – provider, Prometheus datasource, folder, dashboard, alert rule group, optional Slack contact point
- `variables.tf` – `grafana_url`, `grafana_auth`, `prometheus_url`, `slack_webhook`
- `dashboards/omega.json` – dashboard (fixed uid `omega-api-main`, datasource uid `prometheus-main`)
- `alerts/omega.rules.json` – alert rule reference (source of truth in Prometheus rules; Grafana rule group also defined in `main.tf`)

## Import existing

```bash
terraform import grafana_data_source.prometheus prometheus-main
terraform import grafana_folder.omega omega-api
terraform import grafana_dashboard.omega omega-api-main
```
