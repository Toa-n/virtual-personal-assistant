import logging
import os
import re
from typing import Optional, Dict, Any, List

from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from vosk import Model, KaldiRecognizer

from client.vpa_client import VPAClient

# Load environment variables
load_dotenv()

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("api_gateway")

app = FastAPI(title="LLM API Gateway")

# CORS middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, replace with specific origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration
NGROK_BASE_URL = os.getenv("NGROK_BASE_URL", "http://localhost:11434")  # Default to local Ollama if not set


# Determine MCP server host based on environment
MCP_SERVER_HOST = os.getenv("MCP_SERVER_HOST", "localhost")

# Initialize VPAClient with MCP server URLs
mcp_servers = {
    "google": f"http://{MCP_SERVER_HOST}:8080/sse",
    "rwth": f"http://{MCP_SERVER_HOST}:8081/sse",
    "semantic-scholar": f"http://{MCP_SERVER_HOST}:8082/mcp"
}

client = VPAClient(
    llm_url=f"{NGROK_BASE_URL}/v1",
    mcp_servers_dict=mcp_servers,
    tool_call_limit=3
)

# Request model
class GenerateRequest(BaseModel):
    model: str
    prompt: str
    stream: bool = False
    think: bool = False

# Response model
class GenerateResponse(BaseModel):
    response: str
    model: str
    # list of tools as list of strings
    tools_called: Optional[List[str]] = None
    # gesture for live2d character animation
    gesture: Optional[str] = None


def parse_emotion_from_response(response_text: str) -> tuple[str, Optional[str]]:
    """
    Parse emotion tag from LLM response in format [EMOTION: emotion_name] and remove it.
    Returns tuple of (cleaned_response_text, emotion_name).
    """
    # Look for emotion tag anywhere in the response (more flexible)
    emotion_pattern = r'\[EMOTION:\s*(\w+)\]'
    match = re.search(emotion_pattern, response_text, re.IGNORECASE)
    
    if match:
        emotion = match.group(1).lower()
        # Remove the emotion tag from the response text
        cleaned_text = re.sub(emotion_pattern, '', response_text, flags=re.IGNORECASE).strip()
        logger.debug("Emotion tag found: %s", emotion)
        return cleaned_text, emotion

    logger.debug("No emotion tag found in response")
    return response_text, None

def determine_gesture(cleaned_text: str, emotion: Optional[str], tools_called: Optional[List[str]] = None) -> Optional[str]:
    """
    Determine appropriate gesture based on LLM-provided emotion or fallback to keyword analysis.
    Returns gesture name for Live2D character animation.
    
    Expressions work best with Natori model:
    - Smile, Normal, Sad, Surprised, Angry, Blushing
    
    For other models (Haru: F01-F08, Mao: exp_01-exp_08), fallback expressions are handled in the frontend.
    """
    if emotion:
        # Map LLM emotions to Live2D expressions
        emotion_to_gesture = {
            'happy': 'Smile',
            'sad': 'Sad', 
            'surprised': 'Surprised',
            'angry': 'Angry',
            'embarrassed': 'Blushing',
            'neutral': 'Normal'
        }
        
        gesture = emotion_to_gesture.get(emotion, 'Normal')
        logger.debug("Gesture from emotion: %s -> %s", emotion, gesture)
        return gesture

    # Fallback to keyword-based detection
    logger.debug("Gesture from keyword fallback")
    response_lower = cleaned_text.lower()
    
    # Enhanced keyword patterns
    if any(word in response_lower for word in ['great!', 'excellent!', 'wonderful!', 'amazing!', 'perfect!', 'awesome!', 'fantastic!', 'hello', 'hi', 'good morning', 'good afternoon', 'good evening', 'glad', 'happy', 'pleased']):
        return 'Smile'
    
    if any(word in response_lower for word in ['error', 'sorry', 'unfortunately', 'problem', 'issue', 'failed', 'sad', 'disappointed', 'regret', 'apologize', 'can\'t help', 'unable']):
        return 'Sad'
    
    if any(word in response_lower for word in ['wow!', 'amazing!', 'incredible!', 'surprising', 'unexpected', 'unbelievable', 'remarkable']):
        return 'Surprised'
    
    if any(word in response_lower for word in ['angry', 'frustrated', 'annoying', 'irritating', 'mad', 'furious']):
        return 'Angry'
    
    if any(word in response_lower for word in ['embarrassed', 'shy', 'blush', 'awkward', 'nervous']):
        return 'Blushing'
    
    # Tool usage or default
    return 'Normal'
# Initialize Vosk models for multiple languages
vosk_models = {}
available_languages = {
    "en-us": "English (US)",
    "de": "German"
}

