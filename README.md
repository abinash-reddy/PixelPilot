# PixelPilot AI — Prompt-to-UI Design Agent

PixelPilot AI is a full-stack prompt-to-UI design studio built with Next.js (App Router), TypeScript, Tailwind CSS, the official Google Gemini SDK (`@google/genai`), and Supabase (Auth, PostgreSQL with Row Level Security, and private Storage).

A user enters a natural-language product prompt and receives a structured UX plan, sitemap, design system tokens, low-fidelity wireframes, high-fidelity coordinated screens, an automated design critique, and natural-language iterative refinement inside an interactive design canvas.

---

## Core Architecture

- **AI Pipeline (`src/lib/gemini/`, `src/lib/pipeline/`)**
  - Uses the official `@google/genai` SDK via the Interactions API (`ai.interactions.create`) with strict JSON Schema output and runtime Zod validation (`src/lib/schemas/`).
  - Seven orchestrated stages:
    1. **Requirement Analyzer** — extracts project name, app type, platform, target audience, user goals, features, and required screens.
    2. **UX Planner** — generates personas, user journeys, navigation pattern, sitemap, and accessibility notes.
    3. **Design System Generator** — generates color palette, typography, radii, shadows, and component styles.
    4. **Wireframe Generator** — produces structured low-fidelity screen layouts.
    5. **High-Fidelity UI Generator** — upgrades wireframes with design tokens, realistic content, and image prompts.
    6. **Design Critic** — audits visual consistency, hierarchy, accessibility, and navigation clarity.
    7. **Design Refinement** — applies targeted natural-language edits to selected or relevant screens while preserving unrelated screens.
  - **Image Generation**: Generates asset imagery via `GEMINI_IMAGE_MODEL` and stores assets privately in Supabase Storage (`design-assets` bucket), falling back gracefully to placeholders if disabled or quota-limited.
- **Controlled Component Renderer (`src/components/renderer/`)**
  - Maps validated component specifications (`header`, `navbar`, `sidebar`, `hero`, `search`, `tabs`, `grid`, `list`, `card`, `form`, `input`, `button`, `table`, `chart`, `progress`, `modal`, `image`, `text`, `footer`, etc.) to real React components.
  - Never executes model-generated JavaScript or raw HTML; unsupported component types render a safe fallback.
- **Interactive Design Studio (`src/components/studio/`)**
  - Multi-screen artboard canvas with zoom/pan, device frame previews, wireframe/hi-fi fidelity toggle, properties inspector, live design token editor, AI refinement composer, version history comparison/restore, and undo/redo.
- **Exports (`src/lib/export/`)**
  - Individual screen PNGs (`html-to-image`), full project preview bundle (ZIP), design tokens JSON, CSS custom properties, Design Specification Markdown, and Project Brief PDF (`jspdf`).

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials. **Never commit `.env.local` or any secrets.**

| Variable | Scope | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server only | Google Gemini API key (never prefix with `NEXT_PUBLIC_`). |
| `GEMINI_TEXT_MODEL` | Server only | Text model for structured outputs (e.g. `gemini-3.5-flash` or `gemini-flash-latest`). |
| `GEMINI_IMAGE_MODEL` | Server only | Image-capable Gemini model (e.g. `gemini-3.1-flash-lite-image`). |
| `GEMINI_IMAGE_ENABLED` | Server only | Set to `false` to skip image generation and use placeholders (`true` by default). |
| `GEMINI_TIMEOUT_MS` | Server only | Per-attempt model timeout in ms (default `90000`, range `5000`–`280000`). |
| `GEMINI_MAX_RETRIES` | Server only | Bounded retries for transient failures/schema retries (default `2`, range `0`–`5`). |
| `GEMINI_CONCURRENCY` | Server only | Concurrent screen generation workers (default `3`, range `1`–`8`). |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Your Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Client & Server | Supabase publishable/anon key (also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY`). |
| `NEXT_PUBLIC_SITE_URL` | Client & Server | Canonical app URL (e.g. `http://localhost:3000` locally). |
| `RATE_LIMIT_GENERATIONS_PER_HOUR` | Server only | Durable per-user hourly generation limit in Postgres (default `20`). |

---

## Supabase Configuration & Migrations

1. **Database Schema & RLS (`supabase/migrations/20261217000000_init.sql`)**
   - Creates `profiles`, `projects`, `prompts`, `ux_plans`, `design_systems`, `screens`, `screen_versions`, `design_assets`, `generation_runs`, and the private `design-assets` storage bucket.
   - Enforces Row Level Security (RLS) on all tables and storage objects so users can only access their own data.
2. **Apply Migrations**
   - **Local Supabase** (requires Docker + Supabase CLI):
     ```bash
     npm run db:start
     npm run db:reset
     ```
   - **Hosted Supabase**: Link your project with `supabase link --project-ref <ref>` and run `supabase db push`, or run the SQL in `supabase/migrations/20261217000000_init.sql` in the Supabase SQL Editor.
3. **Auth Redirect URLs**
   - In Supabase Auth settings, add `http://localhost:3000/auth/callback` (and your production URL `https://<your-domain>/auth/callback`) to Redirect URLs.

---

## Local Development

```bash
npm install
cp .env.example .env.local
# Populate GEMINI_API_KEY and Supabase keys in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Check `/api/health` (or `/api/health?deep=1` to ping Supabase) to verify configuration.

---

## Testing

- **Typecheck & Lint**:
  ```bash
  npm run typecheck
  npm run lint
  ```
- **Unit Tests** (schemas, Gemini service retries/validation, 7-stage pipeline, component renderer, color tokens, exports):
  ```bash
  npm test
  ```
- **Supabase Integration Tests** (auth, RLS isolation, Postgres persistence, version history, private asset storage — requires configured Supabase in `.env.local`):
  ```bash
  npm run test:integration
  ```
- **Live Gemini Probe** (exercises real Gemini API calls — requires `GEMINI_API_KEY` in `.env.local`):
  ```bash
  npm run test:live
  ```
- **End-to-End Tests** (Playwright):
  ```bash
  npm run test:e2e
  ```

---

## Production Build & Vercel Deployment

1. **Verify Production Build Locally**:
   ```bash
   npm run build
   npm start
   ```
2. **Deploy to Vercel**:
   - Push the repository to GitHub (ensure `.env.local` is gitignored and never committed).
   - Import the repository in Vercel.
   - Add all environment variables from `.env.example` in Vercel Project Settings -> Environment Variables (setting `NEXT_PUBLIC_SITE_URL` to your Vercel deployment URL).
   - Long-running generation routes (`/api/projects/[id]/generate`) already configure `export const maxDuration = 300;`.
   - Deploy and verify `GET /api/health?deep=1` returns `200 OK` with `"status": "ok"`.
