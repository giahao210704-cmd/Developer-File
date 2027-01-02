"""Owner-scoped changes to the DEV catalogue, committed in the caller's transaction."""

import json
import sqlite3
from datetime import datetime, timezone

import oracledb

from .storage import Conflict
from . import edits

WHERE = " WHERE owner_id=:owner AND scope_id=:scope"


class Workspace:
    def __init__(self, cursor, owner, domain, site):
        self.cursor = cursor
        self.bind = {"owner": owner, "scope": f"{domain}.{site}"}
        cursor.execute("SELECT revision,payload FROM studio_business_state" + WHERE, self.bind)
        row = cursor.fetchone()
        self.revision = row[0] if row else 0
        self.data = json.loads(row[1].read() if hasattr(row[1], "read") else row[1]) if row else {}
        self.effects = self.data.setdefault("effects", {})

    def save(self):
        params = dict(self.bind, payload=json.dumps(self.data, ensure_ascii=False))
        if not isinstance(self.cursor, sqlite3.Cursor):
            self.cursor.setinputsizes(payload=oracledb.DB_TYPE_CLOB)
        if self.revision:
            self.cursor.execute("UPDATE studio_business_state SET revision=revision+1,payload=:payload"
                                + WHERE + " AND revision=:expected", dict(params, expected=self.revision))
            if self.cursor.rowcount != 1:
                raise Conflict()
        else:
            try:
                self.cursor.execute(
                    "INSERT INTO studio_business_state(owner_id,scope_id,revision,payload)"
                    " VALUES(:owner,:scope,1,:payload)", params)
            except (sqlite3.IntegrityError, oracledb.IntegrityError) as exc:
                raise Conflict() from exc
        self.revision += 1

    def apply(self, records):
        # Never mutate the shared ERP fixture. A requisition is not a stock receipt.
        changes = self.data.get("changes", {})
        return [{**row, **changes.get(row["id"], {}), **self.effects.get(row["id"], {})}
                for row in records]

    def talent(self):
        return {"grids": self.data.get("grids", {}), "plans": self.data.get("plans", {})}

    def reminders(self, data, domain, rows):
        """Manage only the caller's presentation preferences. No workflow changes."""
        if type(data.get("stateRevision")) != int or data["stateRevision"] != self.revision:
            raise Conflict()
        hidden = set(self.data.get("dismissed", []))
        if data["command"] == "restoreReminders":
            hidden.clear()
        else:
            key = data.get("reminderId")
            valid = {"review:" + row["id"] for row in rows}
            if domain == "scm":
                valid.update("email:" + row["id"] for row in rows[:2])
            if not isinstance(key, str) or key not in valid:
                raise ValueError("Unknown reminder")
            hidden.add(key)
        self.data["dismissed"] = sorted(hidden)
        self.save()

    def edit_talent(self, data, fixture):
        if type(data.get("stateRevision")) != int or data["stateRevision"] != self.revision:
            raise Conflict()
        selected = data.get("people")
        valid = {str(i) for i in range(len(fixture["people"]))}
        if (not isinstance(selected, list) or len(selected) > len(valid)
                or any(not isinstance(i, str) or i not in valid for i in selected)
                or len(set(selected)) != len(selected)):
            raise ValueError("Invalid selection")
        if any(i in self.effects for i in selected):
            raise Conflict()
        if data["command"] == "place":
            tab, group = data.get("tab"), data.get("group")
            if not selected or type(tab) != int or tab not in range(5) or type(group) != int or group not in range(10):
                raise ValueError("Invalid matrix")
            grid = self.data.setdefault("grids", {}).setdefault(str(tab), fixture["talentGroups"][:])
            for person in selected:
                grid[int(person)] = group
        else:
            plans = self.data.setdefault("plans", {})
            name = data.get("name")
            if not isinstance(name, str) or not name.strip() or len(name) > 90 or not name.isprintable():
                raise ValueError("Invalid plan")
            if data["command"] == "createPlan":
                if (not name.startswith(("Plan · ", "Pool · ")) or not name[7:].strip()
                        or name in plans or len(plans) >= 80):
                    raise ValueError("Use a new plan or pool")
            elif name not in plans and name not in fixture["talentPlans"] + fixture["talentPools"]:
                raise ValueError("Unknown plan")
            elif not selected:
                raise ValueError("Select a person")
            plans[name] = list(dict.fromkeys(plans.get(name, []) + selected))
        self.save()

    def change(self, domain, item, proposed):
        if item["id"] in self.effects:
            raise Conflict()
        if domain == "scm":
            # Imports are read projections, not the local stock ledger.
            self.cursor.execute("SELECT 1 FROM studio_widget_fact WHERE owner_id=:own AND pillar='scm'"
                                " AND site_no=:s AND record_id=:r AND widget_id='scm.inventory.stock_level'",
                                dict(own=self.bind["owner"], s=int(self.bind["scope"].split(".")[1]), r=item["id"]))
            if self.cursor.fetchone():
                raise Conflict()
        return edits.validate(domain, proposed, item, self.revision)

    def proposal(self, domain, item, buffer, fixture):
        key = item["id"]
        if key in self.effects:
            raise Conflict()
        if domain == "erp":
            return {"kind":"post", "period":fixture["periods"][0], "processed":item["count"]}
        if domain == "scm":
            return {"kind":"requisition", "ordered":item["quantity"] + buffer}
        if domain == "talent":
            talent = self.talent()
            return {"kind":"talentReview",
                    "groups":[talent["grids"].get(str(i),fixture["talentGroups"])[int(key)] for i in range(5)],
                    "memberships":[n for n, members in talent["plans"].items() if key in members]}
        row = fixture["pipeline"][int(key)]
        return {"kind":"followUp", "assignee": row[1], "stage":row[4], "amount":item["amount"]}

    def approve(self, run, rows, fixture):
        key = run["record"]["id"]
        item = next((r for r in rows if r["id"] == key), None)
        if item:
            item = self.apply([item])[0]
        if not item or item != run["record"]:
            raise Conflict()
        domain = run["domain"]
        if run["proposal"]["kind"] == "import":
            from .widget_import import commit
            commit(self, domain, run["site"], item, run["proposal"]["importData"])
            return {"kind": "import", "transactionId": run["transactionId"]}
        if run["proposal"]["kind"] == "edit":
            change = {k:v for k,v in run["proposal"].items() if k != "kind"}
            self.change(domain, item, change)
            patch = self.data.setdefault("changes", {}).setdefault(key, {})
            patch[change["field"]] = change["after"]
            if change["field"] == "discount":
                patch["priorDiscount"] = change["before"]
            if domain == "scm":
                patch["quantity"] = max(0, item["target"] - patch["stock"])
            self.save()
            return {"kind": "edit", "field": change["field"], "transactionId": run["transactionId"]}
        proposed = self.proposal(domain, item, run["buffer"], fixture)
        if proposed != run.get("proposal"):
            raise Conflict()
        effect = dict(proposed, runId=run["runId"], transactionId=run["transactionId"],
                      completedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"))
        if domain == "erp":
            effect.update(count=0)
        elif domain == "scm":
            effect.update(quantity=0)
        elif domain == "cx":
            effect.update(followUp="open")
        self.effects[key] = effect
        self.save()
        return effect
