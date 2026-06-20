
# RAG System API — DevOps & Swagger Guide

This repository contains a FastAPI backend for a Retrieval-Augmented Generation (RAG) system with MongoDB authentication, session management, and multi-source document retrieval (Agency SOPs + Amazon Seller Central docs).

This guide focuses on what the DevOps and QA teams need: a clear README, OpenAPI/Swagger usage, and examples for smoke-tests.

Quick links:
- API docs (interactive): `/docs` (Swagger UI) and `/redoc`
- OpenAPI JSON: `/openapi.json` (exportable)
- Health checks: `/health` and `/rag/health`

What this doc covers:
- Architecture overview
- Required environment variables and secrets
- Authentication & session management
- How to get a token and call the streaming endpoint (examples)
- Chat history endpoints (automatic saving & retrieval)
- Source type selection (wiki vs. amazon)
- Swagger UI instructions (how to authorize and test)
- Where the canonical OpenAPI YAML is: `./docs/openapi.yaml`

## Architecture (short)

- `main.py` (FastAPI) — routes for authentication, RAG streaming, and chat history management
- `database.py` — MongoDB connection manager for users and chat logs
- `auth.py` — JWT token creation & verification using bcrypt
- `rag_system.py` — retrieval + LLM generation logic (Qdrant vectors + Mistral LLM)
- `models.py` — Pydantic schemas for requests/responses
- `config.py` — configuration loader from environment variables
- Google Drive file mapping integration for source citations

## Required Environment Variables (production via secrets)
- `SECRET_KEY` — JWT secret (for token signing)
- `MONGO_URI` — MongoDB connection string (for users collection)
- `MONGO_DB`, `MONGO_COLLECTION` — MongoDB database and user collection names
- `QDRANT_URL`, `QDRANT_API_KEY` — Qdrant vector database
- `MISTRAL_API_KEY` — Mistral LLM API key

Optional (for Google Drive file mapping):
- `DRIVE_MAPPING_MONGO_URI` — separate MongoDB for drive mapping (defaults to localhost)
- `DRIVE_MAPPING_DB`, `DRIVE_MAPPING_COLLECTION` — database/collection names for drive mapping
- `DEBUG` — toggle debug prints (defaults to "true")

## Quick smoke-test (local)
1. Start the app:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

2. Obtain a token (replace with a real user in MongoDB):

```bash
curl -s -X POST http://localhost:8000/auth/login \
	-H "Content-Type: application/json" \
	-d '{"username":"<user>","password":"<pass>"}' | jq
```

The response is a JSON object with `access_token`.

3. Call the streaming endpoint with automatic session creation:

```bash
TOKEN="<paste_access_token_here>"
curl -N -X POST http://localhost:8000/rag/ask/stream \
	-H "Authorization: Bearer $TOKEN" \
	-H "Content-Type: application/json" \
	-d '{"question":"What are the onboarding steps?","chat_history":[]}'
```

The response includes an `X-Session-Id` header (or you can provide one). The response body is raw text chunks (not SSE framed).

4. Specify source type (wiki or amazon):

```bash
curl -N -X POST http://localhost:8000/rag/ask/stream \
	-H "Authorization: Bearer $TOKEN" \
	-H "Content-Type: application/json" \
	-d '{
		"question":"How do I sync inventory?",
		"chat_history":[],
		"source_type":"amazon",
		"session_id":"my-session-001"
	}'
```

## Session Management

- **Automatic session tracking**: Each request generates a unique `session_id` if not provided.
- **Session header**: Response includes `X-Session-Id` header to identify the conversation thread.
- **Persistent chat history**: Both user questions and assistant responses are automatically saved to the `chat_history` MongoDB collection.

## Swagger UI — how to test authenticated endpoints

