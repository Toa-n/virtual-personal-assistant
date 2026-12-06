# ...existing code...
import os
import sys
import pytest

RESEARCH_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../BackEnd/MCPServer/research"))
PYTHON_VERSION_FILE = os.path.join(RESEARCH_DIR, ".python-version")


def test_research_python_version_file_exists():
    assert os.path.isfile(PYTHON_VERSION_FILE)
    with open(PYTHON_VERSION_FILE, "r", encoding="utf-8") as f:
        ver = f.read().strip()
    # Expect major.minor format
    assert ver.count(".") >= 1
    major_minor = ver.split(".")[:2]
    assert all(part.isdigit() for part in major_minor)


@pytest.mark.skip(reason="Research MCP server main.py not implemented or not required for current tests.")
def test_research_server_placeholder():
    pass
# ...existing code...