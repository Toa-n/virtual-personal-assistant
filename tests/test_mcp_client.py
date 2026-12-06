import os
import sys
import unittest
import asyncio

# Ensure path to mcp_client.py
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
API_GW_DIR = os.path.join(PROJECT_ROOT, "BackEnd", "api-gateway")
if API_GW_DIR not in sys.path:
    sys.path.insert(0, API_GW_DIR)

try:
    from unittest.mock import patch, MagicMock, AsyncMock
    import mcp_client  # noqa: E401
    HAS_MCP = True
except ImportError:
    HAS_MCP = False

if not HAS_MCP:
    class TestMCPClientSkipped(unittest.TestCase):
        @unittest.skip("mcp_client module not importable; skipping MCP client tests")
        def test_mcp_missing(self):
            pass
else:
    # Provide pytest async tests if pytest is used, plus unittest wrappers
    from mcp_client import generate_response_with_mcp

    async def _tool_call_flow():
        with patch("mcp_client.OpenAI") as mock_OpenAI, \
             patch("mcp_client.MCPServerAggregator") as mock_Agg, \
             patch("mcp_client.generate_system_prompt", return_value="system prompt"):
            mock_client = MagicMock()
            mock_OpenAI.return_value = mock_client

            first = MagicMock()
            first.choices = [MagicMock(message=MagicMock(content='{"name":"tool1","parameters":{"p":1}}'))]
            second = MagicMock()
            second.choices = [MagicMock(message=MagicMock(content="final answer"))]
            mock_client.chat.completions.create.side_effect = [first, second]

            agg = MagicMock()
            agg.connect_all = AsyncMock()
            agg.aggregate_tools.return_value = [type("T", (), {"name": "tool1"})()]
            agg.call_tool = AsyncMock(return_value="tool result")
            agg.cleanup_all = AsyncMock()
            mock_Agg.return_value = agg

            result, history, tool_call_count = await generate_response_with_mcp(
                mcp_server_urls=["http://fake-server/sse"],
                message="test message",
                llm_openai_url="http://fake-llm",
                model="test-model",
                history=[]
            )
            return result, tool_call_count, agg

    async def _no_tool_call_flow():
        with patch("mcp_client.OpenAI") as mock_OpenAI, \
             patch("mcp_client.MCPServerAggregator") as mock_Agg, \
             patch("mcp_client.generate_system_prompt", return_value="system prompt"):
            mock_client = MagicMock()
            mock_OpenAI.return_value = mock_client

            first = MagicMock()
            first.choices = [MagicMock(message=MagicMock(content="plain answer"))]
            mock_client.chat.completions.create.return_value = first

            agg = MagicMock()
            agg.connect_all = AsyncMock()
            agg.aggregate_tools.return_value = [type("T", (), {"name": "tool1"})()]
            agg.call_tool = AsyncMock()
            agg.cleanup_all = AsyncMock()
            mock_Agg.return_value = agg

            result, history, tool_call_count = await generate_response_with_mcp(
                mcp_server_urls=["http://fake-server/sse"],
                message="test message",
                llm_openai_url="http://fake-llm",
                model="test-model",
                history=[]
            )
            return result, tool_call_count, agg

    # Unittest compatible TestCase
    class TestMCPClient(unittest.TestCase):
        def test_tool_call_flow(self):
            result, count, agg = asyncio.run(_tool_call_flow())
            self.assertEqual(result, "final answer")
            self.assertEqual(count, 1)
            agg.call_tool.assert_awaited_once()

        def test_no_tool_call_flow(self):
            result, count, agg = asyncio.run(_no_tool_call_flow())
            self.assertEqual(result, "plain answer")
            self.assertEqual(count, 0)
            agg.call_tool.assert_not_called()

    # Pytest versions (optional; safe if pytest runs)
    try:
        import pytest  # noqa: F401

        @pytest.mark.asyncio
        async def test_generate_response_with_mcp_tool_call():
            result, count, agg = await _tool_call_flow()
            assert result == "final answer"
            assert count == 1
            agg.call_tool.assert_awaited_once()

        @pytest.mark.asyncio
        async def test_generate_response_with_mcp_no_tool_call():
            result, count, agg = await _no_tool_call_flow()
            assert result == "plain answer"
            assert count == 0
            agg.call_tool.assert_not_called()
    except ImportError:
        pass