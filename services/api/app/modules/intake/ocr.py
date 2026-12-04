"""OCR for scanned pages and images (ADR-051): Tesseract on this machine, or the AI API's vision.

Tesseract is run as a fixed command on a temporary image file — no shell, no arguments taken
from documents or the AI, a timeout per page — and nothing leaves the machine. The AI engine
sends the page image to the configured OpenAI-compatible provider (e.g. Gemini) and asks for a
plain transcription. Either way the text is treated like any other document text (untrusted
data, checked by the extraction rules). OCR_PROVIDER picks one, or "auto": Tesseract when it is
installed, otherwise the AI API when AI_PROVIDER=api is configured.
"""

from __future__ import annotations

import base64
import logging
import os
import shutil
import subprocess
import tempfile
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol
from urllib.parse import urlsplit

import httpx2

from app.core.config import Settings

logger = logging.getLogger(__name__)

WINDOWS_DEFAULT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")


@dataclass(frozen=True)
class OcrStatus:
    available: bool
    message: str
    engine: str | None = None
    languages: tuple[str, ...] = field(default=())


class OcrError(RuntimeError):
    pass


class OcrEngine(Protocol):
    def status(self) -> OcrStatus: ...

    def image_to_text(self, png: bytes) -> str: ...


class NoOcr:
    def __init__(self, message: str) -> None:
        self._message = message

    def status(self) -> OcrStatus:
        return OcrStatus(False, self._message)

    def image_to_text(self, png: bytes) -> str:
        raise OcrError(self._message)


def _run(command: list[str], timeout: float) -> subprocess.CompletedProcess[bytes]:
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    return subprocess.run(  # noqa: S603 - fixed executable, list args, no shell
        command, capture_output=True, timeout=timeout, check=False, creationflags=flags
    )


class TesseractOcr:
    def __init__(self, executable: str, wanted: tuple[str, ...], timeout: float) -> None:
        self._exe = executable
        self._wanted = wanted
        self._timeout = timeout
        self._status: OcrStatus | None = None
        self._lock = threading.Lock()

    def status(self) -> OcrStatus:
        with self._lock:
            if self._status is None:
                self._status = self._probe()
            return self._status

    def _probe(self) -> OcrStatus:
        try:
            version = _run([self._exe, "--version"], 15)
            langs = _run([self._exe, "--list-langs"], 15)
        except (OSError, subprocess.SubprocessError) as exc:
            logger.info("tesseract probe failed: %s", type(exc).__name__)
            return OcrStatus(False, "Tesseract tidak dapat dijalankan.")
        if version.returncode != 0:
            return OcrStatus(False, "Tesseract tidak dapat dijalankan.")
        first = (version.stdout or version.stderr).decode("utf-8", "replace").splitlines()
        engine = first[0].strip() if first else "tesseract"
        installed = {
            line.strip()
            for line in langs.stdout.decode("utf-8", "replace").splitlines()[1:]
            if line.strip()
        }
        usable = tuple(lang for lang in self._wanted if lang in installed)
        if not usable:
            return OcrStatus(
                False,
                f"Tesseract terpasang, tetapi bahasa {'+'.join(self._wanted)} belum tersedia.",
                engine,
            )
        missing = [lang for lang in self._wanted if lang not in installed]
        note = f" (bahasa {', '.join(missing)} belum terpasang)" if missing else ""
        return OcrStatus(True, f"{engine}, bahasa {'+'.join(usable)}{note}.", engine, usable)

    def image_to_text(self, png: bytes) -> str:
        status = self.status()
        if not status.available:
            raise OcrError(status.message)
        handle, path = tempfile.mkstemp(suffix=".png", prefix="rabmate-ocr-")
        try:
            with os.fdopen(handle, "wb") as out:
                out.write(png)
            result = _run(
                [self._exe, path, "stdout", "-l", "+".join(status.languages), "--psm", "6"],
                self._timeout,
            )
        except subprocess.TimeoutExpired:
            raise OcrError(f"OCR melewati batas {int(self._timeout)} detik per halaman.") from None
        except OSError as exc:
            raise OcrError(f"OCR gagal dijalankan ({type(exc).__name__}).") from None
        finally:
            Path(path).unlink(missing_ok=True)
        if result.returncode != 0:
            raise OcrError("Tesseract gagal membaca gambar.")
        return result.stdout.decode("utf-8", "replace")


AI_OCR_PROMPT = (
    "Salin semua teks pada gambar ini persis seperti tertulis, baris demi baris dari atas ke "
    "bawah. Untuk tabel, tulis satu baris per baris tabel dan pisahkan kolom dengan ' | '. "
    "Jangan menerjemahkan, merangkum, memperbaiki, atau menambah apa pun, dan jangan menulis "
    "penjelasan. Angka dan tanda baca disalin apa adanya. Bila tidak ada teks, jawab kosong."
)


