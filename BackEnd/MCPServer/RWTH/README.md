# [MCP Server] – Mensa Query

## Description

This MCP-compatible server provides up-to-date information on the current and upcoming meals served in university canteens (Mensen), also the current gym occupancy (RWTH Gym). It is designed to respond to natural language queries such as:

- "What's for lunch today at Mensa Academica?"
- "How many people are currently in the gym?"

## Features

- Querying today/tomorrow/any specific day's menu
- Filtering vegetarian/vegan/meat dishes
- Querying based on types of menu (e.g., Classics)
- Checking the current gym occupancy and status

---

## Getting Started

### Prerequisites

- Python 3.10+
- [`uv`](https://docs.astral.sh/uv/) installed (`pip install uv` or use `pipx`)

### Install Dependencies

```bash
uv init      # if not already done
uv pip sync  # Install dependencies from uv.lock
```

### Run the MCP Server Mensa

```bash

cd BackEnd/MCPServer/RWTH
uv run main.py
```

---

## Tools

### 1. `get_menu_by_date`

**Description**: Returns the Mensa menu for a specific date or time period (providing start and end date). The Mensa opens from Monday to Friday every week (except holidays). So normal query for the whole week will only return the menu for Monday to Friday.

**Parameters**:

- `start_date (str)`: The start date of the menu query, in a human-readable format (e.g., `"2025-07-22"`).
- `end_date (str, optional)`: The end date of the menu query, in a human-readable format (e.g., `"2025-07-25"`).
  > If not provided, defaults to the same as start_date (single day query).

**Returns**:

- `dict`: A dictionary where each key is a date (e.g., `"Monday, 21.07.2025"`) and the value is a list of menu items for that day.

### 2. `get_menu_by_type`

**Description**: Returns the Mensa menu filtered by meal type (e.g., vegetarian, vegan, meat).

**Parameters**:

- `meal_type (str)`: The type of meal to filter by (e.g., `"vegetarian"`, `"vegan"`, `"meat"`).

**Returns**:

- `list`: A list of menu items matching the specified type.

### 3. `get_menu_by_ingredient`

**Description**: Returns the Mensa menu filtered by ingredient or dietary preference. Supports both inclusion and exclusion of ingredients.

**Parameters**:

- `ingredientQuery (str)`: Ingredient or dietary keyword. Possible values include:
  - `"beef"`, `"pork"`, `"pig"`, `"poultry"`, `"chicken"`, `"fish"`, `"seafood"`, `"plant-based"`, `"plant-based & vegan"`, `"vegan"`, `"vegetarian"`, `"plant"`, `"meat"`, `"flesh"`.
  - You can also use exclusion keywords: `"no"`, `"not"`, `"without"`, `"except"`, e.g. `"no pork"`, `"not fish"`, `"without chicken"`, `"except beef"`.

**Returns**:

- `dict`: A dictionary containing:
  - `menu`: Filtered menu items grouped by day.
  - `selected_types`: List of included ingredient types.
  - `excluded_types`: List of excluded ingredient types.
  - `prompt`: The query used for filtering.

### 4. `get_gym_status`

**Description**: Return the current gym status, including occupancy and a status message.

**Parameters**: None

**Returns**:

- `dict`: A dictionary containing:
  - `occupancy (str)`: The current gym occupancy as a string (e.g., "25").
  - `status (str)`: A description of the gym status based on the occupancy:
    - `<50`: `"Few people"`
    - `50-100`: `"Normal occupancy"`
    - `100-150`: `"Crowded"`
    - `>150`: `"Very crowded"`

### 5. `get_current_week_and_date`

**Description**: Gets the current date (e.g. 2025-07-22), day of the week (e.g. Monday), and the start and end dates of the current week.

**Parameters**: None

**Returns**:

- `dict`: A dictionary containing:
  - `current_date (str)`: The current date in the format 'YYYY-MM-DD'.
  - `current_day (str)`: The current day of the week (e.g., "Monday").
  - `week_start (str)`: The start date of the current week (Monday) in the format 'YYYY-MM-DD'.
  - `week_end (str)`: The end date of the current week (Sunday) in the format 'YYYY-MM-DD'.

## Environment & Configuration

Managed by `pyproject.toml` and `uv.lock`.
No need for manual `.env` configuration.

### Main files

- `main.py`: FastMCP server implementation, tool/resource definitions, and Starlette app setup.
- `mensa.py`: Logic for fetching and parsing Mensa menu data.
- `gym.py`: Logic for querying RWTH Gym occupancy.
ingredient_rules.json: Ingredient classification rules for menu filtering.
- `requirements.txt`: Python dependencies.
- `uv.lock`: Locked dependency versions.
- `README.md`: Documentation for the MCP server.

## Acknowledgments

This MCP server was made possible with the help of the following tools, frameworks, and data sources:

- **Programming Languages and Frameworks**:
  - Python
  - uv
  - Starlette
  - BeautifulSoup

- **Data Sources**:
  - [Studierendenwerk Aachen](https://www.studierendenwerk-aachen.de/) for Mensa menu data.
  - [Data Science Club Aachen](https://data-science-club.de/gym-tracker/) for Gym occupancy data.  
  