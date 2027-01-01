# --- Contact points ---
resource "grafana_contact_point" "slack" {
  count = var.slack_webhook == "" ? 0 : 1
  name  = "omega-slack"

  slack {
    url     = var.slack_webhook
    channel = var.slack_channel
  }
}

resource "grafana_contact_point" "pagerduty" {
  count = var.pagerduty_integration_key == "" ? 0 : 1
  name  = "omega-pagerduty"

  pagerduty {
    integration_key = var.pagerduty_integration_key
  }
}

resource "grafana_contact_point" "email" {
  count = var.ops_email == "" ? 0 : 1
  name  = "omega-email"

  email {
    addresses = [var.ops_email]
  }
}

# --- Mute timings ---
resource "grafana_mute_timing" "weekend" {
  name = "weekend"

  intervals {
    weekdays = ["saturday", "sunday"]
    times {
      start = "00:00"
      end   = "24:00"
    }
  }
}

resource "grafana_mute_timing" "deploy" {
  name = "deploy-window"

  intervals {
    weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday"]
    times {
      start = "02:00"
      end   = "04:00"
    }
  }
}

# --- Message template ---
resource "grafana_message_template" "slack_format" {
  name     = "slack-omega"
  template = <<-EOT
  {{ define "slack-omega" }}
  *{{ .Status | toUpper }}* — {{ .CommonLabels.alertname }}
  {{ range .Alerts }}
    • {{ .Annotations.summary }}
      env={{ .Labels.env }} severity={{ .Labels.severity }} since={{ .StartsAt }}
  {{ end }}
  {{ end }}
  EOT
}
