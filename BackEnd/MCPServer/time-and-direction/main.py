from typing import Any
from mcp.server.fastmcp import FastMCP
from datetime import datetime
from zoneinfo import ZoneInfo 
from starlette.applications import Starlette
from mcp.server.sse import SseServerTransport
from starlette.requests import Request
from starlette.routing import Mount, Route
from mcp.server import Server
import uvicorn
import argparse
import httpx
import re
import os
import urllib.parse
from dotenv import load_dotenv

import googlecalendar

# Load environment variables from .env file
load_dotenv()

mcp = FastMCP("Time and Directions Server")

googlecalendarservice = googlecalendar.authenticate_google_calendar()

@mcp.tool()
def list_google_calendar_events(
    calendar_id: str = "primary",
    start: str = None,
    end: str = None
) -> Any:
    """
    Lists events from a Google Calendar. If start and end are not provided, this defaults to the next 7 days.
    
    Parameters:
        calendar_id (str): The ID of the calendar to list events from. Default: "primary".
        start (str): Start time in ISO format (optional).
        end (str): End time in ISO format (optional).
    
    Returns:
        A list of events with their details.
    """
    return googlecalendar.list_events(googlecalendarservice, calendar_id, start, end)

@mcp.tool()
def create_google_calendar_event(
    calendar_id: str = "primary",
    summary: str = "No Title",
    start_time: str = None,
    end_time: str = None,
    attendees: list[str] = None,
    description: str = None
) -> Any:
    """
    Creates a new event on Google Calendar.

    Parameters:
        calendar_id (str): The ID of the calendar to create the event in. Default: "Primary".
        summary (str): The title of the event. Default: "No Title".
        start_time (str): Start time in ISO format (should be timezone-aware).
        end_time (str): End time in ISO format.
        attendees (list[str]): List of email addresses for attendees. Default: None.
        description (str): A description for the event. Default: None.

    Returns:
        The created event details.
    """
    start_time_datetime = datetime.fromisoformat(start_time) if start_time else None
    end_time_datetime = datetime.fromisoformat(end_time) if end_time else None
    return googlecalendar.create_event(
        googlecalendarservice, calendar_id, summary, start_time_datetime, end_time_datetime, attendees, description
    )

@mcp.tool()
def update_google_calendar_event(
    calendar_id: str = "primary",
    event_id: str = None,
    summary: str = None,
    start_time: str = None,
    end_time: str = None,
    attendees: list[str] = None,
    description: str = None
) -> Any:
    """
    Updates an existing event on Google Calendar.

    Parameters:
        calendar_id (str): The ID of the calendar containing the event.
        event_id (str): The ID of the event to update.
        summary (str): New title for the event (optional).
        start_time (str): New start time in ISO format (optional).
        end_time (str): New end time in ISO format (optional).
        attendees (list[str]): New list of email addresses for attendees (optional).
        description (str): New description for the event (optional).

    Returns:
        The updated event details.
    """
    start_time_datetime = datetime.fromisoformat(start_time) if start_time else None
    end_time_datetime = datetime.fromisoformat(end_time) if end_time else None
    return googlecalendar.update_event(
        googlecalendarservice, calendar_id, event_id, summary, start_time_datetime, end_time_datetime, attendees, description
    )

@mcp.tool()
def delete_google_calendar_event(
    calendar_id: str = "primary",
    event_id: str = None
) -> Any:
    """
    Deletes an event from Google Calendar.

    Parameters:
        calendar_id (str): The ID of the calendar containing the event.
        event_id (str): The ID of the event to delete.

    Returns:
        A confirmation message or error details.
    """
    return googlecalendar.delete_event(googlecalendarservice, calendar_id, event_id)


# @mcp.tool()
# def get_time_timezone() -> str:
#     """
#     Returns the current time in the default timezone (UTC).
#     Example Query: "Tell me the current time"
#     """
#     now = datetime.now(ZoneInfo("UTC"))
#     formatted_time = now.strftime("%Y-%m-%d %H:%M:%S %Z")
#     return f"The current time in UTC is: {formatted_time}"

