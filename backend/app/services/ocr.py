"""
OCR Service — uses Tesseract OCR to extract text from images.
"""

import io
import pytesseract
from PIL import Image

# Point pytesseract to the Tesseract executable
pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

print("Tesseract OCR service ready.")


def extract_text_from_image(image_bytes: bytes) -> str:
    """
    Takes raw image bytes, runs OCR via Tesseract, and returns extracted text.
    Raises ValueError if the image is invalid or no text is found.
    """
    try:
        image = Image.open(io.BytesIO(image_bytes))
    except Exception:
        raise ValueError("Invalid image file. Please upload a valid image (PNG, JPG, TIFF, BMP).")

    # Convert to RGB if necessary (e.g. RGBA PNGs, palette images)
    if image.mode not in ("L", "RGB"):
        image = image.convert("RGB")

    # Run Tesseract OCR
    text = pytesseract.image_to_string(image, lang="eng")
    text = text.strip()

    print(f"[OCR] Extracted text length: {len(text)} chars")

    if not text:
        raise ValueError("No text could be extracted from this image. Please try a clearer or higher-resolution image.")

    return text
