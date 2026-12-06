import asyncio
from fastmcp import Client
from openai import AsyncOpenAI
import json
from typing import Optional, Dict, Any, List
import re
import ast 

class VPAClient:
    def __init__(self, llm_url: str, mcp_servers_dict: dict, api_key: str = "ollama", tool_call_limit: int = 3):
        self.llm_url = llm_url
        self.tool_call_limit = tool_call_limit
        self.api_key = api_key
        self.client_openai = AsyncOpenAI(base_url=llm_url, api_key=api_key)
        self.mcp_servers_dict = mcp_servers_dict
        # self.mcp_client_config = {
        #     "mcpServers": {
        #         server_name: {"url": url} for server_name, url in mcp_servers_dict.items()
        #     }
        # }
        # self.client_fastmcp = Client(self.mcp_client_config)

        self.client_fastmcp = None
        if len(self.mcp_servers_dict) > 0:  # Only initialize if there are servers
            self.mcp_client_config = {
                "mcpServers": {
                    server_name: {"url": url} for server_name, url in mcp_servers_dict.items()
                }
            }
            self.client_fastmcp = Client(self.mcp_client_config)
        else:
            self.mcp_client_config = {
                "mcpServers": {}
            }
            
        self.history = []
    
    def clear_history(self):
        self.history = []
    
    def add_mcp_server(self, server_name: str, url: str):
        if "mcpServers" not in self.mcp_client_config:
            self.mcp_client_config["mcpServers"] = {}
        self.mcp_client_config["mcpServers"][server_name] = {"url": url}
        print("added mcp server, reloading client")
        self.client_fastmcp = Client(self.mcp_client_config)
    
    def remove_mcp_server(self, server_name: str):
        if "mcpServers" in self.mcp_client_config and server_name in self.mcp_client_config["mcpServers"]:
            del self.mcp_client_config["mcpServers"][server_name]
            print("removed mcp server, reloading client")
            self.client_fastmcp = Client(self.mcp_client_config)
        else:
            print(f"No MCP server named {server_name} found.")

    def _generate_system_prompt(self, tools) -> str:
        if len(tools) == 0:
            return "No tools available. You can only chat with the user without invoking any functions."
        tool_descriptions = []
        for tool in tools:
            # Format required parameters if any
            params = []
            if tool.inputSchema and 'properties' in tool.inputSchema:
                for param_name, param_info in tool.inputSchema['properties'].items():
                    param_type = param_info.get('type', 'any')
                    params.append(f"{param_name}: {param_type}")
            
            params_str = f"({', '.join(params)})" if params else "()"
            
            # Add tool description
            if tool.description:
                tool_descriptions.append(f"- {tool.name}{params_str} - {tool.description.strip()}")

        return f"""If you decide to invoke any function(s), you MUST put it in the format of
            {{"name": function name, "parameters": dictionary of argument name and its value}}
            You SHOULD NOT include any other text in the response if you call a function.
            Never assume the current time or date without tools or being explicitly told.
            
            When providing your final response (not calling tools), respond normally and then ADD an emotion tag at the very end. Your response cannot only consist of such an emotion tag
            
            Format: [Your normal response here] [EMOTION: emotion_name]
            
            Available emotions: happy, sad, surprised, angry, embarrassed, neutral
            
            Examples:
            User: "Hi"
            Response: "Hello! How can I help you today? [EMOTION: happy]"
            
            User: "I'm having trouble with this code"
            Response: "I'm sorry to hear you're having trouble. Let me help you debug this issue. [EMOTION: neutral]"
            
            Choose the emotion that matches your response tone:
            - happy: greetings, positive responses, good news
            - sad: apologies, errors, bad news  
            - surprised: unexpected information, amazing facts
            - angry: frustrations
            - embarrassed: shy/awkward moments
            - neutral: factual/informational responses
            
            Available tools:
            {chr(10).join(tool_descriptions)}"""

    def _remove_chain_of_thoughts(self, response: str) -> str:
        """
        Remove any text wrapped in <think>...</think> tags from the response.
        """
        cleaned = re.sub(r'<think>.*?</think>', '', response, flags=re.DOTALL)
        return cleaned.strip()

    @staticmethod
    def _parse_function_call(text: str) -> Optional[dict]:
        """
        Parse Python-style call syntax, e.g. get_time(timezone="Europe/Berlin"),
        into {"name": ..., "parameters": {...}}. The text is parsed with the ast
        module and never executed: every argument must be a keyword argument
        whose value is a literal, otherwise None is returned.
        """
        try:
            node = ast.parse(text, mode="eval").body
        except SyntaxError:
            return None
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Name) or node.args:
            return None
        parameters = {}
        for keyword in node.keywords:
            if keyword.arg is None:  # **kwargs unpacking
                return None
            try:
                parameters[keyword.arg] = ast.literal_eval(keyword.value)
            except (ValueError, TypeError, SyntaxError):
                return None
        return {"name": node.func.id, "parameters": parameters}

    def _extract_tool_call(self, response: str) -> dict:
        """
        Extract tool call from LLM response. This function supports:
        - Plain JSON output.
        - Outputs wrapped in code fences (possibly with a language/tag, e.g. tool_code).
        - Direct function call syntax like: convert_time_timezone(timezone="Europe/Berlin")
        Returns a dict of the format:
        {"name": function_name, "parameters": { ... }}
        Returns None if no valid tool call is found.
        """

        # 1. First, remove any extraneous markdown code fences and trim:
        #    This regex will match ```` with an optional language tag.
        code_fence_pattern = r"```(?:\w+\n)?([\s\S]*?)```"
        matches = re.findall(code_fence_pattern, response)
        if matches:
            cleaned = matches[0].strip()
        else:
            cleaned = response.strip()

        # Try to parse directly as JSON
        try:
            maybe_json = json.loads(cleaned)
            if isinstance(maybe_json, dict) and "name" in maybe_json and "parameters" in maybe_json:
                return maybe_json
        except json.JSONDecodeError:
            pass

        # 2. Check for direct function call syntax like: func_name(param1="val", param2=2)
        function_call = self._parse_function_call(cleaned)
        if function_call:
            return function_call

        # 3. As a fallback, try to extract a JSON object anywhere in the cleaned text:
        json_object_pattern = r'({.*})'
        json_match = re.search(json_object_pattern, cleaned, re.DOTALL)
        if json_match:
            try:
                maybe_json = json.loads(json_match.group(1))
                if isinstance(maybe_json, dict) and "name" in maybe_json and "parameters" in maybe_json:
                    return maybe_json
            except json.JSONDecodeError as e:
                pass
                # raise ValueError(f"Found JSON-like substring but failed to parse it: {e}")

        # If no tool call, return None
        return None

    async def execute_chat_turn(self, message: str, model: str):
        # Handle the case where no MCP client is available
        if not self.client_fastmcp:
            print("No MCP servers configured. Proceeding without tools.")
            # Set tools to an empty list
            tools = []
        else:
            # Original logic to list tools
            async with self.client_fastmcp:
                tools = await self.client_fastmcp.list_tools()

        tools_called = []
        # Generate system prompt with available tools
        # tools = await self.client_fastmcp.list_tools()
        system_prompt = self._generate_system_prompt(tools)
        print(f"System prompt: {system_prompt}")
        
        # The first message turn is the system prompt
        system_prompt_message = {"role": "system", "content": system_prompt}
        
        # Add user message to the history. This will be the initial history before the loop.
        self.history.append({"role": "user", "content": message})

        tool_call_counter = 0
        final_response = None

        # Start the loop to interact with the LLM and handle tool calls.
        while tool_call_counter <= self.tool_call_limit:
            # Query the LLM with the system prompt and current conversation history.
            llm_response = await self.client_openai.chat.completions.create(
                model=model,
                messages=[system_prompt_message] + self.history
            )
            response_content = llm_response.choices[0].message.content
            print(f"\nRaw LLM Response (Iteration {tool_call_counter+1}):", response_content)
            response_content = self._remove_chain_of_thoughts(response_content)

            # Update history with the cleaned LLM response.
            self.history.append({"role": "assistant", "content": response_content})

            # Check if the LLM wants to call a tool.
            tool_call = self._extract_tool_call(response_content)
            if tool_call and self.client_fastmcp:
                async with self.client_fastmcp:
                    tool_call_counter += 1
                    print(f"\nTool call detected: {tool_call}")

                    # Call the tool using the MCP client.
                    tool_output = await self.client_fastmcp.call_tool(tool_call["name"], tool_call["parameters"])
                    tools_called.append(f"{tool_call['name']}({', '.join(f'{k}={v}' for k, v in tool_call['parameters'].items())})")
                    print("Tool output:", tool_output)

                    # Append the tool output as a new turn in the conversation.
                    if tool_call_counter >= self.tool_call_limit:
                        self.history.append({"role": "user", "content": f"Tool output: {tool_output}. Tool call limit reached. Report back to user."})
                    else:
                        # inform LLM about the number of tool calls left
                        remaining_calls = self.tool_call_limit - tool_call_counter
                        self.history.append({"role": "user", "content": f"Tool output: {tool_output}. Report back to user or call {remaining_calls} more tool(s) if needed."})
            else:
                # No tool invocation found, so we assume the final answer is ready.
                final_response = response_content
                break

        if final_response is None:
            # If the maximum number of tool calls is reached, use the last response.
            final_response = response_content

        print("current history:", self.history)
        return final_response, tools_called


# example usage
async def main():
    config = {
        "mcpServers": {
            "rwth": {"url": "http://localhost:8081/sse"},
            "google": {"url": "http://localhost:8080/sse"},
            "research": {"url": "http://localhost:8082/mcp"},
        }
    }

    client = Client(config)
    async with client:
        print(f"connection: {client.is_connected()}")
        tools = await client.list_tools()

        print(tools)
        print(f"Number of tools: {len(tools)}")
        # result = await client.call_tool("get_gym_status", {})
        # print(result)
    print("disconnected")

if __name__ == "__main__":
    asyncio.run(main())
