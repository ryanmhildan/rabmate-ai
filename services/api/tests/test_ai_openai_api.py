"""OpenAICompatibleAdapter against a fake transport: no network or API key needed (ADR-050)."""

from __future__ import annotations

import json
from typing import Any

import httpx2
import pytest
from pydantic import SecretStr, ValidationError

from app.ai.adapter import (
    AgentRequest,
    AgentResponseError,
    AgentState,
    AgentTimeoutError,
    AgentUnavailableError,
    Message,
)
from app.ai.hermes import HermesAdapter
from app.ai.openai_api import OpenAICompatibleAdapter
from app.ai.runtime import get_agent_adapter
from app.core.config import Settings

REQUEST = AgentRequest("Instruksi sistem", (Message("user", "Halo"),))
BASE = "https://api.groq.com/openai/v1"


def settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "ai_enabled": True,
        "ai_provider": "api",
        "ai_api_base_url": BASE,
        "ai_api_key": SecretStr("kunci-uji"),
        "ai_api_model": "llama-3.3-70b-versatile",
        "ai_request_timeout_seconds": 30,
        "ai_max_retries": 1,
        **overrides,
    }
    return Settings(**values)


def reply(content: str, status: int = 200) -> httpx2.Response:
    return httpx2.Response(
        status,
        json={
            "model": "llama-3.3-70b-versatile",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": content}}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 3},
        },
    )


class FakeApi:
    def __init__(self, *, models: int = 200, completions: list[httpx2.Response] | None = None):
        self.models = models
        self.completions = completions or [reply("{}")]
        self.requests: list[httpx2.Request] = []

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if request.headers.get("authorization") != "Bearer kunci-uji":
            return httpx2.Response(401, json={"error": {"message": "Invalid API Key"}})
        if request.url.path == "/openai/v1/models":
            return httpx2.Response(self.models, json={"data": []})
        if request.url.path == "/openai/v1/chat/completions":
            return self.completions.pop(0)
        return httpx2.Response(404)

    def adapter(self, **overrides: Any) -> OpenAICompatibleAdapter:
        return OpenAICompatibleAdapter(
            settings(**overrides), transport=httpx2.MockTransport(self), retry_delay_seconds=0
        )

    @property
    def completion_calls(self) -> list[httpx2.Request]:
        return [r for r in self.requests if r.url.path.endswith("/chat/completions")]


@pytest.mark.parametrize(
    "url", ["http://api.groq.com/openai/v1", "ftp://api.groq.com", "api.groq.com/openai/v1"]
)
def test_api_url_must_be_https(url: str) -> None:
    with pytest.raises(ValidationError, match="AI_API_BASE_URL"):
        settings(ai_api_base_url=url)


def test_plain_http_is_allowed_only_to_this_machine() -> None:
    url = "http://127.0.0.1:11434/v1/"
    assert settings(ai_api_base_url=url).ai_api_base_url == "http://127.0.0.1:11434/v1"


def test_api_mode_needs_url_and_model_when_enabled() -> None:
    with pytest.raises(ValidationError, match="AI_API_BASE_URL, AI_API_MODEL"):
        settings(ai_api_base_url="", ai_api_model=" ")
    # Disabled AI may leave them empty.
    assert settings(ai_enabled=False, ai_api_base_url="", ai_api_model="").ai_provider == "api"


def test_provider_setting_picks_the_adapter() -> None:
    assert isinstance(get_agent_adapter(settings()), OpenAICompatibleAdapter)
    assert isinstance(get_agent_adapter(settings(ai_provider="hermes")), HermesAdapter)


def test_ready_when_the_key_can_list_models() -> None:
    api = FakeApi()
    health = api.adapter().health()
    assert health.state is AgentState.READY
    assert "api.groq.com" in health.message
    assert health.model == "llama-3.3-70b-versatile"


def test_missing_key_is_reported_without_calling_the_provider() -> None:
    api = FakeApi()
    health = api.adapter(ai_api_key=SecretStr("")).health()
    assert health.state is AgentState.UNAVAILABLE
    assert "AI_API_KEY" in health.message
    assert api.requests == []
    with pytest.raises(AgentUnavailableError, match="AI_API_KEY"):
        api.adapter(ai_api_key=SecretStr("")).complete(REQUEST)
    assert api.requests == []


def test_rejected_key_and_unreachable_provider_are_unavailable() -> None:
    assert FakeApi().adapter(ai_api_key=SecretStr("salah")).health().message == (
        "Kunci API ditolak api.groq.com."
    )
    assert FakeApi(models=500).adapter().health().state is AgentState.UNAVAILABLE

    def refuse(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("refused", request=request)

    adapter = OpenAICompatibleAdapter(settings(), transport=httpx2.MockTransport(refuse))
    assert adapter.health().state is AgentState.UNAVAILABLE


def test_completion_sends_messages_to_the_configured_model() -> None:
    api = FakeApi(completions=[reply('{"items": []}')])
    result = api.adapter().complete(REQUEST)

    assert result.text == '{"items": []}'
    assert result.usage == {"prompt_tokens": 12, "completion_tokens": 3}
    (call,) = api.completion_calls  # no health probe before each completion
    assert len(api.requests) == 1
    assert str(call.url) == f"{BASE}/chat/completions"
    body = json.loads(call.content)
    assert body["model"] == "llama-3.3-70b-versatile"
    assert body["temperature"] == 0
    assert body["messages"] == [
        {"role": "system", "content": "Instruksi sistem"},
        {"role": "user", "content": "Halo"},
    ]


def test_rate_limit_is_retried_once_then_explained() -> None:
    api = FakeApi(completions=[httpx2.Response(429), reply("ok")])
    assert api.adapter().complete(REQUEST).text == "ok"

    api = FakeApi(completions=[httpx2.Response(429), httpx2.Response(429)])
    with pytest.raises(AgentUnavailableError, match=r"Batas pemakaian API api\.groq\.com"):
        api.adapter().complete(REQUEST)
    assert len(api.completion_calls) == 2


def test_timeout_is_not_retried() -> None:
    calls: list[httpx2.Request] = []

    def slow(request: httpx2.Request) -> httpx2.Response:
        calls.append(request)
        raise httpx2.ReadTimeout("slow", request=request)

    adapter = OpenAICompatibleAdapter(settings(), transport=httpx2.MockTransport(slow))
    with pytest.raises(AgentTimeoutError, match=r"api\.groq\.com"):
        adapter.complete(REQUEST)
    assert len(calls) == 1


@pytest.mark.parametrize(
    "response",
    [
        httpx2.Response(200, text="bukan json"),
        httpx2.Response(200, json={"choices": []}),
        reply("   "),
        httpx2.Response(400, json={"error": {"message": "model not found"}}),
    ],
)
def test_unusable_replies_raise_response_errors(response: httpx2.Response) -> None:
    with pytest.raises(AgentResponseError):
        FakeApi(completions=[response]).adapter(ai_max_retries=0).complete(REQUEST)


def test_provider_error_text_is_passed_on() -> None:
    refusal = httpx2.Response(400, json={"error": {"message": "model not found"}})
    api = FakeApi(completions=[refusal])
    with pytest.raises(AgentResponseError) as caught:
        api.adapter(ai_max_retries=0).complete(REQUEST)
    assert caught.value.message == "api.groq.com mengembalikan HTTP 400: model not found"


def test_oversized_reply_is_rejected() -> None:
    api = FakeApi(completions=[reply("x" * 2000)])
    with pytest.raises(AgentResponseError, match="batas ukuran"):
        api.adapter(ai_max_output_chars=1000).complete(REQUEST)
