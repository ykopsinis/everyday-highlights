# Everyday Highlights — rules for changing this app

People rely on this app every day, and their tasks live only in their device's browser storage. **An update must never lose, rename or reinterpret saved data.**

## Data rules (never break)

- **Never change the address.** The data belongs to the origin `ykopsinis.github.io` and the path `/everyday-highlights/`. Do not rename the repo or account, add a custom domain, or move hosts: the app would open empty.
- **Never rename or delete the `eh_` localStorage keys** (`eh_days`, `eh_settings`, `eh_photo`, `eh_version`, `eh_lastBackup`, `eh_remindedOn`, `eh_rescue_*`, `eh_premigrate_*`). Add new keys instead.
- **Never call `localStorage.clear()`**, and never clear or delete the IndexedDB database `everyday-highlights-safe` (the device copy). Other sites on `ykopsinis.github.io` share this storage.
- **Changing a stored format:** raise `DATA_VERSION` and add a step to `MIGRATIONS` in `index.html`. The old values are copied to `eh_premigrate_v<n>_*` automatically before migrating.
- **Keep old backups readable.** `cleanDays` / `cleanSettings` / `cleanPhoto` and the backup reader must accept every earlier format (fixtures in `tests/fixtures/`). When the format changes, add a new fixture; never edit or delete the old ones.
- **Newer data wins.** If `eh_version` in storage is higher than `DATA_VERSION`, the code must not write (an old window left open after an update). Never write a lower version over a higher one.
- **Days are saved one at a time** (`persistDay` re-reads storage and changes only that day). Keep it that way, so two open windows can't erase each other.

## Before every push

```bash
node tests/run.js
```

All checks must pass. They cover upgrading from the first live version's data, recovery after storage is emptied, two open windows, corrupt values, restoring old backup files, the main screens and offline start. If you add a feature that stores something, add a check for it.

When the page or its files change, bump `CACHE` in `sw.js` (e.g. `eh-v3` → `eh-v4`) so installed apps pick up the new files. Keep `tests/` out of the service worker's precache list.
- The OpenRouter key lives only in `eh_aiKey` on the device. Never put a key in the repository, and never add it to `backupFile()` or `snapshot()` (a test checks both).
