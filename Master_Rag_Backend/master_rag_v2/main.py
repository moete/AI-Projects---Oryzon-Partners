"""
=============================================================================
FASTAPI BACKEND - RAG System with MongoDB Authentication
=============================================================================

USAGE:
    uvicorn main:app --reload --host 0.0.0.0 --port 8000

=============================================================================
"""

import uuid
from datetime import datetime

import requests
from fastapi import FastAPI, APIRouter, HTTPException, status, Request, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from config import DEBUG
from models import User, Token, RAGRequest, ChatHistoryEntry
from database import mongo_manager
from auth import verify_password, create_access_token, get_current_user_from_token
from rag_system import rag_system
from utils import debug_print


# =============================================================================
# FASTAPI APPLICATION
# =============================================================================

app = FastAPI(
    title="RAG System API",
    description="FastAPI backend for RAG System with MongoDB Authentication",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

security = HTTPBearer()

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Dependency to get and validate the current user from the token."""
    token = credentials.credentials
    try:
        user = await get_current_user_from_token(token)
        return user
    except HTTPException:
        raise
    except Exception as e:
        debug_print("AUTH", f"Authentication error: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure appropriately for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =============================================================================
# AUTH ROUTER
# =============================================================================

auth_router = APIRouter(prefix="/auth", tags=["Authentication"])


@auth_router.post("/login", response_model=Token)
async def login(user: User):
    """Login endpoint to verify user and authenticate.
    
    - **username**: User's username
    - **password**: User's password
    
    Returns token for authenticated user.
    """
    from auth import user_exists
    
    user_data = user_exists(user.username)
    if user_data is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found"
        )
    
    # Verify the password
    if not verify_password(user.password, user_data["password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password"
        )
    
    # Create access token
    access_token = create_access_token(
        data={"sub": user_data["username"]}
    )
    
    debug_print("AUTH", f"User '{user_data['username']}' logged in successfully")
    return Token(access_token=access_token)


# =============================================================================
# RAG ROUTER
# =============================================================================

rag_router = APIRouter(prefix="/rag", tags=["RAG System"])


# Note: The non-streaming `/ask` route was removed. Use `/ask/stream` only.


@rag_router.post("/ask/stream")
async def ask_stream(request: RAGRequest, current_user: dict = Depends(get_current_user)):
    """
    Ask a question to the RAG system and stream the response.
    
    Response is raw text chunks (no SSE framing) with media type "text/plain".
    
    **Authentication**: Requires valid Bearer token
    - **question**: The question to ask (1-2000 characters)
    - **chat_history**: Optional list of previous chat messages for context
    - **source_type**: Optional - 'wiki' for internal SOPs/agency docs, 'amazon' for Seller Central docs
    """
    # Ensure RAG system is loaded
    if not rag_system.is_loaded:
        success = rag_system.load_models()
        if not success:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="RAG system is not available. Check MISTRAL_API_KEY, QDRANT_URL, and QDRANT_API_KEY."
            )
    
    # Convert chat history to expected format
    chat_history = [{"role": msg.role, "content": msg.content} for msg in request.chat_history]
    
    # Resolve session_id: use provided or generate a new one
    session_id = request.session_id or str(uuid.uuid4())

    # Save the user's question to chat_history collection
    chat_collection = mongo_manager.db["chat_history"]
    username = current_user.get("username", current_user.get("sub", "unknown"))
    chat_collection.insert_one({
        "user_id": username,
        "role": "user",
        "message": request.question,
        "session_id": session_id,
        "timestamp": datetime.utcnow(),
    })

    async def generate():
        """Async generator that yields RAG response chunks and saves the full response"""
        full_response = []
        try:
            # Stream answer from RAG system with source_type for collection selection
            async for chunk in rag_system.judge_and_answer_stream(
                request.question, 
                chat_history,
                source_type=request.source_type
            ):
                full_response.append(chunk)
                yield chunk
        except requests.exceptions.RequestException as e:
            debug_print("RAG_STREAM_ERROR", f"LLM API error: {e}")
            yield f"\n[ERROR] LLM API error: {str(e)}"
        except Exception as e:
            debug_print("RAG_STREAM_ERROR", f"RAG streaming error: {e}")
            yield f"\n[ERROR] RAG system error: {str(e)}"
        finally:
            # Save the assistant's full response to chat_history collection
            assistant_message = "".join(full_response)
            if assistant_message:
                chat_collection.insert_one({
                    "user_id": username,
                    "role": "assistant",
                    "message": assistant_message,
                    "session_id": session_id,
                    "timestamp": datetime.utcnow(),
                })
    
    return StreamingResponse(
    generate(),
    media_type="text/plain; charset=utf-8",
    headers={
        "Content-Encoding": "identity",
        "X-Accel-Buffering": "no",
        "X-Session-Id": session_id,
    }
)


@rag_router.get("/health")
async def rag_health():
    """Check RAG system health status."""
    return {
        "status": "healthy" if rag_system.is_loaded else "not_loaded",
        "qdrant_connected": rag_system.qdrant_client is not None
    }


# =============================================================================
# ROOT ENDPOINTS
# =============================================================================

@app.get("/", tags=["Root"])
async def root():
    """Root endpoint - API information."""
    return {
        "name": "RAG System API",
        "version": "1.0.0",
        "description": "FastAPI backend for RAG System with MongoDB Authentication",
        "docs": "/docs",
        "redoc": "/redoc"
    }


@app.get("/health", tags=["Root"])
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "services": {
            "mongodb": "connected" if mongo_manager.collection is not None else "disconnected",
            "rag": "loaded" if rag_system.is_loaded else "not_loaded"
        }
    }


# =============================================================================
# CHAT HISTORY ROUTER
# =============================================================================

chat_router = APIRouter(tags=["Chat History"])


@chat_router.post("/save-chat-history/")
async def save_chat_history(entry: ChatHistoryEntry):
    """Save a chat message to the global chat_history collection.

    - **user_id**: Unique identifier for the user
    - **message**: Content of the user's message
    - **timestamp**: Time when the message was sent
    """
    session_id = entry.session_id or str(uuid.uuid4())
    chat_collection = mongo_manager.db["chat_history"]
    document = {
        "user_id": entry.user_id,
        "message": entry.message,
        "session_id": session_id,
        "timestamp": entry.timestamp,
    }
    result = chat_collection.insert_one(document)
    debug_print("CHAT_HISTORY", f"Saved message from user '{entry.user_id}' session={session_id} (id={result.inserted_id})")
    return {"status": "saved", "id": str(result.inserted_id), "session_id": session_id}


@chat_router.get("/get-chat-history")
async def get_chat_history():
    """Retrieve all chat messages from the global chat_history collection.

    Returns all stored messages ordered by timestamp (oldest first).
    Each message includes a session_id for grouping by conversation.
    """
    chat_collection = mongo_manager.db["chat_history"]
    messages = []
    for doc in chat_collection.find({}, {"_id": 0}).sort("timestamp", 1):
        if "timestamp" in doc and isinstance(doc["timestamp"], datetime):
            doc["timestamp"] = doc["timestamp"].isoformat()
        messages.append(doc)
    debug_print("CHAT_HISTORY", f"Retrieved {len(messages)} messages")
    return {"messages": messages}


@chat_router.delete("/chat-sessions/{session_id}")
async def delete_chat_session(session_id: str, current_user: dict = Depends(get_current_user)):
    """Delete all messages belonging to a specific chat session.

    - **session_id**: The session/conversation ID to delete
    - Requires Bearer token authentication
    """
    chat_collection = mongo_manager.db["chat_history"]
    # Check if session exists
    if chat_collection.count_documents({"session_id": session_id}) == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Session not found"
        )
    result = chat_collection.delete_many({"session_id": session_id})
    debug_print("CHAT_HISTORY", f"Deleted session '{session_id}' ({result.deleted_count} messages)")
    return {
        "success": True,
        "deleted_count": result.deleted_count,
        "session_id": session_id,
    }


@chat_router.delete("/chat-sessions")
async def delete_all_user_sessions(current_user: dict = Depends(get_current_user)):
    """Delete all chat sessions for the current authenticated user."""
    username = current_user.get("username", current_user.get("sub", "unknown"))
    chat_collection = mongo_manager.db["chat_history"]
    result = chat_collection.delete_many({"user_id": username})
    debug_print("CHAT_HISTORY", f"Deleted all sessions for user '{username}' ({result.deleted_count} messages)")
    return {
        "success": True,
        "deleted_count": result.deleted_count,
        "user_id": username,
    }


# Include routers
app.include_router(auth_router)
app.include_router(rag_router)
app.include_router(chat_router)


# =============================================================================
# STARTUP EVENT
# =============================================================================

@app.on_event("startup")
async def startup_event():
    """Initialize services on startup."""
    debug_print("STARTUP", "Initializing services...")
    
    # Pre-load RAG system (optional - can be lazy loaded on first request)
    try:
        rag_system.load_models()
    except Exception as e:
        debug_print("STARTUP", f"RAG system pre-load failed (will retry on first request): {e}")
    
    debug_print("STARTUP", "API is ready!")


# =============================================================================
# MAIN ENTRY POINT
# =============================================================================

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True
    )
