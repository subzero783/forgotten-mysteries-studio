# Forgotten Mysteries Studio — Technical Specification

> **Version:** 1.0 (Pre-Phase 1 Architecture Spec)  
> **Target Hosting:** 100% Vercel-Native (Next.js App Router, Vercel Blob, Vercel Sandbox via `@remotion/vercel`, MongoDB Atlas)  
> **Video Spec:** 1920×1080 (16:9), 30 fps, H.264 `.mp4` with AAC audio

---

## 1. System Overview & Architectural Principles

**Forgotten Mysteries Studio** is a single-repository, end-to-end automated YouTube documentary production web application. It transforms a raw mystery topic and source notes into a scripted, HeyGen-narrated, word-aligned, archivally sourced, hybrid-visual 1080p documentary rendered serverlessly on Vercel and packaged with A/B YouTube launch metadata.

### Hard Constraints
1. **100% Vercel-Native:** No Dockerfiles, no AWS Lambda/S3, no external Express/Render worker servers.
2. **Strict TypeScript:** `tsconfig.json` enforces `"strict": true`. Zero `any` leaks at API/DB/LLM boundaries.
3. **End-to-End Zod Validation:** Every LLM structured output (Step 4 beats, Step 5 metadata), every API request body/query, and every incoming webhook payload is validated with Zod. LLM structured calls automatically retry on parse/validation failure with error-feedback prompting.
4. **No Mocked API Stubs:** Every external integration (LLM, HeyGen, Deepgram, Internet Archive, Library of Congress, Wikimedia Commons, Pixabay, Vercel Blob, `@remotion/vercel`) is implemented against real endpoints with credentials isolated in `.env.local`.
5. **Phase Gate Verification:** Every implementation phase must pass `npx tsc --noEmit` and `npm run build` cleanly before advancing.

---

## 2. End-to-End Pipeline Architecture

```mermaid
flowchart TD
    A["Intake Form (Topic + Source Text)"] --> B["MongoDB: Episode (DRAFT)"]
    B --> C["Step 1-5 LLM Pipeline (/generate-pipeline)"]
    C -->|"Step 1: Research Brief\nStep 2: Outline\nStep 3: Tagged Script\nStep 4: Hybrid Visual Beats JSON\nStep 5: YouTube Metadata JSON"| D["Episode (SCRIPTED)"]
    D --> E["Sanitize Narration + HeyGen API v3 (/heygen)"]
    E --> F["Episode (AVATAR_PENDING)"]
    F -->|"HMAC-SHA256 + x-heygen-event-id\nFast 200 + after() Blob copy"| G["HeyGen Webhook (/webhooks/heygen)"]
    G --> H["Episode (AVATAR_READY) + Blob MP4"]
    H --> I["Deepgram / Whisper Alignment (/align)"]
    I -->|"Word timestamps -> 30fps startFrame/endFrame\nZero gaps, zero overlaps"| J["Archival Fetch (/fetch-archival)\nIA + LoC + Wikimedia + Pixabay"]
    J --> K["Episode (ASSETS_REVIEW)"]
    K -->|"Studio Tab 3: Approve Archival\n+ Upload 4-6 Google Flow Hero Clips (/upload)"| L["Studio Tab 4: Live @remotion/player Preview"]
    L --> M["Detached Render (/api/render)\n@remotion/vercel Sandbox -> Vercel Blob"]
    M -->|"Poll /api/render/progress"| N["Episode (COMPLETED) + Final MP4 + YouTube Pack"]
```

---

## 3. Tech Stack & Dependencies

