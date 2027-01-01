# Daily News Digest

**A private news reader that turns RSS and Atom feeds into a daily briefing, a personalized feed, and a searchable notebook.**

Daily News Digest groups articles about the same event, ranks the resulting stories, and shows the sources behind them. Start a digest from the reader, see what matters across geopolitics, business, AI, software, and cybersecurity, then save stories or capture quotes for later.

[Features](#what-you-can-do) · [How it works](#how-it-works) · [Tech stack](#tech-stack) · [Run locally](#run-locally) · [Deployment](#deploy-to-vercel)

<p align="center">
  <img src="docs/plans/dzisiaj-mobile/etap-3/test-13-pl-390.png" width="31%" alt="Today in Polish with the morning summary, reading time, and top stories">
  <img src="docs/plans/dzisiaj-mobile/etap-3/analiza-13-pl-390.png" width="31%" alt="Daily analysis with a topic index and expandable source lists">
  <img src="docs/plans/dzisiaj-mobile/etap-3/po-notatka-390.png" width="31%" alt="Adding a personal note from the watchlist with the selected source attached">
</p>

## What you can do

| Screen | What you can do |
| --- | --- |
| **Today** | Fetch news on demand or on a schedule, follow the run's progress, and scan the top stories. Open the full analysis, jump to a topic, or check what to watch next. |
| **News** | Browse a ranked feed by topic, date range, or reading status. Mark stories as read, save them, or leave feedback. Open a story to see its source coverage and read the cached article text when available. |
| **Notebook** | Save a quote or write a note linked to a story. When a watchlist item cites several sources, choose which one to attach to your note. Search notes, quotes, and topics, and filter by note type or research status. |
| **Settings** | Set topic targets and keyword groups, manage RSS/Atom subscriptions, and discover feeds from a website, article, or direct feed URL. Choose how much control to give automated source selection. |

The responsive interface supports Polish and English, with light and dark themes. Access is limited to approved email addresses through Supabase Auth.

## How it works

1. **Fetch and normalize.** A run freezes its source selection for all attempts, fetches RSS/Atom entries, normalizes articles, and groups duplicate or related coverage into persistent story clusters.
2. **Enrich and rank.** The pipeline extracts readable text where available and records the sources behind a story. Editorial and evidence rules determine eligibility. Reader preferences and feedback help rank eligible stories. Recommendation decisions are versioned, and a feed impression counts only after a card stays on screen long enough.
3. **Publish and brief.** The app stores the selected stories in Supabase. Pipeline v2 publishes the feed and a rule-based briefing first, then generates and validates the optional AI briefing in a separate stage. Retries reuse the same source material.
4. **Resume from stored state.** An authenticated reader starts the run with **Fetch news**. Server-side workers advance the stages, and Supabase stores their progress. Vercel Cron advances an existing run. In v2, a Supabase watchdog also wakes the worker when work is due or a stage lease expires.

Source suggestions can stay advisory. Automatic source changes require explicit opt-in and sufficient run history, and newly discovered sources in automatic mode start disabled while they are evaluated.

## Tech stack

| Layer | Technologies and role |
| --- | --- |
| **Reader and API** | Next.js 16 App Router, React 19, TypeScript 5.9, and Node.js 22. Route Handlers and Server Actions serve the reader and run the digest pipeline. |
| **Interface** | Tailwind CSS 4, shadcn/ui on Base UI, and Lucide icons. |
| **Data and access** | Supabase Postgres stores articles, clusters, briefings, preferences, notes, and run state. Supabase Auth handles sessions, and PostgreSQL row-level security (RLS) controls access to reader data. |
| **Optional AI** | NVIDIA API for article previews and summaries. Pipeline v2 can use the OpenAI Responses API for daily briefings, with Zod for structured output validation. |
| **Hosting and jobs** | Vercel hosts the app and runs its daily continuation check. Supabase Cron (`pg_cron`), `pg_net`, and Vault support v2 recovery. |
| **Development and checks** | pnpm workspace, Docker Compose, Vitest, Knip, and GitHub Actions. |

## Run locally

Use Node.js **22.x**, pnpm **10.30.1 or later**, and a Supabase project with Auth and the Data API enabled.

### Set up Supabase

1. Apply every `.sql` file in [the migrations directory](infra/supabase/migrations/) in ascending filename order. The `.sql.example` file is a template for the next step.
2. Create an email/password user in Supabase Auth. Add the same email to `private.allowed_reader_emails` using [the example SQL](infra/supabase/migrations/002_insert_allowed_reader_email.sql.example), and include it in `ALLOWED_READER_EMAILS`.
3. If you use an auth flow that redirects back to the app, allow `http://127.0.0.1:3000/auth/callback` and the corresponding deployed callback URL in Supabase. [Supabase redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls)

Some older migrations rely on Supabase's legacy default table grants. On a fresh project that requires explicit grants, check that the app's `authenticated` and `service_role` clients have the Data API permissions they need. Keep access for signed-in readers scoped by the migration's RLS policies. [Supabase Data API permissions](https://supabase.com/docs/guides/api/securing-your-api)

### Upgrading an existing reader

The Today screen combines successful publications for the Warsaw reporting day. Apply the [daily publication migration](infra/supabase/migrations/20261212063157_daily_publications.sql) before starting this version. Set `READER_TODAY=off` to keep the previous home screen while verifying the new publication records. See the [rollout notes, pilot results and test instructions in Polish](docs/2026-12-12-dzisiaj.md) for the other feature flags and their defaults.

### Start the reader

From the repository root, copy [the environment template](.env.example) into the Next.js app and fill in the values before starting it.

```bash
cp .env.example apps/reader/.env
corepack enable
pnpm install --frozen-lockfile
pnpm dev:reader
```

With Docker Compose, put the environment file in the repository root, fill it in, and start the reader container.

```bash
cp .env.example .env
docker compose up --build reader
```

Open [the local reader](http://127.0.0.1:3000), sign in with the approved account, and select **Fetch news** on the Today screen.

### Environment variables

| Variables | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project URL and client key. |
| `SUPABASE_SERVICE_ROLE_KEY`, `INGEST_SECRET`, `CRON_SECRET` | Required server-side credentials for database access, ingestion, and the digest worker. |
| `ALLOWED_READER_EMAILS` | Comma-separated list of approved email addresses. |
| `NEXT_PUBLIC_APP_URL` | Base URL used by the worker to schedule continuation. Defaults to `http://127.0.0.1:3000`. Set it to the deployed URL on Vercel. |
| `DIGEST_RUN_RETENTION_LIMIT` | Number of finished runs to retain. Defaults to 100. |
| `DIGEST_PIPELINE_V2_ENABLED` | Defaults to `false`. Set it to `true` for new v2 runs after installing and verifying the watchdog. |
| `NVIDIA_API_KEY`, `NVIDIA_API_URL`, `NVIDIA_MODEL`, `NVIDIA_FALLBACK_MODEL` | Optional AI previews and summaries. The template shows the default API endpoint and models. |
| `OPENAI_API_KEY`, `DIGEST_BRIEF_OPENAI_MODEL`, `DIGEST_BRIEF_OPENAI_ENABLED` | Optional OpenAI daily briefings in v2 when AI summaries are enabled in the reader. The model defaults to `gpt-6-luna`. Set `DIGEST_BRIEF_OPENAI_ENABLED=false` to route new briefing jobs to NVIDIA when configured. |

Keep both AI API keys and the server-side credentials out of browser-exposed environment variables. A v2 OpenAI job stores its model and bounded excerpts for up to 20 selected stories so retries use the same inputs. Other OpenAI models need Responses API support for low reasoning effort and JSON Schema outputs. Cost estimates are currently implemented for `gpt-6-luna`.

### Checks

```bash
pnpm test:reader
pnpm typecheck:reader
pnpm build:reader
pnpm knip
```

[Reader CI](.github/workflows/reader-ci.yml) runs a production dependency audit, reader tests, type check, build, and Chromium checks on pull requests and pushes to `main`.

## Deploy to Vercel

1. Apply the Supabase migrations and configure Auth as described above.
2. Import the GitHub repository into Vercel, using the repository root as the project root.
3. Set the required environment variables, with `NEXT_PUBLIC_APP_URL` pointing to the deployed reader. Redeploy after changing variables.
4. Deploy from `main`. [The Vercel configuration](vercel.json) skips builds on other branches.

Vercel Cron calls `GET /api/digest-runs/advance` at **06:00 UTC** each day using `CRON_SECRET`. The endpoint schedules a background check that advances a run if one is active.

### Enable and operate pipeline v2

Enable `pg_cron`, `pg_net`, and Vault in Supabase. Store the same `CRON_SECRET` in Vault, then run [the watchdog installer](infra/supabase/install-digest-watchdog.sql) with the `psql` variables `app_url` (deployed base URL without a trailing slash) and `cron_secret_name` (the secret's name in Vault). Verify the `digest-stage-watchdog-v2` job in Supabase Cron and check its HTTP response during an active run before enabling v2.

The **Retry AI** action reuses the saved input and reruns the briefing and finalization stages. To roll back, disable scheduled editions first, then set `DIGEST_PIPELINE_V2_ENABLED=false` for new runs and keep the v2 schema, worker, and watchdog available until existing v2 runs finish.

### Scheduled editions and iPhone alerts

Apply both edition migrations and reinstall the watchdog above before enabling the shared schedule. Select an authorized operator explicitly. Remove the schedule before revoking that operator’s access. With v2 enabled, run the following against the target database.

```bash
psql "$DATABASE_URL" -v operator_id="$OPERATOR_UUID" -f infra/supabase/install-digest-schedule.sql
```

The scheduler starts v2 at 07:00 and 17:00 Europe/Warsaw, with a 30-minute window if busy. To stop scheduled runs, execute `select cron.unschedule('digest-editions-v2');` before rolling back v2. Manual runs remain available.

For alerts, generate one key pair with `pnpm --dir apps/reader exec web-push generate-vapid-keys`. Set server variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (sensitive) and `VAPID_SUBJECT` (public HTTPS contact URL) and redeploy. Keep the keys stable. On iOS 16.4+ add the deployed reader to the Home Screen, launch from its icon, sign in and enable notifications in Settings. Disable them on that device before sharing it. Signing out alone does not revoke the device subscription.

The watchdog dispatches notifications for saved AI briefings, including manual runs. Each device has one queue entry per run. Transient errors allow three attempts at three-minute intervals within two hours. For offline devices we request up to six hours of storage from the push service. Acceptance by the service does not confirm display on the device. Expired endpoints are removed. Check delivery on a locked iPhone, tap the notification to open the edition, then disable alerts and verify the next edition stays silent.

### Data retention

After enabling `pg_cron`, the maintenance installers configure separate daily jobs. Each processes up to 5,000 rows per table per run. The times below assume the default GMT setting for `cron.timezone`. [pg_cron settings](https://github.com/citusdata/pg_cron#extension-settings)

| Job | Schedule (UTC) | What it removes |
| --- | --- | --- |
| [Digest data maintenance](infra/supabase/install-digest-maintenance.sql) | 03:10 | Temporary stage data after one day for successful runs or seven days for cancelled runs. It also removes unsaved stories without notes 90 days after their last selection, feed events after 180 days, and cron logs after seven days. |
| [Pipeline memory maintenance](infra/supabase/install-pipeline-memory-maintenance.sql) | 03:30 | Unselected recommendation decisions older than 30 days from successful or cancelled runs, plus unused story clusters and unlinked articles older than 90 days. The job skips cleanup while a digest run is queued or running, or while another invocation holds the pipeline memory cleanup lock. |

Saved stories, notes, and frozen briefing inputs are preserved by these jobs. Story clusters linked from preferences, feedback, impressions, snapshots, or selected recommendations are protected by pipeline memory maintenance. PostgreSQL autovacuum makes deleted space reusable. Check Supabase Cron history for job failures.

For stored-text cleanup after parser changes, run `node --env-file=.env scripts/cleanup-text.mjs` from `apps/reader` with the environment file for the intended Supabase project.

## Repository map

| Path | Contents |
| --- | --- |
| [`apps/reader/app`](apps/reader/app/) | Reader screens, authentication, and API routes. |
| [`apps/reader/lib/digest-builder`](apps/reader/lib/digest-builder/) | Fetching, normalization, clustering, enrichment, ranking, and publication stages. |
| [`infra/supabase/migrations`](infra/supabase/migrations/) | Database schema, migrations, and access policies. |
| [`config/rss-sources.json`](config/rss-sources.json) | Bootstrap feed catalog. |
| [`CONTEXT.md`](CONTEXT.md) and [`docs/adr`](docs/adr/) | Domain terminology and architecture decisions. |
