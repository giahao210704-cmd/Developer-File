-- Run once as the schema owner, separate from the sample seed.
CREATE TABLE STUDIO_RETAIL_FEED (
  slot NUMBER(1) PRIMARY KEY CHECK (slot = 1),
  revision VARCHAR2(64 CHAR),
  payload CLOB CHECK (payload IS JSON),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
INSERT INTO STUDIO_RETAIL_FEED (slot) VALUES (1);
COMMIT;
-- Grant SELECT to runtime. The exporter needs SELECT and
-- UPDATE (revision, payload, updated_at) on this table only.
