# Alerting Reference

## Ownership

- Terraform owns alert rules, contact points, mute timings, routing trees, datasources.
- Git Sync owns dashboard/folder JSON only.

## Labels vs annotations

- **Labels** drive routing/muting/inhibition (`severity`, `component`, `env`, `instance`).
- **Annotations** are human text (`summary`, `description`, `runbook_url`).

## Routing constraints

- Rule → one routing tree (1:1). Unassigned rules use the default tree.
- No cross-tree chaining/fall-through.
- `continue: true` is intra-tree (evaluate next sibling in same tree).
- Matcher lists are AND; use regex (`=~`) for OR.
- Child mute timings replace parent timings (re-list parent if needed).

## Lifecycle

`pending (for) -> firing -> resolved`
Notification delay is roughly `for + group_wait`.

## Inhibition

- Inhibition is Alertmanager rule logic, not annotation.
- Source must be firing.
- `equal` labels must exist on both source and target alerts.

## Quick checks

```bash
# targets
curl -s localhost:9090/api/v1/targets | jq '.data.activeTargets[].health'

# rules/trees (Grafana API)
curl -H "Authorization: Bearer $TOKEN" localhost:3000/api/v1/provisioning/routing-trees
```
