from google import genai
from backend import config

# Create a single client instance
client = genai.Client(api_key=config.GEMINI_API_KEY)


def embed_text(text: str, task_type: str = "RETRIEVAL_DOCUMENT") -> list[float]:
    """
    Generate an embedding for a single text string.

    task_type values:
    - RETRIEVAL_DOCUMENT
    - RETRIEVAL_QUERY
    - SEMANTIC_SIMILARITY
    - CLASSIFICATION
    - CLUSTERING
    """
    response = client.models.embed_content(
        model=config.GEMINI_EMBED_MODEL,
        contents=text,
        config={
            "task_type": task_type
        }
    )

    return response.embeddings[0].values