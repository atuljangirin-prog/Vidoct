# YouTube AI Learning App

Full-stack YouTube learning app built with React, Vite, TypeScript, Framer Motion, Node.js, Express, YouTube transcripts, and Groq `llama-3.1-8b-instant`.

## Features

- Hero UI with YouTube URL input
- Premium learning mode cards
- Summary, deep learning, action, and exam modes
- Backend transcript fetching to avoid browser CORS issues
- Groq JSON analysis with safe parsing
- Friendly transcript/API errors
- Animated loading shimmer
- Glassmorphism result card
- Copy result
- Export result as PDF
- Responsive layout

## Project Structure

```text
.
├── client
│   ├── src
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   ├── styles.css
│   │   └── vite-env.d.ts
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── tsconfig.node.json
│   └── vite.config.ts
├── server
│   ├── src
│   │   └── index.js
│   ├── .env.example
│   └── package.json
├── .gitignore
├── package.json
└── README.md
```

## Run Instructions

1. Install dependencies from the project root:

```bash
npm run install:all
```

2. Create the server environment file:

```bash
cp server/.env.example server/.env
```

On Windows PowerShell:

```powershell
Copy-Item server/.env.example server/.env
```

3. Add your Groq API key in `server/.env`:

```text
GROQ_API_KEY=
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
TRANSCRIPT_CHAR_LIMIT=10000
```

Paste the key after `GROQ_API_KEY=`.

4. Start the backend:

```bash
npm run dev:server
```

5. In a second terminal, start the frontend:

```bash
npm run dev:client
```

6. Open:

```text
http://localhost:5173
```

## API

### `POST /analyze`

Request:

```json
{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "mode": "summary"
}
```

Modes:

- `summary`
- `deep`
- `action`
- `exam`

Response:

```json
{
  "title": "...",
  "content": "...",
  "extra": "..."
}
```

## Notes

- Some videos do not expose captions/transcripts. The app returns a user-friendly error in that case.
- The backend trims very long transcripts before sending them to Groq so requests stay manageable. Lower `TRANSCRIPT_CHAR_LIMIT` if your free Groq tier still reports TPM/request-size errors.
- To point the frontend at a different API URL, create `client/.env` with:

```text
VITE_API_URL=http://localhost:4000
```
