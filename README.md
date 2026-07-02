# CodeGuardian

Multi-agent code review: paste a snippet, get back a Qdrant-grounded,
prioritized audit from three specialist agents (Security, Performance,
Best Practices), synthesized into one report.

Built for Google Agent Labs Hackathon 2026 — Problem Statement 4 (Open Innovation).

## Architecture

```
User pastes code
      |
      v
Qdrant retrieval (embedded, local, pre-seeded — no server, no live ingestion)
      |
      v
Security Agent | Performance Agent | Best-Practices Agent   <- run in PARALLEL (asyncio.gather)
      |
      v
Synthesizer Agent -> deduped, severity-ranked report
      |
      v
UI: severity-tagged findings + fix suggestions
```

- **Qdrant**: runs embedded (`qdrant-client(path=...)`), so there's no Qdrant
  Cloud account or API key to set up. Seed data is embedded once at startup.
- **Agents**: Gemini calls with distinct system prompts, dispatched in
  parallel — this is the orchestration layer.
- **No frontend framework**: plain HTML/CSS/JS, served by FastAPI itself.

## 1. Get the one API key you need

Only Gemini requires a key:
1. Go to https://aistudio.google.com/apikey
2. Create a free API key
3. Copy `.env.example` to `.env` and paste the key in as `GEMINI_API_KEY`

You do **not** need a Qdrant account or a Lyzr key for this build — see
architecture notes above.

## 2. Run locally

```bash
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # then edit .env and add your key
uvicorn backend.main:app --reload --port 8000
```

Open http://localhost:8000 — paste code, click Analyze.

First request after startup seeds Qdrant (embeds ~20 entries), so it may take
a few seconds once; every request after that is fast.

## 3. Deploy (free, fast)

**Recommended: Render.com (free web service)**
1. Push this folder to a GitHub repo
2. Render → New → Web Service → connect the repo
3. Build command: `pip install -r requirements.txt`
4. Start command: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
5. Add environment variable `GEMINI_API_KEY` in Render's dashboard
6. Deploy — you'll get a public `https://...onrender.com` URL for the "Deployed demo URL" field

**Backup plan for demo day (do this too, it's 2 minutes):**
Run locally and tunnel it, in case the free-tier host is cold-starting on stage:
```bash
uvicorn backend.main:app --port 8000
# in another terminal:
npx localtunnel --port 8000
```
Keep this as your fallback link, tested beforehand.

## 4. Fill out the submission form

- **Project name / title**: CodeGuardian
- **Problem statement / track**: PS4 — Open Innovation
- **GitHub repository**: link to your pushed repo
- **Deployed demo URL**: your Render URL (or tunnel URL as backup)
- **Project description**: use the "Concept" + "Why it stands out" text you
  already wrote — it's judge-ready as-is.

## Notes on the error-avoidance rules you set

- Qdrant seed data is embedded at startup, not during the live demo (fast, deterministic).
- Input is capped at 200 lines (`MAX_CODE_LINES` in `.env`) — returns a clean 400 error above that, doesn't hang.
- Keep 2-3 known buggy snippets ready (SQL injection, N+1 query, bad exception
  handling) so you know exactly what the demo should show on stage.
- Record a backup demo video once it's working, per your own plan.
