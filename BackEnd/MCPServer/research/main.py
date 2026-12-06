import os
import requests
from typing import Optional, Union, Sequence, Dict, Any
from fastmcp import FastMCP
from dotenv import load_dotenv

load_dotenv()
SEMANTIC_SCHOLAR_API_KEY = os.getenv("SEMANTIC_SCHOLAR_API_KEY")

mcp = FastMCP(name="research")

@mcp.tool
def search_papers(
    query: str,
    offset: int = 0,
    limit: int = 5,
    year: Optional[Union[int, str, Sequence[int]]] = None,
    open_access_pdf: bool = False,
    fields_of_study: Optional[Sequence[str]] = None,
    fields: Optional[Sequence[str]] = ["url", "abstract", "authors"],
) -> Dict[str, Any]:
    """
    Search papers via Semantic Scholar Graph API v1.

    Parameters:
      query            (str): Your search string, e.g. "covid vaccination"
      offset           (int): (optional) How many records to skip (default 0)
      limit            (int): (optional) How many records to return (max 100, default 5)
      year    (int,str,seq):  (optional) Filter by year or year range:
                                • single int e.g. 2021
                                • string "2020-2023"
                                • tuple/list [2020, 2023]
      open_access_pdf (bool): (optional) If True, only papers with open-access PDFs
      fields_of_study  (list): (optional) e.g. ["Physics", "Philosophy"]
      fields           (list): (optional) Which paper fields to return,
                              default ["url","abstract","authors"]

    Returns:
      A dict with keys: total (int), offset (int),
      next  (int, optional), data (list of papers).
    """

    base_url = "https://api.semanticscholar.org/graph/v1/paper/search"
    params: Dict[str, Any] = {
        "query": query,
        "offset": offset,
        "limit": limit
    }

    # year filter
    if year is not None:
        if isinstance(year, (list, tuple)) and len(year) == 2:
            params["year"] = f"{year[0]}-{year[1]}"
        else:
            params["year"] = str(year)

    # open access PDF
    if open_access_pdf:
        params["openAccessPdf"] = ""

    # fields of study filter
    if fields_of_study:
        params["fieldsOfStudy"] = ",".join(fields_of_study)

    # which fields to return
    if fields:
        params["fields"] = ",".join(fields)

    headers = {}
    if SEMANTIC_SCHOLAR_API_KEY:
        headers["x-api-key"] = SEMANTIC_SCHOLAR_API_KEY

    resp = requests.get(base_url, params=params, headers=headers)
    resp.raise_for_status()
    return resp.json()


# r2 = search_papers(
#     query="covid",
#     fields=["url", "abstract", "authors"]
# )

# print(r2["data"])

if __name__ == "__main__":
    mcp.run(transport="http", host="0.0.0.0", port=8082, path="/mcp", log_level="debug")
