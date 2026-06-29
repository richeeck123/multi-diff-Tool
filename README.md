# Multi DiffTool Engine

Multi DiffTool Engine is a local comparison workspace that combines an Express backend, a static browser frontend, and a compiled C++ diff core. It is built for quickly comparing two text inputs through three algorithms, then reviewing the output as a split diff or as a benchmark across all available strategies.

The app serves the frontend from the top-level `frontend` folder, exposes API routes from `backend/server.js`, and launches `backend/diff_engine.exe` for the actual diff computation.

## What It Does

- Runs Myers, Histogram, and GumTree-style comparisons from one interface.
- Benchmarks all three algorithms in one request and reports execution time plus peak memory.
- Shows split line diffs for Myers and Histogram results.
- Shows structured edit output for GumTree comparisons.
- Stores comparison history in `backend/data/history.json` so records survive server restarts.
- Uses in-process temp files under `backend/temp` only while the C++ engine is running, then removes them.

## Project Layout

```text
frontend/
  index.html         Browser interface
  app.js             Frontend state, rendering, and API calls
  style.css          Dashboard styling
backend/
  src/
    ast.cpp          Toy code and S-expression parsing
    ast.h            AST node definitions
    diff_core.h      Shared diff result types and JSON escaping
    gumtree.cpp      Structural diff matching and edit script generation
    histogram.cpp    Histogram diff implementation
    main.cpp         CLI entry point for the C++ engine
    myers.cpp        Myers line diff implementation
  data/
    history.json     Created at runtime for saved comparisons
  temp/
    *.txt            Created and deleted per request
  package.json       Backend scripts and dependencies
  server.js          Express API, static frontend hosting, file history
README.md
```

## Requirements

- Node.js 18 or newer
- npm
- A C++ compiler that can build C++14 code
- Windows build environment for the current memory measurement code, which uses `windows.h` and `psapi.h`

## Build The C++ Engine

From the project root:

```bash
g++ -O3 -std=c++14 backend/src/main.cpp backend/src/myers.cpp backend/src/histogram.cpp backend/src/ast.cpp backend/src/gumtree.cpp -lpsapi -o backend/diff_engine.exe
```

If your compiler links `psapi` automatically, the `-lpsapi` flag may not be needed.

## Run The App

Install backend dependencies:

```bash
cd backend
npm install
```

Start the server:

```bash
npm start
```

Open:

```text
http://localhost:5000
```

The same Express server hosts both the API and the static frontend from `frontend/`.

## API Summary

`POST /api/diff`

Runs one selected algorithm. The `algorithm` value must be `myers`, `histogram`, or `gumtree`.

```json
{
  "title": "Example comparison",
  "textA": "old text",
  "textB": "new text",
  "algorithm": "myers"
}
```

`POST /api/benchmark`

Runs all algorithms and saves a benchmark history record.

```json
{
  "title": "Example benchmark",
  "textA": "old text",
  "textB": "new text"
}
```

`GET /api/history`

Returns saved comparison metadata.

`GET /api/history/:id`

Returns one full saved comparison.

`DELETE /api/history/:id`

Deletes one saved comparison and updates `backend/data/history.json`.

## Notes For Development

The frontend is intentionally static and lightweight. There is no Vite or React build step in the current project; edits to `frontend/index.html`, `frontend/app.js`, and `frontend/style.css` are picked up after refreshing the browser.

The server validates algorithm names before spawning the native executable, writes request bodies to unique temporary files, and deletes those files after each run. History writes are atomic through a temporary JSON file rename.

## Troubleshooting

If the browser shows an engine error, rebuild `backend/diff_engine.exe` and confirm it exists in the backend folder.

If history does not appear, confirm the server has permission to create `backend/data/history.json`.

If GumTree output looks sparse for plain prose, use the text-oriented algorithms or provide S-expressions / C-like sample code so the structural parser has more useful nodes to compare.
