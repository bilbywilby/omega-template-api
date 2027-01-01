terraform {
  required_providers {
    grafana = {
      source  = "grafana/grafana"
      version = ">= 3.0"
    }
  }
}

provider "grafana" {
  url  = var.grafana_url
  auth = var.grafana_auth # "admin:password" or SA token
}

# --- Datasource ---
resource "grafana_data_source" "prometheus" {
  type       = "prometheus"
  name       = "Prometheus"
  uid        = "prometheus-main"
  url        = var.prometheus_url
  is_default = true

  json_data_encoded = jsonencode({
    httpMethod   = "POST"
    queryTimeout = "30s"
  })
}

# --- Folder ---
resource "grafana_folder" "omega" {
  title = "Omega API"
  uid   = "omega-api"
}

# --- Dashboard (from file) ---
resource "grafana_dashboard" "omega" {
  folder      = grafana_folder.omega.uid
  config_json = file("${path.module}/dashboards/omega.json")
}

# --- Alert rule group ---
resource "grafana_rule_group" "omega" {
  name             = "omega-alerts"
  folder_uid       = grafana_folder.omega.uid
  interval_seconds = 30

  rule {
    name      = "High Error Rate"
    for       = "2m"
    condition = "C"

    data {
      ref_id         = "A"
      datasource_uid = grafana_data_source.prometheus.uid
      relative_time_range {
        from = 300
        to   = 0
      }
      model = jsonencode({
        expr = "rate(omega_errors_total[5m]) / clamp_min(rate(omega_requests_total[5m]),1)"
        refId = "A"
      })
    }

    data {
      ref_id         = "C"
      datasource_uid = "__expr__"
      relative_time_range {
        from = 0
        to   = 0
      }
      model = jsonencode({
        type = "math"
        expression = "$A > 0.05"
        refId = "C"
      })
    }
  }
}

# --- Contact point (optional) ---
resource "grafana_contact_point" "slack" {
  count = var.slack_webhook == "" ? 0 : 1
  name  = "omega-slack"
  slack {
    url     = var.slack_webhook
    channel = "#omega-alerts"
  }
}
