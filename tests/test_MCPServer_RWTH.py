# ...existing code replaced for unittest/pytest compatibility...
import os
import sys
import importlib.util
import unittest

# Try optional dependency
try:
    import experta  # noqa: F401
    HAS_EXPERTA = True
except ImportError:
    HAS_EXPERTA = False

# If experta missing, define a skipped TestCase for unittest and stop.
if not HAS_EXPERTA:
    class TestRWTHSkipped(unittest.TestCase):
        @unittest.skip("experta not installed; RWTH tests skipped")
        def test_experta_missing(self):
            pass
else:
    # Normal test definitions (pytest style also works when running pytest)
    import pytest  # only if experta present
    import importlib.util
    from unittest.mock import patch

    RWTH_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../BackEnd/MCPServer/RWTH"))
    if RWTH_DIR not in sys.path:
        sys.path.insert(0, RWTH_DIR)

    spec = importlib.util.spec_from_file_location("rwth_main", os.path.join(RWTH_DIR, "main.py"))
    rwth_main = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(rwth_main)

    def test_get_current_week_and_date_structure():
        data = rwth_main.get_current_week_and_date()
        assert isinstance(data, dict)
        for key in ["current_date", "current_day", "week_start", "week_end"]:
            assert key in data
            assert isinstance(data[key], str)
        assert data["week_start"] <= data["current_date"] <= data["week_end"]

    def test_process_ingredient_query_basic():
        result = rwth_main.process_ingredient_query("meat, chicken, no fish, pork")
        assert isinstance(result, list)
        assert len(result) > 0

    @pytest.mark.asyncio
    async def test_get_gym_status_mocked():
        with patch.object(rwth_main.gym, "get_gym_count", return_value=(42, "Open")):
            data = await rwth_main.get_gym_status()
        assert isinstance(data, dict)
        assert data.get("occupancy") == 42
        assert data.get("status") == "Open"
# ...existing code...