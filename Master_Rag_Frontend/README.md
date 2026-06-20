# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID

# Oryzon Ask Bot — Frontend

A clean, responsive frontend for the Oryzon Ask Bot — a Vite + React + TypeScript application with Tailwind CSS. This repository contains the client-side app that provides the chat UI, authentication, and content sources panel.

## Key features

- Modern stack: Vite, React, TypeScript, Tailwind CSS
- Chat interface with conversation history and sources panel
- Authentication context and protected routes
- Reusable UI primitives under `src/components/ui`
- Test-ready with Vitest

## Tech stack

- Vite
- React + TypeScript
- Tailwind CSS
- Bun (optional) / npm / pnpm
- Vitest for unit tests

## Quick start

Prerequisites:
- Node.js (>= 18) or Bun
- Git

Install dependencies:

Using Bun:

```bash
bun install
```

Using npm:

```bash
npm install
```

Start development server:

```bash
npm run dev
# or
bun run dev
# or
pnpm dev
```

Build for production:

```bash
npm run build
# or
bun run build
```

Preview production build locally:

```bash
npm run preview
```

Run tests:

```bash
npm run test
```

If your project uses different script names, use the equivalents from `package.json`.

## Environment

Create a `.env` (or `.env.local`) in the project root for runtime configuration. Common variables the frontend may expect:

```
VITE_API_URL=https://api.example.com
# VITE_ prefixed variables are exposed to the client in Vite
```

Adjust env names to match the backend/service you integrate with.

## Project structure (high level)

- [src/main.tsx](src/main.tsx) — app entry
- [src/App.tsx](src/App.tsx) — root app component
- [src/pages/ChatPage.tsx](src/pages/ChatPage.tsx) — chat UI
- [src/pages/LoginPage.tsx](src/pages/LoginPage.tsx) — auth UI
- [src/components/ChatSidebar.tsx](src/components/ChatSidebar.tsx) — conversation list and navigation
- [src/contexts/AuthContext.tsx](src/contexts/AuthContext.tsx) — auth provider
- [src/lib/api.ts](src/lib/api.ts) — client API helpers
- [src/components/ui](src/components/ui) — design system primitives

Explore these files for the main app flow and UI building blocks.

## Development tips

- Use the `use-chat-history` hook to interact with persisted conversations.
- UI components under `src/components/ui` are designed to be composition-friendly.
- The app is configured for Tailwind — update `tailwind.config.ts` to adjust design tokens.

## Deployment

Build the app with `npm run build` and deploy the generated `dist` folder to any static host (Vercel, Netlify, Cloudflare Pages, S3+CloudFront, etc.). Vite-built apps are static and easy to host.

## Contributing

- Fork or branch and open a pull request against `main`.
- Run the dev server and tests locally before submitting changes.
- Add focused unit tests for new logic and maintain consistent formatting.

## License

No license specified in this repository. Add a `LICENSE` file if you want to make the project open source (MIT is common for frontend projects).

---

If you'd like, I can also:

- Add a short `CONTRIBUTING.md` with contribution guidelines
- Create a `.env.example` with recommended environment variables
- Commit and push this `README.md` update for you

Tell me which of those to do next.