| Layer | Technology | Notes |
| --- | --- | --- |
| **Framework** | Next.js (App Router), React, TypeScript (`strict: true`) | Initialized via `npx create-video@latest --template vercel` |
| **Styling & UI** | Tailwind CSS, `lucide-react` | Dark documentary-studio aesthetic with high-contrast timeline & preview panes |
| **Database** | MongoDB + Mongoose (`mongoose`) | Cached global connection (`src/lib/db/mongodb.ts`) safe for Vercel serverless cold starts |
| **Storage** | Vercel Blob (`@vercel/blob`) | Direct client uploads (`@vercel/blob/client`) for large Google Flow `.mp4` clips + server uploads for HeyGen mirrors, cached archival assets, SFX/music, and Remotion exports |
| **Video Engine** | `remotion`, `@remotion/player`, `@remotion/vercel`, `@vercel/sandbox`, `@remotion/media-utils` | Pre-bundled Remotion project uploaded into Vercel Sandbox via `addBundleToSandbox` + `renderMediaOnVercel({ detached: true })` |
| **Validation** | `zod` | Shared schemas across API routes, LLM structured outputs, Remotion `inputProps`, and webhooks |
| **LLM** | Google Gemini (`@google/genai`) behind a lightweight `LLMProvider` interface | Single-provider install now, extensible interface for future providers; Zod JSON enforcement + auto-retry |
| **Avatar** | HeyGen API v3 | Text-to-video avatar generation (`POST /v3/videos`, `GET /v3/videos/{id}`) + HMAC-SHA256 webhook verification + `GET /api/episodes/[id]/heygen` manual sync fallback |
| **Transcription** | Deepgram Nova-3 (`@deepgram/sdk` v5+) | Direct URL-based transcription (`new DeepgramClient()` → `client.listen.v1.media.transcribeUrl({ url }, { model: "nova-3" })`) against HeyGen Vercel Blob URL |
| **Archival APIs** | Internet Archive, Library of Congress, Wikimedia Commons, Pixabay | Normalized candidate model with attribution & thumbnail metadata; `cachedBlobUrl` mirroring into Vercel Blob satisfies Pixabay's no-hotlinking / 24-hour URL expiry rule |

---

## 4. Data Model (`src/models/Episode.ts` & `src/models/WebhookEvent.ts`)

### 4.1 Cached MongoDB Connection (`src/lib/db/mongodb.ts`)
Uses a `globalThis.mongooseCache` singleton storing `{ conn, promise }`, preventing connection exhaustion across Vercel serverless invocations and Next.js dev hot reloads. Enforces `bufferCommands: false`.

### 4.2 `Episode` Collection (`src/models/Episode.ts`)

```ts
export type EpisodeStatus =
  | 'DRAFT'
  | 'SCRIPTED'
  | 'AVATAR_PENDING'
  | 'AVATAR_READY'
  | 'ASSETS_REVIEW'
  | 'RENDERING'
  | 'COMPLETED'
  | 'FAILED';

export type VisualSource =
  | 'AVATAR'
  | 'ARCHIVAL_VIDEO'
  | 'ARCHIVAL_IMAGE'
  | 'GOOGLE_FLOW_HERO';

export type AvatarLayout = 'FULLSCREEN' | 'PIP_CORNER' | 'NONE';

export type KenBurnsMotion =
  | 'SLOW_ZOOM_IN'
  | 'SLOW_ZOOM_OUT'
  | 'PAN_LEFT'
  | 'PAN_RIGHT'
  | 'STATIC';
```

#### Document Structure
- **Core Fields:**
  - `title: string` (required, indexed)
  - `topic: string` (required)
  - `relatedVideoTopic: string` (optional — used for end-screen bridge / Step 3 CTA)
  - `sourceText: string` (required — raw research notes / transcripts / articles)
  - `status: EpisodeStatus` (default `'DRAFT'`, indexed)
  - `lastError?: string | null` (diagnostic message if a stage fails)
- **`pipeline` (subdocument):**
  - `step1ResearchBrief: string`
  - `step2Outline: string`
  - `step3FullScript: string` (raw script preserving `[SECTION]`, `[Tone]`, `[SFX]` tags)
  - `cleanNarrationText: string` (sanitized script ready for HeyGen TTS)
  - `step5Metadata: Step5Metadata | null`:
    - `abPairs: Array<{ title: string; thumbnailText: string; thumbnailConcept?: string }>` (exactly 3 A/B pairs; `title` < 60 chars, `thumbnailText` 2–4 ALL CAPS words)
    - `backupTitles: string[]` (exactly 2 backup titles, each < 60 chars)
    - `description: string` (formatted YouTube description with chapters & source links)
    - `chapters: Array<{ timestamp: string; label: string }>` (automatically synced to real `MM:SS` start times of each unique `sectionName` after `/align`)
    - `tags: string[]` (20–25 tags; validated so comma-joined length < 500 characters)
    - `thumbnailPrompt: string` (primary high-CTR documentary thumbnail generation prompt with no readable text)
