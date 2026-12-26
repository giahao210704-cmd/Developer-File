terraform {
  required_version = ">= 1.12, < 2.0"
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.38.0"
    }
    oci = {
      source  = "oracle/oci"
      version = "~> 7.0"
    }
  }
}
