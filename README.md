# Everyday Highlights

A daily agenda web app: a monthly calendar, tasks for each day (with optional time and checkboxes), 38 backgrounds plus your own photo, a letter-colour picker, and five languages (Greek, English, French, German, Spanish).

Everything is stored only in the browser of the device that uses it. The only thing ever sent out is what is said to the optional AI microphone (see below). It works offline and can be installed to the home screen ("Add to Home screen" in Chrome).

Keeping the data safe:
- A second copy is kept automatically on the device (IndexedDB), with one snapshot per day. If the browser storage is emptied, the app restores itself from it.
- The Backup tab sends or saves a backup file. That is the only protection if the device is reset, lost, or its Chrome data is cleared.
- Updates never touch saved data. See `CLAUDE.md` for the rules and run `node tests/run.js` before every push.

Photos: [Unsplash](https://unsplash.com/license). Fonts: Comfortaa, Manrope and Dancing Script (SIL Open Font License).

## AI microphone

The microphone next to the title lets her say a task ("on 2 January I have a party at 2") and adds it to the right day after she confirms it.

- Speech becomes text with the browser's own speech recognition. The text is then sent to [OpenRouter](https://openrouter.ai), which asks an AI model for the date, time and title.
- A parent creates an OpenRouter key (ideally with a low credit limit) and pastes it into the app on the device. The key is stored only in that browser (`eh_aiKey`). It is never in this repository, never in backup files and never in the automatic device copies. Manage or delete it in the Backup tab.
- The model is picked from a list in the same place: tested Anthropic, Google and OpenAI models (★ = recommended) plus the current OpenRouter list for those three, each with the rough cost of one use. "Other" accepts any full OpenRouter model name; unknown names are refused. The default is `anthropic/claude-opus-5.5`.