- **`heygen` (subdocument):**
  - `videoId: string | null` (sparse unique index for fast webhook lookup)
  - `avatarId: string | null`
  - `voiceId: string | null`
  - `status: 'IDLE' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED'`
  - `videoUrl: string | null` (ephemeral HeyGen signed URL)
  - `blobUrl: string | null` (permanent Vercel Blob mirror URL used by Remotion & Player)
  - `durationSeconds: number | null`
  - `error: string | null`
- **`transcript` (subdocument):**
  - `provider: 'deepgram' | null`
  - `fullText: string`
  - `words: Array<{ word: string; startMs: number; endMs: number }>`
- **`beats` (ordered subdocument array generated from Hybrid Step 4 JSON):**
  - `beatIndex: number` (0-based sequential)
  - `sectionName: string`
  - `narratorText: string` (exact spoken segment for alignment)
  - `sfxCue: string | null`
  - `mood: string`
  - `visualSource: VisualSource`
  - `avatarLayout: AvatarLayout`
  - `lowerThirdText: string | null`
  - `archivalSearch: { primaryQuery: string; fallbackQuery: string; preferredRepo: 'INTERNET_ARCHIVE' | 'LOC' | 'WIKIMEDIA' | 'PIXABAY' | 'ANY' } | null`
  - `kenBurnsMotion: KenBurnsMotion`
  - `googleFlow: { imagePrompt: string; animationPrompt: string } | null`
  - `candidates: Array<{ url: string; thumbnailUrl: string; sourceRepo: string; title: string; mediaType: 'image' | 'video'; attribution: string }>`
  - `selectedAssetUrl: string | null` (approved archival URL or uploaded Google Flow Blob URL)
  - `cachedBlobUrl: string | null` (Vercel Blob mirror of approved archival media for render reliability)
  - `startFrame: number` (30fps integer, inclusive)
  - `endFrame: number` (30fps integer, exclusive)
- **`render` (subdocument):**
  - `sandboxId: string | null`
  - `cmdId: string | null`
  - `progress: number` (0–100)
  - `stage: 'IDLE' | 'STARTING' | 'RENDERING' | 'DONE' | 'ERROR' | 'EXPIRED'`
  - `outputBlobUrl: string | null`
  - `error: string | null`
  - `startedAt: Date | null`
  - `completedAt: Date | null`
- **Timestamps:** `createdAt`, `updatedAt` (Mongoose `timestamps: true`)

### 4.3 `WebhookEvent` Collection (`src/models/WebhookEvent.ts`)
Guarantees strict idempotency for HeyGen webhook deliveries:
- `eventId: string` (unique index, stores `x-heygen-event-id`)
- `source: 'heygen'`
- `eventType: string`
- `receivedAt: Date` (TTL index of 30 days to keep collection lean)

---

## 5. Folder Architecture

