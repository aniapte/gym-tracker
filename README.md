# Gym Tracker

A small phone-first web app for logging gym sets: exercise, weight (kg), reps, date.
Vanilla HTML, CSS and JS. No build step, no server, no account.

## How it works

- **Log tab:** pick an exercise (recent ones are one tap), check the weight, tap a rep button. One tap logs a set.
  The weight is pre-filled from your last set. An Undo button shows for a few seconds after each set.
- **History tab:** days newest first with the day of the week. Tap a set to edit or delete it.
- **Exercises tab:** add, rename, remove. Each exercise has an optional info link.
  The default link is a search on exrx.net; change it in Data, Settings.
- **Data tab:** backup, import, CSV export, settings.
- **Theme:** light by default. The button at the top right switches to dark and remembers the choice.

## Where the data lives

In the browser on the phone (`localStorage`, one JSON blob). It never leaves the phone unless you share it.
Clearing site data in Chrome erases it, so use **Data, Share file** now and then
(it offers WhatsApp and other apps). The shared file is named like `gym-tracker-2026-12-24.json.txt`:
Android Chrome refuses to share `.json` files, but the content is the same JSON. If sharing fails
anyway, the app downloads a real `.json` file and shows a debug report.
The banner at the top nags after 7 days without a backup.

To view the data on a laptop: open the same page there, then **Data, Import file** and pick the shared file.
Import merges. Sets already present are skipped, nothing is deleted.

## Backup file format

```json
{
  "app": "gym-tracker", "v": 1, "exportedAt": "2026-12-24T09:00:00.000Z",
  "settings": { "step": 2, "reps": [5, 8, 10, 12], "link": "https://...{name}" },
  "exercises": [ { "id": "k3j2", "name": "Bench press", "url": "", "archived": false, "created": 1766000000000 } ],
  "sets": [ { "id": "k3j9a", "ex": "k3j2", "d": "2026-12-24", "t": 1766000000000, "w": 60, "r": 8, "n": "" } ]
}
```

`d` is the local date, `w` is kg, `ex` points at an exercise id. This is enough for trend charts later.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Host on GitHub Pages

Push to a public repo, then Settings, Pages, Deploy from branch `main`, folder `/ (root)`.
Open the page in Chrome on the phone, then menu, **Add to Home screen** (or Install app).
The Data tab footer shows `build abc123`, the first 6 characters of the commit GitHub built
(`version.js` is filled in by Jekyll). Compare it with `git log` to see if the phone has the latest.
After a push, allow 1 to 2 minutes for the build; a reload then picks up the change.
Paths are relative, so it works under `/<repo-name>/`.
