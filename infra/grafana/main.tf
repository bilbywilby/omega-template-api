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
  uid        = "prom-omega"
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

# --- Dashboard (from template) ---
resource "grafana_dashboard" "omega" {
  folder    = grafana_folder.omega.uid
  overwrite = true
  config_json = templatefile("${path.module}/dashboards/omega.json.tftpl", {
    ds_uid        = grafana_data_source.prometheus.uid
    dashboard_uid = "omega-${var.env}"
    env           = var.env
    refresh       = var.refresh
  })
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
    labels    = { severity = "warning", component = "api" }

    data {
      ref_id         = "A"
      datasource_uid = grafana_data_source.prometheus.uid
      relative_time_range { from = 300 to = 0 }
      model = jsonencode({
        expr  = "rate(omega_errors_total[5m]) / clamp_min(rate(omega_requests_total[5m]),1)"
        refId = "A"
      })
    }
    data {
      ref_id         = "C"
      datasource_uid = "__expr__"
      relative_time_range { from = 0 to = 0 }
      model = jsonencode({ type = "math", expression = "$A > 0.05", refId = "C" })
    }
  }

  rule {
    name      = "S3 Error Spike"
    for       = "3m"
    condition = "C"
    labels    = { severity = "critical", component = "s3" }

    data {
      ref_id         = "A"
      datasource_uid = grafana_data_source.prometheus.uid
      relative_time_range { from = 300 to = 0 }
      model = jsonencode({
        expr  = "rate(omega_s3_errors_total[5m]) / clamp_min(rate(omega_s3_uploads_total[5m]),1)"
        refId = "A"
      })
    }
    data {
      ref_id         = "C"
      datasource_uid = "__expr__"
      relative_time_range { from = 0 to = 0 }
      model = jsonencode({ type = "math", expression = "$A > 0.1", refId = "C" })
    }
  }

  rule {
    name      = "High Upload Latency"
    for       = "5m"
    condition = "C"
    labels    = { severity = "warning", component = "s3" }

    data {
      ref_id         = "A"
      datasource_uid = grafana_data_source.prometheus.uid
      relative_time_range { from = 300 to = 0 }
      model = jsonencode({
        expr  = "omega_upload_duration_p95_seconds"
        refId = "A"
      })
    }
    data {
      ref_id         = "C"
      datasource_uid = "__expr__"
      relative_time_range { from = 0 to = 0 }
      model = jsonencode({ type = "math", expression = "$A > 5", refId = "C" })
    }
  }
}

# Contact points/mute timings/routing trees are defined in alerting.tf