```text
forgotten-mysteries-studio/
├── docs/
│   └── SPEC.md
├── public/
│   └── audio/                         # Optional default film-grain/ambient cues if bundled
├── src/
│   ├── app/
│   │   ├── layout.tsx                 # Dark documentary studio shell + navigation
│   │   ├── page.tsx                   # Episodes Dashboard + New Episode intake form
│   │   ├── episodes/
│   │   │   └── [id]/
│   │   │       └── page.tsx           # 5-Tab Studio Workspace
│   │   └── api/
│   │       ├── episodes/
│   │       │   ├── route.ts           # GET list, POST create episode
│   │       │   └── [id]/
│   │       │       ├── route.ts       # GET, PATCH, DELETE episode
│   │       │       ├── generate-pipeline/route.ts
│   │       │       ├── heygen/route.ts
│   │       │       ├── align/route.ts
│   │       │       └── fetch-archival/route.ts
│   │       ├── webhooks/
│   │       │   └── heygen/route.ts
│   │       ├── upload/route.ts        # Vercel Blob upload (client token + direct)
│   │       └── render/
│   │           ├── route.ts           # Start detached @remotion/vercel render
│   │           └── progress/route.ts  # Poll getRenderProgress & stop sandbox
│   ├── components/
│   │   ├── dashboard/                 # Episode cards, status badges, New Episode modal/form
│   │   └── studio/                    # Tab 1..5 modular workspace components
│   │       ├── StudioWorkspace.tsx
│   │       ├── TabScriptPrompts.tsx   # Tab 1: Pipeline runner, script & prompts viewer/editor
│   │       ├── TabHeyGenSync.tsx      # Tab 2: Narration sanitizer, HeyGen trigger, aligner
│   │       ├── TabVisualWorkbench.tsx # Tab 3: Beat cards, archival picker, Flow uploader
│   │       ├── TabLivePreview.tsx     # Tab 4: @remotion/player live 30fps preview
│   │       └── TabRenderExport.tsx    # Tab 5: Render progress, MP4 download, YouTube pack
│   ├── lib/
│   │   ├── db/
│   │   │   └── mongodb.ts             # Serverless-safe cached Mongoose connector
│   │   ├── validation/
│   │   │   ├── episode.ts             # Zod schemas for Episode CRUD & beat edits
│   │   │   ├── pipeline.ts            # Zod schemas for Step 4 Beats & Step 5 Metadata
│   │   │   ├── heygen.ts              # Zod schemas for HeyGen request & webhook payloads
│   │   │   └── render.ts              # Zod schemas for Remotion inputProps & render API
│   │   ├── prompts/
│   │   │   ├── step1Research.ts
│   │   │   ├── step2Outline.ts
│   │   │   ├── step3Script.ts
│   │   │   ├── step4HybridBeats.ts    # 55% Archival / 25% Avatar / max 4-6 Google Flow Hero
│   │   │   └── step5Metadata.ts
│   │   └── services/
│   │       ├── llm.ts                 # Text + Zod-validated structured JSON w/ auto-retry
│   │       ├── scriptSanitizer.ts     # Strips [SECTION]/[Tone]/[SFX], preserves natural pacing
│   │       ├── heygen.ts              # HeyGen v3 API client + HMAC verification helper
│   │       ├── transcribe.ts          # Deepgram Nova-3 / Whisper word-level timestamps
│   │       ├── alignment.ts           # Deterministic word-to-beat 30fps frame aligner
│   │       ├── blob.ts                # Vercel Blob mirror & upload helpers
│   │       └── archival/
│   │           ├── types.ts
│   │           ├── internetArchive.ts
│   │           ├── loc.ts
│   │           ├── wikimedia.ts
│   │           ├── pixabay.ts
│   │           └── index.ts           # Aggregator + fallback + deduplication
│   ├── models/
│   │   ├── Episode.ts
│   │   └── WebhookEvent.ts
│   └── remotion/
│       ├── index.ts                   # registerRoot(RemotionRoot)
│       ├── Root.tsx                   # Composition registration + dynamic calculateMetadata
│       ├── DocumentaryComposition.tsx # Master 30fps timeline compositor
│       └── components/
│           ├── AvatarLayer.tsx        # FULLSCREEN / PIP_CORNER / NONE with rounded frame
│           ├── ArchivalKenBurns.tsx   # Smooth scale/pan interpolation for archival stills & video
│           ├── FlowHeroClip.tsx       # Cinematic Google Flow hero clip layer w/ transitions
│           ├── LowerThirdCitation.tsx # Documentary citation bar animation
│           ├── FilmGrainOverlay.tsx   # Subtle procedural vintage film grain & vignette
│           └── AudioTrack.tsx         # Master HeyGen audio + optional ducked bed & SFX cues
├── .env.example
├── .gitignore
├── next.config.ts
├── remotion.config.ts
├── package.json
└── tsconfig.json
```

---

## 6. Core Algorithms & Service Contracts

