# 🎨 Skribbl Clone

A real-time multiplayer drawing and guessing game inspired by [skribbl.io](https://skribbl.io/). Create public or private rooms, invite friends, draw on a shared canvas, and compete for the highest score.

| Link | URL |
| --- | --- |
| **Live Demo** | [Play Skribbl Clone](https://skribbl-clone-5cjs.onrender.com) |
| **Source Code** | [GitHub Repository](https://github.com/radha777pandey-blip/skribbl.io) |

> **Note:** Hosted on Render's free tier — the first request after inactivity may take 30–60 seconds while the server wakes up.

---

## Screenshots

| Game Lobby | Word Selection |
| :---: | :---: |
| ![Game Lobby](client/public/screenshots/lobby.png) | ![Word Selection](client/public/screenshots/word-selection.png) |

| Gameplay | Final Leaderboard |
| :---: | :---: |
| ![Gameplay](client/public/screenshots/gameplay.png) | ![Final Leaderboard](client/public/screenshots/leaderboard.png) |

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, JavaScript, HTML5 Canvas, CSS3 |
| **Backend** | Node.js, Express.js |
| **Real-time Communication** | Socket.IO |
| **Testing** | Node.js Assert, Socket.IO Client |

---

## Features

| Category | Highlights |
| --- | --- |
| **Multiplayer Rooms** | Public & private rooms, 6-character codes, shareable `?room=CODE` invite links, live public room browser, ready/unready toggle, host-only controls, automatic host migration |
| **Real-time Gameplay** | Configurable rounds (`2–10`), draw time (`15–240s`), word choices (`1–5`), max players (`2–20`), 6 word categories (*Animals, Food, Objects, Nature, Places, Sports*), private word selection with auto-pick timeout, progressive letter hints, server-side scoring, tie-aware leaderboard |
| **Drawing Canvas** | Mouse & touch (Pointer Events), normalized coordinates across screen sizes, colors & brush sizes, eraser, undo, clear canvas, drawer-only write access, per-round stroke history |
| **Chat & Announcements** | Separate Guess and Chat tabs, automatic spoiler blocking, host-only announcements with length cap and rate limiting |
| **Security & Validation** | Strict server-side payload guards (`null`/array/primitive rejection), username rules & duplicate prevention, server-controlled scores/permissions, private secret words, CORS origin allowlist |
| **Responsive Design** | Clean, ad-free desktop (`1280×800`), tablet (`820×1024`), and mobile (`390×844`) layouts |

---

## Project Structure

```text
skribbl-clone/
├── client/
│   ├── public/screenshots/   # Real project screenshots used in README
│   ├── src/
│   │   ├── components/       # UI, Canvas, Toolbar, GuessPanel, ScoreSidebar
│   │   ├── hooks/            # useRoom, useGame, useCanvas, useSocketStatus
│   │   ├── pages/            # LandingPage, LobbyPage, GamePage
│   │   ├── services/         # Socket.IO client setup
│   │   ├── styles/           # Modular CSS files
│   │   └── utils/            # Constants, canvas helpers, validation
│   ├── index.html
│   └── vite.config.js
├── server/
│   └── src/
│       ├── config/           # Environment & CORS configuration
│       ├── game/             # RoomManager, Room, Player, Game, CanvasState, words
│       ├── routes/           # GET /api/health
│       ├── socket/           # Socket.IO setup & event handlers
│       └── utils/            # Events, logger, payload validation
├── tests/                    # Automated integration & security test suites
├── render.yaml               # Render Blueprint deployment config
├── package.json
└── README.md
```

---

## Getting Started

### Prerequisites

- **Node.js** 18+
- **npm** 9+
- **Git**

### 1. Clone & Install

```bash
git clone https://github.com/radha777pandey-blip/skribbl.io.git
cd skribbl.io
npm run install:all
```

### 2. Environment Variables *(Optional for Local Development)*

Defaults work out of the box locally. To customize, copy the `.env.example` files:

| File | Variable | Default |
| --- | --- | --- |
| `server/.env` | `NODE_ENV` | `development` |
| `server/.env` | `PORT` | `3001` |
| `server/.env` | `CLIENT_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` |
| `client/.env` | `VITE_SERVER_URL` | `http://localhost:3001` |

### 3. Run Locally

```bash
npm run dev
```

| Service | URL |
| --- | --- |
| **Frontend** | `http://localhost:5173` |
| **Backend Health Check** | `http://localhost:3001/api/health` |

### 4. Build & Run for Production

```bash
npm run build
npm start
```

Express automatically serves the built frontend from `client/dist`.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run install:all` | Install all root, server, and client dependencies |
| `npm run dev` | Start frontend and backend concurrently |
| `npm run dev:server` | Start the backend only |
| `npm run dev:client` | Start the frontend only |
| `npm run build` | Build the production frontend into `client/dist` |
| `npm start` | Start the production server |
| `npm test` | Run all 9 automated integration & security suites |

---

## Testing

Run the complete test suite:

```bash
npm test
```

| Test Suite | Coverage |
| --- | --- |
| `node tests/verify-rooms.mjs` | Room creation, joining, ready state, host migration, cleanup |
| `node tests/verify-usernames.mjs` | Username rules and duplicate prevention |
| `node tests/verify-visibility.mjs` | Public/private visibility and live room browser updates |
| `node tests/verify-chat.mjs` | General chat, spoiler blocking, disconnect handling |
| `node tests/verify-announcements.mjs` | Host-only announcements, room isolation, rate limiting |
| `node tests/verify-canvas.mjs` | Real-time stroke sync, eraser, undo, clear, permissions |
| `node tests/verify-hints.mjs` | Adaptive progressive letter hints and zero word leakage |
| `node tests/verify-game.mjs` | Full multi-round gameplay, scoring, timers, game over |
| `node tests/verify-security-and-fixes.mjs` | Null/malformed payload guards, `play_again` phase gating, tie ranking |
