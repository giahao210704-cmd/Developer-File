# ADR 001 · Workspace synchronization v1

## Decision

Keep the existing authenticated business route, the Next.js shell and the four domain services. Add an additive transaction log and typed event stream before changing any write path. Serve one connection per visible scope in the browser and invalidate cached views from committed events. Fetch fresh authorized data after a reconnect. A client cursor is never an authorization grant.

Ship the first write slice for counted stock on a synthetic SCM site. Reuse the existing human review engine and compare the record and revision again at approval time. A requisition never changes stock. A read projection from an import cannot be edited as inventory. Keep all other edits within their existing domain policies.

Use the shared widget registry and expose snapshot provenance and validity in all four domains. Every registered configuration without a working read provider stays unavailable in delegated mode. Separate synthetic previews from imports. Do not infer booked revenue from pipeline or automatically change payroll or hiring decisions.

## Limits

This is an independent DEV implementation. The four supplied blueprint files describe other contracts and migrations without including them. The contracts in this repository describe this implementation only. SQLite is used for local tests. An Oracle test tenant, OCI event transport, identity gateway and live model integrations require separate verification.

## What changed in DEV

| Surface | Read model | Where to verify |
| --- | --- | --- |
| ERP | Period close, exceptions and transaction alerts share outstanding counts. Approval queue and invoices read the decision ledger. | /erp/?view=command |
| SCM | Physical count and threshold drive shortages, supplier risk, summary and the text answer. The counted quantity changes after review. | /scm/?view=command |
| HCM | The directory, department counts, organization breakdown and shifts use the same assigned employees. The breakdown groups departments, it does not infer reporting lines. | /talent/?view=command |
| CX | Opportunities retain their original currency. Discount analysis compares the last approved change with its previous percentage. Signed quotes may create a draft invoice but do not post revenue. | /cx/?view=command |

The seven renderers use 37 groups and 148 registry entries. Examples are available only for the private synthetic widget experience. The deployed source label distinguishes examples, workspace records, imports and workflows. Existing business screens outside the widget registry still rely on the DEV catalog and must not serve as production records.

## Contracts and reconciliation

- `POST /api/fusion/v1/workspaces/{domain}/snapshot` accepts the selected site, record and workspace revision. The optional widget ID narrows the read. The frontend validates responses using Zod. The embedded FastAPI app validates them with Pydantic. A revision mismatch yields 409, a denied read yields 403, and invalid inputs yield 422. Regenerate the included OpenAPI with `python -m control.snapshot_api > contracts/workspace-v1.openapi.json`.
- `GET /api/fusion/applications?business=scm&watch=1&site=0` sends only an opaque cursor and versioned invalidation metadata. A connection has one owner, pillar and site. An allowed record list is derived on the server. The gateway forwards Last-Event-ID. A valid replay coalesces missed changes into a single fresh authorized read. Foreign, expired and unknown cursors cause a reset. A browser never replays a write.
- SQLite and ADB use the same additive STUDIO_SYNC_EVENT table. The latest 256 invalidations per owner, pillar and site are retained separately from the approval audit trail. An in-process wake-up reduces latency. Other processes check the table every two seconds. The client reconciles periodically if a proxy buffers events. No OCI Streaming delivery guarantee is implied.
- The existing authenticated business commands still own approvals and advisor responses. The advisor uses registered tools only. Human review expires after 30 minutes. Reject expired requests and submit a fresh preview. An existing request without an expiry cannot be approved. A later agreement signature must also be within the window. DEV permits role simulation in one session. Delegated review requires a separate authorized identity. The stock correction is disabled in delegated mode.
- The ingestion CLI `python -m control.widget_ingest batch.json` validates before use. Only a trusted operator can add `--apply`. Use consecutive increasing revisions, integer Unix seconds for optional validUntil and a single integer count and threshold for a stock snapshot. An expired import produces an empty stale state and cannot be exported. Imported analytical data is read-only and does not update the synthetic business ledger. Do not import production data into DEV.

## Operation and rollback