### 6.1 LLM Pipeline & Zod Retry (`src/lib/services/llm.ts`)
- **Text Generation (`generateText`):** Used for Step 1 (Research Brief), Step 2 (Outline), and Step 3 (Full Script).
- **Structured JSON Generation (`generateStructuredJson<T>`):** Used for Hybrid Step 4 (Beats array) and Step 5 (YouTube Metadata).
  1. Requests strict JSON output from the model.
  2. Extracts/parses JSON and validates with `schema.safeParse(data)`.
  3. **Custom Step 4 Guardrails enforced in Zod:**
     - Sequential 0-based `beatIndex` (`0..N-1`).
     - At most `6` beats with `visualSource === 'GOOGLE_FLOW_HERO'` (target 4–6; validated).
     - **No back-to-back `GOOGLE_FLOW_HERO` beats** (`beats[i].visualSource === 'GOOGLE_FLOW_HERO' && beats[i-1].visualSource === 'GOOGLE_FLOW_HERO'` rejected).
     - `GOOGLE_FLOW_HERO` beats must provide non-null `googleFlow: { imagePrompt, animationPrompt }` and `archivalSearch: null`.
     - `ARCHIVAL_IMAGE` and `ARCHIVAL_VIDEO` beats must provide non-null `archivalSearch` and `googleFlow: null`.
     - `AVATAR` beats must have `archivalSearch: null` and `googleFlow: null`.
  4. **Custom Step 5 Guardrails enforced in Zod:**
     - Exactly 3 A/B pairs (`title`, `thumbnailText`, optional `thumbnailConcept`), 2 backup titles.
     - `tags.join(',').length < 500`.
  5. **Auto-Retry:** On JSON syntax error or Zod validation failure, retries up to `3` times, appending the exact `ZodError` issues to the retry prompt so the LLM self-corrects deterministically.
- **Route Execution Strategy (`/api/episodes/[id]/generate-pipeline`):**
  - Supports running the full chain (`1 → 2 → 3 → 4 → 5`) or starting from a specific step (`startStep?: 1 | 2 | 3 | 4 | 5`) so users can regenerate Step 4 or Step 5 without re-paying for Steps 1–3.
  - Persists each completed step to MongoDB immediately after it succeeds so partial progress is never lost.
  - Configured with `export const maxDuration = 300;` for Vercel Serverless/Fluid Compute compatibility.

### 6.2 Script Sanitization (`src/lib/services/scriptSanitizer.ts`)
Converts `step3FullScript` into `cleanNarrationText` for HeyGen:
- Strips bracketed stage/production cues: `[SECTION: ...]`, `[Tone: ...]`, `[SFX: ...]`, `[PAUSE]`, `[B-ROLL: ...]`, markdown headers (`# ...`), and speaker labels (`NARRATOR:`).
- Normalizes ellipses/em-dashes and collapses extra whitespace so TTS prosody remains natural and consistent with beat `narratorText`.

### 6.3 HeyGen Integration & Webhook Security
1. **`POST /api/episodes/[id]/heygen` & `GET /api/episodes/[id]/heygen`:**
   - `POST` sanitizes `step3FullScript` (or uses user-edited `cleanNarrationText`), calls HeyGen API v3 (`POST https://api.heygen.com/v3/videos`) at `1080p` / `16:9` with `avatar_id`, optional `voice_id`, `title`, optional `engine` (`HEYGEN_ENGINE`), and `callback_id: episode._id.toString()`, stores `heygen.videoId`, sets `heygen.status = 'PENDING'`, and updates `episode.status = 'AVATAR_PENDING'`.
   - `GET` provides a manual "Sync Status" polling fallback (ideal for local development without webhook tunnels): queries `GET https://api.heygen.com/v3/videos/{videoId}`, mirrors the completed `.mp4` to Vercel Blob if ready, and updates `Episode.heygen` and `Episode.status`.
