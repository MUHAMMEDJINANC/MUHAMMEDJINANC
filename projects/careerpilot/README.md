# CareerPilot | Multi-user job workspace
CareerPilot is an AI-assisted engineering project for job discovery, resume matching and application organization. It supports individual workspaces, documented public employer-feed discovery, deterministic matching, an ATS resume checker, a review queue, and an Android launcher.

![CareerPilot — project illustration](docs/cover.png)

**[Live web app](https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/)** · **[Android APK](CareerPilot.apk)** · **[Complete portable source (ZIP)](CareerPilot_Source.zip)**

### Highlights
- Secure multi-user workspaces: uploaded resumes, preferences, discovery history and portal links are user-scoped.
- Public Greenhouse, Lever and Ashby feeds; deterministic matching and application preparation.
- Responsive browser app, optional desktop Chrome assistant and Android launcher (Android 7+).
- FastAPI/SQLite portable backend and a hosted Cloudflare Worker with D1/R2 storage.
- 16 automated Worker and ATS tests passed, including session isolation, private-record protection, deterministic scoring and keyword matching.

**Important:** Job submission requires the user to review and submit on the employer website. The Android APK opens the existing web app, so it needs network connectivity and ChatGPT sign-in; desktop extension features are not available on Android. The APK package and digital signatures were checked, but physical Android installation has not yet been tested. No private data or signing keys are shipped here.

### Source and build
The ZIP contains the complete source, including vendored PDF.js files. If viewing the GitHub source tree without the large generated/vendor files, extract the ZIP for the complete runnable checkout. For a hosted deployment, replace the placeholder Sites project ID in `.openai/hosting.json` with your own configured Site identity; do not reuse the live deployment identity. Configure optional API secrets through secure runtime settings, not source code.

To verify the Android APK locally, install Python packages `cryptography` and `Pillow` and run `python android/verify.py`. To build a new APK, run `python android/build.py`; the builder generates a new local signing key when none is present. That will not update an existing installation signed with a different key. Never commit keys.

## Run locally (Windows, macOS or Linux)
Requires Python 3.12 and an internet connection only for the initial dependency installation. No paid APIs are required.

```bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn local_backend.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000. Register a local account with a password of at least 12 characters. Each account has its own state and files. The local REST API documentation is at /docs. To use Docker, run `docker compose up --build` and navigate to the same URL.

## User guide
1. Upload PDF/DOCX resumes or paste resume text. Review skills and parsed text; image-only PDFs require manual entry.
2. Enter desired roles, verified skills and experience, locations, salary expectations, notice period, matching threshold and scoring weights.
3. Add real job listings and descriptions. CareerPilot checks duplicate title/company/location or exact URL, scores each resume and displays the best match with skill gaps and weighted explanations.
4. Track jobs, open their application pages manually, and mark statuses only after completing an application yourself. Reports distinguish self-reported submissions from automated confirmation (not supported).
5. Open portal bookmarks or add a custom URL. Public employer-feed discovery uses documented APIs; portal bookmarks and employer application pages are opened manually without bypassing controls.
6. Prepare a single recruiter email draft when appropriate; review the message, copy it and optionally send it yourself. No messages are sent by CareerPilot.
7. Export tracked applications, logs or workspace JSON from the app. Delete saved data in Account settings.

## Architecture and database
```
Shared responsive browser UI (HTML/CSS/ES module, zero runtime SaaS AI calls)
  ├─ Hosted Sites Worker -> dispatch-owned ChatGPT sign-in -> D1 (SQLite) + R2 file storage
  └─ Local FastAPI REST -> JWT cookie + revocable sessions -> SQLite (state and files)
