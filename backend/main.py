from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend import config
from backend.qdrant_store import ensure_seeded, retrieve_similar
from backend.agents import run_specialist_agents, synthesize


@asynccontextmanager
async def lifespan(app: FastAPI):
    if config.GEMINI_API_KEY:
        ensure_seeded()  # embeds + upserts seed data once, on startup, not during demo
    else:
        print("WARNING: GEMINI_API_KEY not set. Set it in .env before running a real demo.")
    yield


app = FastAPI(title="CodeGuardian", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    code: str


@app.post("/api/analyze")
async def analyze(req: AnalyzeRequest):
    if not config.GEMINI_API_KEY:
        raise HTTPException(500, "Server missing GEMINI_API_KEY. Add it to .env and restart.")

    code = req.code.strip()
    if not code:
        raise HTTPException(400, "No code provided.")

    line_count = len(code.splitlines())
    if line_count > config.MAX_CODE_LINES:
        raise HTTPException(
            400,
            f"Code too long ({line_count} lines). Limit is {config.MAX_CODE_LINES} lines "
            "to keep analysis latency predictable during the demo.",
        )

    retrieved = retrieve_similar(code, top_k=5)
    raw = await run_specialist_agents(code, retrieved)
    synthesized = await synthesize(raw["findings"], code)

    return {
        "retrieved_context": retrieved,
        "raw_finding_count": len(raw["findings"]),
        "summary": synthesized.get("summary", ""),
        "findings": synthesized.get("findings", []),
        "fixed_code": synthesized.get("fixed_code", ""),
    }


@app.get("/api/health")
async def health():
    return {"status": "ok", "gemini_key_set": bool(config.GEMINI_API_KEY)}


# Serve the frontend
app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
async def root():
    return FileResponse("static/index.html")