2. **`POST /api/webhooks/heygen` (`export const maxDuration = 300;`):**
   - Configured with `export const maxDuration = 300;` so `after()` has ample time to stream large HeyGen `.mp4` files to Vercel Blob without timing out.
   - Reads **raw body bytes** (`Buffer.from(await req.arrayBuffer())`) prior to JSON parsing.
   - Verifies the `signature` header against `crypto.createHmac('sha256', HEYGEN_WEBHOOK_SECRET).update(rawBuffer).digest('hex')` using `crypto.timingSafeEqual`. Returns `401` on mismatch.
   - Checks `x-heygen-event-id` against `WebhookEvent` collection (atomic `insertOne` / duplicate key `11000` check). If already processed, immediately returns `200 OK`.
   - Uses Next.js `after()` (from `next/server`) to return a fast `200 OK` within milliseconds while running the background task:
     - On `avatar_video.success`: streams the HeyGen `.mp4` from `event_data.url` directly into Vercel Blob (`episodes/${episodeId}/heygen-${videoId}.mp4`), updates `heygen.videoUrl`, `heygen.blobUrl`, `heygen.status = 'COMPLETED'`, and sets `episode.status = 'AVATAR_READY'`.
     - On `avatar_video.fail`: records error in `heygen.error` and `episode.status = 'FAILED'`.

### 6.4 Word-Level Transcription & Deterministic 30fps Beat Alignment (`src/lib/services/alignment.ts`)
Given `transcript.words: Array<{ word, startMs, endMs }>` (from Deepgram Nova-3 URL-based transcription against `heygen.blobUrl`) and `beats: Beat[]`:
1. Normalize both transcript words and each beat's `narratorText` tokens (lowercase, strip punctuation, expand contractions consistently).
2. Run a monotonic Needleman-Wunsch / sliding-window dynamic alignment matching each beat's token span onto the transcript word index sequence `[wStart, wEnd]`.
3. Handle edge cases gracefully (transcription typos, skipped filler words, or slightly edited scripts) by bounding searches between neighboring anchor matches and falling back to proportional character-length interpolation only for unmatched spans.
4. **30fps Conversion with Zero Gaps & Zero Overlaps:**
   - `totalFrames = Math.max(1, Math.ceil((audioDurationMs / 1000) * 30))`.
   - Beat `0` always starts at `startFrame = 0`.
   - For beat `i > 0`, `beat[i].startFrame = beat[i - 1].endFrame`.
   - Each beat's `endFrame` is computed from `Math.round((matchedEndMs / 1000) * 30)`, clamped to `>= startFrame + 15` (minimum 0.5s beat floor) while preserving total duration.
   - The final beat `N - 1` is snapped cleanly to `endFrame = totalFrames`.
   - **Invariant verified by unit tests:** `beat[0].startFrame === 0`, `beat[i].endFrame === beat[i+1].startFrame`, `beat[N-1].endFrame === totalFrames`, and `beat[i].endFrame > beat[i].startFrame` for every `i`.
5. **Automatic Chapter Timestamp Sync (`syncChaptersFromBeats`):**
   - After frame alignment completes, computes the real `MM:SS` start time of each unique `sectionName` (first beat of each section in order, with the first section anchored at `00:00`).
   - Automatically updates `pipeline.step5Metadata.chapters` and rewrites the Chapters block inside `pipeline.step5Metadata.description` so Tab 5's YouTube Launch Pack always reflects exact aligned timestamps.

### 6.5 Multi-Repository Archival Fetcher (`src/lib/services/archival/`)
For every beat with `visualSource` in `['ARCHIVAL_IMAGE', 'ARCHIVAL_VIDEO']`:
- Queries preferred repo first (plus complementary repos in parallel with per-provider timeouts):
  1. **Internet Archive** (`https://archive.org/advancedsearch.php` + metadata endpoint) — public-domain newsreels, historical films, books/photographs.
  2. **Library of Congress** (`https://www.loc.gov/search/?fo=json`) — high-resolution historical prints, maps, newspapers, photographs.
  3. **Wikimedia Commons** (`https://commons.wikimedia.org/w/api.php` with `generator=search` + `prop=imageinfo`) — historical portraits, documents, locations with attribution metadata.
  4. **Pixabay** (`https://pixabay.com/api/` & `/api/videos/` using `PIXABAY_API_KEY`) — atmospheric B-roll video/stills when primary historical queries are sparse. Selected Pixabay assets are mirrored into Vercel Blob (`cachedBlobUrl`) to satisfy Pixabay's no-hotlinking / 24-hour URL expiry rule.
