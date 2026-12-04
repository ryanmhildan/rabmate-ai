"""AI vision OCR and the Tesseract-first fallback (ADR-051), against fake transports."""

from __future__ import annotations

import base64
import json
from typing import Any

import httpx2
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.modules.intake import ocr as ocr_module
from app.modules.intake.ocr import AiVisionOcr, FallbackOcr, NoOcr, OcrError, OcrStatus, get_ocr

PNG = b"\x89PNG\r\n\x1a\nfake"


def vision(handler: Any) -> AiVisionOcr:
    return AiVisionOcr(
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "kunci-uji",
        "gemini-uji",
        30,
        transport=httpx2.MockTransport(handler),
    )


def test_sends_the_page_as_an_image_and_returns_the_transcription() -> None:
    seen: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        reply = {"choices": [{"message": {"content": "Semen | 120 | sak"}}]}
        return httpx2.Response(200, json=reply)

    assert vision(handler).image_to_text(PNG) == "Semen | 120 | sak"
    (request,) = seen
    assert str(request.url).endswith("/v1beta/openai/chat/completions")
    assert request.headers["authorization"] == "Bearer kunci-uji"
    body = json.loads(request.content)
    assert body["model"] == "gemini-uji" and body["temperature"] == 0
    parts = body["messages"][0]["content"]
    assert parts[0]["type"] == "text" and "Salin semua teks" in parts[0]["text"]
    assert parts[1]["image_url"]["url"] == "data:image/png;base64," + base64.b64encode(PNG).decode()


@pytest.mark.parametrize(
    ("status", "message"),
    [(429, "batas pemakaian"), (401, "kunci API ditolak"), (500, "HTTP 500")],
)
def test_provider_errors_become_ocr_errors(status: int, message: str) -> None:
    engine = vision(lambda request: httpx2.Response(status, json={}))
    with pytest.raises(OcrError, match=message):
        engine.image_to_text(PNG)


def test_status_says_pages_leave_the_machine() -> None:
    status = vision(lambda request: httpx2.Response(200)).status()
    assert status.available
    assert "dikirim ke penyedia" in status.message


class Fake:
    def __init__(self, available: bool, text: str) -> None:
        self.available, self.text = available, text

    def status(self) -> OcrStatus:
        return OcrStatus(self.available, f"fake {self.text}")

    def image_to_text(self, png: bytes) -> str:
        return self.text


def test_fallback_prefers_tesseract_and_uses_ai_only_without_it() -> None:
    assert FallbackOcr(Fake(True, "lokal"), Fake(True, "ai")).image_to_text(PNG) == "lokal"
    without = FallbackOcr(Fake(False, "lokal"), Fake(True, "ai"))
    assert without.image_to_text(PNG) == "ai"
    assert without.status().message == "fake ai"


def settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "ocr_enabled": True,
        "ai_enabled": True,
        "ai_provider": "api",
        "ai_api_base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "ai_api_key": SecretStr("kunci-uji"),
        "ai_api_model": "gemini-uji",
        **overrides,
    }
    return Settings(**values)


def test_ai_engine_needs_the_api_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ocr_module, "_engines", {})
    assert isinstance(get_ocr(settings(ocr_provider="ai")), AiVisionOcr)
    local_only = get_ocr(settings(ocr_provider="ai", ai_provider="hermes"))
    assert isinstance(local_only, NoOcr)
    assert "AI_PROVIDER=api" in local_only.status().message
    assert isinstance(get_ocr(settings(ocr_provider="auto")), FallbackOcr)
    assert isinstance(get_ocr(settings(ocr_enabled=False)), NoOcr)


def test_ai_ocr_model_can_differ_from_the_chat_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ocr_module, "_engines", {})
    engine = get_ocr(settings(ocr_provider="ai", ocr_ai_model="gemini-vision"))
    assert "gemini-vision" in engine.status().message
