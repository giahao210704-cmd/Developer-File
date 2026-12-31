"""Relational projection of the action journal for SQLite and Autonomous Database.

Every foreign key includes the workspace partition. No browser-supplied table,
column or partition names are accepted. The review journal stays authoritative.
"""

from .decision_rules import PRODUCTS

# A string value describes a column, a tuple describes a reference to another table.
NAME = "VARCHAR2(600) NOT NULL"
AMOUNT = "NUMBER(19,2) NOT NULL"
TIME = "VARCHAR2(40) NOT NULL"
TABLES = {
    "users": dict(subject_ref=NAME),
    "roles": dict(role_label=NAME),
    "permissions": dict(role_id=("roles",), object_type=NAME, grant_name=NAME),
    "business_units": dict(unit_name=NAME),
    "audit_logs": dict(actor_id=("users",), run_id=NAME, phase=NAME, event_time=TIME),
    "documents": dict(title=NAME, object_ref=NAME),
    "notifications": dict(user_id=("users",), message=NAME, phase=NAME),
    "approvals": dict(user_id=("users",), run_id=NAME, decision=NAME, decided_at=TIME),
    "agents": dict(agent_name=NAME),
    "tools": dict(tool_name=NAME, resource_ref=NAME),
    "topics": dict(agent_id=("agents",), topic_name=NAME),
    "instructions": dict(agent_id=("agents",), content="CLOB NOT NULL"),
    "workflows": dict(topic_id=("topics",), workflow_name=NAME),
    "executions": dict(workflow_id=("workflows",), phase=NAME, revision="INTEGER NOT NULL"),
    "agent_memory": dict(
        agent_id=("agents",), user_id=("users",), expires_at=TIME, content="CLOB NOT NULL"
    ),
    "embeddings": dict(document_id=("documents",), model_ref=NAME, vector_data="CLOB NOT NULL"),
    "evaluations": dict(execution_id=("executions",), metric_name=NAME, score=AMOUNT),
    "scm_products": dict(product_name=NAME),
    "pricing": dict(
        product_id=("scm_products",),
        currency="VARCHAR2(3) NOT NULL",
        unit_price=AMOUNT,
        unit_cost=AMOUNT,
    ),
    "scm_suppliers": dict(supplier_name=NAME),
    "procurement": dict(product_id=("scm_products",), supplier_id=("scm_suppliers",), quantity=AMOUNT),
    "scm_inventory": dict(product_id=("scm_products",), unit_id=("business_units",), on_hand=AMOUNT),
    "scm_work_orders": dict(product_id=("scm_products",), quantity=AMOUNT, phase=NAME),
    "cx_customers": dict(customer_name=NAME),
    "cx_contacts": dict(
        customer_id=("cx_customers",),
        display_name=NAME,
        consent="INTEGER NOT NULL CHECK(consent IN (0,1))",
    ),
    "cx_leads": dict(customer_id=("cx_customers",), requirements="VARCHAR2(800) NOT NULL"),
    "cx_opportunities": dict(lead_id=("cx_leads",), amount=AMOUNT, currency="VARCHAR2(3) NOT NULL"),
    "cx_quotes": dict(
        opportunity_id=("cx_opportunities",),
        price_id=("pricing",),
        units="INTEGER NOT NULL",
        months="INTEGER NOT NULL",
        discount_pct=AMOUNT,
        amount=AMOUNT,
    ),
    "scm_orders": dict(quote_id=("cx_quotes",), contract_ref=NAME, quantity=AMOUNT),
    "scm_shipments": dict(order_id=("scm_orders",), phase=NAME),
    "cx_subscriptions": dict(order_id=("scm_orders",), months="INTEGER NOT NULL"),
    "erp_invoices": dict(
        subscription_id=("cx_subscriptions", True),
        amount=AMOUNT,
        currency="VARCHAR2(3) NOT NULL",
        phase=NAME,
    ),
    "erp_payments": dict(invoice_id=("erp_invoices",), amount=AMOUNT, paid_at=TIME),
    "erp_accounts": dict(account_name=NAME),
    "erp_journal_entries": dict(account_id=("erp_accounts",), debit=AMOUNT, credit=AMOUNT),
    "erp_projects": dict(project_name=NAME),
    "erp_budgets": dict(project_id=("erp_projects", True), amount=AMOUNT),
    "hcm_departments": dict(department_name=NAME),
    "hcm_positions": dict(department_id=("hcm_departments",), title=NAME),
    "hcm_employees": dict(position_id=("hcm_positions",), display_name=NAME),
    "hcm_attendance": dict(
        employee_id=("hcm_employees",), work_date="VARCHAR2(10) NOT NULL", minutes="INTEGER NOT NULL"
    ),
    "hcm_payroll": dict(employee_id=("hcm_employees",), period_ref=NAME, payroll_engine_ref=NAME),
    "hcm_skills": dict(employee_id=("hcm_employees",), skill_name=NAME),
}


