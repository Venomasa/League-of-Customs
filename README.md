<div align="center">

<img src="assets/app.png" alt="League of Customs logo" width="120">

# League of Customs

**A free Windows companion for League of Legends.**<br>
Player profiles and match history, an overlay, custom game teams, a champion wiki, and patch notes in one app.<br>
No ads. No paid features.

[![Release](https://img.shields.io/github/v/release/Venomasa/League-of-Customs?style=flat-square&label=release&color=c8aa6e&labelColor=0a1428)](https://github.com/Venomasa/League-of-Customs/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Venomasa/League-of-Customs/total?style=flat-square&color=0ac8b9&labelColor=0a1428)](https://github.com/Venomasa/League-of-Customs/releases)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%2F%2011-c8aa6e?style=flat-square&labelColor=0a1428)

### [Download the installer](https://github.com/Venomasa/League-of-Customs/releases/download/v0.9.5/LeagueOfCustoms-Setup-v0.9.5.exe) &nbsp;·&nbsp; [Portable ZIP](https://github.com/Venomasa/League-of-Customs/releases/download/v0.9.5/LeagueOfCustoms-v0.9.5-Portable.zip)

[Features](#features) · [Install](#install) · [Getting started](#getting-started) · [Data sources](#data-sources) · [Build from source](#build-from-source) · [Changelog](CHANGELOG.md)

<img src="docs/screenshots/profile.jpg" alt="Profile page with rank, mastery, latest games and most played champions" width="100%">

</div>

## Features

### Overlay

A small window for the lobby, champion select, and the game.

- **In game:** both teams lane by lane, with runes, ranks, recent results, win rates, and duos.
- **Champion select:** builds, matchups, your team, and the tier list. One button imports runes, spells, and items.
- **Your choice:** pick which parts to show, change the shortcuts, or turn it off in Settings.

The overlay shows only what is known before the game starts. It does not track cooldowns or enemy items, and players whose names are hidden are never identified.

<div align="center">
<img src="docs/screenshots/overlay-game.png" alt="In-game overlay with both teams, example players" width="640">
<br><br>
<img src="docs/screenshots/overlay-champion-select.png" alt="The four champion select tabs: build, matchups, team and tier list" width="100%">
<br><sub>Example players from the app's own preview.</sub>
</div>

### Profiles and match history

- **Look up any Riot ID** in 15 regions: rank, champion mastery, statistics, and past games.
- **Every match in detail:** scoreboard, a 0 to 10 score with MVP and SVP, timeline, and kill map. Save it as an image to share.
- **Your own numbers:** which champions work for you, ban ideas, your win rate with friends, and a comparison of two players.

<div align="center">
<img src="docs/screenshots/match.jpg" alt="An opened match with statistics, runes and the scoreboard" width="100%">
</div>

### Wiki, tier list, and patch notes

- **Champions, items, and runes** with abilities, recipes, skins, and the patch history of each champion and item.
- **Tier list** for every lane, next to your own results.
- **Patch notes** with a searchable archive, and **Runeterra lore** with regions, stories, and comics.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/tier-list.jpg" alt="Tier list for every lane"></td>
<td width="50%"><img src="docs/screenshots/patch-notes.jpg" alt="Patch notes with the archive of earlier patches"></td>
</tr>
</table>

### Builder

- **Put a build together** for a champion, or for any champion: items, runes, and level, with its full stats and ability damage.
- **Popular builds:** several item paths, rune pages, and boots for each lane, with their games and win rates.
- **Compare two builds** side by side, save the ones you like, and import them to League.

<div align="center">
<img src="docs/screenshots/builder.jpg" alt="The Builder comparing two builds" width="100%">
</div>

### Custom games

- **Make teams** for 5v5, 1v1, or ARAM from your lobby, the chat, or a list of names.
- **Assign lanes** and balance the teams by visible rank, then copy the result for Discord.
- **Solo challenge:** roll a random champion, role, runes, items, and spells, and send them to your League client.

<div align="center">
<img src="docs/screenshots/teams.jpg" alt="Randomized blue and red teams with lanes" width="100%">
</div>

## Install

| Version | Download |
|---|---|
| **Installer** (recommended) | [LeagueOfCustoms-Setup-v0.9.5.exe](https://github.com/Venomasa/League-of-Customs/releases/download/v0.9.5/LeagueOfCustoms-Setup-v0.9.5.exe) |
| **Portable** | [LeagueOfCustoms-v0.9.5-Portable.zip](https://github.com/Venomasa/League-of-Customs/releases/download/v0.9.5/LeagueOfCustoms-v0.9.5-Portable.zip), extract it anywhere and run `LeagueOfCustoms.exe` |

You need Windows 10 or 11 with the [WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/), which is usually already installed.

> [!NOTE]
> The app is not code-signed yet, so Windows SmartScreen may show a warning. Choose **More info**, then **Run anyway**.

The app checks for new versions by itself.

## Getting started

1. Open the app and the League client. Your profile loads by itself.
2. Join a lobby or start a game. The overlay appears with the players.
3. In champion select, press **Import** on the overlay to set up runes, spells, and items. Builds you saved in the Builder are there too, next to the ones from OP.GG.
4. For a custom game, open **Randomizer**, press **Read from LoL Client**, then **Randomize Teams**.

| Shortcut | Action |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> | Hide or show the overlay |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>X</kbd> | Move the overlay |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd> | Open the overlay's next tab |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> | Switch between the small and the large overlay |

All of them can be changed in Settings. The app can also wait next to the clock, open by itself with the League client, and start with Windows.

## Data sources

| Source | Used for |
|---|---|
| Riot Games API | Profiles, ranks, mastery, and match history |
| League client on your PC | Lobby, your own games, and importing builds |
| [OP.GG](https://www.op.gg) | Builds, matchups, and the tier list. Also profiles when Riot does not answer |
| Riot Data Dragon and [CommunityDragon](https://communitydragon.org) | Champions, items, and runes of the current patch, and the Builder's numbers |
| [League of Legends Wiki](https://wiki.leagueoflegends.com) (CC BY-SA) | Ability numbers |
| [Leaguepedia](https://lol.fandom.com) (CC BY-SA 3.0) | Professional games |

## Build from source

<details>
<summary><b>Build, test, and release</b></summary>

<br>

The app compiles with the .NET compiler that comes with Windows (`csc.exe`). No IDE is needed.

1. Edit the files in `src/`: the interface is in `src/js` and `src/css`, the Windows part in `src/LeagueOfCustoms.cs` and `src/Host`.
2. Run `build_exe.bat` to get `LeagueOfCustoms.exe`.
3. Run the tests with `node tests/run.js` (Node.js, no dependencies).

`python build_installer.py` makes the installer and the portable ZIP. They are signed when a code-signing certificate is set up, see `sign_tool.py` (`LOC_SIGN_PFX`, `LOC_SIGN_PASSWORD`).

</details>

<details>
<summary><b>Riot API proxy (Cloudflare Worker)</b></summary>

<br>

See `cloudflare-worker/wrangler.toml`. Set the `RIOT_API_KEY` and `INSTALL_TOKEN_SECRET` secrets, then run `npx wrangler deploy`.

Each app install registers once and gets its own token, which is rate-limited separately and can be blocked with `REVOKED_INSTALLS`. Once old app versions are gone, set `LEGACY_TOKEN_DISABLED = "1"` to stop accepting the old shared token.

</details>

## Help and contact

- **Found a bug?** [Open an issue](https://github.com/Venomasa/League-of-Customs/issues) and attach `app.log`. To find it, open **Settings**, then **Cache**, and press **Open folder** next to **Log files**.
- **Creator:** [Venomasa](https://github.com/Venomasa) · [Website](https://venomasa.github.io/apps/league-of-customs/) · Discord `venomasa` · LoL `ضياء العوضي#typat`

## Legal

League of Customs isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
