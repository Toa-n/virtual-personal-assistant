import os
import sys

import pytest

API_GATEWAY_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../BackEnd/api-gateway"))
if API_GATEWAY_DIR not in sys.path:
    sys.path.insert(0, API_GATEWAY_DIR)

from client.vpa_client import VPAClient  # noqa: E402


@pytest.fixture
def vpa():
    return VPAClient(llm_url="http://llm.invalid/v1", mcp_servers_dict={})


# --- tool-call extraction -------------------------------------------------

@pytest.mark.parametrize(
    "response, expected",
    [
        # plain JSON, the format the system prompt asks for
        ('{"name": "get_gym_status", "parameters": {}}',
         {"name": "get_gym_status", "parameters": {}}),
        # JSON inside a code fence with a language tag
        ('```json\n{"name": "search_papers", "parameters": {"query": "mcp", "limit": 3}}\n```',
         {"name": "search_papers", "parameters": {"query": "mcp", "limit": 3}}),
        # Gemma-style tool_code fence with Python call syntax
        ('```tool_code\nget_time_at_timezone(timezone="Asia/Tokyo")\n```',
         {"name": "get_time_at_timezone", "parameters": {"timezone": "Asia/Tokyo"}}),
        # bare Python call syntax with mixed literal types
        ('get_directions(origin="Aachen", destination="Cologne", mode="transit")',
         {"name": "get_directions",
          "parameters": {"origin": "Aachen", "destination": "Cologne", "mode": "transit"}}),
        ('create_google_calendar_event(summary="Lab", attendees=["a@example.com"])',
         {"name": "create_google_calendar_event",
          "parameters": {"summary": "Lab", "attendees": ["a@example.com"]}}),
        # call without arguments
        ("get_gym_status()", {"name": "get_gym_status", "parameters": {}}),
        # JSON embedded in surrounding prose
        ('Let me check. {"name": "get_gym_status", "parameters": {}}',
         {"name": "get_gym_status", "parameters": {}}),
    ],
)
def test_extract_tool_call_formats(vpa, response, expected):
    assert vpa._extract_tool_call(response) == expected


@pytest.mark.parametrize(
    "response",
    [
        "The gym is quite empty right now. [EMOTION: happy]",
        "get_gym_status",                          # a bare name is not a call
        'get_directions("Aachen", "Cologne")',     # positional args cannot be mapped to parameters
        'get_time(timezone=__import__("os").getcwd())',  # non-literal values are never evaluated
        "get_time(**{'timezone': 'UTC'})",
        '{"name": "missing_parameters"}',
    ],
)
def test_extract_tool_call_rejects_non_calls(vpa, response):
    assert vpa._extract_tool_call(response) is None


def test_remove_chain_of_thoughts(vpa):
    response = "<think>\nThe user wants the time.\n</think>\nIt is 10:00. [EMOTION: neutral]"
    assert vpa._remove_chain_of_thoughts(response) == "It is 10:00. [EMOTION: neutral]"


# --- agent loop -----------------------------------------------------------

from types import SimpleNamespace  # noqa: E402
from unittest.mock import AsyncMock, MagicMock  # noqa: E402


class FakeTool:
    def __init__(self, name, description, properties=None):
        self.name = name
        self.description = description
        self.inputSchema = {"properties": properties or {}}


class FakeMCPClient:
    """Stands in for fastmcp.Client: lists tools and records the calls it receives."""

    def __init__(self, tools, results):
        self.tools = tools
        self.results = results
        self.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False

    async def list_tools(self):
        return self.tools

    async def call_tool(self, name, parameters):
        self.calls.append((name, parameters))
        return self.results[name]


def llm_reply(text):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text))])


@pytest.fixture
def agent():
    vpa = VPAClient(llm_url="http://llm.invalid/v1", mcp_servers_dict={}, tool_call_limit=2)
    vpa.client_fastmcp = FakeMCPClient(
        tools=[FakeTool("get_gym_status", "Current occupancy of the university gym.")],
        results={"get_gym_status": "12 people"},
    )
    vpa.client_openai = MagicMock()
    vpa.client_openai.chat.completions.create = AsyncMock()
    return vpa


@pytest.mark.asyncio
async def test_chat_turn_calls_tool_then_answers(agent):
    agent.client_openai.chat.completions.create.side_effect = [
        llm_reply("<think>I should check the gym.</think>"
                  '{"name": "get_gym_status", "parameters": {}}'),
        llm_reply("Only 12 people are at the gym right now. [EMOTION: happy]"),
    ]

    answer, tools_called = await agent.execute_chat_turn("Is the gym busy?", model="test-model")

    assert answer == "Only 12 people are at the gym right now. [EMOTION: happy]"
    assert tools_called == ["get_gym_status()"]
    assert agent.client_fastmcp.calls == [("get_gym_status", {})]
    messages = agent.client_openai.chat.completions.create.call_args_list[1].kwargs["messages"]
    assert "get_gym_status" in messages[0]["content"]  # tools are described in the system prompt
    assert "12 people" in messages[-1]["content"]      # tool output is fed back to the model
    assert all("<think>" not in m["content"] for m in agent.history)


@pytest.mark.asyncio
async def test_chat_turn_without_tool_call(agent):
    agent.client_openai.chat.completions.create.return_value = llm_reply("Hello! [EMOTION: happy]")

    answer, tools_called = await agent.execute_chat_turn("Hi", model="test-model")

    assert answer == "Hello! [EMOTION: happy]"
    assert tools_called == []
    assert agent.client_fastmcp.calls == []


@pytest.mark.asyncio
async def test_chat_turn_respects_tool_call_limit(agent):
    # A model that never stops asking for tools must not exceed the budget.
    agent.client_openai.chat.completions.create.return_value = llm_reply(
        '{"name": "get_gym_status", "parameters": {}}')

    _, tools_called = await agent.execute_chat_turn("Keep checking", model="test-model")

    assert len(tools_called) == agent.tool_call_limit
    assert len(agent.client_fastmcp.calls) == agent.tool_call_limit
