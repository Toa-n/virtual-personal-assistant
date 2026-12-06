#!/usr/bin/env python3
import os
import sys
import platform
import subprocess
import shutil

def update_env(ngrok_url):
    env_path = os.path.join("BackEnd", "api-gateway", ".env")
    try:
        with open(env_path, "w") as f:
            f.write(f"NGROK_BASE_URL={ngrok_url}\n")
        print(f"Updated {env_path} with NGROK_BASE_URL={ngrok_url}")
    except Exception as e:
        print(f"Failed to update {env_path}: {e}")
        sys.exit(1)

def open_new_terminal(directory, command):
    """
    Open a new terminal window in the given directory and run the provided command.
    It assumes that the script is launched from the project's root folder.
    """
    system = platform.system()
    abs_directory = os.path.abspath(directory)

    if system == "Windows":
        # Use the /D option of the start command to set the working directory.
        # The syntax is: start "title" /D "C:\path" cmd /K "command"
        win_cmd = f'start "" /D "{abs_directory}" cmd /K "{command}"'
        print("Running (Windows):", win_cmd)  # Debug output
        subprocess.Popen(win_cmd, shell=True)

    elif system == "Linux":
        # Linux: Use gnome-terminal if available, fallback on x-terminal-emulator.
        if shutil.which("gnome-terminal"):
            terminal_cmd = [
                "gnome-terminal",
                "--",
                "bash",
                "-c",
                f'cd "{abs_directory}" && {command}; exec bash'
            ]
        elif shutil.which("x-terminal-emulator"):
            terminal_cmd = [
                "x-terminal-emulator",
                "-e",
                f'bash -c \'cd "{abs_directory}" && {command}; exec bash\''
            ]
        else:
            print("No supported terminal emulator found. Please install gnome-terminal or x-terminal-emulator.")
            sys.exit(1)
        print("Running (Linux):", " ".join(terminal_cmd))  # Debug output
        subprocess.Popen(terminal_cmd)

    elif system == "Darwin":
        # macOS: Use osascript to tell Terminal to open a new window and run the command.
        script = f'tell application "Terminal" to do script "cd \\"{abs_directory}\\"; {command}"'
        print("Running (macOS):", script)  # Debug output
        subprocess.Popen(["osascript", "-e", script])
    else:
        print(f"Unsupported OS: {system}")
        sys.exit(1)

def main():
    # Step 0: Get the ngrok URL from the command-line argument or prompt.
    if len(sys.argv) > 1:
        ngrok_url = sys.argv[1]
    else:
        ngrok_url = input("Enter the ngrok URL without '/' at the end (e.g., http://localhost:11434): ").strip()
    update_env(ngrok_url)

    # Terminal 1: Launch the API Gateway
    api_gateway_dir = os.path.join("BackEnd", "api-gateway")
    command_api = "uv run fastapi dev ./api_gateway.py"
    open_new_terminal(api_gateway_dir, command_api)
    print("Started API Gateway in a new terminal.")

    # Terminal 2.1: Launch the MCP Server (time-and-direction)
    mcp_dir_google = os.path.join("BackEnd", "MCPServer", "time-and-direction")
    if not os.path.exists(os.path.join(mcp_dir_google, "secrets", "credentials.json")):
        print(f"Warning: credentials.json not found in {mcp_dir_google}!")
    command_mcp_google = "uv run main.py --port 8080"
    open_new_terminal(mcp_dir_google, command_mcp_google)
    print("Started Google MCP Server in a new terminal.")
    
     # Terminal 2.2: Launch the MCP Server (rwth)
    mcp_dir_rwth = os.path.join("BackEnd", "MCPServer", "RWTH")
    command_mcp_rwth = "uv run main.py --port 8081"
    open_new_terminal(mcp_dir_rwth, command_mcp_rwth)
    print("Started rwth MCP Server in a new terminal.")

     # Terminal 2.3: Launch the MCP Server (research)
    mcp_dir_research = os.path.join("BackEnd", "MCPServer", "research")
    command_mcp_research = "uv run main.py"
    open_new_terminal(mcp_dir_research, command_mcp_research)
    print("Started research MCP Server in a new terminal.")


    # Terminal 3: Launch the Electron frontend
    electron_dir = os.path.join("FrontEnd", "Electron")
    # Optionally check if npm packages are installed.
    if not os.path.exists(os.path.join(electron_dir, "node_modules")):
        print("node_modules not found; running npm install...")
        ret = subprocess.run(["npm", "install"], cwd=electron_dir)
        if ret.returncode != 0:
            print("npm install failed.")
            sys.exit(1)
    command_electron = "npm start"
    open_new_terminal(electron_dir, command_electron)
    print("Started Electron frontend in a new terminal.")

if __name__ == "__main__":
    main()