def get_vosk_model(language="en-us"):
    """Get or initialize Vosk model for the specified language"""
    if language not in vosk_models:
        try:
            logger.info("Loading Vosk model for language: %s", language)
            vosk_models[language] = Model(lang=language)
            logger.info("%s model loaded", available_languages.get(language, language))
        except Exception:
            logger.exception("Failed to load Vosk model for %s", language)
            # Fallback to English if German fails
            if language != "en-us":
                logger.warning("Falling back to the English model")
                return get_vosk_model("en-us")
            raise
    return vosk_models[language]

# Initialize default English model
model = get_vosk_model("en-us")

@app.get("/health")
@app.get("/api/health")
async def health_check():
    return {"status": "healthy"}

@app.post("/api/generate")
async def generate(request: GenerateRequest):
    response_text, tools_called = await client.execute_chat_turn(
        message=request.prompt,
        model=request.model
    )

    # Parse emotion from response and clean the text
    cleaned_response, emotion = parse_emotion_from_response(response_text)

    # Determine appropriate gesture based on emotion or content
    gesture = determine_gesture(cleaned_response, emotion, tools_called)

    return GenerateResponse(
        response=cleaned_response,
        model=request.model,
        tools_called=tools_called if len(tools_called) > 0 else None,
        gesture=gesture
    )

@app.get("/api/listmodels")
async def list_models():
    models = await client.client_openai.models.list()
    models_ids = [model.id for model in models.data if hasattr(model, 'id')]
    return models_ids

@app.get("/api/clearhistory")
async def clear_history():
    client.clear_history()
    return {"message": "History cleared successfully"}

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, language: str = "en-us"):
    await websocket.accept()
    recognizer = None
    current_model = None

    try:
        # Get the appropriate model for the language
        current_model = get_vosk_model(language)
        logger.info("ASR WebSocket connected, language: %s", language)
        
        while True:
            data = await websocket.receive()
            
            # Handle both text (language change) and bytes (audio data)
            if "text" in data:
                # Language change request
                try:
                    message = data["text"]
                    if message.startswith("LANG:"):
                        new_language = message.split(":", 1)[1]
                        current_model = get_vosk_model(new_language)
                        recognizer = None  # Reset recognizer for new model
                        logger.info("ASR language changed to: %s", new_language)
                        await websocket.send_text(f'{{"status": "language_changed", "language": "{new_language}"}}')
                        continue
                except Exception:
                    logger.exception("Error handling ASR language change")
                    continue
            
            elif "bytes" in data:
                # Audio data
                audio_chunk = data["bytes"]
                
                if recognizer is None:
                    recognizer = KaldiRecognizer(current_model, 16000)
                    
                if recognizer.AcceptWaveform(audio_chunk):  
                    result = recognizer.Result()
                    await websocket.send_text(result)
                else:
                    partial_result = recognizer.PartialResult()
                    await websocket.send_text(partial_result)
                    
    except Exception:
        logger.exception("ASR WebSocket error")
    finally:
        await websocket.close()

@app.get("/api/languages")
async def get_available_languages():
    """Get list of available ASR languages"""
    return available_languages

def mask_secret(secret: Optional[str]) -> str:
    """Hide a secret for display, keeping the last 4 characters of long values so the user can tell which key is set."""
    if not secret:
        return ""
    return "****" + secret[-4:] if len(secret) > 8 else "****"

#api for setting the llm and mcp servers urls
@app.post("/api/set_config")
async def set_config(config: Dict[str, Any]):
    """
    Set the configuration for LLM and MCP servers.
    Expects a dictionary with keys 'llm_url', 'mcp_servers', 'api_key', and 'tool_call_limit'.
    The API key is never sent back in plain text: /api/get_config returns it masked.
    If 'api_key' is omitted, or is that masked value sent back unchanged, the current key is kept.
    """
    global client, mcp_servers
    llm_url = config.get("llm_url", NGROK_BASE_URL + "/v1")
    new_mcp_servers = config.get("mcp_servers", mcp_servers)
    api_key = config.get("api_key")
    if api_key is None or api_key == mask_secret(client.api_key):
        api_key = client.api_key
    mcp_servers = new_mcp_servers
    client = VPAClient(
        llm_url=llm_url,
        mcp_servers_dict=new_mcp_servers,
        api_key=api_key,
        tool_call_limit=config.get("tool_call_limit", 3)  # Default to 3 if not provided
    )
    return {"message": "Configuration updated successfully", "llm_url": llm_url, "mcp_servers": mcp_servers, "api_key": mask_secret(api_key), "tool_call_limit": client.tool_call_limit}

@app.get("/api/get_config")
async def get_config():
    """Get the current configuration for LLM and MCP servers (API key masked)."""
    return {
        "llm_url": client.llm_url,
        "mcp_servers": client.mcp_servers_dict,
        "api_key": mask_secret(client.api_key),
        "tool_call_limit": client.tool_call_limit
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
