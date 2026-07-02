from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels

from backend import config
from backend.embeddings import embed_text
from backend.seed_data import SEED_ENTRIES

COLLECTION = "code_patterns"
VECTOR_SIZE = 3072  # text-embedding-004 output size

_client: QdrantClient | None = None


def get_client() -> QdrantClient:
    global _client
    if _client is None:
        # Embedded/local mode: no external Qdrant server or API key required.
        _client = QdrantClient(path=config.QDRANT_PATH)
    return _client


def ensure_seeded():
    """Create the collection and embed+upsert seed data if not already done.
    Safe to call on every startup -- skips work if already seeded."""
    client = get_client()

    if client.collection_exists(COLLECTION):
        count = client.count(COLLECTION).count
        if count >= len(SEED_ENTRIES):
            return  # already seeded

    client.recreate_collection(
        collection_name=COLLECTION,
        vectors_config=qmodels.VectorParams(size=VECTOR_SIZE, distance=qmodels.Distance.COSINE),
    )

    points = []
    for entry in SEED_ENTRIES:
        text = f"{entry['name']}: {entry['description']}"
        vector = embed_text(text, task_type="retrieval_document")
        points.append(
            qmodels.PointStruct(
                id=entry["id"],
                vector=vector,
                payload=entry,
            )
        )
    client.upsert(collection_name=COLLECTION, points=points)


def retrieve_similar(code: str, top_k: int = 5) -> list[dict]:
    """Given a code snippet, return the top-k most similar known
    vulnerabilities/anti-patterns from the seed knowledge base."""
    client = get_client()
    query_vector = embed_text(code, task_type="retrieval_query")
    hits = client.search(
        collection_name=COLLECTION,
        query_vector=query_vector,
        limit=top_k,
    )
    return [hit.payload for hit in hits]
