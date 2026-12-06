import os
import sys
# Dynamically add the "BackEnd/api-gateway" directory to sys.path
API_GATEWAY_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../BackEnd/api-gateway"))
if API_GATEWAY_DIR not in sys.path:
    sys.path.insert(0, API_GATEWAY_DIR)

# Dynamically add the "BackEnd/api-gateway/client" directory to sys.path
CLIENT_DIR = os.path.abspath(os.path.join(API_GATEWAY_DIR, "client"))
if CLIENT_DIR not in sys.path:
    sys.path.insert(0, CLIENT_DIR)
import types
import importlib.util
import pytest
import httpx
from fastapi import HTTPException
from unittest.mock import AsyncMock, patch

# Ensure stubs for external deps before loading api_gateway
# Stub fastmcp (needed by original vpa_client)
if "fastmcp" not in sys.modules:
    fastmcp_stub = types.ModuleType("fastmcp")
    class Client:
        def __init__(self, *a, **k): pass
        async def list_tools(self): return []
        async def close(self): pass
    fastmcp_stub.Client = Client
    sys.modules["fastmcp"] = fastmcp_stub

# Stub vosk if not installed
if "vosk" not in sys.modules:
    vosk_stub = types.ModuleType("vosk")
    class Model:
        def __init__(self, *a, **k): pass
    class KaldiRecognizer:
        def __init__(self, *a, **k): pass
    vosk_stub.Model = Model
    vosk_stub.KaldiRecognizer = KaldiRecognizer
    sys.modules["vosk"] = vosk_stub

# Provide a stub vpa_client to avoid hitting OpenAI / MCP logic
if "vpa_client" not in sys.modules:
    vpa_stub = types.ModuleType("vpa_client")
    class VPAClient:
        def __init__(self, *a, **k):
            pass
        async def execute_chat_turn(self, *a, **k):
            return "stub response", []
    vpa_stub.VPAClient = VPAClient
    sys.modules["vpa_client"] = vpa_stub

API_GATEWAY_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../BackEnd/api-gateway/api_gateway.py")
)

_spec = importlib.util.spec_from_file_location("api_gateway", API_GATEWAY_PATH)
api_gateway = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(api_gateway)
sys.modules["api_gateway"] = api_gateway  # for patch() lookups

@pytest.mark.asyncio
async def test_generate_endpoint_success():
    transport = httpx.ASGITransport(app=api_gateway.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        with patch.object(api_gateway.VPAClient, "__init__", return_value=None), \
             patch.object(api_gateway.VPAClient, "execute_chat_turn",
                          new=AsyncMock(return_value=("mocked response", ["tool_a"]))):
            resp = await ac.post("/api/generate", json={"prompt": "hi", "model": "m"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["response"].startswith("mocked response")

@pytest.mark.asyncio
async def test_generate_endpoint_failure():
    transport = httpx.ASGITransport(app=api_gateway.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        with patch.object(api_gateway.VPAClient, "__init__", return_value=None), \
            patch.object(api_gateway.VPAClient, "execute_chat_turn", new=AsyncMock(side_effect=HTTPException(status_code=503, detail="boom"))):
            resp = await ac.post("/api/generate", json={"prompt": "hi", "model": "m"})
    assert resp.status_code == 503
    assert "boom" in resp.text

@pytest.mark.asyncio
async def test_listmodels_returns_model_ids(monkeypatch):
    from openai import AsyncOpenAI

    def fake_llm_server(request):
        assert request.url.path.endswith("/models")
        return httpx.Response(200, json={"object": "list", "data": [
            {"id": "qwen3:8b", "object": "model", "created": 0, "owned_by": "library"},
            {"id": "gemma3:4b", "object": "model", "created": 0, "owned_by": "library"},
        ]})

    fake_llm = AsyncOpenAI(base_url="http://llm.invalid/v1", api_key="x",
                           http_client=httpx.AsyncClient(transport=httpx.MockTransport(fake_llm_server)))
    monkeypatch.setattr(api_gateway.client, "client_openai", fake_llm)
    transport = httpx.ASGITransport(app=api_gateway.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get("/api/listmodels")
    assert resp.status_code == 200
    assert resp.json() == ["qwen3:8b", "gemma3:4b"]


@pytest.mark.asyncio
async def test_config_never_returns_api_key_in_plain_text():
    secret = "sk-test-0123456789abcd"
    transport = httpx.ASGITransport(app=api_gateway.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.post("/api/set_config", json={
            "llm_url": "http://llm.invalid/v1", "mcp_servers": {}, "api_key": secret})
        assert resp.status_code == 200
        assert secret not in resp.text

        config = (await ac.get("/api/get_config")).json()
        assert config["api_key"] == "****abcd"

        # The settings form sends the masked value back when another field changes:
        # the real key must be kept, not replaced by the mask.
        resp = await ac.post("/api/set_config", json={**config, "tool_call_limit": 5})
        assert resp.status_code == 200
    assert api_gateway.client.api_key == secret
    assert api_gateway.client.tool_call_limit == 5
