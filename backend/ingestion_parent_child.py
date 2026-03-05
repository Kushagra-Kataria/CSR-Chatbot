import os
import json
import torch
from pathlib import Path
from dotenv import load_dotenv
from pinecone import Pinecone, ServerlessSpec
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer
from langchain_text_splitters import RecursiveCharacterTextSplitter

# -----------------------------
# ENV
# -----------------------------

load_dotenv()

PINECONE_API_KEY = os.getenv("PINECONE_API_KEY")
INDEX_NAME = os.getenv("PINECONE_INDEX_NAME")

# -----------------------------
# PATHS
# -----------------------------

BOOKS_PATH = Path(__file__).resolve().parent.parent / "books"
VECTORSTORE_PATH = Path(__file__).resolve().parent / "app" / "vectorstore"
VECTORSTORE_PATH.mkdir(parents=True, exist_ok=True)

# -----------------------------
# CONFIG
# -----------------------------

MODEL_NAME = "BAAI/bge-large-en-v1.5"

PARENT_CHUNK_SIZE = 1500
PARENT_OVERLAP = 200

CHILD_CHUNK_SIZE = 300
CHILD_OVERLAP = 50

BATCH_SIZE = 64

SEPARATORS = [
    "\n\nSection",
    "\n\nRule",
    "\n\nCHAPTER",
    "\n\n",
    "\n",
    ". ",
    " ",
    ""
]

# -----------------------------
# GPU
# -----------------------------

device = "cuda" if torch.cuda.is_available() else "cpu"
print("Using device:", device)

# -----------------------------
# LOAD EMBEDDING MODEL
# -----------------------------

model = SentenceTransformer(
    MODEL_NAME,
    device=device
)

# -----------------------------
# INIT PINECONE
# -----------------------------

from pinecone import Pinecone, ServerlessSpec

pc = Pinecone(api_key=PINECONE_API_KEY)

existing_indexes = [i.name for i in pc.list_indexes()]

if INDEX_NAME not in existing_indexes:
    pc.create_index(
        name=INDEX_NAME,
        dimension=1024,
        metric="cosine",
        spec=ServerlessSpec(
            cloud="aws",
            region="us-east-1"
        )
    )

index = pc.Index(INDEX_NAME)

# -----------------------------
# TEXT SPLITTERS
# -----------------------------

parent_splitter = RecursiveCharacterTextSplitter(
    chunk_size=PARENT_CHUNK_SIZE,
    chunk_overlap=PARENT_OVERLAP,
    separators=SEPARATORS
)

child_splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHILD_CHUNK_SIZE,
    chunk_overlap=CHILD_OVERLAP,
    separators=SEPARATORS
)

# -----------------------------
# INGEST FUNCTION
# -----------------------------

def ingest():

    parent_store = {}
    bm25_documents = []
    bm25_ids = []

    child_chunks = []
    child_meta = []

    parent_id = 0
    child_id = 0

    print("\nScanning PDFs...\n")

    for pdf in BOOKS_PATH.glob("*.pdf"):

        print("Processing:", pdf.name)

        reader = PdfReader(str(pdf))

        for page_num, page in enumerate(reader.pages):

            text = page.extract_text()

            if not text:
                continue

            parents = parent_splitter.split_text(text)

            for parent in parents:

                parent_key = f"parent_{parent_id}"

                # store parent document
                parent_store[parent_key] = {
                    "text": parent,
                    "source": pdf.name,
                    "page": page_num + 1
                }

                # store for BM25
                bm25_documents.append(parent)
                bm25_ids.append(parent_key)

                # split into children
                children = child_splitter.split_text(parent)

                for child in children:

                    cleaned = child.strip()

                    if len(cleaned) < 50:
                        continue

                    child_chunks.append(cleaned)

                    child_meta.append({
                        "id": str(child_id),
                        "parent_id": parent_key
                    })

                    child_id += 1

                parent_id += 1

    print("\nParent chunks:", len(parent_store))
    print("Child chunks:", len(child_chunks))

    # -----------------------------
    # EMBEDDINGS + PINECONE UPSERT
    # -----------------------------

    print("\nGenerating embeddings and uploading to Pinecone...\n")

    for i in range(0, len(child_chunks), BATCH_SIZE):

        batch_text = child_chunks[i:i+BATCH_SIZE]
        batch_meta = child_meta[i:i+BATCH_SIZE]

        embeddings = model.encode(
            batch_text,
            normalize_embeddings=True,
            batch_size=BATCH_SIZE,
            show_progress_bar=False
        )

        vectors = []

        for j, emb in enumerate(embeddings):

            vectors.append({
                "id": batch_meta[j]["id"],
                "values": emb.tolist(),
                "metadata": {
                    "parent_id": batch_meta[j]["parent_id"]
                }
            })

        index.upsert(vectors=vectors)

        print(f"Uploaded batch {i//BATCH_SIZE + 1}")

    # -----------------------------
    # SAVE PARENT STORE
    # -----------------------------

    with open(VECTORSTORE_PATH / "parent_store.json", "w", encoding="utf-8") as f:
        json.dump(parent_store, f, indent=2, ensure_ascii=False)

    # -----------------------------
    # SAVE BM25 CORPUS
    # -----------------------------

    bm25_data = {
        "documents": bm25_documents,
        "ids": bm25_ids
    }

    with open(VECTORSTORE_PATH / "bm25_corpus.json", "w", encoding="utf-8") as f:
        json.dump(bm25_data, f, indent=2, ensure_ascii=False)

    print("\nIngestion complete.")
    print("Files generated:")
    print(" - parent_store.json")
    print(" - bm25_corpus.json")

# -----------------------------
# RUN
# -----------------------------

if __name__ == "__main__":
    ingest()