Browser PDF.js and DOCX extraction -> review -> user-owned storage
Deterministic weighted matching -> application tracker -> manual portal access
```

The hosted runtime does not support Python processes; the shared interface uses dependency-light browser code rather than React/TypeScript/Tailwind in this milestone. Hosted auth is platform-managed, and the portable local backend uses salted scrypt hashes, time-limited JWT cookies and revocable sessions. No portal credentials are requested. The database schema is under drizzle/ for D1 and local_backend/schema.sql for SQLite. Workspaces use bounded JSON collections with revision checks for safe concurrent updates; original resume files are stored separately with a compound (user_id,resume_id) key. The hosted design uses per-identity D1 state and R2 file paths. No resume contents or secrets are emitted in application logs.

## Matching algorithm
Scores are estimated and explainable: 35% skill coverage, 20% job title keyword relevance, 20% experience requirement, 15% job-description keyword overlap and 10% location/work mode preference. Weights can be changed if they total 100. Salary and employment preference are recorded but not yet scored. TF-IDF and local sentence transformers are future enhancements. The scoring system does not predict ATS or hiring outcome. No claims or screening answers are fabricated.

## Testing
`python -m unittest local_backend.test_api -v`
`node --check ui/app.js`
`node scripts/build.mjs` (hosted Worker only; not required for local mode)

## Limitations and next development phases
- Phase 1: functional resume upload and extraction, preferences, deterministic matching, manually entered job records, tracker and CSV export, custom bookmarks, outreach drafts, account-specific storage, basic activity log, PWA manifest, responsive UI. Local sign-in/register/logout are implemented; Google sign-in, email verification, password recovery, 2FA, admin role, and full user account deletion are not implemented. Workspace-data deletion is available.
- Phase 2: implemented public ATS feed adapters, persistent review queue and deduplication; portal-account OAuth and server-side submission idempotency remain pending.
- Phase 3: Windows/Linux/macOS Playwright local worker, APScheduler, manual verification pause/resume, browser session isolation, authorized submission confirmation.
- Phase 4: Gmail OAuth and recruiter drafts with per-message explicit approval, linked recruiter post review, no bulk messages or bypasses.
- Phase 5: custom portal field mapping for supported sites, analytics, push notifications, Capacitor wrapper, administrator health UI.
- Phase 6: penetration testing, migrations, backup/recovery, load and concurrency testing, production deployment and operational guides.

The Python service is intended for single-machine local use on loopback. Before public multi-user deployment, perform security review, configure HTTPS and secure cookies, a reverse proxy with request limits, encryption for sensitive files, robust rate limits and authentication recovery/verification. Do not expose the development service directly on the internet. Hosted private publication uses ChatGPT Sites auth; access is not opened publicly. PWA install support depends on browser/platform; no offline processing or native binary is delivered.

## Costs
Core local operation uses free/open-source libraries and user-owned hardware. No paid AI runtime calls, paid recruiter APIs, SaaS subscriptions, or unlimited free cloud resources are assumed. Third-party hosting limits and portal permission/rate limits may change; a 100 applications/day/portal target is aspirational and never guaranteed. No automatic application engine is active in this milestone.

## Troubleshooting
If PDF/DOCX extraction fails, paste selectable resume text and verify skills. Scanned documents need OCR outside this release. If you see a concurrent-update error, reload the workspace and repeat the intended action. For a local startup error check Python dependencies, available port 8000 and writable CAREERPILOT_DATA. Never share session tokens or stored resume files. Keep backup copies of local data and protect the machine.

## Phase 2: public employer discovery and approval queue

1. Open **Job portals** and add an employer feed. Select Greenhouse, Lever (global or EU), or Ashby, supply the actual published employer board slug/URL and a human-readable company name, then save it enabled. Quick setup examples are public employer boards; job counts and eligibility vary.
2. Upload a resume and save job roles, locations, exclusions and minimum match score. In **Automation center**, choose whether to save all discovered jobs or only eligible matches, optionally auto-queue matches, and set a maximum of 1–100 imports per run. Choose **Run discovery now**.
3. Discovery reads the documented public listing APIs using GET with no visitor credentials or resume information. It checks fixed HTTPS hosts, no redirects, board slug syntax, account isolation, bounded response sizes, and a persisted one-minute per-source cooldown. Provider limits, expired boards and network errors are reported without inventing results.
4. Results are scored on-device against saved resumes and deduplicated by provider posting identifier, cleaned application URL and title/company/location. Previously applied or skipped records are not blindly reapplied. Job descriptions are limited to 7,000 characters; a feed returns at most its first 350 listings, and the workspace has a 500-job / bounded data limit.
5. **Application queue**: Review a job, approve it for manual application, open the official employer link, complete the form yourself, and record the result. Verification required is a user-set status. Actual application submission and screening answer automation are not implemented.
6. Optional periodic refresh runs in the user's open, active workspace tab, every 15/30/60 minutes. It is paused when the tab is closed, hidden, when the user is editing, or when disabled. It is not a durable server-side scheduler. No recruiter messages or application submissions are sent.
7. LinkedIn, Naukri and Indeed account setup saves local search preferences and provides official manual access/import. It does **not** link those accounts or validate sign-in status. OAuth partner credentials and authorization are required for the actual provider integrations; passwords, cookies and OTPs are never collected.

Documented API references:
- https://docs.greenhouse.io/job-board.html
- https://github.com/lever/postings-api
- https://developers.ashbyhq.com/docs/public-job-posting-api

Run `node scripts/build.mjs && npm test` for Worker request/auth/normalization smoke tests, and `python -m unittest local_backend.test_api -v` for the local API tests. Tests use synthetic provider responses; they do not verify live external feeds or submissions. The new server limits are stored in the `feed_runs` table; the workspace revision mechanism remains unchanged. The portable local implementation has matching read-only APIs.

## Hosted Phase 3: official profile links and server-side discovery

The existing private ChatGPT Site now supports server-side discovery through
`POST /api/background/run` for the signed-in workspace. The server uses only
saved, enabled public ATS feeds; it throttles each feed, matches against saved
resumes, deduplicates jobs and queues eligible opportunities. It uses a lease
and revision comparison to avoid concurrent overwrites. A browser may refresh
the workspace after the run. No application is submitted by this operation.
The separate local FastAPI package continues to use the open-browser scan.

### Account profile linking (not application access)

LinkedIn: request the official **Sign In with LinkedIn using OpenID Connect**
product in your developer app; register
`https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/api/integrations/linkedin/callback`.
Set runtime `LINKEDIN_CLIENT_ID` and secret `LINKEDIN_CLIENT_SECRET`. The
requested scopes are `openid profile email`.

Indeed: obtain approved partner app credentials and register
`https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/api/integrations/indeed/callback`.
Set runtime `INDEED_CLIENT_ID` and secret `INDEED_CLIENT_SECRET`. The
authorization requires only `email` and uses PKCE.

Use native Site runtime environment configuration and redeploy; do not
put credentials in source, chat, browser storage, or resume data.
In Job portals, use **Connect profile** once configuration is present.
The one-use OAuth state expires after ten minutes and is bound to user and
portal. The worker reads the provider profile with the authorized access token
and discards all tokens. The account link is metadata, not job access,
identity verification, or permission to search, apply, email, or DM.
Disconnect removes local metadata; provider-side revocation is separate.

Naukri: partner access has been reported, but the integration still needs the
official job-seeker auth scheme, authorized scopes, API base/endpoints,
request and response schemas, rate limits and sandbox instructions. Do not
guess provider routes, use login credentials, automate restricted portal UI,
or collect verification codes. Implement a provider-specific adapter only
after these are supplied and authorization for the intended operations is
confirmed.

### Public multi-user registration
Anyone can visit the public Site and sign in through the platform's ChatGPT
identity provider. Workspace, resume files, discovery records and portal
links are scoped to the authenticated user ID. A new user starts with an empty
workspace. Signed-in users can run discovery and refresh feeds while the
workspace is open. Shared unattended discovery is disabled; it requires a
separate authenticated scheduler before being reintroduced. No automatic
applications or outreach are implemented.

## Browser-based application assistance (no portal APIs)

The hosted Job portals page includes a ZIP containing a dependency-free Chrome/Edge Manifest V3 extension. Unzip it and use the browser's Load unpacked option. The extension's code is in `browser_extension/`; no paid services or API tokens are required.

For a saved job, select **Prepare application kit** or **Prepare kit**. Review the candidate data, then copy the JSON or download it. Import this kit in the extension while viewing the official application page; it holds only the permitted candidate fields in browser-session storage. The assistant offers click-to-copy fields for job boards including LinkedIn, Naukri, Indeed and custom portals. It intentionally does not read those pages, inject scripts, perform sign-in, or submit applications. Job descriptions can be manually imported into CareerPilot for matching.

Optional generic prefill is limited to an active HTTPS employer-careers page where the user confirms the employer allows automated form filling. The extension denies known major job board domains, skips existing values, non-contact/screening and verification fields, and fills only visible inputs with unambiguous contact/profile labels. It never selects answers, uploads documents, clicks submission controls or changes an application's status. The user reviews, attaches the appropriate resume, completes verification and submits manually. Report the result back to the existing tracker.

Greenhouse, Lever and Ashby discovery continues to use their existing public read-only APIs. No provider application permission has been added, and the extension is not an unattended auto-apply worker. The source and generated ZIP contain no user data, account credentials, or portal tokens.

## Recommended employer-feed setup

The Job portals and Automation center pages include a single-click recommended-feed setup. The curated list includes 12 public ATS boards found through employers' public listings for Bengaluru software/data roles. The control adds missing boards in order, with no duplicate provider/board keys, and honors the existing 12-feed limit. Existing paused or custom feeds are not changed or removed. A manual discovery run in a completely empty workspace first adds the recommended feeds; it never re-enables deliberately paused feeds. No credential or paid service is required to configure the public feeds. Availability of individual API endpoints and job listings changes; a configured feed is not proof that the hosted environment can retrieve it. Existing discovery and submission policy is unchanged.

## ATS checker
Open **ATS checker** from the sidebar or Dashboard. Paste the complete job description
and select a saved resume, upload a PDF/DOCX/TXT (5 MB maximum), or paste resume text.
The tool works entirely in the browser without an AI API; it does not save this
analysis to the server. PDF processing reads up to the first 20 pages; scanned
documents may need OCR or manually pasted text.

The deterministic estimate uses 55 points for recognized job skills (core skills
weighted twice relative to preferred skills), 25 for unique job keyword coverage,
10 for explicit experience evidence, and 10 for readable text and standard resume
sections. Unspecified experience or undetected skill criteria are reallocated to
keyword coverage. Results show matched/missing terms, breakdown and improvement
suggestions. Employer ATS systems differ; this is not a guaranteed or official
ATS score, and keyword presence does not verify experience.
