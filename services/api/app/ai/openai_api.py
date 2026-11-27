"""Adapter for an OpenAI-compatible chat completions API: Groq, Gemini, OpenRouter, ... (ADR-050).

Unlike Hermes there is no agent and no toolset to verify: the provider only completes text, and
the backend still gathers context through its own read-only tools. Prompts, and the business data
inside them, do leave this machine, which is why the mode is opt-in (AI_PROVIDER=api).
Logs carry status codes and durations only, never prompts, replies or the key.
"""

from __future__ import annotations

import logging
import time
from typing import Any
from urllib.parse import urlsplit

import httpx2

from app.ai.adapter import (
    AgentAdapter,
    AgentHealth,
    AgentReply,
    AgentRequest,
    AgentResponseError,
    AgentState,
    AgentTimeoutError,
    AgentUnavailableError,
)
from app.ai.hermes import PROBE_TIMEOUT_SECONDS, RETRYABLE_STATUS, provider_error_message
from app.core.config import Settings

logger = logging.getLogger(__name__)


def provider_host(base_url: str) -> str:
    return urlsplit(base_url).hostname or base_url


class OpenAICompatibleAdapter(AgentAdapter):
    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx2.BaseTransport | None = None,
        retry_delay_seconds: float = 2.0,
    ) -> None:
        # httpx joins relative paths onto the base only when it ends with "/".
        self._base_url = settings.ai_api_base_url.rstrip("/") + "/"
        self._host = provider_host(settings.ai_api_base_url)
        self._unreachable = f"API AI di {self._host} tidak dapat dihubungi."
        self._rejected = f"Kunci API ditolak {self._host}."
        self._api_key = settings.ai_api_key.get_secret_value()
        self._model = settings.ai_api_model.strip()
        self._timeout = float(settings.ai_request_timeout_seconds)
        self._max_output = settings.ai_max_output_chars
        self._retries = settings.ai_max_retries
        self._transport = transport
        self._retry_delay = retry_delay_seconds

    def _client(self, timeout: float) -> httpx2.Client:
        headers = {"Authorization": f"Bearer {self._api_key}"} if self._api_key else {}
        return httpx2.Client(
            base_url=self._base_url,
            headers=headers,
            timeout=httpx2.Timeout(timeout, connect=min(timeout, 10.0)),
            follow_redirects=False,
            transport=self._transport,
        )

    def health(self) -> AgentHealth:
        if not self._api_key:
            return AgentHealth(AgentState.UNAVAILABLE, "AI_API_KEY belum diisi.", self._model)
        try:
            with self._client(PROBE_TIMEOUT_SECONDS) as client:
                # Listing models is free on these providers and proves the key works.
                probe = client.get("models")
        except httpx2.TransportError as exc:
            logger.info("ai api probe failed: %s", type(exc).__name__)
            return AgentHealth(AgentState.UNAVAILABLE, self._unreachable, self._model)
        if probe.status_code in (401, 403):
            return AgentHealth(AgentState.UNAVAILABLE, self._rejected, self._model)
        if probe.status_code != 200:
            return AgentHealth(
                AgentState.UNAVAILABLE,
                f"{self._host} menjawab daftar model dengan HTTP {probe.status_code}.",
                self._model,
            )
        return AgentHealth(AgentState.READY, f"Siap (API {self._host}).", self._model)

    def complete(self, request: AgentRequest) -> AgentReply:
        # No probe per call (unlike Hermes): there is no tool config to re-verify, only a key.
        if not self._api_key:
            raise AgentUnavailableError("AI_API_KEY belum diisi.")
        body: dict[str, Any] = {
            "model": self._model,
            "stream": False,
            "temperature": 0,
            "messages": [
                {"role": "system", "content": request.instructions},
                *({"role": m.role, "content": m.content} for m in request.messages),
            ],
        }
        started = time.perf_counter()
        response = self._post_with_retry(body)
        duration_ms = int((time.perf_counter() - started) * 1000)
        if response.status_code in (401, 403):
            raise AgentUnavailableError(self._rejected)
        if response.status_code == 429:
            raise AgentUnavailableError(
                f"Batas pemakaian API {self._host} tercapai (HTTP 429). Coba lagi nanti."
            )
        if response.status_code >= 400:
            logger.warning("ai api completion failed: HTTP %s", response.status_code)
            reason = provider_error_message(response)
            raise AgentResponseError(
                f"{self._host} mengembalikan HTTP {response.status_code}"
                + (f": {reason}" if reason else ".")
            )
        try:
            payload = response.json()
            text = payload["choices"][0]["message"].get("content")
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise AgentResponseError(f"Format jawaban {self._host} tidak dikenali.") from None
        if not isinstance(text, str) or not text.strip():
            raise AgentResponseError(f"{self._host} mengembalikan jawaban kosong.")
        if len(text) > self._max_output:
            raise AgentResponseError("Jawaban AI melebihi batas ukuran yang diizinkan.")
        usage = payload.get("usage") if isinstance(payload.get("usage"), dict) else {}
        logger.info("ai api completion ok in %d ms", duration_ms)
        return AgentReply(
            text=text,
            model=payload.get("model") if isinstance(payload.get("model"), str) else self._model,
            duration_ms=duration_ms,
            usage={k: v for k, v in usage.items() if isinstance(v, int)},
        )

    def _post_with_retry(self, body: dict[str, Any]) -> httpx2.Response:
        attempts = self._retries + 1
        for attempt in range(1, attempts + 1):
            try:
                with self._client(self._timeout) as client:
                    response = client.post("chat/completions", json=body)
            except httpx2.TimeoutException:
                raise AgentTimeoutError(
                    f"API {self._host} tidak menjawab dalam {int(self._timeout)} detik."
                ) from None
            except httpx2.TransportError as exc:
                logger.info("ai api transport error (attempt %d): %s", attempt, type(exc).__name__)
                if attempt < attempts:
                    time.sleep(self._retry_delay)
                    continue
                raise AgentUnavailableError(self._unreachable) from None
            if response.status_code in RETRYABLE_STATUS and attempt < attempts:
                logger.info("ai api busy (HTTP %s), retrying", response.status_code)
                time.sleep(self._retry_delay)
                continue
            return response
        raise AgentUnavailableError(self._unreachable)  # pragma: no cover
