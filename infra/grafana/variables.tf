variable "grafana_url" {
  type    = string
  default = "http://grafana:3000"
}

variable "grafana_auth" {
  type      = string
  sensitive = true
}

variable "prometheus_url" {
  type    = string
  default = "http://prometheus:9090"
}

variable "slack_webhook" {
  type      = string
  sensitive = true
  default   = ""
}

variable "env" {
  type    = string
  default = "prod"
}

variable "refresh" {
  type    = string
  default = "30s"
}

variable "enable_git_sync" {
  type    = bool
  default = false
}

variable "git_sync_repo_url" {
  type    = string
  default = "https://github.com/bilbywilby/ez_API"
}

variable "git_sync_branch" {
  type    = string
  default = "main"
}

variable "git_sync_path" {
  type    = string
  default = "grafana/dashboards"
}

variable "slack_channel" {
  type    = string
  default = "#omega-alerts"
}

variable "pagerduty_integration_key" {
  type      = string
  sensitive = true
  default   = ""
}

variable "ops_email" {
  type      = string
  default   = ""
}

variable "enable_routing_trees" {
  type    = bool
  default = false
}
