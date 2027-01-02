-- Run once as the schema owner in Autonomous Database.
CREATE TABLE STUDIO_WORKFLOW_RUN (
  run_id VARCHAR2(32 CHAR) PRIMARY KEY,
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  revision NUMBER(12) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX STUDIO_RUN_OWNER ON STUDIO_WORKFLOW_RUN(owner_id,updated_at);

-- Existing deployments with STUDIO_WORKFLOW_RUN need only the following migration.
CREATE TABLE STUDIO_APPLICATION (
  snapshot_id VARCHAR2(32 CHAR) PRIMARY KEY,
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  app_id VARCHAR2(64 CHAR) NOT NULL,
  title VARCHAR2(160 CHAR) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX STUDIO_APP_OWNER ON STUDIO_APPLICATION(owner_id,created_at,snapshot_id);

-- Add this table and index to existing schemas before enabling long-term memory.
CREATE TABLE STUDIO_CHAT_MEMORY (
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  scope_id VARCHAR2(64 CHAR) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  expires_at NUMBER(12) NOT NULL,
  revision NUMBER(12) NOT NULL,
  PRIMARY KEY (owner_id, scope_id)
);
CREATE INDEX STUDIO_CHAT_TTL ON STUDIO_CHAT_MEMORY(expires_at);

CREATE TABLE STUDIO_BUSINESS_RUN (
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  run_id VARCHAR2(36 CHAR) NOT NULL,
  revision NUMBER(12) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  PRIMARY KEY (owner_id, run_id)
);

CREATE TABLE STUDIO_BUSINESS_STATE (
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  scope_id VARCHAR2(40 CHAR) NOT NULL,
  revision NUMBER(12) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  PRIMARY KEY (owner_id, scope_id)
);

-- Synthetic retail fixture only. Never substitute HCM records in this table.
CREATE TABLE STUDIO_RETAIL_SAMPLE (
  district VARCHAR2(80 CHAR) PRIMARY KEY,
  city VARCHAR2(80 CHAR) NOT NULL,
  revenue_bn NUMBER(12,2) NOT NULL,
  stock_risk NUMBER(8) NOT NULL,
  readiness NUMBER(3) NOT NULL,
  fulfilment NUMBER(3) NOT NULL
);
INSERT INTO STUDIO_RETAIL_SAMPLE VALUES ('Quận 1','Hồ Chí Minh City',12.4,6,94,87);
INSERT INTO STUDIO_RETAIL_SAMPLE VALUES ('Thủ Đức','Hồ Chí Minh City',10.5,8,91,85);
INSERT INTO STUDIO_RETAIL_SAMPLE VALUES ('Hoàn Kiếm','Hà Nội',9.3,4,92,88);
INSERT INTO STUDIO_RETAIL_SAMPLE VALUES ('Cầu Giấy','Hà Nội',7.6,3,89,83);
INSERT INTO STUDIO_RETAIL_SAMPLE VALUES ('Hải Châu','Đà Nẵng',5.2,2,95,93);
INSERT INTO STUDIO_RETAIL_SAMPLE VALUES ('Sơn Trà','Đà Nẵng',3.6,1,91,86);
COMMIT;

-- Action center and enterprise data partitions. Upgrade existing installations with control.migrate.
CREATE TABLE STUDIO_ACTION_CASE (
    run_id VARCHAR2(32) PRIMARY KEY, owner_id VARCHAR2(64) NOT NULL,
    pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL, record_id VARCHAR2(64) NOT NULL,
    revision INTEGER NOT NULL, phase VARCHAR2(16) NOT NULL,
    payload CLOB NOT NULL CHECK(payload IS JSON));
CREATE TABLE STUDIO_BUSINESS_OBJECT (
    owner_id VARCHAR2(64) NOT NULL, object_id VARCHAR2(96) NOT NULL,
    object_kind VARCHAR2(32) NOT NULL, run_id VARCHAR2(32) NOT NULL REFERENCES studio_action_case(run_id),
    pillar VARCHAR2(8) NOT NULL, payload CLOB NOT NULL CHECK(payload IS JSON),
    PRIMARY KEY(owner_id,object_id));
CREATE TABLE STUDIO_ACTION_EVENT (
    run_id VARCHAR2(32) NOT NULL REFERENCES studio_action_case(run_id),
    revision INTEGER NOT NULL, actor_id VARCHAR2(64) NOT NULL,
    phase VARCHAR2(16) NOT NULL, event_time VARCHAR2(32) NOT NULL,
    PRIMARY KEY(run_id,revision));
CREATE TABLE FS_TENANTS (tenant_id VARCHAR2(64) PRIMARY KEY);
CREATE TABLE FS_USERS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  subject_ref VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_ROLES (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  role_label VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_PERMISSIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  role_id VARCHAR2(128) NOT NULL,
  object_type VARCHAR2(600) NOT NULL,
  grant_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,role_id) REFERENCES FS_ROLES(tenant_id,entity_id)
);
CREATE TABLE FS_BUSINESS_UNITS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  unit_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_AUDIT_LOGS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  actor_id VARCHAR2(128) NOT NULL,
  run_id VARCHAR2(600) NOT NULL,
  phase VARCHAR2(600) NOT NULL,
  event_time VARCHAR2(40) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,actor_id) REFERENCES FS_USERS(tenant_id,entity_id)
);
CREATE TABLE FS_DOCUMENTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  title VARCHAR2(600) NOT NULL,
  object_ref VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_NOTIFICATIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  user_id VARCHAR2(128) NOT NULL,
  message VARCHAR2(600) NOT NULL,
  phase VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,user_id) REFERENCES FS_USERS(tenant_id,entity_id)
);
CREATE TABLE FS_APPROVALS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  user_id VARCHAR2(128) NOT NULL,
  run_id VARCHAR2(600) NOT NULL,
  decision VARCHAR2(600) NOT NULL,
  decided_at VARCHAR2(40) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,user_id) REFERENCES FS_USERS(tenant_id,entity_id)
);
CREATE TABLE FS_AGENTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  agent_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_TOOLS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  tool_name VARCHAR2(600) NOT NULL,
  resource_ref VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_TOPICS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  agent_id VARCHAR2(128) NOT NULL,
  topic_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,agent_id) REFERENCES FS_AGENTS(tenant_id,entity_id)
);
CREATE TABLE FS_INSTRUCTIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  agent_id VARCHAR2(128) NOT NULL,
  content CLOB NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,agent_id) REFERENCES FS_AGENTS(tenant_id,entity_id)
);
CREATE TABLE FS_WORKFLOWS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  topic_id VARCHAR2(128) NOT NULL,
  workflow_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,topic_id) REFERENCES FS_TOPICS(tenant_id,entity_id)
);
CREATE TABLE FS_EXECUTIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  workflow_id VARCHAR2(128) NOT NULL,
  phase VARCHAR2(600) NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,workflow_id) REFERENCES FS_WORKFLOWS(tenant_id,entity_id)
);
CREATE TABLE FS_AGENT_MEMORY (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  agent_id VARCHAR2(128) NOT NULL,
  user_id VARCHAR2(128) NOT NULL,
  expires_at VARCHAR2(40) NOT NULL,
  content CLOB NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,agent_id) REFERENCES FS_AGENTS(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,user_id) REFERENCES FS_USERS(tenant_id,entity_id)
);
CREATE TABLE FS_EMBEDDINGS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  document_id VARCHAR2(128) NOT NULL,
  model_ref VARCHAR2(600) NOT NULL,
  vector_data CLOB NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,document_id) REFERENCES FS_DOCUMENTS(tenant_id,entity_id)
);
CREATE TABLE FS_EVALUATIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  execution_id VARCHAR2(128) NOT NULL,
  metric_name VARCHAR2(600) NOT NULL,
  score NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,execution_id) REFERENCES FS_EXECUTIONS(tenant_id,entity_id)
);
CREATE TABLE FS_SCM_PRODUCTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  product_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_PRICING (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  product_id VARCHAR2(128) NOT NULL,
  currency VARCHAR2(3) NOT NULL,
  unit_price NUMBER(19,2) NOT NULL,
  unit_cost NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,product_id) REFERENCES FS_SCM_PRODUCTS(tenant_id,entity_id)
);
CREATE TABLE FS_SCM_SUPPLIERS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  supplier_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_PROCUREMENT (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  product_id VARCHAR2(128) NOT NULL,
  supplier_id VARCHAR2(128) NOT NULL,
  quantity NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,product_id) REFERENCES FS_SCM_PRODUCTS(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,supplier_id) REFERENCES FS_SCM_SUPPLIERS(tenant_id,entity_id)
);
CREATE TABLE FS_SCM_INVENTORY (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  product_id VARCHAR2(128) NOT NULL,
  unit_id VARCHAR2(128) NOT NULL,
  on_hand NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,product_id) REFERENCES FS_SCM_PRODUCTS(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,unit_id) REFERENCES FS_BUSINESS_UNITS(tenant_id,entity_id)
);
CREATE TABLE FS_SCM_WORK_ORDERS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  product_id VARCHAR2(128) NOT NULL,
  quantity NUMBER(19,2) NOT NULL,
  phase VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,product_id) REFERENCES FS_SCM_PRODUCTS(tenant_id,entity_id)
);
CREATE TABLE FS_CX_CUSTOMERS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  customer_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_CX_CONTACTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  customer_id VARCHAR2(128) NOT NULL,
  display_name VARCHAR2(600) NOT NULL,
  consent INTEGER NOT NULL CHECK(consent IN (0,1)),
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,customer_id) REFERENCES FS_CX_CUSTOMERS(tenant_id,entity_id)
);
CREATE TABLE FS_CX_LEADS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  customer_id VARCHAR2(128) NOT NULL,
  requirements VARCHAR2(800) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,customer_id) REFERENCES FS_CX_CUSTOMERS(tenant_id,entity_id)
);
CREATE TABLE FS_CX_OPPORTUNITIES (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  lead_id VARCHAR2(128) NOT NULL,
  amount NUMBER(19,2) NOT NULL,
  currency VARCHAR2(3) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,lead_id) REFERENCES FS_CX_LEADS(tenant_id,entity_id)
);
CREATE TABLE FS_CX_QUOTES (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  opportunity_id VARCHAR2(128) NOT NULL,
  price_id VARCHAR2(128) NOT NULL,
  units INTEGER NOT NULL,
  months INTEGER NOT NULL,
  discount_pct NUMBER(19,2) NOT NULL,
  amount NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,opportunity_id) REFERENCES FS_CX_OPPORTUNITIES(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,price_id) REFERENCES FS_PRICING(tenant_id,entity_id)
);
CREATE TABLE FS_SCM_ORDERS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  quote_id VARCHAR2(128) NOT NULL,
  contract_ref VARCHAR2(600) NOT NULL,
  quantity NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,quote_id) REFERENCES FS_CX_QUOTES(tenant_id,entity_id)
);
CREATE TABLE FS_SCM_SHIPMENTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  order_id VARCHAR2(128) NOT NULL,
  phase VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,order_id) REFERENCES FS_SCM_ORDERS(tenant_id,entity_id)
);
CREATE TABLE FS_CX_SUBSCRIPTIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  order_id VARCHAR2(128) NOT NULL,
  months INTEGER NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,order_id) REFERENCES FS_SCM_ORDERS(tenant_id,entity_id)
);
CREATE TABLE FS_ERP_INVOICES (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  subscription_id VARCHAR2(128),
  amount NUMBER(19,2) NOT NULL,
  currency VARCHAR2(3) NOT NULL,
  phase VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,subscription_id) REFERENCES FS_CX_SUBSCRIPTIONS(tenant_id,entity_id)
);
CREATE TABLE FS_ERP_PAYMENTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  invoice_id VARCHAR2(128) NOT NULL,
  amount NUMBER(19,2) NOT NULL,
  paid_at VARCHAR2(40) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,invoice_id) REFERENCES FS_ERP_INVOICES(tenant_id,entity_id)
);
CREATE TABLE FS_ERP_ACCOUNTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  account_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_ERP_JOURNAL_ENTRIES (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  account_id VARCHAR2(128) NOT NULL,
  debit NUMBER(19,2) NOT NULL,
  credit NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,account_id) REFERENCES FS_ERP_ACCOUNTS(tenant_id,entity_id)
);
CREATE TABLE FS_ERP_PROJECTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  project_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_ERP_BUDGETS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  project_id VARCHAR2(128),
  amount NUMBER(19,2) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,project_id) REFERENCES FS_ERP_PROJECTS(tenant_id,entity_id)
);
CREATE TABLE FS_HCM_DEPARTMENTS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  department_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id)
);
CREATE TABLE FS_HCM_POSITIONS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  department_id VARCHAR2(128) NOT NULL,
  title VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,department_id) REFERENCES FS_HCM_DEPARTMENTS(tenant_id,entity_id)
);
CREATE TABLE FS_HCM_EMPLOYEES (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  position_id VARCHAR2(128) NOT NULL,
  display_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,position_id) REFERENCES FS_HCM_POSITIONS(tenant_id,entity_id)
);
CREATE TABLE FS_HCM_ATTENDANCE (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  employee_id VARCHAR2(128) NOT NULL,
  work_date VARCHAR2(10) NOT NULL,
  minutes INTEGER NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,employee_id) REFERENCES FS_HCM_EMPLOYEES(tenant_id,entity_id)
);
CREATE TABLE FS_HCM_PAYROLL (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  employee_id VARCHAR2(128) NOT NULL,
  period_ref VARCHAR2(600) NOT NULL,
  payroll_engine_ref VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,employee_id) REFERENCES FS_HCM_EMPLOYEES(tenant_id,entity_id)
);
CREATE TABLE FS_HCM_SKILLS (
  tenant_id VARCHAR2(64) NOT NULL REFERENCES FS_TENANTS(tenant_id),
  entity_id VARCHAR2(128) NOT NULL,
  employee_id VARCHAR2(128) NOT NULL,
  skill_name VARCHAR2(600) NOT NULL,
  PRIMARY KEY(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,employee_id) REFERENCES FS_HCM_EMPLOYEES(tenant_id,entity_id)
);
CREATE INDEX STUDIO_ACTION_INBOX ON studio_action_case(pillar,site_no,phase,owner_id);
CREATE INDEX STUDIO_OBJ_LOOKUP ON studio_business_object(owner_id,pillar,run_id);
CREATE TABLE STUDIO_WIDGET_FACT (
    owner_id VARCHAR2(64) NOT NULL, pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL,
    widget_id VARCHAR2(96) NOT NULL, record_id VARCHAR2(64) NOT NULL,
    revision INTEGER NOT NULL, payload CLOB NOT NULL CHECK(payload IS JSON),
    PRIMARY KEY(owner_id,pillar,site_no,widget_id,record_id));
CREATE TABLE STUDIO_WIDGET_ACCESS (
    event_id VARCHAR2(32) PRIMARY KEY, owner_id VARCHAR2(64) NOT NULL,
    pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL,
    widget_id VARCHAR2(96) NOT NULL, operation VARCHAR2(16) NOT NULL,
    event_time VARCHAR2(32) NOT NULL);

CREATE TABLE STUDIO_SYNC_EVENT (
    owner_id VARCHAR2(64) NOT NULL, pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL,
    sequence_no INTEGER NOT NULL, event_id VARCHAR2(32) NOT NULL UNIQUE,
    event_kind VARCHAR2(16) NOT NULL, record_id VARCHAR2(64), event_time VARCHAR2(32) NOT NULL,
    PRIMARY KEY(owner_id,pillar,site_no,sequence_no));
