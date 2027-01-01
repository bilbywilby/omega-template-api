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

- `main.tf` – provider, Prometheus datasource (`prom-omega`), folder, dashboard (`templatefile` + `overwrite=true`), labeled alert rule group
- `alerting.tf` – contact points (Slack/PagerDuty/email), mute timings, message template
- `routing_trees.tf` – optional named routing trees (Grafana 13.2+, `enable_routing_trees=true`)
- `git_sync.tf` – optional Git Sync repository connection (`enable_git_sync=true`)
- `variables.tf` – URLs/auth/env/refresh + alerting/Git Sync vars
- `dashboards/omega.json.tftpl` – Terraform-managed dashboard template (Terraform `${...}` interpolation)
- `alerts/omega.rules.json` – alert rule reference

## Ownership boundary (important)

| Resource | Owner |
|---|---|
| Datasources / contact points / mute timings / notification policies | Terraform |
| Alert rules (`grafana_rule_group`) | Terraform (Git Sync does **not** support alerts) |
| Git Sync connection | Terraform |
| Dashboard JSON / folder JSON under `grafana/dashboards/` | Git Sync (or Terraform per dashboard, never both) |

- A dashboard is owned by exactly one tool. Use different UIDs.
- Git Sync only manages dashboards and folders. Alerts/datasources/contact points are not supported by Git Sync.
- If Terraform manages a dashboard, keep `overwrite = true`. If Git Sync manages it, do not create a Terraform `grafana_dashboard` for the same UID.
- "Both changed" conflict: Git Sync rejects the UI save; pull/merge/push (or revert) to resolve.

## Git Sync rules

- Git Sync path: `grafana/dashboards` (configurable).
- Every dashboard JSON needs a UID (`uid` classic, `metadata.name` CRD). Filename is cosmetic.
- Keep `_folder.json` stable (`metadata.name` is immutable folder UID).
- `workflows = ["branch"]` for prod review; `["write"]` for direct staging commits.

## Gotchas

- Terraform `templatefile()` uses `${var}` (not Go `{{ .var }}`); escape a literal `${` as `$${`.
- Keep panel IDs unique per dashboard.
- `overwrite = true` keeps Terraform authoritative but will clobber manual UI edits.
- Deleting a Git Sync-managed folder can permanently delete alert rules inside it; keep alerts in non-synced/TF-managed folders.

## Alerting constraints

- Git Sync does not manage alerts/contact points/datasources (Terraform only).
- A rule is assigned to exactly one routing tree (`notification_settings`); unassigned rules use the default tree. No cross-tree chaining/fall-through.
- `continue` is intra-tree only (sibling routes in the same tree).
- `grafana_notification_policy` is a singleton default tree; prefer named routing trees where supported.
- `disable_provenance=true` allows UI edits but risks Terraform drift.
