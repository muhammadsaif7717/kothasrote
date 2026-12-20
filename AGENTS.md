# Story Video Maker — Shared Agent Instructions

This file (`AGENTS.md`) is the **single source of truth** for all AI coding agents working in this workspace (**Antigravity**, **Gemini CLI**, **Claude Code**, **OpenAI Codex**).

## Local Skill Bridge

The `story-video-maker` skill lives at the repository root and is exposed locally to every agent without duplicating files:

| Agent | Instructions File | Skill Discovery Path |
|---|---|---|
| **OpenAI Codex** | `AGENTS.md` | `.codex/skills/story-video-maker/` |
| **Antigravity** | `AGENTS.md` | `.agents/skills/story-video-maker/` |
| **Claude Code** | `CLAUDE.md` (imports `@AGENTS.md`) | `.claude/skills/story-video-maker/` |
| **Gemini CLI** | `GEMINI.md` (imports `@AGENTS.md`) | `.gemini/skills/story-video-maker/` |

All agent skill folders link back to the canonical files at the repo root:
- `SKILL.md` — full workflow and rules
- `references/scene-guide.md` — how to author `story.js` and `extra.js`
- `references/visual-rules.md` — visual quality checklist
- `example/` — sample `script.txt` and `story.js`
- `engine/` — 2D cartoon renderer (`draw.js`, `people.js`, `props.js`, `sets.js`, `stage.html`, `stage.js`)
- `tools/` — CLI pipeline (`video.py`, `align.py`, `render.mjs`, `sound.py`)

**Always read `SKILL.md`, `references/scene-guide.md`, and `references/visual-rules.md` before building a video.**

## Project Rules

1. **Both inputs are mandatory**: Never start drawing or building a video without both:
   - the **script** (pasted text, `.txt`, `.md`, or `.docx`)
   - the **voiceover** (`.mp3`, `.wav`, `.m4a`)
2. **Scope & Script Generation**:
   - **Script & Topic Workflow**: Follow [docs/script_handover.md](docs/script_handover.md) for topic selection (`"Next topic"` → ~10 English-titled short story ideas), Bengali script generation (**200–350 Bengali words**, **1.5–2.5 min**, strictly `< 3 min`, with English `<tag>` expression tags), and separate English **Voice Style Description** (+ `.txt` export in `raw/`).
   - **Video Production**: Never start drawing or building a video until both the finalized script and the user's voiceover (`.mp3`, `.wav`, `.m4a` from Google AI Studio) are provided.
3. **SRT subtitles**: `tools/video.py time` aligns the script to the voiceover and saves row/word timestamps in `timing.js` (using `faster-whisper`/`whisper`/`whisper-cli` if installed, otherwise pause detection). If the user asks for an `.srt` file, generate it from `timing.js` (or speech-to-text output).
4. **Workspace folder conventions**:
   - **`raw/`** — User input materials (script `.txt`/`.md`/`.docx` and voiceover `.mp3`/`.wav`/`.m4a`).
   - **`projects/<slug>/`** — Working & final deliverable directory for each video (never overwrite the skill root). Once verified, keep ONLY the final deliverables inside `projects/<slug>/`:
     - Video file named after the video title (e.g. `<video-title>.mp4`, replacing any `/` or `:` with `-`)
     - `thumb.png` (9:16 thumbnail, 1080x1920 — for Facebook Reels / Shorts)
     - `thumb_16x9.png` (16:9 thumbnail, 1920x1080 — for YouTube long videos)
     - `captions.srt` (SRT subtitles)
     - `posting_details.md` (if requested)
   - **`brand/`** — Channel & page branding assets (`logo.png`, `logo_transparent.png`, `youtube_banner.png`, `facebook_cover.png`).
   - **`docs/`** — Published video tracker (`published_video.xlsx`).
