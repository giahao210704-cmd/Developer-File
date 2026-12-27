# Reuse a private OKE cluster, IAM-aware HTTPS Gateway and existing Studio service.
# The namespace and Kubernetes Secret are provisioned by the platform team.
variable "kubeconfig" { type = string }
variable "context" { type = string }
variable "namespace" { type = string }
variable "gateway" { type = string }
variable "host" { type = string }
variable "images" {
  type = object({ blue = string, green = string })
  validation {
    condition     = alltrue([for ref in values(var.images) : can(regex("@sha256:[0-9a-f]{64}$", ref))])
    error_message = "Both releases must use immutable image digests."
  }
}
variable "green_percent" {
  type    = number
  default = 0
  validation {
    condition     = contains([0, 5, 10, 25, 50, 100], var.green_percent)
    error_message = "Use an approved canary weight, 0 or 100."
  }
}
variable "dns" {
  type    = object({ zone_id = string, ipv4 = string })
  default = null
}
provider "kubernetes" {
  config_path    = var.kubeconfig
  config_context = var.context
}
resource "kubernetes_deployment_v1" "api" {
  for_each = tomap(var.images)
  metadata {
    namespace = var.namespace
    name      = "studio-api-${each.key}"
  }
  spec {
    replicas                  = 2
    min_ready_seconds         = 10
    progress_deadline_seconds = 300
    strategy {
      type = "RollingUpdate"
      rolling_update {
        max_surge       = "1"
        max_unavailable = "0"
      }
    }
    selector {
      match_labels = { app = "studio-api", release = each.key }
    }
    template {
      metadata {
        labels      = { app = "studio-api", release = each.key }
        annotations = { "prometheus.io/scrape" = "true", "prometheus.io/port" = "9091" }
      }
      spec {
        automount_service_account_token = false
        container {
          name  = "api"
          image = each.value
          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            run_as_non_root            = true
            capabilities { drop = ["ALL"] }
          }
          resources {
            requests = { cpu = "150m", memory = "128Mi" }
            limits   = { cpu = "1", memory = "384Mi" }
          }
          env {
            name  = "STUDIO_BACKEND"
            value = "http://studio:3000"
          }
          env_from {
            secret_ref { name = "studio-gateway" }
          }
          port { container_port = 8080 }
          port { container_port = 9091 }
          readiness_probe {
            http_get {
              path = "/readyz"
              port = 8080
            }
          }
          liveness_probe {
            http_get {
              path = "/healthz"
              port = 8080
            }
          }
        }
      }
    }
  }
  lifecycle { ignore_changes = [spec[0].replicas] }
}
resource "kubernetes_service_v1" "api" {
  for_each = kubernetes_deployment_v1.api
  metadata {
    namespace = var.namespace
    name      = each.value.metadata[0].name
  }
  spec {
    selector = { app = "studio-api", release = each.key }
    port {
      port        = 80
      target_port = 8080
    }
  }
}
resource "kubernetes_horizontal_pod_autoscaler_v2" "api" {
  for_each = kubernetes_deployment_v1.api
  metadata {
    name      = each.value.metadata[0].name
    namespace = var.namespace
  }
  spec {
    min_replicas = 2
    max_replicas = 10
    scale_target_ref {
      api_version = "apps/v1"
      kind        = "Deployment"
      name        = each.value.metadata[0].name
    }
    metric {
      type = "Resource"
      resource {
        name = "cpu"
        target {
          type                = "Utilization"
          average_utilization = 65
        }
      }
    }
  }
}
resource "kubernetes_manifest" "traffic" {
  manifest = {
    apiVersion = "gateway.networking.k8s.io/v1"
    kind       = "HTTPRoute"
    metadata   = { name = "studio-api", namespace = var.namespace }
    spec = {
      hostnames  = [var.host]
      parentRefs = [{ name = var.gateway, sectionName = "https" }]
      rules = [{ backendRefs = [for release, svc in kubernetes_service_v1.api : {
        name   = svc.metadata[0].name
        port   = 80
        weight = release == "green" ? var.green_percent : 100 - var.green_percent
      }] }]
    }
  }
}
resource "oci_dns_rrset" "app" {
  count           = var.dns == null ? 0 : 1
  zone_name_or_id = var.dns.zone_id
  domain          = var.host
  rtype           = "A"
  items {
    domain = var.host
    rtype  = "A"
    ttl    = 60
    rdata  = var.dns.ipv4
  }
  depends_on = [kubernetes_manifest.traffic]
}
