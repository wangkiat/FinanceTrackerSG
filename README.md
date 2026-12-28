# Financial Tracker

This repository contains a local-first personal finance dashboard.

## Example dashboard

The screenshots below use fictional names and financial values.

**Portfolio overview**

![Example portfolio overview and allocation](docs/screenshots/overview.png)

**Optional CPF goals**

![Example CPF goals and illustrative CPF LIFE estimates](docs/screenshots/cpf-goals.png)

**Financial targets**

![Example target board and progress](docs/screenshots/targets.png)

## Install on Windows

Download `FinanceTrackerSG-Setup.exe` from the [latest release](https://github.com/wangkiat/FinanceTrackerSG/releases/latest) and run it. The repository and release are currently private, so you need access to download them. The installer includes Node.js and creates a desktop shortcut; there is no need to install Node.js or Git. Open the shortcut and complete the welcome setup.

To update, download and run the newer installer. There is no automatic update feature.

The installed app stores financial data in `%LOCALAPPDATA%\FinanceTrackerSG\finance-data.json`, separate from the program files. Updating or uninstalling the app does not intentionally delete this data. Back it up with **Export**, especially before uninstalling. To transfer data from an existing checkout, export it there and select **Import a backup** on the welcome screen or **Import** in the dashboard. Closing the browser does not stop the local server; it stops when you sign out or restart Windows. The installer stops its server before an update or uninstall.

The installer is not code-signed, so Windows may display a security warning. Only run an installer obtained from a source you trust.

### Build the installer

On 64-bit Windows, install Inno Setup 6 and the .NET Framework 4 C# compiler, then run `powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1`. The build creates the native launcher and icon, downloads the official Node.js Windows runtime, and checks its SHA-256 checksum. The output is `dist\FinanceTrackerSG-Setup.exe`; personal finance data is not included.

## Run from a checkout

Install Node.js 18 or later, then run `start-finance-tracker.bat` on Windows. No npm installation is required. On first launch, the dashboard creates a blank `finance-data.json` and opens a welcome setup page. Choose a currency and number format, optionally enable the Singapore-specific CPF sections, and then manage accounts, targets, appearance, and preferences from the dashboard and its **Settings** page.

The Node.js helper serves the app and reads/writes `finance-data.json`. It listens only on this computer (`127.0.0.1`); no account, cloud sync, or third-party service is used. Do not open the HTML file directly because browsers cannot write changes back to a local file without the helper. Keep the minimized server window open while using the dashboard. Use **Export** for a separate backup and **Import** to restore one.

The selected currency and locale control number formatting throughout the dashboard. Existing data from earlier versions keeps its SGD settings when first loaded. CPF tracking is optional; enter your birth year during welcome setup or later in **Settings** to see a retirement-sum illustration for the year you turn 55 when CPF is enabled. Your birth year is optional, saved in the local data file, and included in exports. Projections use the published 2027 BRS and historical growth assumptions; earlier benchmarks are not calculated, but users can enter a goal manually. CPF LIFE estimates allow a payout start age from 65 to 70; deferral illustrates the maximum 7% increase per year, and actual increases may be lower. These are illustrative estimates, not official forecasts or quotes.

The CPF retirement goal slider covers amounts from zero to the projected ERS at age 55, including amounts below BRS. Select the BRS, FRS, or ERS markers to jump to a benchmark. It stores the goal as a percentage of the projected BRS in 0.1% increments, so the amount changes if the projection changes. Select the displayed goal to enter an exact non-negative amount instead; this manual amount remains fixed until changed, and moving the slider returns to a projected goal. CPF LIFE eligibility depends on actual retirement savings and individual circumstances. Older backups retain their selected BRS, FRS, or ERS goal when imported.

Edit an illustrative CPF LIFE payout and press Enter or leave the field to save (use the starting monthly amount for Escalating). The dashboard estimates the corresponding age-55 goal and other plan payouts using the same fixed growth, payout-rate and deferral assumptions; it rounds the goal to cents. It assumes no additional deposits or withdrawals between age 55 and payout start. These are not CPF Board quotes.

`finance-data.json` contains personal financial information, is ignored by Git, and should not be committed. A fresh clone creates a blank file automatically. To use a different local port, set `FINANCE_PORT` before launching the batch file. `FINANCE_DATA_FILE` can point to a different JSON data file; relative paths are resolved from the repository directory.

## Dashboard themes

The finance page structure and behavior are in `finance-dashboard.html`. Shared layout, typography, and components are in `styles/base.css`; each file in `themes/` defines the color tokens for one palette. Use **Settings** to switch between Evergreen, Sunrise, Midnight, and the seasonal packs in `themes/packs/`. The selected appearance is saved in browser storage; financial data and preferences are stored in the local JSON file.

Seasonal decorations use the shared layout in `styles/seasonal-decorations.css`. To create another holiday pack, copy `themes/packs/christmas/` to a new lowercase folder, edit only `theme.json` (`id`, display `name`, and an existing `palette`), then replace the five required SVG files while keeping their filenames. A pack can optionally include a transparent animated `runner.svg` or `runner.gif` and set `decorations.runner` to show a mascot on its progress bars. Include source and license details for third-party artwork; the current runner credits and license terms are in `themes/packs/runner-credits.md`. The local server discovers valid packs automatically. Financial data stays separate from theme preferences and artwork.
