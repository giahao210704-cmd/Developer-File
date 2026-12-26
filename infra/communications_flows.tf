locals {
  communications = {
    "communications_flows.json" = jsonencode({
      formats          = ["PowerPoint", "PDF", "Email", "Text", "Podcast"]
      podcast          = "script"
      delivery         = "manual"
      require_review   = true
      auto_send        = false
    })
  }
}
