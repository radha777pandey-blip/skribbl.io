#Skribbl Clone

A real-time multiplayer drawing and guessing game inspired by [skribbl.io](https://skribbl.io).

Players can create or join rooms, draw words on a shared canvas, and compete with others by guessing correctly before the timer runs out.

#Tech Stack

- Frontend: React 19, Vite 6, JavaScript, HTML5 Canvas, CSS3
- Backend: Node.js, Express.js
- Real-time Communication: Socket.IO
- Testing: Node.js Assert, Socket.IO Client

## Features

### Multiplayer Rooms
- Create public or private rooms.
- Join rooms using a unique six-character code or invite link.
- Browse available public rooms in real time.
- Set room capacity and game settings.
- Player ready status and host controls.
- Automatic host transfer when the current host leaves.

### Gameplay
- Configure the number of rounds, drawing time, word choices, and player limit.
- Choose words from six categories: Animals, Food, Objects, Nature, Places, and Sports.
- Only the active drawer can see the available word choices.
- Progressive hints reveal letters as the timer runs down.
- Automatic word selection if the drawer doesn't choose in time.
- Server-side answer validation and scoring.
- Leaderboard with support for tied rankings.

### Drawing Canvas
- Draw using a mouse or touchscreen.
- Choose different colors and brush sizes.
- Use the eraser, undo, and clear canvas options.
- Real-time drawing synchronization between players.
- Canvas automatically adjusts to different screen sizes.
- Only the active drawer can make changes to the canvas.

### Chat
- Separate tabs for guessing and general chat.
- Automatic blocking of messages containing the secret word.
- Host-only announcements.
- Basic message length and rate-limit restrictions.

### Security
- Server-side validation of player actions and game settings.
- Username validation and duplicate-name prevention.
- Server-controlled scores, permissions, and game state.
- Secret words are not exposed to other players.
- CORS configuration for allowed origins.

### Responsive Design
The interface supports desktop, tablet, and mobile screens.

## Project Structure


skribbl-clone/
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   └── utils/
│   ├── index.html
│   └── vite.config.js
│
├── server/
│   └── src/
│       ├── config/
│       ├── game/
│       ├── routes/
│       ├── socket/
│       ├── utils/
│       ├── app.js
│       └── index.js
│
├── tests/
│   ├── run-all.mjs
│   ├── verify-rooms.mjs
│   ├── verify-usernames.mjs
│   ├── verify-visibility.mjs
│   ├── verify-chat.mjs
│   ├── verify-announcements.mjs
│   ├── verify-canvas.mjs
│   ├── verify-hints.mjs
│   ├── verify-game.mjs
│   └── verify-security-and-fixes.mjs
│
├── package.json
└── README.md


## Getting Started

### Prerequisites

Make sure you have the following installed:

- Node.js 18 or later
- npm 9 or later

### 1. Clone the Repository

git clone <your-repository-url>
cd skribbl-clone

### 2. Install Dependencies

npm run install:all

### 3. Configure Environment Variables

The application works with default settings during local development.

If you need custom settings, create `.env` files using the provided `.env.example` files.

>Server (`server/.env`)

NODE_ENV=development
PORT=3001
CLIENT_ORIGIN=http://localhost:5173,http://127.0.0.1:5173

>Client (`client/.env`)


VITE_SERVER_URL=http://localhost:3001


### 4. Start the Application

npm run dev

Open the following URLs:

- Frontend: http://localhost:5173
- Backend health check: http://localhost:3001/api/health

### 5. Build for Production
npm run build
npm start

The Express server serves the production frontend from `client/dist`.

## Available Commands

  Command              |  Description 

  npm run install:all | Install all project dependencies 
  npm run dev         | Start frontend and backend 
  npm run dev:server  | Start only the backend 
  npm run dev:client  | Start only the frontend 
  npm run build       | Build the frontend 
  npm start           | Start the production server 
  npm test            | Run all automated tests 

## Testing

The project includes automated integration and security tests covering the main application features.

Run all tests: npm test

You can also run individual test files:

node tests/verify-rooms.mjs
node tests/verify-usernames.mjs
node tests/verify-visibility.mjs
node tests/verify-chat.mjs
node tests/verify-announcements.mjs
node tests/verify-canvas.mjs
node tests/verify-hints.mjs
node tests/verify-game.mjs
node tests/verify-security-and-fixes.mjs

Tests cover:

- Room creation, joining, and player management.
- Public and private room visibility.
- Username validation.
- Game rounds, scoring, and leaderboard.
- Word selection and progressive hints.
- Real-time drawing and canvas synchronization.
- Chat messages and host announcements.
- Invalid payload handling and server-side validation.

## Future Improvements

Some features that could be added in future updates:

- Custom word lists.
- Support for multiple languages.
- Player avatars and customization.
- Additional game modes.
- Host moderation tools.
- Reconnecting to an ongoing game after refreshing the browser.

## Contributing

Suggestions, bug reports, and contributions are welcome. Feel free to open an issue or submit a pull request.