- Automatically executes `archivalSearch.fallbackQuery` if `primaryQuery` yields fewer than 3 candidates.
- Normalizes all items into `{ url, thumbnailUrl, sourceRepo, title, mediaType, attribution }`, deduplicates by URL, and auto-selects the top valid candidate if `selectedAssetUrl` is null (while letting the producer swap in Tab 3).

### 6.6 Remotion Documentary Engine & `@remotion/vercel` Render Pipeline
- **Composition ID:** `ForgottenMysteriesDoc` (`1920x1080`, `30fps`).
- **`calculateMetadata`:** Dynamically sets `durationInFrames` from the final beat's `endFrame` (or HeyGen `durationSeconds * 30`).
- **Layer Stack (bottom to top):**
  1. **Visual Base Layer (per-beat `<Sequence from={beat.startFrame} durationInFrames={beat.endFrame - beat.startFrame}>`):**
     - `AVATAR` (`FULLSCREEN`): Fullscreen `<AvatarLayer>` synced to global episode time (`startFrom={beat.startFrame}`).
     - `ARCHIVAL_IMAGE` / `ARCHIVAL_VIDEO`: `<ArchivalKenBurns>` applying deterministic `interpolate()` transforms (`SLOW_ZOOM_IN`, `SLOW_ZOOM_OUT`, `PAN_LEFT`, `PAN_RIGHT`, `STATIC`) with subtle crossfade entry.
     - `GOOGLE_FLOW_HERO`: `<FlowHeroClip>` rendering the uploaded Vercel Blob `.mp4` (muted, looped/trimmed smoothly to beat duration).
  2. **Avatar PiP Layer:** When `beat.avatarLayout === 'PIP_CORNER'`, renders `<AvatarLayer mode="PIP_CORNER">` (styled documentary frame in bottom-right corner with subtle shadow/border), staying perfectly frame-synced with the master narration track.
  3. **Lower-Third Citation Layer:** `<LowerThirdCitation>` slides in/out with eased opacity + translateX whenever `beat.lowerThirdText` is present.
  4. **Atmospheric Overlay:** `<FilmGrainOverlay>` renders subtle documentary vignette + animated film grain at low opacity (`0.06–0.10`) without hurting render performance.
  5. **Master Audio Track:** `<AudioTrack>` plays the continuous HeyGen `.mp4` audio track from frame 0 to `durationInFrames` (guaranteeing seamless voiceover across all visual cuts, PiP toggles, and archival beats), plus optional ducked ambient bed and `[SFX]` cue triggers.
- **Detached Serverless Rendering (`/api/render` & `/api/render/progress`):**
  - Pre-builds the Remotion bundle during `npm run build` (e.g., `remotion bundle src/remotion/index.ts --out-dir=.remotion-bundle` or template default configured in `next.config.ts` `outputFileTracingIncludes` so the bundle ships with the Vercel route).
  - `POST /api/render`: validates episode readiness (HeyGen `blobUrl` exists, all beats have valid frames, all required visual assets exist), **runs a pre-flight check to mirror any uncached selected archival assets into Vercel Blob (`beat.cachedBlobUrl`)** before creating the sandbox, then calls `createSandbox()` → `addBundleToSandbox()` → `renderMediaOnVercel({ detached: true, vercelBlob: { blobToken, access: 'public' } })`, persists `sandboxId` & `cmdId` on `Episode.render`, sets `status = 'RENDERING'`.
  - `GET /api/render/progress?episodeId=...`: calls `getRenderProgress({ sandboxId, cmdId })`, updates `Episode.render.progress` & `stage`, stops the sandbox (`Sandbox.get({ sandboxId }).stop()`) upon `done` or `error`, and on `done` persists `outputBlobUrl` and sets `Episode.status = 'COMPLETED'`.

---

## 7. Studio UI — 5-Tab Workspace (`/episodes/[id]`)

1. **Dashboard (`/`):**
   - Episode list with status pills, duration, beat count, last updated timestamp, and quick actions (Open Studio, Delete).
   - "New Episode" intake form: `title`, `topic`, `relatedVideoTopic`, and `sourceText`.
