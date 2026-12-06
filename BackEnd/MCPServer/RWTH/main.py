import os
import re
import dateparser
from datetime import datetime, timedelta
from mcp.server.fastmcp import FastMCP, Context
from mcp.server.sse import SseServerTransport
from mcp.server import Server
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.routing import Mount, Route
from starlette.responses import PlainTextResponse
import argparse
import uvicorn
import mensa
import gym
# from durable.lang import ruleset, when_all, m, post
from experta import *
import json

# first is the rule engine part to determine the ingredients in the query
# load JSON files
BASE_DIR = os.path.dirname(__file__)
RULE_FILE = os.path.join(BASE_DIR, "ingredient_rules.json")
with open(RULE_FILE, "r", encoding="utf-8") as f:
    rules = json.load(f)

collected_ingredients = set()
# define rule engine rules for ingredient classification
class Ingredient(Fact):
    query = Field(str, mandatory=True)

def build_engine_class(rulesConfig):
    collected = set()
    # collected is used to store the labels being triggered 
    def makeRules(labels, keywords):
        @Rule(Ingredient(query=MATCH.q & P(lambda q, kws=keywords: any(k in q.lower() for k in kws))))
        # if the query contains any of the keywords, then the rule is triggered
        def rulesets(self):
            for label in labels:
                collected.add(label)
            # add the label to the collected set
        return rulesets
    rules_dict = {}
    for rule in rulesConfig:
        ruleName = "_".join(rule['label']).replace(' ', '_')
        rules_dict[ruleName] = makeRules(rule['label'], rule['keywords'])
        # for each rule in the rules_config, create a rule function and add it to the rules_dict
    DynamicEngine = type('DynamicIngredientEngine', (KnowledgeEngine,), rules_dict)
    return DynamicEngine, collected

def process_ingredient_query(query: str):
    exclude_words = ["no", "without", "except"]
    exclude_list = []
    lower_query = query.lower()
    for word in exclude_words:
        if word in lower_query:
            after = lower_query.split(word, 1)[1]
            # using rational expression to substitute 'and' or 'or' with ','
            after_cleaned = re.sub(r'\b(and|or)\b', ',', after, flags=re.IGNORECASE)
            exclude_list = [k.strip() for k in after_cleaned.split(',') if k.strip()]
            break
    DynamicEngine, collected_ingredients = build_engine_class(rules)
    engine = DynamicEngine()
    engine.reset()
    engine.declare(Ingredient(query=query))
    engine.run()
    result_before = set(collected_ingredients)
    print("Result before exclusion:", result_before)
    exclude_labels = set()
    if exclude_list:
        for rule in rules:
            if any(ex_kw in rule['keywords'] for ex_kw in exclude_list):
                for label in rule['label']:
                    exclude_labels.add(label)
        result = [label for label in result_before if label not in exclude_labels]
    print("Exclude label:", exclude_labels)
    print("Result after exclusion:", result)
    return result

# next is the mcp part
mcp = FastMCP("RWTH Server")
@mcp.resource(
    name="mensa_meals",
    description="Menu items from the student cafeteria this week",
    uri="resource://mensaMenu")
async def get_menu():
   return mensa.get_mensa_menu()

@mcp.tool()
async def get_menu_by_date(start_date: str, end_date: str = None, ctx: Context = None) -> dict:
    """
    Returns the Mensa menu for a specific date or time period (providing start and end date). The Mensa opens from Monday to Friday every week (except holidays). So normal query for the whole week will only return the menu for Monday to Friday.

    Parameters:
        start_date (str): The start date of the menu query, in a human-readable format (e.g., "2025-07-22").
        end_date (str, optional): The end date of the menu query, in a human-readable format (e.g., "2025-07-25").
                                 If not provided, defaults to the same as start_date (single day query).

    Returns:
        dict: A dictionary where each key is a date (e.g., "Monday, 21.07.2025") and the value is a list of menu items for that day.
    """
    # If end_date is not provided, set it to start_date for single day query
    if not end_date:
        end_date = start_date

    # Parse the input dates
    parsed_start = dateparser.parse(start_date)
    parsed_end = dateparser.parse(end_date)

    # Validate the parsed dates
    if not parsed_start or not parsed_end:
        if ctx:
            await ctx.warn(f"Could not understand the dates: '{start_date}' or '{end_date}'")
        return {}

    if parsed_start > parsed_end:
        if ctx:
            await ctx.warn(f"The start date '{start_date}' must be earlier than or equal to the end date '{end_date}'")
        return {}

    # Fetch the full menu
    menu = mensa.get_mensa_menu()

    # Filter the menu for the specified time period
    filtered_menu = {}
    for day, meals in menu.items():
        try:
            # Parse the day into a date object
            item_date = dateparser.parse(day, date_formats=["%A, %d.%m.%Y"])
            if item_date:
                # item_date = item_date.date()
                # Check if the item date is within the specified range
                if parsed_start.date() <= item_date.date() <= parsed_end.date():
                    # date_str = item_date.strftime("%Y-%m-%d")
                    if day not in filtered_menu:
                        filtered_menu[day] = []
                    filtered_menu[day].extend(meals)
        except Exception as e:
            print(f"Error parsing date for day: {item_date}, Error: {e}")
            continue

    return filtered_menu

