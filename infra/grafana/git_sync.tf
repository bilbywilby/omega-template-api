# Git Sync connection (Terraform provisions it; Grafana pulls dashboard JSON from repo)
# Requires grafana/grafana provider with provisioning support and Grafana Git Sync enabled.
resource "grafana_apps_provisioning_repository_v0alpha1" "omega" {
  count = var.enable_git_sync ? 1 : 0

  metadata {
    uid = "git-sync-omega"
  }

  spec {
    title     = "Omega Dashboards"
    type      = "github"
    workflows = ["write", "branch"]

    sync {
      enabled  = true
      target   = "folder"
      interval = 60
    }

    github {
      url    = var.git_sync_repo_url
      branch = var.git_sync_branch
      path   = var.git_sync_path
    }
  }
}
