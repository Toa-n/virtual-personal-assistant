from __future__ import print_function
import os.path
import pickle
from datetime import datetime, timedelta
import os

from google.auth.transport.requests import Request
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build


ENVIRONMENT = os.getenv("ENV", "development")

# If modifying these scopes, delete your token.json.
SCOPES = ['https://www.googleapis.com/auth/calendar']

def authenticate_google_calendar(credentials_file='secrets/credentials.json', token_file='secrets/token.json'):
    """
    Authenticate to Google Calendar using OAuth2 credentials.
    The credentials_file should be the JSON file you downloaded from the Google Cloud Console.
    A token is saved in token_file so subsequent runs don't require re-authentication.
    """
    creds = None
    # Check if token.json exists (stored credentials)
    if os.path.exists(token_file):
        with open(token_file, 'rb') as token:
            creds = pickle.load(token)
    
    # If no valid credentials are available, let the user log in.
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(credentials_file, SCOPES)
            if ENVIRONMENT == "development":
                # Use local server flow for development
                creds = flow.run_local_server(port=0)
            else:  
                auth_url, _ = flow.authorization_url(prompt='consent')
                
                # Print the URL for the user to open in their browser
                print(f'Please go to this URL to authorize access: {auth_url}')
                
                # Get the authorization code from the user
                code = input('Enter the authorization code: ')
                
                # Exchange the code for a token
                flow.fetch_token(code=code)
                creds = flow.credentials
        # Save the credentials for future runs
        with open(token_file, 'wb') as token:
            pickle.dump(creds, token)
    
    service = build('calendar', 'v3', credentials=creds)
    return service

def list_events(service, calendar_id='primary', start=None, end=None):
    """
    List events on the specified Google Calendar between 'start' and 'end'.
    
    If start and end are not provided, this defaults to the next 7 days.
    
    Returns:
        A list of dictionaries with basic event details.
    """
    if start is None:
        start = datetime.utcnow()
    if end is None:
        end = datetime.utcnow() + timedelta(days=7)
    
    time_min = start.isoformat() + 'Z'  # 'Z' indicates UTC time
    time_max = end.isoformat() + 'Z'
    
    events_result = service.events().list(
        calendarId=calendar_id, timeMin=time_min, timeMax=time_max,
        singleEvents=True, orderBy='startTime').execute()
    events = events_result.get('items', [])

    event_list = []
    for event in events:
        start_dt = event.get('start', {}).get('dateTime', event.get('start', {}).get('date'))
        end_dt = event.get('end', {}).get('dateTime', event.get('end', {}).get('date'))
        event_list.append({
            'id': event.get('id'),
            'summary': event.get('summary'),
            'start': start_dt,
            'end': end_dt,
            'description': event.get('description'),
            'attendees': event.get('attendees', []),
        })

    return event_list

def create_event(service, calendar_id='primary', summary='No Title', start_time=None, end_time=None,
                 attendees=None, description=None):
    """
    Create a new event on Google Calendar.
    
    Args:
         service: The authenticated Google Calendar service.
         calendar_id: The calendar ID. The default 'primary' refers to the primary calendar.
         summary (str): The title of the event.
         start_time (datetime): Start time (should be a timezone-aware datetime or assumed UTC).
         end_time (datetime): End time.
         attendees (list): List of email addresses for attendees.
         description (str): A description for the event.
         
    Returns:
         The created event as returned by the API.
    """
    if start_time is None or end_time is None:
        raise ValueError("start_time and end_time must be provided as datetime objects.")
    
    event_body = {
        'summary': summary,
        'description': description,
        'start': {
            'dateTime': start_time.isoformat(),
            'timeZone': 'UTC',
        },
        'end': {
            'dateTime': end_time.isoformat(),
            'timeZone': 'UTC',
        }
    }
    if attendees:
        event_body['attendees'] = [{'email': email} for email in attendees]
    
    event = service.events().insert(calendarId=calendar_id, body=event_body).execute()
    return event

def update_event(service, calendar_id='primary', event_id=None, summary=None, start_time=None, end_time=None,
                 attendees=None, description=None):
    """
    Update an existing event on Google Calendar.
    
    Args:
         service: The authenticated Google Calendar service.
         calendar_id: The calendar ID.
         event_id: The ID of the event to update.
         summary (str): (Optional) New title.
         start_time (datetime): (Optional) New start time.
         end_time (datetime): (Optional) New end time.
         attendees (list): (Optional) New list of attendees.
         description (str): (Optional) New description.
         
    Returns:
         The updated event as returned by the API.
    """
    if event_id is None:
        return ("An event_id must be provided to update an event.")
    
    # First, retrieve the existing event.
    event = service.events().get(calendarId=calendar_id, eventId=event_id).execute()
    
    if summary is not None:
        event['summary'] = summary
    if description is not None:
        event['description'] = description
    if start_time is not None:
        event['start'] = {'dateTime': start_time.isoformat(), 'timeZone': 'UTC'}
    if end_time is not None:
        event['end'] = {'dateTime': end_time.isoformat(), 'timeZone': 'UTC'}
    if attendees is not None:
        event['attendees'] = [{'email': email} for email in attendees]
    
    updated_event = service.events().update(calendarId=calendar_id, eventId=event_id, body=event).execute()
    return updated_event

def delete_event(service, calendar_id='primary', event_id=None):
    """
    Delete an event from Google Calendar.
    
    Args:
         service: The authenticated Google Calendar service.
         calendar_id: The calendar ID.
         event_id: The ID of the event to delete.
    """
    if event_id is None:
        return ("An event_id must be provided to delete an event.")
    
    service.events().delete(calendarId=calendar_id, eventId=event_id).execute()
    return f"Event with ID {event_id} deleted successfully from calendar {calendar_id}."

# Example usage:
if __name__ == "__main__":
    # Authenticate to Google Calendar
    service = authenticate_google_calendar()
    
    # List events in the next 7 days
    print("Upcoming events:")
    events = list_events(service)
    for event in events:
        print(event)
    
    # Create a new event (for testing purposes)
    now = datetime.utcnow()
    start = now + timedelta(minutes=10)
    end = now + timedelta(minutes=40)
    created_event = create_event(
        service,
        summary="Test Event from API",
        start_time=start,
        end_time=end,
        attendees=["example@example.com"],  # Replace with valid email addresses
        description="This event was created via the Google Calendar API."
    )
    print("\nCreated event:")
    print(created_event)
    
    # # Update the event by modifying its summary
    # event_id = created_event.get('id')
    # updated_event = update_event(
    #     service,
    #     event_id=event_id,
    #     summary="Updated Test Event Title"
    # )
    # print("\nUpdated event:")
    # print(updated_event)
    
    # # Delete the event
    # delete_event(service, event_id=event_id)
    # print("\nEvent deleted.")