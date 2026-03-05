import os
import json
import numpy as np
from dotenv import load_dotenv
from pinecone import Pinecone
from sentence_transformers import SentenceTransformer
from rank_bm25 import BM25Okapi
from pathlib import Path

load_dotenv()

# -----------------------------
# PATHS
# -----------------------------

BASE_PATH = Path(__file__).resolve().parent.parent
VECTORSTORE_PATH = BASE_PATH / "vectorstore"

PARENT_STORE_PATH = VECTORSTORE_PATH / "parent_store.json"
BM25_PATH = VECTORSTORE_PATH / "bm25_corpus.json"

# -----------------------------
# ENV
# -----------------------------

PINECONE_API_KEY = os.getenv("PINECONE_API_KEY")
INDEX_NAME = os.getenv("PINECONE_INDEX_NAME")

# -----------------------------
# LOAD EMBEDDING MODEL
# -----------------------------

MODEL_NAME = "BAAI/bge-large-en-v1.5"

print("Loading embedding model...")
model = SentenceTransformer(MODEL_NAME)

# -----------------------------
# LOAD PINECONE
# -----------------------------

pc = Pinecone(api_key=PINECONE_API_KEY)
index = pc.Index(INDEX_NAME)

print("Connected to Pinecone.")

# -----------------------------
# LOAD PARENT STORE
# -----------------------------

with open(PARENT_STORE_PATH, "r", encoding="utf-8") as f:
    parent_store = json.load(f)

print("Parent store loaded.")

# -----------------------------
# LOAD BM25
# -----------------------------

with open(BM25_PATH, "r", encoding="utf-8") as f:
    bm25_data = json.load(f)

documents = bm25_data["documents"]
doc_ids = bm25_data["ids"]

tokenized_docs = [doc.split() for doc in documents]

bm25 = BM25Okapi(tokenized_docs)

print("BM25 loaded.\n")

# -----------------------------
# RRF FUNCTION
# -----------------------------

def reciprocal_rank_fusion(results, k=60):

    scores = {}

    for result_list in results:
        for rank, doc_id in enumerate(result_list):
            scores[doc_id] = scores.get(doc_id, 0) + 1 / (k + rank)

    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)

    return [doc_id for doc_id, _ in ranked]

# -----------------------------
# RETRIEVAL FUNCTION
# -----------------------------

def retrieve_chunks(query, top_k=5):

    # -----------------------------
    # DENSE SEARCH
    # -----------------------------

    query_embedding = model.encode([query], normalize_embeddings=True)[0]

    dense_results = index.query(
        vector=query_embedding.tolist(),
        top_k=10,
        include_metadata=True
    )

    dense_parent_ids = []

    for match in dense_results["matches"]:
        dense_parent_ids.append(match["metadata"]["parent_id"])

    # -----------------------------
    # BM25 SEARCH
    # -----------------------------

    tokenized_query = query.split()

    bm25_scores = bm25.get_scores(tokenized_query)

    top_indices = np.argsort(bm25_scores)[::-1][:10]

    bm25_parent_ids = [doc_ids[i] for i in top_indices]

    # -----------------------------
    # RRF FUSION
    # -----------------------------

    fused_ids = reciprocal_rank_fusion([
        dense_parent_ids,
        bm25_parent_ids
    ])

    # -----------------------------
    # REMOVE DUPLICATES
    # -----------------------------

    seen = set()
    final_ids = []

    for pid in fused_ids:
        if pid not in seen:
            seen.add(pid)
            final_ids.append(pid)

    final_ids = final_ids[:top_k]

    # -----------------------------
    # FETCH PARENT CHUNKS
    # -----------------------------

    results = []

    for pid in final_ids:

        if pid in parent_store:

            data = parent_store[pid]

            results.append({
                "text": data["text"],
                "source": data["source"],
                "page": data["page"]
            })

    return results

if __name__ == "__main__":
    query = "What are the rules regarding acceptance of gifts by government employees?"
    chunks = retrieve_chunks(query)
    print(f"Top {len(chunks)} relevant chunks for query: '{query}'")
    for i, chunk in enumerate(chunks):
        print(f"\nResult {i+1}")
        print("Source:", chunk["source"])
        print("Page:", chunk["page"])
        print("Text:", chunk["text"][:300])