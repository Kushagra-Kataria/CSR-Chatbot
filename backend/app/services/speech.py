"""
Speech Transcription Service — uses Deepgram REST API for speech-to-text.
"""

import os
import json
import httpx
from dotenv import load_dotenv

load_dotenv()

DEEPGRAM_API_KEY = os.getenv("DEEPGRAM_API_KEY")
DEEPGRAM_URL = "https://api.deepgram.com/v1/listen"

print("Deepgram transcription service ready.")


def transcribe_audio(audio_bytes: bytes, mime_type: str = "audio/webm") -> str:
    """
    Takes raw audio bytes, sends to Deepgram REST API for transcription,
    and returns the transcribed text.
    """
    if not audio_bytes:
        raise ValueError("No audio data received.")

    # Clean up mime_type — strip codec info (e.g. "audio/webm;codecs=opus" → "audio/webm")
    clean_mime = mime_type.split(";")[0].strip()

    # Deepgram works best with explicit encoding params for webm/opus
    print(f"[Speech] Received {len(audio_bytes)} bytes of audio, mime: {clean_mime}")
    print(f"[Speech] First 20 bytes (hex): {audio_bytes[:20].hex()}")

    headers = {
        "Authorization": f"Token {DEEPGRAM_API_KEY}",
        "Content-Type": clean_mime,
    }

    params = {
    "model": "nova-2",
    "smart_format": "true",
    "punctuate": "true",
    "detect_language": "true",
    "encoding": "opus",   
    }

    try:
        response = httpx.post(
            DEEPGRAM_URL,
            headers=headers,
            params=params,
            content=audio_bytes,
            timeout=30.0,
        )
    except httpx.TimeoutException:
        raise ValueError("Deepgram request timed out. Please try again.")

    print(f"[Speech] Deepgram HTTP status: {response.status_code}")

    if response.status_code != 200:
        error_detail = response.text[:300]
        print(f"[Speech] Deepgram error response: {error_detail}")
        raise ValueError(f"Deepgram API error ({response.status_code}): {error_detail}")

    data = response.json()

    # Log the full response for debugging
    print(f"[Speech] Deepgram full response: {json.dumps(data, indent=2)[:500]}")

    # Extract transcript
    channels = data.get("results", {}).get("channels", [])
    if not channels:
        raise ValueError("Deepgram returned no channels in response.")

    alternatives = channels[0].get("alternatives", [])
    if not alternatives:
        raise ValueError("Deepgram returned no alternatives in response.")

    transcript = alternatives[0].get("transcript", "").strip()
    confidence = alternatives[0].get("confidence", 0)

    print(f"[Speech] Transcript: '{transcript}' (confidence: {confidence})")

    if not transcript:
        # Log more details to help debug
        duration = data.get("metadata", {}).get("duration", 0)
        print(f"[Speech] Audio duration reported by Deepgram: {duration}s")
        raise ValueError(
            f"No speech detected in audio (duration: {duration:.1f}s). "
            "Please try speaking louder or holding the mic button longer."
        )

    return transcript