@mcp.tool()
def get_time_at_timezone(timezone: str = "Europe/Berlin") -> str:
    """
    Returns the current time in the specified timezone.
    Parameters:
        timezone (str): The IANA timezone name to get the current time for. Default: "Europe/Berlin".

    Returns:
        A string with the current time in the specified timezone.
    """
    try:
        now = datetime.now(ZoneInfo("UTC"))
        tz = ZoneInfo(timezone)
        local_time = now.astimezone(tz)
        formatted_time = local_time.strftime("%Y-%m-%d %H:%M:%S %Z")
        return f"The current time in {timezone} is: {formatted_time}"
    except Exception as e:
        return f"Error: Could not get time for timezone '{timezone}'. {str(e)}"

@mcp.tool()
async def get_directions(origin: str, destination: str, mode: str = "driving") -> str:
    """
    Returns step-by-step directions from an origin to a destination using the Google Maps Directions API.
    Parameters:
        origin (str): The starting point for the directions (e.g., "Berlin, Germany").
        destination (str): The endpoint for the directions (e.g., "Munich, Germany").
        mode (str): Transportation mode - "driving", "walking", "bicycling", or "transit" (default: "driving").
    
        Returns:
        A string containing the step-by-step directions and a clickable Google Maps link.
    """
    # Retrieve the API key from environment variables.
    api_key = os.getenv("GOOGLE_MAPS_API_KEY")
    if not api_key:
        return "Error: GOOGLE_MAPS_API_KEY environment variable is not set. Please check your .env file."

    # Validate transportation mode
    valid_modes = ["driving", "walking", "bicycling", "transit"]
    if mode.lower() not in valid_modes:
        return f"Error: Invalid transportation mode '{mode}'. Valid modes are: {', '.join(valid_modes)}"

    # Build the request URL and parameters.
    url = "https://maps.googleapis.com/maps/api/directions/json"
    params = {
        "origin": origin,
        "destination": destination,
        "mode": mode.lower(),
        "key": api_key
    }

    # Make an asynchronous HTTP request using httpx.
    async with httpx.AsyncClient() as client:
        response = await client.get(url, params=params)

    # Check for HTTP errors.
    if response.status_code != 200:
        return f"Error: Received status code {response.status_code} from Google Maps API."

    data = response.json()

    # Check the API response status.
    if data.get("status") != "OK":
        return (
            f"Error from Google Maps API: {data.get('status')} - "
            f"{data.get('error_message', 'No error message provided.')}"
        )

    # Parse the directions from the first route and its first leg.
    try:
        leg = data["routes"][0]["legs"][0]
    except (IndexError, KeyError):
        return "Error: Unable to parse directions from the response."

    directions = ["Directions:"]
    for i, step in enumerate(leg.get("steps", []), start=1):
        # Remove HTML tags from the instruction.
        instruction = re.sub(r"<[^>]+>", "", step.get("html_instructions", ""))
        distance = step.get("distance", {}).get("text", "")
        directions.append(f"Step {i}: {instruction} ({distance})")

    # Generate Google Maps URL for the route (without API key for security)
    # Use the simple query parameter format which works reliably
    maps_url = (
        f"https://www.google.com/maps/dir/?api=1"
        f"&origin={urllib.parse.quote(origin)}"
        f"&destination={urllib.parse.quote(destination)}"
        f"&travelmode={mode.lower()}"
    )
    
    # Add the clickable map link to the response
    directions.append(f"\n**📍 [View route in Google Maps]({maps_url})**")

    return "\n".join(directions)

def create_starlette_app(mcp_server: Server, *, debug: bool = False) -> Starlette:
    """Create a Starlette application that can serve the provided mcp server with SSE."""
    sse = SseServerTransport("/messages/")

    async def handle_sse(request: Request) -> None:
        async with sse.connect_sse(
                request.scope,
                request.receive,
                request._send,  # noqa: SLF001
        ) as (read_stream, write_stream):
            await mcp_server.run(
                read_stream,
                write_stream,
                mcp_server.create_initialization_options(),
            )

    return Starlette(
        debug=debug,
        routes=[
            Route("/sse", endpoint=handle_sse),
            Mount("/messages/", app=sse.handle_post_message),
        ],
    )

if __name__ == "__main__":
    mcp_server = mcp._mcp_server  # noqa: WPS437
    
    parser = argparse.ArgumentParser(description='Run Timezone MCP SSE-based server')
    parser.add_argument('--host', default='0.0.0.0', help='Host to bind to')
    parser.add_argument('--port', type=int, default=8080, help='Port to listen on')
    args = parser.parse_args()

    # Bind SSE request handling to MCP server
    starlette_app = create_starlette_app(mcp_server, debug=True)

    uvicorn.run(starlette_app, host=args.host, port=args.port)