"""
Pydantic models for request/response schemas.
"""

from datetime import datetime
from typing import Optional, List, Literal
from pydantic import BaseModel, Field


# =============================================================================
# AUTH MODELS
# =============================================================================

class User(BaseModel):
    """User model for login"""
    username: str
    password: str


class Token(BaseModel):
    """Token response model"""
    access_token: str
    token_type: str = "bearer"


# =============================================================================
# RAG MODELS
# =============================================================================

# Source type for collection selection
SourceType = Literal["wiki", "amazon"]


class ChatMessage(BaseModel):
    """Chat message model for history"""
    role: str = Field(..., description="Message role: 'user' or 'assistant'")
    content: str = Field(..., description="Message content")


class RAGRequest(BaseModel):
    """RAG question request model"""
    question: str = Field(..., min_length=1, max_length=2000, description="The question to ask")
    chat_history: List[ChatMessage] = Field(default=[], description="Chat history for context")
    source_type: Optional[SourceType] = Field(
        default=None, 
        description="Source type: 'wiki' for internal SOPs/agency docs, 'amazon' for Amazon Seller Central docs. If None, searches default collection."
    )
    session_id: Optional[str] = Field(
        default=None,
        description="Session/conversation ID. If not provided, a new one is generated."
    )


class RAGResponse(BaseModel):
    """RAG answer response model"""
    mode: str = Field(..., description="Response mode: 'RAG' or 'GENERIC'")
    answer: str = Field(..., description="The answer to the question")
    sources: Optional[str] = Field(None, description="Source citations (for RAG mode)")
    timestamp: datetime = Field(default_factory=datetime.utcnow)


# =============================================================================
# CHAT HISTORY MODELS
# =============================================================================

class ChatHistoryEntry(BaseModel):
    """Model for saving a chat history message"""
    user_id: str = Field(..., min_length=1, description="Unique identifier for the user")
    message: str = Field(..., min_length=1, description="Content of the user's message")
    timestamp: datetime = Field(..., description="Time when the message was sent")
    session_id: Optional[str] = Field(default=None, description="Session/conversation ID")
