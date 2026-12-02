# Everyday Highlights

A daily agenda web app: a monthly calendar, tasks for each day (with optional time and checkboxes), 38 backgrounds plus your own photo, a letter-colour picker, and five languages (Greek, English, French, German, Spanish).

Everything is stored only in the browser of the device that uses it. Nothing is sent anywhere. It works offline and can be installed to the home screen ("Add to Home screen" in Chrome).

Keeping the data safe:
- A second copy is kept automatically on the device (IndexedDB), with one snapshot per day. If the browser storage is emptied, the app restores itself from it.
- The Backup tab sends or saves a backup file. That is the only protection if the device is reset, lost, or its Chrome data is cleared.
- Updates never touch saved data. See `CLAUDE.md` for the rules and run `node tests/run.js` before every push.

Photos: [Unsplash](https://unsplash.com/license). Fonts: Comfortaa, Manrope and Dancing Script (SIL Open Font License).
