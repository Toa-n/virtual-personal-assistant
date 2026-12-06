# [MCP Server] – Time and Direction Query

## Description

This MCP-compatible server provides up-to-date information for time and navigation queries. It is designed to respond to natural language queries such as "What time is it in Tokyo?" and "How do I get from RWTH Aachen to the Hauptbahnhof?".

## Features

- Querying the current time or time in a specific timezone/location
- Converting time between different timezones
- Getting directions between two locations (step-by-step navigation)
- Integration with mapping and geolocation APIs

---

## Getting Started

### Prerequisites

- Python 3.10+
- [`uv`](https://docs.astral.sh/uv/) installed (`pip install uv` or use `pipx`)

### Configure

- Copy `.env.example` to `.env` and set `GOOGLE_MAPS_API_KEY`.
- Save the OAuth client file (type *Desktop app*) from the Google Cloud Console as `secrets/credentials.json`. On the first start, a browser window asks for consent and the token is saved to `secrets/token.json`.

### Run the MCP Server

```bash

cd BackEnd/MCPServer/time-and-direction
uv run main.py
```

---

## Tools

### 1. `list_google_calendar_events`

**Description**: Lists events from a Google Calendar. If start and end are not provided, it defaults to the next 7 days.

**Parameters:**

- `calendar_id (str)`: The ID of the calendar to list events from. Default: "primary".
- `start (str)`: Start time in ISO format (optional).
-` end (str)`: End time in ISO format (optional).

**Returns:**

- `list[dict]`: A list of events with details such as id, summary, start, end, description, and attendees.

### 2. `create_google_calendar_event`

**Description**: Creates a new event on Google Calendar.

**Parameters**:

- `calendar_id (str)`: The ID of the calendar to create the event in. Default: "primary".
- `summary (str)`: The title of the event. Default: "No Title".
- `start_time (str)`: Start time in ISO format (should be timezone-aware).
- `end_time (str)`: End time in ISO format.
- `attendees (list[str])`: List of email addresses for attendees. Default: None.
- `description (str)`: A description for the event. Default: None.

**Returns:**

- `dict`: The created event details as returned by the Google Calendar API. 

### 3. `update_google_calendar_event`

**Description**: Updates an existing event on Google Calendar.

**Parameters**:

- `calendar_id (str)`: The ID of the calendar containing the event. Default: "primary".
- `event_id (str)`: The ID of the event to update.
- `summary (str)`: New title for the event (optional).
- `start_time (str)`: New start time in ISO format (optional).
- `end_time (str)`: New end time in ISO format (optional).
- `attendees (list[str])`: New list of email addresses for attendees (optional).
- `description (str)`: New description for the event (optional).

**Returns:**

- `dict`: The updated event details as returned by the Google Calendar API.  

### 4. `delete_google_calendar_event`

**Description**: Deletes an event from Google Calendar.

**Parameters**:

- `calendar_id (str)`: The ID of the calendar containing the event. Default: "primary".
- `event_id (str)`: The ID of the event to delete.

**Returns**:

- `str`: A confirmation message or error details.  

### 5. `get_time_at_timezone`

**Description**: Returns the current time in the specified timezone.

**Parameters**:

- `timezone (str)`: The timezone to query (e.g., "Europe/Berlin").

**Returns**:

- `str`: The current time in the specified timezone.

### 6. `get_directions`

**Description**: Provides step-by-step directions between two locations using Google Maps API.

**Parameters**:

- `origin (str)`: Starting location.
- `destination (str)`: Destination location.

**Returns**:

- `str`: A string containing the step-by-step directions.

## Environment & Configuration

Managed by `pyproject.toml` and `uv.lock`.
Requires `GOOGLE_MAPS_API_KEY` in `.env` and Google OAuth files in `secrets/` (see [Configure](#configure)).

### Main files

- `main.py`: FastMCP server implementation, tool/resource definitions, and Starlette app setup.
- `googlecalendar.py`: Logic for Google Calendar API integration.
- `requirements.txt`: Python dependencies.
- `uv.lock`: Locked dependency versions.
- `.python-version`: Specifies the Python version used for the project.
- `README.md`: Documentation for the MCP server.

## Acknowledgments

This MCP server was made possible with the help of the following tools, frameworks, and data sources:

- **Programming Languages and Frameworks**:

- Python
- uv
- Starlette
- httpx

- **APIs and Data Sources**:

- Google Maps API for directions and geolocation.
- Google Calendar API for event management.  
