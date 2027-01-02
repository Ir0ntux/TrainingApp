# First Step Athletics

A self-hosted app for planning and logging strength, conditioning and mobility work from your phone. It runs on your own server, and your data stays there.

**Status: early.** You can write a 12-week program from your goals, fit a session to the time you have, log every set, and see how it is going.

## What works now

- Share one server with the people you live with. Each person has their own password, program, history and check-ins. Weights are shared, and each person can leave out equipment.
- Start without a setup step. Programs use the full equipment list, and anything you leave out in **My gym** is replaced with an exercise you can do. Enter your dumbbell, kettlebell and plate weights there too.
- Pick a program type: general fitness, powerlifting, golf and flexibility, or bodyweight and kettlebell. Its lifts come first.
- Set your week. Each day gets a type of workout, such as lower body, arms and shoulders, kettlebell, golf, cardio or off.
- Choose the date week 1 begins, and move it until you train in week 2. Every session shows its date, so you can look ahead to any day of the cycle.
- Rank your goals and choose a session length. The app drafts a 12-week cycle in three blocks for you to check and edit.
- Start a quick session from the top of the Today screen: choose 15, 20, 30 or 45 minutes and a type of workout. Your planned session stays where it is.
- See what each warm-up holds, such as band pull-aparts for 15 reps, chosen to suit the session and your gym.
- List your kettlebells in pounds or kilograms, and the ones you own two of.
- Keep cardio and stretching outside your sessions if you like.
- Set a weekly cardio goal of 2.5 to 6 hours. It builds up over the cycle, and walks or rides outside sessions are logged on the Today screen.
- Ball throws are left out to begin with, and become fast cable or band rotations. If you have room for them, bring them back in **My gym**. Carries and jumps can be left out too.
- Enter your lifting maxes, or a recent hard set, when you start a program. The app works out a weight for each set from them, and estimates related lifts.
- After that, each lift moves on from what you logged last time, with the reason shown.
- Short on time? Pick 20, 30 or 45 minutes, before or during a session. The main lift keeps its weight and goes last. Lifts left out return later in the week only if they fit.
- Or follow the 4-week starter block for coming back after time off.
- Work through a sheet of sets with the prescribed weight and reps beside what you actually got. Tick a set that went to plan, or type the reps.
- Change the weight on one set and the sets after it follow.
- See how long the session has run, with a rest timer between sets.
- Swap an exercise for one session or for the rest of the block.
- Keep logging when the connection drops. Entries are sent when the server is back.
- Check in with body weight, waist, toe reach, trunk turn or clubhead speed, whichever you track.
- See a summary of workouts completed against the plan, with average session time, reps, weight, percent of max and RPE, overall and for each lift.
- See charts of estimated maxes, body weight, cardio and sessions.
- Rate each session from 1 to 10 (RPE). When one lands outside the planned range, the app offers a set more or fewer for that day, and you decide.
- Review each block when it ends. The app suggests changes to the next one with its reasons, and you choose which to accept.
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

Open `http://<server address>:8080` right away and create your profile. Whoever opens the app first does this.

To add someone, go to **My gym**, then **People**. They open the app on their own phone, choose their name and set a password. Anyone on your network can see the names on the sign-in screen, and a new profile belongs to whoever sets its password first.

Do not forward this port from your router. The app is built for a home network, not the open internet.

### Use it offline and as a phone app

Browsers only let a page work offline over HTTPS. Over plain `http://` the app still logs sets, and keeps them on the phone if the connection drops, but it cannot be reopened until the server is back in reach.

One way to get HTTPS without exposing anything is [Tailscale](https://tailscale.com/docs/features/tailscale-serve). Install it on the server and your phone, then run this on the server:

```sh
sudo tailscale serve --bg 8080
```

It prints an `https://` address that only your own devices can reach. The machine name in that address appears in public certificate logs, so choose a name you don't mind being seen. Open the address on your phone and add it to your home screen.

Pick one address and stay with it. Entries waiting on the phone belong to the address they were logged at.

## How programs are written

Programs come from fixed rules, not an AI model, so the same answers always give the same program.

- **Goals** are ranked. Higher goals get first claim on the time left after the main lifts.
- **Training days** follow the calendar. Each program week runs for seven days from your start date. A missed session can be made up within its week, then it is dropped.
- **Weeks** run in blocks of four. The fourth week is lighter.
- **First weights** come from your maxes, using the planned reps plus the reps to leave in reserve. Maxes from before time off start 15% lighter.
- **Main lifts** stay for the whole cycle. Accessory exercises change between blocks.
- **Weight goes up** when every set reaches the top of the rep range at the planned effort. It drops about 7% after two sessions in a row that were harder than planned.
- **Dumbbell gaps** are respected. If the next pair is too big a jump, the app asks for more reps instead.

The rules are in `shared/generate.ts`, `shared/quick.ts`, `shared/warmup.ts`, `shared/maxes.ts`, `shared/progress.ts`, `shared/shorten.ts`, `shared/volume.ts`, `shared/review.ts` and `shared/summary.ts`.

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

When an update changes how data is stored, the database as it was is kept beside the new one, named `training.db.before-update-` and a number. Updating from a version without profiles puts everything logged so far in the first profile, with the same password.

## Forgot the password

```sh
docker compose exec app npm run reset-password -- "Name"
```

Then open the app, choose that profile and set a new one. Training data is not touched, and other people stay signed in.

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

The name and logo are in `shared/brand.ts`. `npm run icons` redraws the phone icons from it. The fonts in `web/src/fonts/` are under the SIL Open Font License.