2. **Tab 1 — Script & Prompts:**
   - One-click "Run Full Pipeline (Steps 1→5)" plus per-step re-run controls.
   - Collapsible/tabbed editors for Step 1 Research Brief, Step 2 Outline, Step 3 Tagged Script, and Step 4 Beats JSON summary (showing visual ratio breakdown: % Archival / % Avatar / # Flow Hero clips).
3. **Tab 2 — HeyGen & Sync:**
   - Editable `cleanNarrationText` (with "Re-sanitize from Step 3" button), `avatarId` & `voiceId` selectors/inputs.
   - "Generate HeyGen Avatar" trigger, live status polling/refresh, embedded HeyGen Blob video player once ready.
   - "Transcribe & Align Beats (30fps)" trigger displaying transcript word count, total frames, and beat timeline verification badge (zero gaps/overlaps).
4. **Tab 3 — Visual Workbench:**
   - Filterable beat timeline (`All`, `Archival`, `Avatar`, `Google Flow Hero`, `Missing Asset`).
   - Bulk "Auto-Fetch All Archival Beats" button.
   - Per-beat card: displays `narratorText`, timecode (`MM:SS`), `visualSource`, `avatarLayout`, `kenBurnsMotion`, `lowerThirdText`, archival candidate gallery (click to select or re-query custom search term), and for `GOOGLE_FLOW_HERO` beats: copyable `imagePrompt` + `animationPrompt` with drag-and-drop direct Vercel Blob `.mp4` uploader.
5. **Tab 4 — Live Player Preview:**
   - Embedded `@remotion/player` rendering `DocumentaryComposition` live in the browser at 30fps with real HeyGen Blob audio, archival imagery/video, Ken Burns motion, PiP avatar, lower thirds, and film grain.
   - Clickable beat-jump scrubber so the producer can jump straight to any beat's `startFrame`.
6. **Tab 5 — Render & YouTube Pack:**
   - Pre-flight readiness checklist (HeyGen Blob ready, aligned frames valid, all archival & Flow beats have selected assets).
   - "Render Final 1080p MP4 on Vercel" button with live progress bar polling `/api/render/progress`, final video player, and direct Download MP4 link.
   - Complete Step 5 YouTube Launch Pack with one-click Copy buttons for the 3 A/B Title+Thumbnail pairs, 2 backup titles, formatted description with chapters, `<500` char tag block (with live char counter), and thumbnail generation prompt.

---

## 8. Environment Variables (`.env.example`)

```env
# Database
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/forgotten-mysteries?retryWrites=true&w=majority

# Vercel Blob Storage
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...

# LLM Provider (Google Gemini via @google/genai)
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-pro

# HeyGen API v3 & Webhooks
HEYGEN_API_KEY=...
HEYGEN_WEBHOOK_SECRET=whsec_...
HEYGEN_DEFAULT_AVATAR_ID=...
HEYGEN_DEFAULT_VOICE_ID=
# HEYGEN_ENGINE=

# Speech-to-Text Alignment (Deepgram Nova-3 URL-based transcription)
DEEPGRAM_API_KEY=...

# Archival Media APIs
PIXABAY_API_KEY=...
# (Internet Archive, Library of Congress, and Wikimedia Commons require no key; set contact User-Agent)
ARCHIVAL_USER_AGENT=ForgottenMysteriesStudio/1.0 (mailto:studio@example.com)

# App / Vercel Sandbox
NEXT_PUBLIC_APP_URL=http://localhost:3000
VERCEL_OIDC_TOKEN=
```

---

## 9. Security & Reliability Guardrails
- Strict `.gitignore` excluding `.env*` (except `.env.example`), `.next/`, `.remotion-bundle/`, `node_modules/`, and build artifacts.
- HeyGen webhooks verified via raw-body HMAC-SHA256 + `crypto.timingSafeEqual` + `WebhookEvent` deduplication.
- Vercel Blob client uploads (`/api/upload`) restricted by MIME type (`video/mp4`, `video/webm`, `image/jpeg`, `image/png`, `image/webp`, `audio/mpeg`, `audio/wav`) and maximum file size.
- External archival URLs validated (`https://` only) and gracefully handled in Remotion (`onError` fallback + optional "Cache to Blob" action for flaky archival servers so Remotion renders never fail mid-render due to third-party rate limits).