@mcp.tool()
async def get_menu_by_type(meal_type: str, ctx: Context = None) -> dict:
    """
    Returns the Mensa menu filtered by the type of the meal (e.g., Classic, Pizza, Wok, Burger) for the current week and the next week, grouped by day.

    Parameters:
        meal_type (str): The type of the meal to filter by (e.g., "Classic", "Pizza", "Wok", "Burger").

    Returns:
        dict: A dictionary where each key is a date (e.g., "Monday, 21.07.2025") and the value is a list of menu items
              matching the specified meal type for that day.
    """
    # Fetch the full menu
    menu = mensa.get_mensa_menu()

    # Filter the menu by meal type and group by day
    filtered_menu = {}
    for day, meals in menu.items():
        for meal in meals:
            if meal_type.lower() in meal["meal_type"].lower() or meal['meal_type'].lower() in meal_type.lower():
                if day not in filtered_menu:
                    filtered_menu[day] = []
                filtered_menu[day].append({
                    "meal_type": meal["meal_type"],
                    "meal_name": meal["meal_name"],
                    "price": meal["price"],
                    "ingredient": meal.get("ingredient", "")
                })

    # If no meals are found, warn the user
    if not filtered_menu:
        if ctx:
            await ctx.warn(f"No meals found for the specified type: '{meal_type}'")
        print(f"No meals found for the specified type: '{meal_type}'")

    return filtered_menu

@mcp.tool()
async def get_menu_by_ingredient(ingredientQuery: str) -> dict:
    """
    Filters the Mensa menu based on included and excluded ingredients.

    Parameters:
        ingredientQuery (str): Specifies ingredients to include and exclude.
            Format: `(ingredients to include) (no/without/except) (ingredients to exclude)`
            Available Ingredients: "beef", "pork", "poultry", "chicken", "fish", "plant-based", "plant-based & vegan", "vegan", "vegetarian", "plant", "meat", "flesh".
            Use exclusion keywords ('no', 'without', 'except') for exclusions.
                For multiple exclusions, separate ingredients with 'and' or ',' or 'or'. Example: "no beef and pork", "without fish, chicken", "except vegan or plant-based"

    Returns:
        dict: Filtered menu items.
    """
    menu = mensa.get_mensa_menu()
    selected_types= process_ingredient_query(ingredientQuery)
    print("Selected ingredient types:", selected_types)
    filtered_menu = {}
    # Filter menu, skip items missing ingredient_type
    for day, meals in menu.items():
        for meal in meals:
            meal_ingredient=meal.get("ingredient", "")
            if meal_ingredient in selected_types:
                if day not in filtered_menu:
                    filtered_menu[day] = []
                filtered_menu[day].append({
                    "meal_type": meal["meal_type"],
                    "meal_name": meal["meal_name"],
                    "price": meal["price"],
                    "ingredient": meal_ingredient
                })
                
    return filtered_menu

@mcp.tool()
async def get_gym_status() -> dict:
    """
    Return the current gym status, including occupancy and a status message.

    Parameters:
        None

    Returns:
        dict: A dictionary containing the current gym occupancy and a status message.In the dict contains:
            - "occupancy": str, the current number of people in the gym.   
            - "status": str, a description of the gym status based on the occupancy:
                - "Few people": with the occupancy <50 
                - "Normal occupancy": with the occupancy between 50 and 100
                - "Crowded": with the occupancy between 100 and 150
                - "Very crowded": with the occupancy >150
    """
    occupancy, status = gym.get_gym_count()
    return {
        "occupancy": occupancy,
        "status": status
    }

@mcp.tool()
def get_current_week_and_date() -> dict:
    """
    Gets the current date (e.g. 2025-07-22), day of the week (e.g. Monday), and the start and end dates of the current week.

    Parameters:
        None

    Returns:
        dict: A dictionary containing:
            - "current_date" (str): The current date in the format 'YYYY-MM-DD'.
            - "current_day" (str): The current day of the week (e.g., "Monday").
            - "week_start" (str): The start date of the current week (Monday) in the format 'YYYY-MM-DD'.
            - "week_end" (str): The end date of the current week (Sunday) in the format 'YYYY-MM-DD'.
    """
    today = datetime.now()

    # Current date and day of the week
    current_date = today.strftime("%Y-%m-%d")
    current_day = today.strftime("%A")

    # Calculate the start (Monday) and end (Sunday) of the current week
    start_of_week = today - timedelta(days=today.weekday())  # Monday
    end_of_week = start_of_week + timedelta(days=6)          # Sunday

    # Format the start and end dates of the week
    week_start = start_of_week.strftime("%Y-%m-%d")
    week_end = end_of_week.strftime("%Y-%m-%d")

    # Return the results as a dictionary
    return {
        "current_date": current_date,
        "current_day": current_day,
        "week_start": week_start,
        "week_end": week_end
    }


def create_starlette_app(mcp_server: Server, *, debug: bool = False) -> Starlette:
    """Create a Starlette application that can serve the provided mcp server with SSE."""
    sse = SseServerTransport("/messages/")

    async def handle_sse(request: Request):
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
        return PlainTextResponse("SSE connection established")

    return Starlette(
        debug=debug,
        routes=[
            Route("/sse", endpoint=handle_sse),
            Mount("/messages/", app=sse.handle_post_message),
        ],
    )


if __name__ == "__main__":
    mcp_server = mcp._mcp_server
    
    parser = argparse.ArgumentParser(description='Mensa server')
    parser.add_argument('--host', default='0.0.0.0', help='Host to bind to')
    parser.add_argument('--port', type=int, default=8080, help='Port to listen on')
    args = parser.parse_args()

    # Bind SSE request handling to MCP server
    starlette_app = create_starlette_app(mcp_server, debug=True)

    uvicorn.run(starlette_app, host=args.host, port=args.port)
    print("Registered tools:")
    for tool in mcp.tools:
        print("-", tool.name)
    # print(process_ingredient_query("meat, chicken, no fish, pork"))
