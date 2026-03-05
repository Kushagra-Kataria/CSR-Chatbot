import json
import faiss
import numpy as np
from pathlib import Path
from sentence_transformers import SentenceTransformer

# -----------------------------
# PATHS
# -----------------------------

BASE_PATH = Path(__file__).resolve().parent.parent
VECTORSTORE_PATH = BASE_PATH / "vectorstore"

FAISS_PATH = VECTORSTORE_PATH / "faiss_index.bin"
METADATA_PATH = VECTORSTORE_PATH / "metadata.json"

MODEL_NAME = "BAAI/bge-large-en-v1.5"

# -----------------------------
# LOAD MODEL (ONCE)
# -----------------------------

model = SentenceTransformer(MODEL_NAME)

# -----------------------------
# LOAD VECTOR DB + METADATA
# -----------------------------

print("Loading FAISS index...")
index = faiss.read_index(str(FAISS_PATH))

print("Loading metadata...")
with open(METADATA_PATH, "r", encoding="utf-8") as f:
    metadata = json.load(f)

print("Retrieval system ready.\n")

# -----------------------------
# RETRIEVAL FUNCTION
# -----------------------------

def retrieve_chunks(query: str, top_k: int = 5):
    """
    Takes user query
    Returns top_k most relevant chunks
    """

    # 1️⃣ Encode query
    query_embedding = model.encode(
        [query],
        normalize_embeddings=True
    )

    query_embedding = np.array(query_embedding).astype("float32")

    # 2️⃣ Search FAISS
    scores, indices = index.search(query_embedding, top_k)

    results = []

    for i in indices[0]:
        if i < len(metadata):
            results.append(metadata[i])

    return results