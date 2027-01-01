# Optional: Grafana 13.2+ named routing trees.
# Enable only when the provider/resources are available in your environment.
# Note: no cross-tree chaining. A rule targets one tree; continue is intra-tree only.
resource "grafana_apps_notifications_routingtree_v1beta1" "default" {
  count = var.enable_routing_trees ? 1 : 0

  metadata {
    uid = "default"
  }

  spec {
    defaults {
      receiver        = "omega-slack"
      group_by        = ["alertname"]
      group_wait      = "30s"
      group_interval  = "5m"
      repeat_interval = "4h"
      mute_timings    = ["weekend"]
    }

    routes {
      receiver = "omega-pagerduty"
      matchers = [{ label = "severity", type = "=", value = "critical" }]
    }
  }
}

resource "grafana_apps_notifications_routingtree_v1beta1" "s3" {
  count = var.enable_routing_trees ? 1 : 0

  metadata {
    uid = "s3"
  }

  spec {
    defaults {
      receiver        = "omega-slack"
      group_by        = ["alertname"]
      group_wait      = "10s"
      group_interval  = "2m"
      repeat_interval = "1h"
      mute_timings    = ["weekend", "deploy-window"]
    }

    routes {
      receiver = "omega-pagerduty"
      matchers = [{ label = "severity", type = "=", value = "critical" }]
    }

    routes {
      receiver = "omega-email"
      matchers = [{ label = "component", type = "=", value = "s3" }]
    }
  }
}
