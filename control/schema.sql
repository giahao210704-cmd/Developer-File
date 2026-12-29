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
