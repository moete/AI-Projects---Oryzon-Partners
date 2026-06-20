"""
RAG System - Core logic for retrieval and generation.
"""

import os
import re
import json
from typing import Optional, List, AsyncGenerator

import numpy as np
import requests
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from pymongo import MongoClient

from config import (
    QDRANT_COLLECTION_NAME, QDRANT_URL, QDRANT_API_KEY, QDRANT_COLLECTIONS,
    MISTRAL_API_KEY, MISTRAL_URL,
    DRIVE_MAPPING_MONGO_URI, DRIVE_MAPPING_DB, DRIVE_MAPPING_COLLECTION
)
from utils import debug_print
from prompts import (
    RAG_SYSTEM_PROMPT, RAG_SYSTEM_PROMPT_AMAZON, RAG_SYSTEM_PROMPT_WIKI,
    GENERIC_SYSTEM_PROMPT,
    REJECTION_PHRASES, QUERY_REWRITER_PROMPT
)


class RAGSystem:
    """RAG System optimized for Agency SOPs + Amazon Seller Central documentation using Qdrant Cloud"""

    def __init__(
        self,
        emb_model="sentence-transformers/all-MiniLM-L6-v2",
        collection_name=QDRANT_COLLECTION_NAME,
        top_k_search=8,
        top_k_final=5,
        llm_model="mistral-small-latest",
        min_score_threshold=0.5,
        rag_max_tokens=650,
        generic_max_tokens=600,
    ):
        self.emb_model_name = emb_model
        self.collection_name = collection_name
        self.top_k_search = top_k_search
        self.top_k_final = top_k_final
        self.llm_model = llm_model
        self.min_score_threshold = min_score_threshold
        self.rag_max_tokens = rag_max_tokens
        self.generic_max_tokens = generic_max_tokens

        # Mistral API Configuration
        self.mistral_api_key = MISTRAL_API_KEY
        self.mistral_url = MISTRAL_URL

        # Qdrant Configuration
        self.qdrant_url = QDRANT_URL
        self.qdrant_api_key = QDRANT_API_KEY

        # Initialize components
        self.emb = None
        self.qdrant_client = None
        self.is_loaded = False
        self.drive_mapping = self._load_drive_mapping()

    def _load_drive_mapping(self):
        """Load the Google Drive file mapping from MongoDB"""
        try:
            mongo_client = MongoClient(DRIVE_MAPPING_MONGO_URI)
            db = mongo_client[DRIVE_MAPPING_DB]
            collection = db[DRIVE_MAPPING_COLLECTION]
            
            # Load all mappings from MongoDB
            mapping = {}
            for doc in collection.find():
                rel_path = doc.get("_id")
                if rel_path:
                    mapping[rel_path] = {
                        "file_id": doc.get("file_id"),
                        "drive_link": doc.get("drive_link")
                    }
            
            mongo_client.close()
            debug_print("DRIVE_MAPPING", f"Loaded {len(mapping)} drive mappings from MongoDB")
            return mapping
        except Exception as e:
            debug_print("DRIVE_MAPPING", f"Could not load drive mapping from MongoDB: {e}")
            return {}
    
    def _get_drive_link(self, source_file: str):
        """Get the Google Drive link for a source file"""
        if not self.drive_mapping:
            return None
        
        # Try exact match first
        if source_file in self.drive_mapping:
            return self.drive_mapping[source_file].get('drive_link')
        
        # Try with forward slashes
        forward_slash = source_file.replace('\\', '/')
        if forward_slash in self.drive_mapping:
            return self.drive_mapping[forward_slash].get('drive_link')
        
        # Try with backslashes
        back_slash = source_file.replace('/', '\\')
        if back_slash in self.drive_mapping:
            return self.drive_mapping[back_slash].get('drive_link')
        
        return None

    def load_models(self) -> bool:
        """Load embedding model and connect to Qdrant Cloud with retry logic"""
        if self.is_loaded:
            return True
            
        debug_print("RAG_INIT", "Loading models and connecting to Qdrant...")
        
        if not self.mistral_api_key:
            debug_print("RAG_INIT", "Missing MISTRAL_API_KEY")
            return False
        
        if not self.qdrant_url or not self.qdrant_api_key:
            debug_print("RAG_INIT", "Missing QDRANT_URL or QDRANT_API_KEY")
            return False

        try:
            # Load embedding model (with retry)
            debug_print("RAG_INIT", f"Loading embedding model: {self.emb_model_name}")
            try:
                self.emb = SentenceTransformer(self.emb_model_name)
                debug_print("RAG_INIT", "Embedding model loaded successfully")
            except Exception as e:
                debug_print("RAG_INIT", f"Failed to load embedding model: {e}")
                return False
            
            # Connect to Qdrant Cloud with retry
            debug_print("RAG_INIT", f"Connecting to Qdrant Cloud: {self.qdrant_url}")
            max_retries = 3
            retry_count = 0
            
            while retry_count < max_retries:
                try:
                    self.qdrant_client = QdrantClient(
                        url=self.qdrant_url,
                        api_key=self.qdrant_api_key,
                        timeout=60,
                        prefer_grpc=False  # Use HTTP instead of gRPC to avoid connection issues
                    )
                    debug_print("RAG_INIT", "Qdrant client created, verifying connection...")
                    
                    # Verify connection - wrap in try/except for better error handling
                    try:
                        info = self.qdrant_client.get_collection(self.collection_name)
                        debug_print("RAG_INIT", f"Connected! Collection '{self.collection_name}' has {info.points_count} vectors")
                        self.is_loaded = True
                        return True
                    except Exception as verify_error:
                        # Connection verification failed, close and retry
                        try:
                            if hasattr(self.qdrant_client, '_client') and hasattr(self.qdrant_client._client, 'close'):
                                self.qdrant_client._client.close()
                        except:
                            pass
                        raise verify_error
                        
                except Exception as e:
                    retry_count += 1
                    if retry_count < max_retries:
                        wait_time = min(2 ** retry_count, 10)  # Exponential backoff: 2, 4, 8 seconds
                        debug_print("RAG_INIT", f"Connection attempt {retry_count} failed: {e}. Retrying in {wait_time}s...")
                        import time
                        time.sleep(wait_time)
                    else:
                        debug_print("RAG_INIT", f"Failed to connect after {max_retries} attempts: {e}")
                        return False
                        
        except Exception as e:
            debug_print("RAG_INIT", f"Error loading RAG system: {e}")
            import traceback
            debug_print("RAG_INIT", f"Traceback: {traceback.format_exc()}")
            return False

    def _get_collection_name(self, source_type: Optional[str] = None) -> str:
        """Get the appropriate collection name based on source_type"""
        if source_type and source_type in QDRANT_COLLECTIONS:
            return QDRANT_COLLECTIONS[source_type]
        return self.collection_name

    def _http_search(self, query_vec: list, limit: int = 5, collection_name: str = None) -> List[dict]:
        """Fallback method: Search Qdrant using direct HTTP API calls"""
        collection = collection_name or self.collection_name
        try:
            headers = {
                "api-key": self.qdrant_api_key,
                "Content-Type": "application/json"
            }
            
            url = f"{self.qdrant_url}/collections/{collection}/points/search"
            payload = {
                "vector": query_vec,
                "limit": limit,
                "with_payload": True
            }
            
            response = requests.post(url, json=payload, headers=headers, timeout=30)
            
            if response.status_code == 200:
                data = response.json()
                candidates = []
                for item in data.get("result", []):
                    candidates.append({
                        "content": item.get("payload", {}).get("content", ""),
                        "doc_title": item.get("payload", {}).get("doc_title", ""),
                        "source_file": item.get("payload", {}).get("source_file", ""),
                        "page": item.get("payload", {}).get("page", 0),
                        "score": item.get("score", 0)
                    })
                return candidates
            else:
                debug_print("RETRIEVE_HTTP", f"HTTP search failed: {response.status_code}")
                return []
        except Exception as e:
            debug_print("RETRIEVE_HTTP", f"HTTP search error: {e}")
            return []

    def retrieve(self, query: str, q_vec: np.ndarray = None, source_type: Optional[str] = None) -> List[tuple]:
        """Retrieve relevant documents from Qdrant.

        If *q_vec* is supplied (raw or normalised ndarray) it is used
        directly, avoiding a redundant embedding encode.
        
        Args:
            query: The search query
            q_vec: Pre-computed query vector (optional)
            source_type: 'wiki' or 'amazon' to select collection (optional)
        """
        collection_name = self._get_collection_name(source_type)
        debug_print("RETRIEVE", f"Searching in collection '{collection_name}' for: {query}")
        
        # Encode query (reuse pre-computed vector when available)
        if q_vec is not None:
            q_vec_list = q_vec.tolist()
        else:
            q_vec_list = self.emb.encode(query).tolist()
        
        # Try to search with qdrant_client, fall back to HTTP API if it fails
        candidates = []
        try:
            results = self.qdrant_client.query_points(
                collection_name=collection_name,
                query=q_vec_list,
                limit=self.top_k_search
            ).points
            
            # Convert to format compatible with existing code
            for result in results:
                candidates.append({
                    "content": result.payload.get("content", ""),
                    "doc_title": result.payload.get("doc_title", ""),
                    "source_file": result.payload.get("source_file", ""),
                    "page": result.payload.get("page", 0),
                    "score": result.score
                })
        except Exception as e:
            debug_print("RETRIEVE", f"qdrant_client failed: {e}. Falling back to HTTP API...")
            try:
                candidates = self._http_search(q_vec_list, limit=self.top_k_search, collection_name=collection_name)
            except Exception as http_error:
                debug_print("RETRIEVE", f"HTTP fallback also failed: {http_error}")
                candidates = []
        
        # Dedupe by (source_file, page)
        seen = set()
        top = []
        for doc in candidates:
            key = (doc.get("source_file"), doc.get("page"))
            if key in seen:
                continue
            seen.add(key)
            top.append(("chunk", doc, doc["score"]))
            if len(top) >= self.top_k_final:
                break
        
        debug_print("RETRIEVE", f"Found {len(top)} unique candidates. Top score: {top[0][2] if top else 'N/A'}")
        return top

    def build_context(self, top_items: List[tuple]) -> tuple:
        """Build context string from retrieved items"""
        sources = []
        context_parts = []
        for i, (kind, doc, score) in enumerate(top_items, start=1):
            tag = f"[S{i}]"
            src = doc.get("source_file") or doc.get("doc_title") or "unknown"
            page = doc.get("page", "?")
            content = (doc.get("content", "") or "").strip()
            content = re.sub(r"\s+", " ", content)
            
            # Get Drive link if available
            drive_link = self._get_drive_link(src)
            if drive_link:
                sources.append(f"{tag} {src} (page {page}) [score: {score:.3f}]\n     📎 Drive: {drive_link}")
            else:
                sources.append(f"{tag} {src} (page {page}) [score: {score:.3f}]")
            
            context_parts.append(f"{tag} {content}")
        return "\n".join(sources), "\n\n".join(context_parts)

    def call_mistral_chat(self, messages: List[dict], model: str = None, temperature: float = 0.0, max_tokens: int = 700) -> str:
        """Generic Mistral API call"""
        model = model or self.llm_model
        headers = {
            "Authorization": f"Bearer {self.mistral_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        r = requests.post(self.mistral_url, headers=headers, json=payload, timeout=120)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]

    async def call_mistral_stream(self, messages: List[dict], model: str = None, temperature: float = 0.0, max_tokens: int = 700) -> AsyncGenerator[str, None]:
        """Stream Mistral API response - yields raw text chunks (no SSE framing)
        
        Supports both SSE format (data: ...) and line-delimited JSON format.
        """
        model = model or self.llm_model
        headers = {
            "Authorization": f"Bearer {self.mistral_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True,
        }
        
        import httpx
        async with httpx.AsyncClient(timeout=120.0) as client:
            async with client.stream("POST", self.mistral_url, headers=headers, json=payload) as response:
                response.raise_for_status()
                debug_print("MISTRAL_STREAM", f"Stream connection established. Status: {response.status_code}")
                
                line_count = 0
                async for line in response.aiter_lines():
                    if not line:
                        continue
                    
                    line_count += 1
                    if line_count == 1:
                        debug_print("MISTRAL_STREAM", f"First line received: {line[:100]}...")
                    
                    # Handle SSE format: "data: {...}"
                    if line.startswith("data: "):
                        data_str = line[6:]  # Remove "data: " prefix
                        
                        # Handle [DONE] signal (SSE format)
                        if data_str == "[DONE]":
                            break
                        
                        try:
                            chunk = json.loads(data_str)
                            # Extract text from: choices[0].delta.content
                            content = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "")
                            if content:
                                yield content
                        except json.JSONDecodeError:
                            continue
                    else:
                        # Try line-delimited JSON format (Mistral API format)
                        try:
                            chunk = json.loads(line)
                            # Check for finish_reason to detect [DONE]
                            finish_reason = chunk.get("choices", [{}])[0].get("finish_reason")
                            if finish_reason:  # stop, length, etc. means stream is done
                                break
                            
                            # Extract text from: choices[0].delta.content
                            content = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "")
                            if content:
                                yield content
                        except json.JSONDecodeError:
                            # Not JSON, skip the line
                            continue
                
                debug_print("MISTRAL_STREAM", f"Stream completed. Processed {line_count} lines")

    # -----------------------------------------------------------------
    #  Follow-up query rewriter  (LLM-based)
    # -----------------------------------------------------------------

    def rewrite_if_followup(self, question: str, chat_history: List[dict]) -> tuple:
        """
        Use the LLM to classify and optionally rewrite a follow-up question.

        Returns (classification, query) where:
          - ("CHAT_ONLY", question) → pure conversational, no doc search needed
          - ("REWRITTEN", rewritten_question) → follow-up rewritten to standalone
          - ("NEW", question) → already a standalone question, use as-is
        """
        if not chat_history:
            return ("NEW", question)

        # Take only the last 3 messages for context
        recent_history = chat_history[-3:]

        messages = [{"role": "system", "content": QUERY_REWRITER_PROMPT}]

        history_text = "\n".join(
            f"{m['role'].upper()}: {m['content']}" for m in recent_history
        )
        classifier_input = (
            f"## RECENT CONVERSATION\n{history_text}\n\n"
            f"## NEW MESSAGE\n{question}"
        )
        messages.append({"role": "user", "content": classifier_input})

        try:
            response = self.call_mistral_chat(
                messages, temperature=0.0, max_tokens=80
            ).strip()

            debug_print("REWRITER", f"Raw LLM response: '{response}'")

            response_upper = response.upper()

            # Safety guard: if the question contains '?' or is long, it's never CHAT_ONLY
            if response_upper == "CHAT_ONLY" and ("?" in question or len(question.split()) > 5):
                debug_print("REWRITER", "LLM said CHAT_ONLY but question has '?' or is long → overriding to NEW")
                return ("NEW", question)

            if response_upper == "CHAT_ONLY":
                debug_print("REWRITER", "Classified as CHAT_ONLY (pure conversational)")
                return ("CHAT_ONLY", question)
            elif response_upper == "NEW":
                debug_print("REWRITER", "Classified as NEW (standalone question)")
                return ("NEW", question)
            else:
                # LLM returned a rewritten question
                debug_print("REWRITER", f"Rewritten: '{question}' → '{response}'")
                return ("REWRITTEN", response)
        except Exception as e:
            debug_print("REWRITER", f"Rewrite failed: {e} → using original question")
            return ("NEW", question)

    async def perform_rag_stream(self, question: str, chat_history: List[dict], top_items: List[tuple], source_type: Optional[str] = None) -> AsyncGenerator[str, None]:
        """Perform RAG with streaming + rejection detection.
        
        Strategy: Buffer the entire response first, check for CONTEXTE_NON_PERTINENT
        anywhere in the response (start, middle, or end), then yield only if valid.
        """
        debug_print("RAG_STREAM", "Starting RAG streaming process...")
        
        if not top_items:
            debug_print("RAG_STREAM", "No documents found.")
            return

        try:
            sources_str, context_str = self.build_context(top_items)
        except Exception as e:
            debug_print("RAG_STREAM", f"Error building context: {e}")
            return
        
        # Print context preview for debugging
        context_preview = context_str[:500] + "..." if len(context_str) > 500 else context_str
        debug_print("RAG_STREAM", f"Context preview:\n{context_preview}")

        # Select the system prompt based on source_type
        if source_type == "amazon":
            system_prompt = RAG_SYSTEM_PROMPT_AMAZON
        elif source_type == "wiki":
            system_prompt = RAG_SYSTEM_PROMPT_WIKI
        else:
            system_prompt = RAG_SYSTEM_PROMPT

        messages = [{"role": "system", "content": system_prompt.strip()}]
        
        # Include recent history for context
        for m in chat_history[-4:]:
            messages.append(m)
        
        user_content = f"## CONTEXTE DOCUMENTAIRE\n{context_str}\n\n## QUESTION DE L'UTILISATEUR\n{question}"

        messages.append({"role": "user", "content": user_content})

        debug_print("RAG_STREAM", "Querying LLM with context - STREAMING...")
        
