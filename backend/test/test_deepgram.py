import os
import httpx
from dotenv import load_dotenv

load_dotenv()

DEEPGRAM_API_KEY = os.getenv("DEEPGRAM_API_KEY")

with open("test.wav", "rb") as f:
    audio_bytes = f.read()

headers = {
    "Authorization": f"Token {DEEPGRAM_API_KEY}",
    "Content-Type": "audio/wav",
}

params = {
    "model": "nova-2",
    "language": "en",
    "punctuate": "true",
    "smart_format": "true",
}

response = httpx.post(
    "https://api.deepgram.com/v1/listen",
    headers=headers,
    params=params,
    content=audio_bytes,
)

print(response.json())