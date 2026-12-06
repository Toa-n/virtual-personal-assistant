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