# Stream chunks immediately while watching for the rejection marker.
        # We hold back the last N chars in case the marker straddles two chunks.
        MARKER = "CONTEXTE_NON_PERTINENT"
        MARKER_LEN = len(MARKER)

        held = ""
        chunk_count = 0
        rejected = False

        async for chunk in self.call_mistral_stream(messages, temperature=0.0, max_tokens=self.rag_max_tokens):
            chunk_count += 1
            if chunk_count == 1:
                debug_print("RAG_STREAM", f"First chunk received: {chunk[:100]}...")

            held += chunk

            # If the marker appears, abort immediately
            if MARKER in held:
                debug_print("RAG_STREAM", "CONTEXTE_NON_PERTINENT detected — rejecting.")
                rejected = True
                break

            # Check rejection phrases on the held buffer
            held_lower = held.lower()
            if any(phrase in held_lower for phrase in REJECTION_PHRASES):
                debug_print("RAG_STREAM", "Rejection phrase detected — rejecting.")
                rejected = True
                break

            # Yield everything except the last MARKER_LEN chars (guard against split marker)
            if len(held) > MARKER_LEN:
                safe = held[:-MARKER_LEN]
                yield safe
                held = held[-MARKER_LEN:]

        if not rejected:
            # Flush the remaining held buffer
            if held:
                yield held
            debug_print("RAG_STREAM", f"RAG streaming completed. {chunk_count} chunks sent.")
            if sources_str:
                yield f"\n\n---SOURCES---\n{sources_str}"
        else:
            debug_print("RAG_STREAM", "RAG rejected. No content yielded.")

    async def perform_generic_stream(self, question: str, chat_history: List[dict]) -> AsyncGenerator[str, None]:
        """Answer using generic LLM mode with streaming"""
        debug_print("GENERIC_STREAM", "Using generic LLM streaming mode...")
        
        messages = [{"role": "system", "content": GENERIC_SYSTEM_PROMPT}]
        for m in chat_history[-6:]:
            messages.append(m)
        messages.append({"role": "user", "content": question})

        # Stream the response
        chunk_count = 0
        async for chunk in self.call_mistral_stream(messages, temperature=0.3, max_tokens=self.generic_max_tokens):
            chunk_count += 1
            if chunk_count == 1:
                debug_print("GENERIC_STREAM", f"First chunk received: {chunk[:100]}...")
            yield chunk
        
        debug_print("GENERIC_STREAM", f"Streaming completed. Sent {chunk_count} chunks.")

    async def judge_and_answer_stream(self, question: str, chat_history: List[dict], source_type: Optional[str] = None) -> AsyncGenerator[str, None]:
        """
        Streaming version of judge_and_answer with query rewriting.

        1. Classify: CHAT_ONLY / REWRITTEN / NEW
        2. CHAT_ONLY → GENERIC stream
        3. REWRITTEN or NEW → retrieve with (rewritten) query
           - Good score → RAG stream (with rejection fallback)
           - Low score or no docs → GENERIC stream

        Args:
            question: User's question
            chat_history: Previous conversation messages
            source_type: 'wiki' or 'amazon' to specify which collection to search

        Yields: [MODE:RAG] or [MODE:GENERIC] first, then text chunks.
        """
        debug_print("PROCESS_STREAM", f"Processing question (streaming): {question}")

        # 1. CLASSIFY & REWRITE
        classification, search_query = self.rewrite_if_followup(question, chat_history)

        # 2. CHAT_ONLY: pure conversational
        if classification == "CHAT_ONLY":
            debug_print("ROUTING_STREAM", "CHAT_ONLY detected. Using GENERIC stream mode.")
            yield "[MODE:GENERIC]"
            async for chunk in self.perform_generic_stream(question, chat_history):
                yield chunk
            return

        # 3. RETRIEVE documents using search_query (original or rewritten)
        q_vec = self.emb.encode(search_query)
        top_items = self.retrieve(search_query, q_vec=q_vec, source_type=source_type)

        if not top_items:
            debug_print("ROUTING_STREAM", "No documents retrieved. Using GENERIC stream mode.")
            yield "[MODE:GENERIC]"
            async for chunk in self.perform_generic_stream(question, chat_history):
                yield chunk
            return  # ✅ ADD THIS

        elif top_items[0][2] < self.min_score_threshold:
            top_score = top_items[0][2]
            debug_print("ROUTING_STREAM",
                        f"Top score {top_score:.4f} below threshold. Using GENERIC stream mode.")
            yield "[MODE:GENERIC]"
            async for chunk in self.perform_generic_stream(question, chat_history):
                yield chunk
            return  # ✅ ADD THIS (good practice even in elif, in case structure changes)

        else:
            top_score = top_items[0][2]
            debug_print("ROUTING_STREAM",
                        f"Score {top_score:.4f} is good. Attempting RAG stream...")

            received_content = False
            async for chunk in self.perform_rag_stream(question, chat_history, top_items, source_type=source_type):
                if not received_content:
                    yield "[MODE:RAG]"
                    received_content = True
                yield chunk

            # If RAG stream produced no content → GENERIC fallback
            if not received_content:
                debug_print("ROUTING_STREAM",
                            "RAG rejected (CONTEXTE_NON_PERTINENT). Falling back to GENERIC.")
                yield "[MODE:GENERIC]"
                async for chunk in self.perform_generic_stream(question, chat_history):
                    yield chunk


# Initialize RAG system (lazy loading)
rag_system = RAGSystem()
