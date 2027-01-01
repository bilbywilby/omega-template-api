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
