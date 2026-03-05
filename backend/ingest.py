import json
import faiss
import numpy as np
from pathlib import Path
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer
from langchain_text_splitters import RecursiveCharacterTextSplitter

# ---------------------------------
# CONFIGURATION
# ---------------------------------

BOOKS_PATH = Path(__file__).resolve().parent.parent / "books"
VECTORSTORE_PATH = Path(__file__).resolve().parent / "app" / "vectorstore"
VECTORSTORE_PATH.mkdir(parents=True, exist_ok=True)

MODEL_NAME = "BAAI/bge-large-en-v1.5"

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 200

# Custom separators for legal/CSR documents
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

# ---------------------------------
# LOAD MODEL
# ---------------------------------

print("Loading embedding model...")
model = SentenceTransformer(MODEL_NAME)
print("Model loaded successfully.\n")

# ---------------------------------
# TEXT SPLITTER (Recursive Hybrid)
# ---------------------------------

text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHUNK_SIZE,
    chunk_overlap=CHUNK_OVERLAP,
    separators=SEPARATORS,
)

# ---------------------------------
# INGEST FUNCTION
# ---------------------------------

def ingest_documents():
    all_chunks = []
    metadata = []
    chunk_id = 0

    print(f"Scanning books folder: {BOOKS_PATH}\n")

    for pdf_file in BOOKS_PATH.glob("*.pdf"):
        print(f"Processing: {pdf_file.name}")

        reader = PdfReader(str(pdf_file))

        for page_number, page in enumerate(reader.pages):
            text = page.extract_text()

            if not text:
                continue

            chunks = text_splitter.split_text(text)

            for chunk in chunks:
                cleaned_chunk = chunk.strip()

                if len(cleaned_chunk) < 50:
                    continue

                all_chunks.append(cleaned_chunk)

                metadata.append({
                    "id": chunk_id,
                    "text": cleaned_chunk,
                    "source": pdf_file.name,
                    "page": page_number + 1
                })

                chunk_id += 1

        print(f"Finished: {pdf_file.name}\n")

    print(f"Total chunks created: {len(all_chunks)}\n")

    # ---------------------------------
    # GENERATE EMBEDDINGS
    # ---------------------------------

    print("Generating embeddings...")
    embeddings = model.encode(
        all_chunks,
        normalize_embeddings=True,
        show_progress_bar=True
    )

    embeddings = np.array(embeddings).astype("float32")

    # ---------------------------------
    # BUILD FAISS INDEX
    # ---------------------------------

    dimension = embeddings.shape[1]
    index = faiss.IndexFlatIP(dimension)  # cosine similarity
    index.add(embeddings)

    # ---------------------------------
    # SAVE FILES
    # ---------------------------------

    print("Saving FAISS index...")
    faiss.write_index(index, str(VECTORSTORE_PATH / "faiss_index.bin"))

    print("Saving metadata...")
    with open(VECTORSTORE_PATH / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2, ensure_ascii=False)

    print("\n✅ Ingestion completed successfully!")
    print(f"FAISS index saved at: {VECTORSTORE_PATH / 'faiss_index.bin'}")
    print(f"Metadata saved at: {VECTORSTORE_PATH / 'metadata.json'}")


# ---------------------------------
# RUN
# ---------------------------------

if __name__ == "__main__":
    ingest_documents()