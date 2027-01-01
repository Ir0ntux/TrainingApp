# TrainingApp

A self-hosted app for planning and logging strength, conditioning and mobility work from your phone. It runs on your own server, and your data stays there.

**Status: early.** You can follow a 4-week starter block and log every set. Writing programs from your goals, adjusting a session to the time you have, and progress charts are planned next.

## What works now

- Tick the equipment you own. Anything you don't have is replaced with an exercise you can do.
- A 4-week Return block for people coming back from time off: three lifting days and two conditioning days a week.
- Log weight, reps and reps left in reserve, with last time's numbers in view and a rest timer.
- Swap an exercise for one session or for the rest of the block.
- Keep logging when the connection drops. Entries are sent when the server is back.
- Pounds or kilograms.
- A checked backup every day, keeping the last 30.

This is a training log, not medical advice. Check with a doctor before starting if you have a health condition.

## Install

You need a Linux machine or VM with [Docker](https://docs.docker.com/engine/install/) and Git.

```sh
git clone https://github.com/Ir0ntux/TrainingApp.git
cd TrainingApp
mkdir -p backups && sudo chown 1000:1000 backups
echo "TZ=America/Chicago" > .env    # use your own time zone
docker compose up -d --build
```

Open `http://<server address>:8080` right away and set a password. Whoever opens the app first sets it.

Do not forward this port from your router. The app is built for a home network, not the open internet.

### Use it offline and as a phone app

Browsers only let a page work offline over HTTPS. Over plain `http://` the app still logs sets, and keeps them on the phone if the connection drops, but it cannot be reopened until the server is back in reach.

One way to get HTTPS without exposing anything is [Tailscale](https://tailscale.com/docs/features/tailscale-serve). Install it on the server and your phone, then run this on the server:

```sh
sudo tailscale serve --bg 8080
```

It prints an `https://` address that only your own devices can reach. The machine name in that address appears in public certificate logs, so choose a name you don't mind being seen. Open the address on your phone and add it to your home screen.

Pick one address and stay with it. Entries waiting on the phone belong to the address they were logged at.

## Backups

A backup is written to `backups/` each day. Put `BACKUP_PATH=/path/on/another/disk` in `.env` to keep them on a second disk or NAS, and make that folder writable by user 1000.

Back up now:

```sh
docker compose exec app npm run backup
```

Restore, with the app stopped:

```sh
docker compose stop app
docker compose run --rm app npm run restore -- /backups/training-2027-01-31.db
docker compose start app
```

The database you had before the restore is kept beside the restored one. A phone that holds newer entries than the backup sends them again the next time it opens the app.

## Update

```sh
git pull
docker compose up -d --build
```

## Forgot the password

```sh
docker compose exec app npm run reset-password
```

Then open the app and set a new one. Your training data is not touched.

## Develop

Needs Node 22.18 or newer. The server has no runtime dependencies.

```sh
npm install
npm start              # server on port 8080
npx vite               # web app with live reload, in a second terminal
npm test
npm run typecheck
npm run build && npm run test:e2e    # needs: npx playwright install chromium
```

| Folder | Holds |
| --- | --- |
| `shared/` | Exercise library, the program, and the rules both sides use |
| `server/` | HTTP server, SQLite database, sign-in, backups |
| `web/` | The phone app, in Preact |