1. Install dependencies using Python 3.12 and Node 22. Run `npm ci`, `python -m pip install -r requirements-dev.txt`, `npm run build` and `npm run lint`. Use Chromium with the CHROMIUM environment variable. Run `python -m unittest discover -s tests -v` and `npm run test:gateway`. The full CI pipeline also exercises a temporary stack.
2. For local use run `docker compose -f fusion-agent-mvp/compose.runtime.yaml up -d --build --wait`. The default gateway listens on loopback port 3012. The existing private DEV instance uses a loopback override on port 3000. Check /readyz, then select Inventory, Stock Level, the first row and Review adjustment. Before approval verify another tab retains the previous count. After approval verify the receipt and ask for the stock level in the other tab.
3. For an existing protected ADB sandbox take a backup and review the additional table in control/schema.sql. Run the protected schema-owner migration in control.migrate before switching versions. Check all service grants, TCPS, the real identity proxy, tenant isolation and transaction rollback in a disposable schema. Keep one isolated store and IAM policy per tenant. Do not switch a failed ADB connection to SQLite. Roll back with the previous image pair and retain the additive table. Stop writes while changing versions. Do not reopen pending approvals using an older version without the expiry gate.
4. Remote NLU is disabled by default. Only enable after operator verification of model capability, allowed region, data transfer policy and permission to send raw questions. With the protected business overlay, the server uses OCI instance principals for Vault. Set OCI_REGION and choose STUDIO_ADVISOR_MODEL from openai, glm, gemini or oci. The first three require the corresponding OPENAI_SECRET_OCID, GLM_SECRET_OCID or GEMINI_SECRET_OCID and a model name. OCI uses STUDIO_ADVISOR_OCI_MODEL_ID and OCI_COMPARTMENT_ID. Missing references and malformed output fail closed. No customer data or keys belong in the frontend.

The local evidence covers replay, rollback, stale and duplicated writes, end-to-end stock review, schema generation and mocked model isolation. Provider calls, external delivery, a multi-tenant production identity service, managed streaming and ADB DDL are outside this acceptance run.

## ADR 002 · Reviewed imports for private DEV

Use one bounded CSV snapshot per selected widget and record. This is a manual bridge for synthetic Jupyter data, separate from the trusted operator ETL endpoint. It is available only to human DEV operators on isolated SQLite. It never provisions infrastructure or writes to Fusion. An operator can simulate an approver in DEV. The import path refuses automated actors, viewers, delegated Fusion users and the ADB store. Keep access behind the private gateway.

In a connected command center, open a KPI, expand **Import CSV**, then download the template. A template is scoped to the current selection. Keep the four binding fields unchanged. For example, on the first ERP record the file can contain these lines.

~~~csv
widgetId,site,recordId,unit,label,value,baseline,target,status,detail
erp.overview.revenue,0,INV,M,T1,720,423,,ok,January
erp.overview.revenue,0,INV,M,T2,754,432,,ok,February
~~~

- Use UTF-8 with a comma separator, a decimal point, at most 4 KiB and 1–24 rows. The first six fields are mandatory. One detail record is allowed for a record widget. Supply a baseline for a comparison and a target for a positive flow. Labels must be unique per target. Status may be ok, pending or alert. The template carries the registry unit. M means millions of VND and USD means millions of US dollars. CSV report exports are separate human-readable reports.
- The proposal replaces the entire selected series. It does not change business records. A reviewed series may be replaced by another reviewed series. An authoritative ETL snapshot always requires a trusted operator, even after expiry. A later approved CSV cannot overwrite that source. The 13 current workspace and workflow projections and the two conditional projections for invoice and quotation objects are protected. The other 133 widgets support the reviewed series path.
- For SCM Stock Level, use the separate single-row format below. The warehouse code and selected SKU must match. A changed count between 0 and 1,000,000 follows the stock correction path, with all existing checks and approvals. The stock ledger owns the resulting value.

~~~csv
warehouse,sku,count
SCMDISFM,CM53068,17
~~~

Use the existing business JSON POST endpoint with command previewImport, including site, recordId, widgetId, csv, stateRevision and sourceRevision (0 for a new series). Preview does not persist a file or start a run. Submit the normalized importData using the upload property of start, or the stock change without its kind using change. The server validates normalized proposals independently. The user reviews the precise proposed content again in the approval panel. A transaction validates workspace state, source provenance, source revision, run version and expiry. It saves the snapshot, audit record, workspace revision, receipt and refresh event together. On conflict reject the old run and preview fresh data. On disconnect read the existing run by ID. Never restart a write automatically.

No table changes are needed for this increment. The source tag is additive inside the existing projection payload. To roll back, stop new imports, finish or reject pending reviews and retain all audit records. Restore the previous application image with a compatible snapshot reader. Existing clients with strict validation must deploy with the updated API. Do not promote this local file adapter to production.

Test with python -m unittest discover -s tests -p 'test_widget_import.py' and the browser test test_csv_import_preview_approval_and_replay in tests/test_redwood.py.