5. **Check dependencies first**: Run `python3 tools/video.py doctor` before the first run. **Ask the user before installing any missing packages** (e.g., `numpy` or optional `faster-whisper`).
6. **Exact script text**: Keep every spoken word from the script in `story.js` `say` fields, in order and unchanged.
7. **Privacy**: Do not store user names, page names, passwords, or keys anywhere except an explicitly requested watermark (`mark`).
8. **Communication**: Reply in the user's language (short and plain), and report honestly what succeeded, what failed, and what was not checked.

## Python Environment

A project virtual environment lives at `.venv/` (created with `uv` on Python 3.12) with `numpy` and `faster-whisper` pre-installed. Always run pipeline commands with `.venv/bin/python` instead of bare `python3`.

## Standard Pipeline

```bash
# 0. Check system readiness
.venv/bin/python tools/video.py doctor

# 1. Create a new video project (never overwrite the repo root)
.venv/bin/python tools/video.py new projects/<story-name> --script <script.txt> --voice <voice.mp3>

# 2. Read references/scene-guide.md and references/visual-rules.md, then author:
#    projects/<story-name>/story.js   (and extra.js for custom sets/props/items)

# 3. Align timing, validate layout, and render storyboard sheets
.venv/bin/python tools/video.py time  projects/<story-name>
.venv/bin/python tools/video.py check projects/<story-name>
.venv/bin/python tools/video.py board projects/<story-name>
#    Optional closer look:
#    .venv/bin/python tools/video.py still projects/<story-name> --row 4,9

# 4. Inspect every board image, fix issues, and show the storyboard to the user
#    (skip waiting if the user asked to render the full video directly).

# 5. Build audio mix and render 9:16 video (ALWAYS 9:16 only; run render in background)
.venv/bin/python tools/video.py sound  projects/<story-name>
.venv/bin/python tools/video.py render projects/<story-name>
.venv/bin/python tools/video.py verify projects/<story-name>
#    Keep final deliverables inside projects/<slug>/:
#    1. <Video Title>.mp4 (1080x1920, 9:16)
#    2. thumb.png (1080x1920, 9:16) and thumb_16x9.png (1920x1080, 16:9) high-CTR Bengali thumbnails
#    3. captions.srt (synced SRT subtitles)
#    4. posting_details.md (one-click copy blocks: 1 YouTube SEO Title, SEO Description with timestamps + hashtags, video-specific YouTube Tags, short Pinned Comment, SEO Facebook Caption)
#
#    Post-generation cleanup: remove intermediate build files and raw/ contents, keeping only the final deliverables in projects/<slug>/ until published/done.
```

## Auto-Publishing (YouTube & Facebook)

- **Channel Config**: `channel_config.json` holds `youtube_channel_id`, `facebook_business_id`, and `facebook_asset_id` for this Bengali story channel.
- **Published Tracker & Drive Sync**: `docs/published_video.xlsx` (sheet `Published Videos`, columns `Title`, `Date`, `Time`, `Pinned Comment`) tracks all published/scheduled videos **newest-first at Row 2**. Default daily publish schedule is **2 videos/day (`12:00 PM` & `07:00 PM` BD time)**, auto-detecting the next slot from Row 2. Check it before starting a new story, and after inserting each newly published/scheduled video at Row 2 once confirmed, **sync to Google Drive** (`gdrive mutate update 1hzysuYfnSWqJGQO91UVB9PYpSsNJgU3- /Users/saif/KothaSrote/docs/published_video.xlsx`).
- **Publisher Bridge**: `tools/publisher_pro_mcp.py` + `ext/` (Chrome extension `"KothaSrote Publisher"`, WebSocket `ws://127.0.0.1:47833`) natively parses `projects/<slug>/posting_details.md`, `projects/<slug>/thumb.png` (Facebook Reels), `projects/<slug>/thumb_16x9.png` (YouTube), `projects/<slug>/captions.srt`, and `projects/<slug>/<Video Title>.mp4`.
- **Permission-Gated**: NEVER upload/publish without explicit user permission, and always STOP before clicking the final Publish/Schedule button so the user can review.

## Updating Instructions

When changing shared workflow rules or conventions, edit **`AGENTS.md` only**. Keep `CLAUDE.md` and `GEMINI.md` as thin pointers so all agents stay in sync.
