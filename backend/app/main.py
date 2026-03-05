import json
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from app.services.retrieval import retrieve_chunks
from app.services.llm import generate_answer
from app.services.ocr import extract_text_from_image
from app.services.speech import transcribe_audio

# ---------------------------------
# APP SETUP
# ---------------------------------

app = FastAPI(
    title="CSR Chatbot API",
    description="RAG-based chatbot for Punjab Civil Services Rules",
    version="1.0.0",
)

# CORS — allow frontend origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------
# SCHEMAS
# ---------------------------------

class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str

class ChatRequest(BaseModel):
    message: str
    history: Optional[List[ChatMessage]] = []

class Source(BaseModel):
    text: str
    source: str
    page: int

class ChatResponse(BaseModel):
    response: str
    sources: List[Source]

# ---------------------------------
# ROUTES
# ---------------------------------

@app.get("/")
def root():
    return {"status": "ok", "message": "CSR Chatbot API is running"}


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    """
    Accepts a user message (and optional chat history),
    retrieves relevant chunks from the vector store,
    generates an answer using the LLM,
    and returns the response with source citations.
    """

    # 1. Retrieve relevant chunks
    chunks = retrieve_chunks(request.message, top_k=5)

    # 2. Generate answer from LLM
    answer = generate_answer(request.message, chunks)

    # 3. Build source list
    sources = [
        Source(
            text=chunk["text"][:200] + "..." if len(chunk["text"]) > 200 else chunk["text"],
            source=chunk["source"],
            page=chunk["page"],
        )
        for chunk in chunks
    ]

    return ChatResponse(response=answer, sources=sources)


@app.post("/api/chat-with-image", response_model=ChatResponse)
async def chat_with_image(
    image: UploadFile = File(...),
    message: str = Form(default=""),
    history: str = Form(default="[]"),
):
    """
    Accepts an image upload, extracts text via OCR,
    then answers the user's question using RAG + the OCR context.
    """

    # 1. Read & validate image
    image_bytes = await image.read()
    if not image_bytes:
        return ChatResponse(
            response="⚠️ No image was received. Please try uploading again.",
            sources=[],
        )

    # 2. Run OCR
    try:
        ocr_text = extract_text_from_image(image_bytes)
    except ValueError as e:
        return ChatResponse(response=f"⚠️ {str(e)}", sources=[])

    # 3. Determine the query
    user_question = message.strip() if message.strip() else "Explain the content of this document."

    # 4. Retrieve relevant chunks from vectorstore (use user question or OCR text)
    search_query = user_question if message.strip() else ocr_text[:500]
    chunks = retrieve_chunks(search_query, top_k=5)

    # 5. Generate answer — include OCR text as extra context
    ocr_context = f"\n\n--- EXTRACTED TEXT FROM UPLOADED IMAGE ---\n{ocr_text}\n--- END OF EXTRACTED TEXT ---"
    answer = generate_answer(user_question + ocr_context, chunks)

    # 6. Build sources
    sources = [
        Source(
            text=chunk["text"][:200] + "..." if len(chunk["text"]) > 200 else chunk["text"],
            source=chunk["source"],
            page=chunk["page"],
        )
        for chunk in chunks
    ]

    return ChatResponse(response=answer, sources=sources)


@app.post("/api/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    """
    Accepts an audio file upload, transcribes it using Deepgram,
    and returns the transcribed text.
    """
    audio_bytes = await audio.read()
    print(f"[Transcribe] Received file: {audio.filename}, size: {len(audio_bytes)}, content_type: {audio.content_type}")

    if not audio_bytes:
        return {"text": "", "error": "No audio received."}

    if len(audio_bytes) < 100:
        return {"text": "", "error": f"Audio too small ({len(audio_bytes)} bytes). Try speaking longer."}

    # Determine mime type from the uploaded file
    mime_type = audio.content_type or "audio/webm"

    try:
        text = transcribe_audio(audio_bytes, mime_type)
        return {"text": text}
    except ValueError as e:
        return {"text": "", "error": str(e)}
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"text": "", "error": f"Transcription failed: {str(e)}"}


@app.get("/health")
def health():
    return {"status": "healthy"}
