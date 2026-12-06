# Data source: https://data-science-club.de/charts/current_capacity.txt
# Copyright: Data provided by Data Science Club Aachen (https://data-science-club.de/)
# Usage: For educational and non-commercial purposes only. Please refer to the data provider's terms of use.

import requests

def get_gym_count():
    """
    Retrieves the current gym occupancy from the Data Science Club Aachen API.

    This function sends a GET request to the API endpoint 
    "https://data-science-club.de/charts/current_capacity.txt" to fetch the 
    current number of people in the gym.

    Returns:
        tuple: A tuple containing:
            - str: The current gym occupancy as a string (e.g., "25").
            - str: A description of the gym status based on the occupancy:
                - "<50": "Few people"
                - "50-100": "Normal occupancy"
                - "100-150": "Crowded"
                - ">150": "Very crowded"

    Raises:
        requests.exceptions.RequestException: If the HTTP request fails or the 
        server returns an error status code.
    """
    # API endpoint for gym occupancy data
    url = "https://data-science-club.de/charts/current_capacity.txt"

    response = requests.get(url)
    response.raise_for_status()
    occupancy = int(response.text.strip())

    # Determine the gym status based on the occupancy
    if occupancy < 50:
        status = "Few people"
    elif 50 <= occupancy <= 100:
        status = "Normal occupancy"
    elif 100 < occupancy <= 150:
        status = "Crowded"
    else:
        status = "Very crowded"

    # Return both the occupancy and the status
    return str(occupancy), status

if __name__ == "__main__":
    """
    Main function for testing the get_gym_count function.

    Fetches the current gym occupancy and prints it along with the status.
    """
    # Call the get_gym_count function to retrieve gym occupancy and status
    occupancy, status = get_gym_count()

    # Print the retrieved gym occupancy and status
    print(f"Current gym occupancy: {occupancy}")
    print(f"Gym status: {status}")