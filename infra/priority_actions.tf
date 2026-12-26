locals {
  priority = {
    "priority_actions.json" = jsonencode({
      scores = { capacity_shortfall = 100, other_risk = 85, review = 35 }
      decisions       = ["Approved", "Deferred"]
      scope           = "browser"
      writeback       = false
    })
  }
}
