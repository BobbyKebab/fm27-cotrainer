# ⚽ FM27 Co-Trainer

A lightweight Windows desktop app and in-game overlay (`Alt + C`) that acts as your live AI Assistant Manager for **Football Manager 27** — connected directly to your running save via the local **MCPFM** API and powered by **Google Gemini**.

## What It Can Do
- **Built-In FM27 Mod Manager:** Drag & drop `.zip`, `.7z`, `.rar`, `.lnc`, `.fmf`, or folders to install **2D/3D Kits**, **Logos**, **Facepacks**, **Real Name Fixes (`.lnc` across all DB folders)**, **Editor Data (`.fmf`)**, and **Skins** with automatic category detection, one-click enable/disable toggles, and uninstall.
- **Built-In Setup Assistant (Auto-Detect & Installer):** Automatically detects your Football Manager 27 installation, **BepInEx 6**, and **[MCPFM](https://github.com/FootballManagerMCP/FootballManagerMCP)** — and offers guided 1-click installation inside the app if anything is missing.
- **Live FM27 Save Integration (Read-Only):** Reads your live tactics, squad, injuries, loans, registrations, finances, schedule, opposition reports, inbox, scouting shortlist, and live match stats in real time — without ever modifying your save.
- **In-Game Overlay Mode:** Toggle the window directly over Football Manager 27 at any time with a global hotkey (`Alt + C`, customizable), *Always on Top*, and adjustable opacity (set FM27 to *Borderless Windowed*).
- **Live Dashboard Sidebar:** At-a-glance cards for club status, record, transfer & wage budget, squad health/injuries, and upcoming fixtures.
- **1-Click Quick Actions:** Instant squad update, best starting XI & roles, live tactics audit, live halftime/in-match coaching, and transfer/scouting check.
- **Smart Gemini Auto-Fallback:** Works out of the box with a free Google AI Studio API key (`gemini-3.8-flash` with automatic fallback to `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite`), plus support for paid models in Settings.
- **Automatic Updates:** Checks GitHub Releases automatically on startup and lets you install new versions with one click.

## Installation
1. Go to **[Releases](https://github.com/BobbyKebab/fm27-cotrainer/releases/latest)** and download the latest Windows installer (`FM27-Co-Trainer-Setup-*.exe`).
2. Run the `.exe` installer and launch **FM27 Co-Trainer**.
3. If **BepInEx 6** or **MCPFM** is not installed yet, click the built-in **Setup Assistant** banner (`🧩`) to install them automatically.
4. Open **⚙️ Settings** in the top right and paste your free **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey) *(stored locally on your PC only)*.
5. Start **Football Manager 27**, load your save, and press **`Alt + C`** anytime in-game!
