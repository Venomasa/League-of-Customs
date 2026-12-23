<div align="center">

  <img src="assets/app.png" alt="League of Customs Logo" width="130" />

  # LEAGUE OF CUSTOMS
  ### Authentic League of Legends Hextech Companion & Team Randomizer

  [![Version](https://img.shields.io/badge/version-v0.8.9-c8aa6e.svg?style=for-the-badge&labelColor=010a13)](https://github.com/Venomasa/League-of-Customs)
  [![Platform](https://img.shields.io/badge/platform-Windows-005a82.svg?style=for-the-badge&labelColor=010a13)](https://github.com/Venomasa/League-of-Customs)
  [![Framework](https://img.shields.io/badge/.NET-4.0+-785a28.svg?style=for-the-badge&labelColor=010a13)](https://github.com/Venomasa/League-of-Customs)
  [![UI](https://img.shields.io/badge/Engine-WebView2-0a323c.svg?style=for-the-badge&labelColor=010a13)](https://github.com/Venomasa/League-of-Customs)

  <p align="center">
    <b>A lightweight, standalone desktop companion crafted specifically for League of Legends custom games, patch notes, and solo challenges.</b>
  </p>

</div>

---

## Download & Installation

You can get **League of Customs** in two ways:

### Option A: Windows Installer (Recommended)
Automatically sets up desktop and Start menu shortcuts and registers in Windows Add/Remove Programs:
- **[Download LeagueOfCustoms-Setup-v0.8.9.exe](https://github.com/Venomasa/League-of-Customs/releases/download/v0.8.9/LeagueOfCustoms-Setup-v0.8.9.exe)**

### Option B: Portable ZIP (No Installation Required)
Extract anywhere and run directly from the folder:
- **[Download LeagueOfCustoms-v0.8.9-Portable.zip](https://github.com/Venomasa/League-of-Customs/releases/download/v0.8.9/LeagueOfCustoms-v0.8.9-Portable.zip)**

> All releases and version changelogs are available on the **[GitHub Releases Page](https://github.com/Venomasa/League-of-Customs/releases)**.

---

## Major Features

- **Official League Patch Notes Hub**: Dedicated home page displaying the latest live League of Legends patch notes with official banner art, section quick-jump TOC, and searchable archive history of previous patches.
- **Runs in the background**: Waits next to the clock, opens by itself with the League client, and can start with Windows.
- **Hextech Wiki (Champions, Items & Runes Armory)**: Comprehensive encyclopedic database with instant search, rich filtering, and offline caching:
  - **Champions Archive**: Full 173+ champion roster with official LoL role & lane icon badges, alphabetical sorting (A-Z and Z-A), lore biographies, regional faction cover artwork with centered Runeterra crest watermarks, tactical rating meters with official radar icons, base attributes, interactive abilities kit (Passive + Q, W, E, R with official League stat icons for Ability Haste, Mana Cost, and Range), and an interactive skin gallery with dedicated carousel navigation arrows.
  - **Tier list**: The best champions of every lane from OP.GG (ranked, Emerald and above), updated by itself with every patch, next to your own results.
  - **Items Armory**: Live official League game patch display (`PATCH 26.18`), searchable item database with tier/stat filters (AD, AP, Armor, MR, Haste, Vamp), gold cost breakdowns with individual combine cost in parentheses `[Total (Combine)]` matching the official League Wiki, formatted passive/active tooltips, and interactive recipe trees (builds from / builds into).
  - **Runes Reforged**: Streamlined tree explorer across all 5 paths (Precision, Domination, Sorcery, Resolve, Inspiration) with keystones, minor runes, and official stat shards.
- **Hextech Lightbox & Artwork Downloader**: Fullscreen high-resolution image viewer for champion skins and patch notes art. Features previous/next navigation arrows and keyboard controls (`ArrowLeft` / `ArrowRight`), a right-click context menu (**"Download Full Image"** and **"Copy Image Link"**), and a dedicated top-right **DOWNLOAD** button, saving high-resolution splash art directly to your Windows `Downloads` folder.
- **Solo Challenge & Auto-Updating Build Randomizer**: Generates complete role, champion, full rune setup (modern Season 2026 runes with automatic Live Sync on every new game patch), items (starter, boots, 5 legendaries), and summoner spells powered by an intelligent Anti-Repeat engine.
- **Direct Client Injector (LCU)**: One-click injection of runes, items, and spells directly into your active League client, with automatic page activation, active champion hover, and smart slot replacement.
- **Build import**: Runes, summoner spells and items from OP.GG with the Import button on the overlay or in Current Lobby, or by itself when you lock in (Settings). The app keeps one rune page and changes it for every champion.
- **Your numbers**: Champions that work for you and ones that cost games next to the tier list, ban ideas, win rate with friends, comparing two players side by side, a kill map of each game, and replays through the League client.
- **Professional games**: The latest games of a champion in the top leagues with runes, spells and items, from [Leaguepedia](https://lol.fandom.com) (CC BY-SA 3.0).
- **Custom Match & Lobby Randomizer**: Automatically imports custom lobbies via LCU or chat logs, balances teams (5v5, 1v1, ARAM), assigns lane-specific roles, and manages spectator benches.
- **Summoner Profile & Match History**: Ultra-fast lookup for any Riot ID across 11 regions to inspect ranked tiers, a Top 3 Champion Mastery podium with official client crests, and detailed 10-player match scoreboards.
- **Resilient Live Sync & Silent Background Auto-Updater**: Synchronizes live League patches, champions, items, and runes on startup with automatic offline caching and network timeout recovery, ensuring smooth and instant transitions to the application even on slow or unstable internet connections.
- **One-Click Discord Export**: Copy generated teams or solo challenges pre-formatted with clean Discord markdown for instant sharing.

---

## How to Use

1. **Launch** `LeagueOfCustoms.exe` (or use the desktop shortcut).
2. **Patch Notes Hub**: Browse the latest official balance changes or search past patch notes right from the landing page.
3. **Hextech Wiki**: Switch to the **Wiki** tab to explore all champions, abilities, item recipe trees, and rune paths with zero ads and instant offline caching.
4. **Custom Matches**: Click **"Read from LoL Client"** while in a custom lobby (or paste chat), pick your mode, and click **"Randomize Teams"**.
5. **Solo Challenge**: Switch to the **Solo** tab, click **"ROLL ALL"** (or reroll individual parts), and click **"INJECT TO CLIENT"** to load the setup directly into League.
6. **Profile Lookup**: Enter any summoner's `Name#Tag` to view rank tiers, masteries, and recent match scoreboards.

> **System Requirements**: Windows 10 or Windows 11 with the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (preinstalled on Windows 10/11).

---

## Building from Source

Compile in seconds using Windows' built-in .NET compiler (`csc.exe`) without any external IDE:

1. Modify files in `src/` (frontend in `src/js` and `src/css`; native host in `src/LeagueOfCustoms.cs` and `src/Host/*.cs`).
2. Run `build_exe.bat`.
3. The executable `LeagueOfCustoms.exe` will be built immediately.

Run the tests (Node.js, no dependencies) with `node tests/run.js`. GitHub Actions runs them and compiles the app on every push.

**Release builds** (`python build_installer.py`) are signed when a code-signing certificate is set up, which stops the Windows SmartScreen warning. See `sign_tool.py` (`LOC_SIGN_PFX`, `LOC_SIGN_PASSWORD`). Without a certificate the build is unsigned.

**Logs:** the app writes `%LOCALAPPDATA%\LeagueOfCustoms\logs\app.log` (Settings → Cache → **LOGS** opens the folder). Attach it to bug reports.

**Riot API proxy (Cloudflare Worker):** see `cloudflare-worker/wrangler.toml`. Set the `RIOT_API_KEY` and `INSTALL_TOKEN_SECRET` secrets, then run `npx wrangler deploy`. Each app install registers once and gets its own token, which is rate-limited separately and can be blocked with `REVOKED_INSTALLS`. Once old app versions are gone, set `LEGACY_TOKEN_DISABLED = "1"` to stop accepting the old shared token.

---

## Creator & Community

- **Creator**: **Venomasa** ([@Venomasa](https://github.com/Venomasa))
- **Discord**: `venomasa`
- **Website**: [venomasa.github.io](https://venomasa.github.io/)
- **LoL ID**: `ضياء العوضي#typat`

---

## Legal Disclaimer

*League of Customs isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.*
