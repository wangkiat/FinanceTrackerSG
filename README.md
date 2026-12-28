# Financial Tracker

This repository contains a local-first personal finance dashboard.

## Local finance dashboard

Install Node.js 18 or later, then run `start-finance-tracker.bat` on Windows. No npm installation is required. On first launch, the dashboard creates a blank `finance-data.json` and opens a welcome setup page. Choose a currency and number format, optionally enable the Singapore-specific CPF sections, and then manage accounts, targets, appearance, and preferences from the dashboard and its **Settings** page.

The Node.js helper serves the app and reads/writes `finance-data.json`. It listens only on this computer (`127.0.0.1`); no account, cloud sync, or third-party service is used. Do not open the HTML file directly because browsers cannot write changes back to a local file without the helper. Keep the minimized server window open while using the dashboard. Use **Export** for a separate backup and **Import** to restore one.

The selected currency and locale control number formatting throughout the dashboard. Existing data from earlier versions keeps its SGD settings when first loaded. CPF tracking is optional; when enabled, the dashboard shows account balances and illustrative BRS/FRS/ERS targets. New data starts with zero balances and a sample projection based on the published 2027 BRS and historical growth assumptions. CPF LIFE estimates are illustrative, not official forecasts or quotes.

`finance-data.json` contains personal financial information, is ignored by Git, and should not be committed. A fresh clone creates a blank file automatically. To use a different local port, set `FINANCE_PORT` before launching the batch file. `FINANCE_DATA_FILE` can point to a different JSON data file; relative paths are resolved from the repository directory.

## Dashboard themes

The finance page structure and behavior are in `finance-dashboard.html`. Shared layout, typography, and components are in `styles/base.css`; each file in `themes/` defines the color tokens for one palette. Use **Settings** to switch between Evergreen, Sunrise, Midnight, and the seasonal packs in `themes/packs/`. The selected appearance is saved in browser storage; financial data and preferences are stored in the local JSON file.

Seasonal decorations use the shared layout in `styles/seasonal-decorations.css`. To create another holiday pack, copy `themes/packs/christmas/` to a new lowercase folder, edit only `theme.json` (`id`, display `name`, and an existing `palette`), then replace the five required SVG files while keeping their filenames. A pack can optionally include a transparent animated `runner.svg` or `runner.gif` and set `decorations.runner` to show a mascot on its progress bars. Include source and license details for third-party artwork; the current runner credits and license terms are in `themes/packs/runner-credits.md`. The local server discovers valid packs automatically. Financial data stays separate from theme preferences and artwork.
