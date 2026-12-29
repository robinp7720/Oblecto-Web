# Oblecto-Web

Oblecto-Web is the browser client for the [Oblecto media server](https://github.com/robinp7720/Oblecto). Open `/web/` on your server and sign in to browse your movies and TV shows, resume playback, or send a title to another connected device.

## Screenshots

These screenshots show a sample library.

**Home** puts your most recently watched unfinished title in the spotlight. When you’re caught up, it features the next episode or a recent addition to your library. Swipe the artwork or use the dots to browse up to five featured titles. On desktop you can also use the arrows. The movie and episode rows show your progress and the time left when the duration is known.

![Home featuring Blade Runner 2049 above the Continue Watching Movies shelf](images/screenshots/home.jpg)

**Movies** lets you narrow the catalog by genre, person, library, or watch state. Choose **Watchlist** to find titles you’ve saved for later. The same filters are available under **TV Shows**.

![Movie library with poster artwork, saved lists, and catalog filters](images/screenshots/movies.jpg)

**Episode details** show where you left off and how much time remains. Use the **Episode trail** to find another episode from the same season.

![Stargate SG-1 episode details with a Resume button, viewing progress, and nearby episodes](images/screenshots/episode.jpg)

## Run locally

Start an Oblecto server with a user account. In its config, add `http://localhost:8000` to `server.corsOrigins` so the Vite dev server can call the API. For backend setup, see the [Oblecto installation guide](https://github.com/robinp7720/Oblecto#install).

Run these commands from the Oblecto-Web directory.

```sh
git submodule update --init --recursive
npm ci
npm run dev
```

Open `http://localhost:8000`. The client connects to `http://localhost:8080` by default. To use another backend, set `OBLECTO_HOST` when starting Vite, for example `OBLECTO_HOST=http://media.local:8080 npm run dev`. If Vite selects a different port, use the origin it prints in both your browser and the server’s CORS configuration.

## Build and check

From the parent Oblecto checkout, run `npm run build:web`. This installs the frontend dependencies and builds the client for `/web/`. From Oblecto-Web itself, use `npm run build` after installing the dependencies. Both commands publish to `dist/web/` inside Oblecto-Web.

To check the frontend build in a temporary directory and run the publisher tests and linter, use the following commands from Oblecto-Web.

```sh
OBLECTO_WEB_DIST_ROOT="$(mktemp -d)" npm run build
npm run test:build
npm run lint
```

See the [frontend repository guide](AGENTS.md) for the source layout and the [design guide](DESIGN_GUIDE.md) for UI conventions.

## Playback on slow connections

With the default **Auto** setting, compatible files can play directly when the browser reports enough bandwidth and data saving is off. Otherwise adaptive playback starts at the lowest available quality. The player builds a buffer before switching up and can switch down as bandwidth falls. The server can offer renditions down to 240p. If you’ve saved **Original** or a fixed resolution in your account preferences, the player uses that choice.

The player targets 30 seconds of video ahead, caps forward buffering at 60 seconds, and retains 30 seconds behind. Server status can report time spent buffering or stalled, along with queue and generation timing. See the [streaming guide](https://github.com/robinp7720/Oblecto/blob/master/docs/STREAMING.md) for encoder settings and performance measurements.
