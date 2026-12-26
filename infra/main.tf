terraform {
  required_version = ">= 1.12.0"
  backend "oci" {}
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 7.0"
    }
  }
}

variable "namespace" { type = string }
variable "artifact_bucket" { type = string }
variable "stage" {
  type    = string
  default = "dev"
  validation {
    condition     = contains(["dev", "stage", "prod"], var.stage)
    error_message = "Use dev, stage or prod."
  }
}

locals {
  manifests = merge({
    "agentic_app_summary.json"   = file("${path.module}/agentic_app_summary.json")
    "agent_dashboard_tiles.json" = file("${path.module}/agent_dashboard_tiles.json")
    "worker_bundles.json"        = file("${path.module}/worker_bundles.json")
  }, local.priority, local.communications)
}

resource "oci_objectstorage_object" "studio" {
  for_each     = local.manifests
  namespace    = var.namespace
  bucket       = var.artifact_bucket
  object       = "studio/${var.stage}/${each.key}"
  content_type = "application/json"
  content      = each.value
}

# Use only with an existing private gateway and IAM-authenticating reverse proxy.
variable "edge" {
  type = object({
    compartment_id     = string
    private_gateway_id = string
    iam_proxy_url      = string
  })
  default = null
  validation {
    condition     = var.edge == null ? true : startswith(var.edge.iam_proxy_url, "https://")
    error_message = "The IAM proxy must use HTTPS."
  }
}

resource "oci_apigateway_deployment" "studio" {
  count          = var.edge == null ? 0 : 1
  compartment_id = var.edge.compartment_id
  gateway_id     = var.edge.private_gateway_id
  display_name   = "studio-${var.stage}"
  path_prefix    = "/api"
  specification {
    routes {
      path    = "/studio"
      methods = ["GET", "POST"]
      backend {
        type = "HTTP_BACKEND"
        url  = "${trimsuffix(var.edge.iam_proxy_url, "/")}/api/studio"
      }
    }
  }
}

output "endpoint" {
  value = try(oci_apigateway_deployment.studio[0].endpoint, null)
}
