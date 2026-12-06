# Data source: https://www.studierendenwerk-aachen.de/speiseplaene/academica-w-en.html
# Copyright: Menu data provided by Studierendenwerk Aachen (https://www.studierendenwerk-aachen.de/)
# Usage: For educational and non-commercial purposes only. Please refer to the data provider's terms of use.
import requests
from bs4 import BeautifulSoup
from dotenv import load_dotenv
import os
import pandas as pd

def get_mensa_menu():
    """
    Retrieves the Mensa menu from the specified URL.

    This function sends a GET request to the Mensa homepage URL (defaulting to
    "https://www.studierendenwerk-aachen.de/speiseplaene/academica-w-en.html"),
    parses the HTML content, and extracts the menu items.

    Environment Variables:
        Mensa_Home_Page (str): The URL of the Mensa homepage. Defaults to the Academica Mensa menu.

    Returns:
        list: A list of dictionaries, where each dictionary represents a menu item
              with details such as meal type, name, and price.
    """
    # Load environment variables from a .env file
    load_dotenv()
    
    # Send a GET request to the specified URL
    Mensaurl = os.getenv("Mensa_Home_Page","https://www.studierendenwerk-aachen.de/speiseplaene/academica-w-en.html")
    response = requests.get(Mensaurl)

    # Check if the request was successful (status code 200)
    if response.status_code == 200:
        html_content = response.content
        # print(html_content)
    else:
        print(response)
        
    soup = BeautifulSoup(html_content, 'html.parser')

    ingredient_map = {
        "Rind": "Beef",
        "rind": "Beef",
        "Schwein": "Pork",
        "schwein": "Pork",
        "Geflügel": "Poultry",
        "geflügel": "Poultry",
        "vegan": "Vegan",
        "vegane": "Vegan",
        "vegetarisch": "Vegetarian",
        "OLV": "Plant-based",
        "olv": "Plant-based",
        "Fisch": "Fish",
        "fisch": "Fish",
    }
    
    records = {}
    allDays = soup.find_all("div", class_="preventBreak")
    today = None
    for i, block in enumerate(allDays):
        if block.find("div", class_="active-panel"):
            today = i
            break

    if today is not None:
        allDays= allDays[today:]
    # if today Mensa opens, then only show the rest of the week
    # else show the whole week (means today is the weekend)
    for block in allDays:
        date_tag = block.find("h3")
        day_of_week = date_tag.get_text(strip=True) if date_tag else "Unknown"
        print(f"{day_of_week}:")
        panel = block.find("div", class_=["active-panel", "default-panel"])
        if not panel:
            print(f" - Skipped {day_of_week}, no panel found.")
            continue

        menu = panel.find(class_="menues")
        if not menu:
            print(f" - Skipped {day_of_week}, no menu found.")
            continue

        meals = menu.select("td.menue-wrapper")

        for meal in meals:
            try:
                meal_type = meal.find(class_="menue-category").get_text(strip=True)
                if meal_type.endswith("Classics") and meal_type.strip() != "Classics":
                    meal_type = meal_type[:-len("Classics")].strip()
                meal_name_tag = meal.find(class_="expand-nutr")

                for tag in meal_name_tag.find_all(["span", "sup"]):
                    tag.decompose()
                meal_name = meal_name_tag.get_text(strip=True)

                meal_price = meal.find(class_="menue-price").get_text(strip=True)

                # Extract ingredient information
                tr = meal.find_parent("tr")
                ingredient = ""
                if tr and tr.has_attr("class"):
                    class_list = [cls.lower() for cls in tr["class"]]
                    if "vegan" in class_list and "olv" in class_list:
                        ingredient = "Plant-based & Vegan"
                    else:
                        for cls in class_list:
                            if cls in ingredient_map:
                                ingredient = ingredient_map[cls]
                                break

                 # Initialize the day key in the dictionary if not already present
                if day_of_week not in records:
                    records[day_of_week] = []

                # Append the meal details to the corresponding day
                records[day_of_week].append({
                    "meal_type": meal_type,
                    "meal_name": meal_name,
                    "price": meal_price,
                    "ingredient": ingredient
                })

                # print(f" - {meal_type}: {meal_name} ({meal_price}) [{ingredient}]")
            except AttributeError as e:
                print(f" - Error extracting meal details: {e}")
                continue

    print("Scraping completed. Extracted records")
    return records

if __name__ == "__main__":
    records = get_mensa_menu()
    print(records)