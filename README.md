# ⚽ FM27 Co-Trainer

Eine leichtgewichtige Windows-Desktop-App & Overlay (`Alt + C`) als Live-Co-Trainer für **Football Manager 27** – direkt verbunden mit der lokalen **MCPFM**-API und **Google Gemini**.

## Features
- **Live-Verbindung zu FM27:** Liest Taktik, Kader, Verletzte, Finanzen, Spielplan, Live-Spiele, Gegnerberichte & Scouting-Daten in Echtzeit (strikt *Read-Only* – verändert nichts ohne dein Zutun).
- **Overlay-Modus über FM27:** Globaler Hotkey (`Alt + C`), *Immer im Vordergrund* und stufenlose Transparenz (FM27 auf *Rahmenloses Vollbild* stellen).
- **Gemini Auto-Fallback:** Nutzt standardmäßig kostenlose Gemini-Flash-Modelle (`gemini-3.8-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`) mit automatischem Wechsel bei Überlastung.
- **Auto-Updates via GitHub Releases:** Prüft automatisch auf neue Versionen und installiert Updates per Klick.

## Installation
1. Lade den neuesten Windows-Installer (`FM27 Co-Trainer Setup *.exe`) unter **[Releases](https://github.com/BobbyKebab/fm27-cotrainer/releases)** herunter und installiere ihn.
2. Öffne die App, klicke oben rechts auf **⚙️ Einstellungen** und trage deinen kostenlosen **Google Gemini API-Key** aus [Google AI Studio](https://aistudio.google.com/apikey) ein (wird ausschließlich lokal in `%APPDATA%\fm27-cotrainer\config.json` gespeichert).
3. Starte FM27 mit laufender MCPFM-API (`http://localhost:5120`) – fertig!

## Neue Version veröffentlichen
```powershell
.\publish-release.ps1 1.0.1
```
GitHub Actions baut den Windows-Installer anschließend vollautomatisch und veröffentlicht das neue Release.