def definitions():
    yield "FS_TENANTS", "(tenant_id VARCHAR2(64) PRIMARY KEY)"
    for name, spec in TABLES.items():
        cols = [
            "tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id)",
            "entity_id VARCHAR2(128) NOT NULL",
        ]
        keys = ["PRIMARY KEY(tenant_id,entity_id)"]
        for k, v in spec.items():
            if isinstance(v, tuple):
                cols.append(k + " VARCHAR2(128)" + ("" if len(v) > 1 else " NOT NULL"))
                keys.append(
                    f"FOREIGN KEY(tenant_id,{k}) REFERENCES FS_{v[0].upper()}(tenant_id,entity_id)"
                )
            else:
                cols.append(k + " " + v)
        yield "FS_" + name.upper(), "(\n  " + ",\n  ".join(cols + keys) + "\n)"


def project(cur, case, owner, actor, write):
    """Materialize only reviewed data. Never insert a review ticket as an employee or a payment."""
    from hashlib import sha256

    def add(name, key, *args, reuse=False):
        table = "FS_" + name.upper()
        attrs = list(TABLES[name])
        assert len(args) == len(attrs)
        params = dict(own=owner, eid=key)
        if reuse:
            cur.execute("SELECT 1 FROM " + table + " WHERE tenant_id=:own AND entity_id=:eid", params)
            if cur.fetchone():
                return key
        params.update({"v" + str(i): v for i, v in enumerate(args)})
        columns = "tenant_id,entity_id," + ",".join(attrs)
        write(
            cur,
            "INSERT INTO "
            + table
            + " ("
            + columns
            + ") VALUES ("
            + ",".join(":" + k for k in params)
            + ")",
            params,
        )
        return key

    cur.execute("SELECT 1 FROM FS_TENANTS WHERE tenant_id=:own", dict(own=owner))
    if not cur.fetchone():
        write(cur, "INSERT INTO FS_TENANTS VALUES(:own)", dict(own=owner))
    rid = case["runId"]
    phase = case["phase"]
    user = add("users", actor, actor, reuse=True)
    topic = case["topicId"]
    agent = add("agents", sha256(case["agent"].encode()).hexdigest(), case["agent"], reuse=True)
    add("topics", topic, agent, topic, reuse=True)
    add("workflows", topic, topic, case["block"], reuse=True)
    if case["revision"] == 1:
        add("executions", rid, topic, phase, 1)
    else:
        write(
            cur,
            "UPDATE FS_EXECUTIONS SET phase=:ph, revision=:rev WHERE tenant_id=:own AND entity_id=:eid",
            dict(ph=phase, rev=case["revision"], own=owner, eid=rid),
        )
    add("audit_logs", rid + "-" + str(case["revision"]), user, rid, phase, case["time"])
    if phase in ("approved", "completed", "rejected"):
        add("approvals", rid, user, rid, phase, case["time"])
    if not case["details"].get("sku"):
        return
    inputs = case["inputs"]
    if phase == "approved":
        d = case["details"]
        item = PRODUCTS[d["sku"]]
        product = add("scm_products", d["sku"], d["product"], reuse=True)
        price = add(
            "pricing",
            f"{product}-{item['price']}-{item['cost']}",
            product,
            "VND",
            item["price"],
            item["cost"],
            reuse=True,
        )
        customer, lead, opp, quote = case["objects"][:4]
        add("cx_customers", customer, case["subject"], reuse=True)
        add("cx_leads", lead, customer, d["need"])
        add("cx_opportunities", opp, lead, case["value"], "VND")
        add(
            "cx_quotes", quote, opp, price, inputs["units"], inputs["months"], inputs["b"], case["value"]
        )
        add("documents", quote, "Proposal", rid)
        if inputs["consent"]:
            add("documents", "DRAFT-" + rid, "Outreach draft", rid)
    if phase == "signed":
        order, sub, invoice = case["objects"][-3:]
        add("scm_orders", order, "QUOTE-" + rid, case["contract"], inputs["units"])
        add("cx_subscriptions", sub, order, inputs["months"])
        add("erp_invoices", invoice, sub, case["value"], "VND", "draft")