1. Open `http://localhost:8000/docs` in your browser.
2. Click the `Authorize` button in the top-right of Swagger UI.
3. Paste the token as `Bearer <access_token>` (include the `Bearer ` prefix) into the value field, then click `Authorize`.
4. You can now execute RAG query endpoints:
   - `/rag/ask/stream` — Stream RAG responses with optional `session_id` and `source_type`
   - `/get-chat-history` — View all saved chat messages
   - `/save-chat-history/` — Save a manual message entry
   - `/chat-sessions/{session_id}` — Delete a specific session
   - `/chat-sessions` — Delete all sessions for current user

5. Test parameters:
   - **question** — Your query (1-2000 characters)
   - **chat_history** — Previous messages for context (array of role/content pairs)
   - **source_type** — Optional: "wiki", "amazon", or null for default
   - **session_id** — Optional: conversation ID (auto-generated if omitted)

Interactive Swagger UI

Once the server is running, visit the interactive Swagger documentation at:

http://localhost:8000/docs

Here you can:

- View all available endpoints and their schemas
- See request/response examples including session_id handling
- Test streaming endpoints and chat history management in real-time
- Authorize with Bearer token for protected endpoints

Just open the link and click "Try it out" on any endpoint to test it yourself!

## Source Type Selection

The API supports querying different document collections:

- **wiki** — Internal agency SOPs and documentation (collection: `wiki_agency_docs`)
- **amazon** — Amazon Seller Central docs (collection: `amazon_seller_docs`)
- **null/default** — No specific source filter (queries default collection: `amazon_rag`)

Example request with source filtering:

```bash
curl -N -X POST http://localhost:8000/rag/ask/stream \
	-H "Authorization: Bearer $TOKEN" \
	-H "Content-Type: application/json" \
	-d '{"question":"Show me the SOPs", "source_type":"wiki"}'
```

Each source type uses a different Qdrant vector collection for semantic search.

## Chat History API

Automatic saving of all conversations. Each message stored with user_id, session_id, and timestamp.

### Retrieve all chat history:
```bash
curl -X GET http://localhost:8000/get-chat-history \
	-H "Authorization: Bearer $TOKEN"
```

Returns all messages (user + assistant) across all sessions.

### Delete a specific session:
```bash
curl -X DELETE "http://localhost:8000/chat-sessions/{session_id}" \
	-H "Authorization: Bearer $TOKEN"
```

### Delete all sessions for current user:
```bash
curl -X DELETE http://localhost:8000/chat-sessions \
	-H "Authorization: Bearer $TOKEN"
```

### Manual save (for external messages):
```bash
curl -X POST http://localhost:8000/save-chat-history/ \
	-H "Content-Type: application/json" \
	-d '{
		"user_id": "johndoe",
		"message": "Custom message text",
		"timestamp": "2026-04-01T12:30:00",
		"session_id": "my-session-001"
	}'
```

## Google Drive File Mapping

Retrieved documents include Google Drive links when available. The system:

1. Loads file mappings from a separate MongoDB collection (`oryzon_dashboard.drive_mapping`)
2. Matches document sources to their Drive links
3. Includes links in the answer context for easy access to source documents

Configure with:
- `DRIVE_MAPPING_MONGO_URI` — MongoDB URL (defaults to localhost)
- `DRIVE_MAPPING_DB` — Database name (defaults to `oryzon_dashboard`)
- `DRIVE_MAPPING_COLLECTION` — Collection name (defaults to `drive_mapping`)

## Health Checks

### Main health check (all services):
```bash
curl http://localhost:8000/health
```

Returns: MongoDB connection status and RAG system load status.

### RAG-specific health:
```bash
curl http://localhost:8000/rag/health
```

Returns: RAG model status and Qdrant connection details.

## OpenAPI / Export

- The running app exposes OpenAPI at `/openapi.json`.
	Export with:

```bash
curl http://localhost:8000/openapi.json -o openapi.json
```

- A canonical YAML is included: `./docs/openapi.yaml` (useful for importing into API registries or gateways).

