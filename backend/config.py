import os
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
GEMINI_EMBED_MODEL = os.getenv("GEMINI_EMBED_MODEL", "embedding-001")
QDRANT_PATH = os.getenv("QDRANT_PATH", "./qdrant_data")
MAX_CODE_LINES = int(os.getenv("MAX_CODE_LINES", "200"))
