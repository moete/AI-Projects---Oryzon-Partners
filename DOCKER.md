# Docker Deployment

## Local Docker Compose

From the repo root:

```bash
docker compose up --build
```

For a faster backend build, especially after the first build, keep Docker BuildKit enabled:

```bash
DOCKER_BUILDKIT=1 docker compose build backend
```

Services:

- Frontend: http://localhost:8080
- Backend API: http://localhost:8000
- Backend docs: http://localhost:8000/docs

The backend reads environment variables from:

```text
Master_Rag_Backend/master_rag_v2/.env
```

The `.env` file is loaded by Docker Compose at runtime and is not copied into the Docker image.

The backend installs the CPU-only PyTorch wheel. This avoids downloading large CUDA/NVIDIA packages during Docker builds.

## Google Cloud Run

Deploy the backend and frontend as two separate Cloud Run services.

For the backend service, set the environment variables from `Master_Rag_Backend/master_rag_v2/.env` in the Cloud Run console.

Build the frontend image once:

```bash
docker build \
  -t oryzon-frontend \
  ./Master_Rag_Frontend
```

Set this runtime environment variable on the frontend Cloud Run service:

```text
BACKEND_URL=https://YOUR-BACKEND-SERVICE-URL
```

Do not include a trailing slash. The browser calls `/api`, and Nginx proxies those requests to `BACKEND_URL`. The same frontend image can therefore be reused without rebuilding when the backend URL changes.

For the current `europe-west1` deployment:

```bash
gcloud run services update oryzonprojects-frontend \
  --region=europe-west1 \
  --set-env-vars=BACKEND_URL=https://backend-83164571171.europe-west1.run.app
```

The backend must allow unauthenticated Cloud Run invocation because Nginx does not
attach a Google identity token. Application endpoints remain protected by the
backend's own bearer-token authentication:

```bash
gcloud run services add-iam-policy-binding backend \
  --region=europe-west1 \
  --member=allUsers \
  --role=roles/run.invoker
```

After deploying, verify both the frontend process and the proxied backend:

```bash
FRONTEND_URL="$(gcloud run services describe oryzonprojects-frontend \
  --region=europe-west1 \
  --format='value(status.url)')"

curl -f "$FRONTEND_URL/health"
curl -f "$FRONTEND_URL/api/health"
```

The containers listen on port `8080`, which works with the Cloud Run default port.
