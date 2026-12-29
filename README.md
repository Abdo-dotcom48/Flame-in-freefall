# Flame in Freefall — Research Atlas

A frontend for exploring NASA low-gravity combustion research and querying a private RAG backend.

## Run locally

Requires Node.js 20+ and `pnpm` (or `npm`).

```bash
pnpm install
pnpm dev
```

For a production build:

```bash
pnpm build
pnpm preview
```

To deploy to GitHub Pages:

```bash
pnpm deploy
```

## Connecting the private RAG backend

Keep the **frontend** in this public repo (hosted free on GitHub Pages) and keep the **backend + RAG** in a **separate private GitHub repo** deployed on a backend host (Render, Hugging Face Spaces, Railway, etc.).

1. Copy `.env.example` to `.env.local` (for local dev) or set `VITE_API_BASE_URL` in your CI/build environment:
   ```env
   VITE_API_BASE_URL=https://your-private-backend.onrender.com
   ```
   Never put private LLM API keys in `VITE_` variables—they are bundled into browser code.
2. On the backend, expose `POST /api/query`:
   - Request JSON: `{ "query": "How does BASS-II study solid-fuel burning?" }`
   - Response JSON (accepted fields):
     ```json
     {
       "answer": "Grounded answer text...",
       "citations": [
         {
           "title": "BASS-II: Combustion Science Results on the ISS",
           "url": "https://ntrs.nasa.gov/...",
           "investigationId": "bass-ii"
         }
       ]
     }
     ```
     (`response` / `result` / `message` are also accepted as aliases for `answer`, and `sources` as an alias for `citations`.)
3. Enable **CORS** on the backend for:
   - `http://localhost:5173` (local Vite dev)
   - `https://abdo-dotcom48.github.io` (GitHub Pages)

When `VITE_API_BASE_URL` is unset, the **Ask Atlas** page transparently falls back to a local keyword search over the 10 curated demo records.

## Data provider seam

Structured exploration reads through `dataProvider` in `src/data/index.ts` (currently bound to `mockProvider` in `src/data/mockProvider.ts`). To back the whole explorer with your API, implement `DataProvider` from `src/data/types.ts` in `src/data/apiProvider.ts` and swap the export in `src/data/index.ts`.

Preserve `null` for fields not reported in the linked source—the UI renders them as “Not stated in linked source.”

## Notes

- The explorer currently includes 10 curated illustrative demo records, not a full PSI export.
- This independent prototype is not affiliated with or endorsed by NASA and is not a validated fire prediction or engineering tool.
