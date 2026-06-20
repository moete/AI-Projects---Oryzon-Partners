
# Swagger / OpenAPI Notes

FastAPI auto-generates OpenAPI and serves Swagger UI at `/docs` and ReDoc at `/redoc`.

Export the running OpenAPI JSON:

```bash
curl http://localhost:8000/openapi.json -o openapi.json
```

The canonical YAML in this repo is `./docs/openapi.yaml` (useful to import into API gateways or store in API registries).

Authorize in Swagger UI:

1. Open `http://localhost:8000/docs`.
2. Click `Authorize` and paste: `Bearer <access_token>` (include the `Bearer ` prefix).
3. Now you can call protected endpoints (for streaming the UI may buffer — prefer `curl -N` for live chunks).

Interactive Swagger UI

Once the server is running, visit the interactive Swagger documentation at:

http://localhost:8000/docs

Here you can:

- View all available endpoints
- See request/response schemas
- Test endpoints directly in your browser
- Try different file uploads and parameters in real-time

Just open the link and click "Try it out" on any endpoint to test it yourself!

Hosting Swagger behind auth or a custom path:

- Option 1 — disable built-in docs: set `docs_url=None`, `redoc_url=None` in the `FastAPI()` constructor and serve a separate Swagger UI instance that points to `/openapi.json`.
- Option 2 — reverse-proxy `/docs` behind your gateway and enforce access control there.