class AiVisionOcr:
    """Transcribes a page image with the AI API (OpenAI-compatible chat with an image part)."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout: float,
        transport: httpx2.BaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/") + "/"
        self._host = urlsplit(base_url).hostname or base_url
        self._api_key = api_key
        self._model = model
        self._timeout = timeout
        self._transport = transport

    def status(self) -> OcrStatus:
        # No network probe: the assistant's health check already proves the key works.
        return OcrStatus(
            True,
            f"OCR lewat AI {self._model} di {self._host}: gambar halaman scan dikirim ke "
            "penyedia itu.",
            f"ai:{self._model}",
        )

    def image_to_text(self, png: bytes) -> str:
        image = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
        body = {
            "model": self._model,
            "stream": False,
            "temperature": 0,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": AI_OCR_PROMPT},
                        {"type": "image_url", "image_url": {"url": image}},
                    ],
                }
            ],
        }
        try:
            with httpx2.Client(
                base_url=self._base_url,
                headers={"Authorization": f"Bearer {self._api_key}"},
                timeout=httpx2.Timeout(self._timeout, connect=min(self._timeout, 10.0)),
                follow_redirects=False,
                transport=self._transport,
            ) as client:
                response = client.post("chat/completions", json=body)
        except httpx2.TimeoutException:
            limit = int(self._timeout)
            raise OcrError(f"OCR AI melewati batas {limit} detik per halaman.") from None
        except httpx2.TransportError:
            raise OcrError(f"OCR AI: {self._host} tidak dapat dihubungi.") from None
        if response.status_code == 429:
            raise OcrError(f"OCR AI: batas pemakaian {self._host} tercapai, coba lagi nanti.")
        if response.status_code in (401, 403):
            raise OcrError(f"OCR AI: kunci API ditolak {self._host}.")
        if response.status_code >= 400:
            logger.warning("ai ocr failed: HTTP %s", response.status_code)
            raise OcrError(f"OCR AI: {self._host} mengembalikan HTTP {response.status_code}.")
        try:
            text = response.json()["choices"][0]["message"].get("content")
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise OcrError("OCR AI: format jawaban tidak dikenali.") from None
        return text if isinstance(text, str) else ""


class FallbackOcr:
    """Tesseract when it is usable, otherwise the AI engine (OCR_PROVIDER=auto)."""

    def __init__(self, local: OcrEngine, remote: OcrEngine) -> None:
        self._local = local
        self._remote = remote

    def _engine(self) -> OcrEngine:
        return self._local if self._local.status().available else self._remote

    def status(self) -> OcrStatus:
        return self._engine().status()

    def image_to_text(self, png: bytes) -> str:
        return self._engine().image_to_text(png)


_engines: dict[tuple[object, ...], OcrEngine] = {}
_engines_lock = threading.Lock()


def get_ocr(settings: Settings) -> OcrEngine:
    """The OCR engine for these settings (probed once per process)."""
    key = (
        settings.tesseract_cmd,
        settings.ocr_languages,
        settings.ocr_timeout_seconds,
        settings.ocr_enabled,
        settings.ocr_provider,
        settings.ai_enabled,
        settings.ai_provider,
        settings.ai_api_base_url,
        settings.ai_api_key.get_secret_value(),
        settings.ocr_ai_model or settings.ai_api_model,
    )
    with _engines_lock:
        engine = _engines.get(key)
        if engine is None:
            engine = _build(settings)
            _engines[key] = engine
        return engine


NOT_INSTALLED = (
    "OCR tidak tersedia: Tesseract belum terpasang. Halaman hasil scan dan gambar tidak "
    "dapat dibaca; PDF digital, XLSX, dan CSV tetap dapat diproses."
)


def _build(settings: Settings) -> OcrEngine:
    if not settings.ocr_enabled:
        return NoOcr("OCR dinonaktifkan (OCR_ENABLED=false).")
    local = _tesseract(settings)
    remote = _ai(settings)
    if settings.ocr_provider == "tesseract":
        return local
    if settings.ocr_provider == "ai":
        return remote
    return FallbackOcr(local, remote)


def _tesseract(settings: Settings) -> OcrEngine:
    candidates = [settings.tesseract_cmd, shutil.which("tesseract"), str(WINDOWS_DEFAULT)]
    executable = next((c for c in candidates if c and Path(c).is_file()), None)
    if executable is None:
        return NoOcr(NOT_INSTALLED)
    languages = tuple(settings.ocr_languages.split("+"))
    return TesseractOcr(executable, languages, float(settings.ocr_timeout_seconds))


def _ai(settings: Settings) -> OcrEngine:
    model = (settings.ocr_ai_model or settings.ai_api_model).strip()
    key = settings.ai_api_key.get_secret_value()
    if not (settings.ai_enabled and settings.ai_provider == "api" and key and model):
        return NoOcr(
            NOT_INSTALLED + " OCR lewat AI butuh AI_ENABLED=true dan AI_PROVIDER=api (mis. Gemini)."
        )
    return AiVisionOcr(settings.ai_api_base_url, key, model, float(settings.ocr_timeout_seconds))
