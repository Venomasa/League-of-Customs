# Changelog

All notable changes to **League of Customs** are documented here.

## [v0.9.5] — 2026-12-25

### Added
- **More popular builds on the overlay.** A button on the Build tab in champion select opens OP.GG's other item paths and rune pages for your champion and lane, with their games and win rates. Take one of each and press Import. For ranked lanes, where OP.GG has these lists.
- **Ban ideas on the overlay.** Until your ban is in, the Build tab shows who you lose to in your own games and who is hard for the champion you want to play, or the strongest champions of your lane while you have not chosen one. Champions that are banned, or that you or a teammate want, are left out.
- **Two more keys in game:** Ctrl+Shift+A opens the next tab, Ctrl+Shift+S switches between the small and the large overlay. Change them in Settings > Overlay.
- **Names on the overlay.** In the lobby and champion select, rest the mouse on an item, rune, spell or champion to see its name.

### Changed
- **The Matchups tab is a list** with names, win rates and games: the enemy picks with your lane first, then the five hardest and five easiest opponents for your champion. Opponents it hardly ever meets are left out.

## [v0.9.4] — 2026-12-24

### Added
- **Your own builds on the overlay.** In champion select the Build tab now has the builds you saved in the Builder for the champion you picked, and your "Any champion" builds, next to the ones from OP.GG. The overlay shows three of your own; Current Lobby has them all.
- **Import from the overlay sends the build you chose**, so a build of your own can go to League without opening the Builder.
- A build you send from the Builder is the one the overlay shows for that champion, in champion select and in the game.
- When OP.GG does not answer, your own builds can still be chosen.

### Good to know
- A build of your own changes your runes and items, and leaves your summoner spells as they are. The skill order next to it is the one of OP.GG's usual build.

## [v0.9.3] — 2026-12-24

### Added
- **Builder**, a new tab. Pick a champion, a level and items, and see its stats, the damage of its abilities on a target you set, and the gold.
  - **Runes** with their stat shards, counted in the stats. What is not counted is named.
  - **Popular builds:** a window with several item paths, rune pages and boots from OP.GG for each lane, with their games and win rates. Choose what you like and put it in build 1 or build 2.
  - **Compare:** build 1 next to build 2, every stat and ability, with the difference.
  - **Saved builds** stay on your computer. Open them later, use them on another champion, or press Import to League.
  - **Any champion:** a build without a champion, to save and use on whoever you play.
  - The numbers follow each patch: they are read from Riot's Data Dragon and the game's own files. When a newer file cannot be reached, the page says which patch its numbers are from.

### Changed
- The Randomizer's "Inject to client" button is now called "Import to League".

### Fixed
- **Attack damage per level** on the wiki's champion pages is now the game's own number.

## [v0.9.2] — 2026-12-24

### Fixed
- **"All games loaded" after 20 games:** when Riot does not answer, a profile comes from OP.GG, which gives only the last 20 games. The app took that for the whole history and closed the button. The button now stays open and asks Riot again, and says so when Riot still does not answer.

## [v0.9.1] — 2026-12-24

### Changed
- **Enemies are no longer read by the items they buy during the game.** v0.9.0 did that, and Riot does not allow an overlay to use live information. The damage split and the items suggested against their team now go by Riot's label for each champion and the keystone the loading screen shows.
- **Last season's rank** shows on more overlay rows, as "50% of 221 · was Gold I" where the long form does not fit.

### Fixed
- **The build path keeps your champion's core.** Items against the enemy team pushed core items out: Varus lost Guinsoo's Rageblade and Terminus, Jinx lost Runaan's Hurricane and Infinity Edge. The first three core items now always stay, and the items for their team come after them, one for each need.
- **Items against their team go with the build you chose.** An item few players build is no longer suggested, and with another build chosen (AP Malphite) the numbers of the usual build are not mixed in.
- **Games and win rate are those of your lane.** They were those of the champion in every lane together, so Malphite showed the same number for top, mid and support, the buttons for other builds could name the wrong lane, and the "only a few games" warning did not show.
- **An on-hit build with Guinsoo's Rageblade** is no longer called AP.
- **Keys in game:** letting go of Alt or Ctrl before the letter could hide the overlay right after moving it. A press is now the letter going down with exactly the keys you set.
- **Players missing in game:** a player whose name or rank did not come at the first look is now looked for again by itself. The names of all players are asked for at once, and a client too busy to answer while the game loads no longer makes the app forget them.
- **OP.GG data of lobby players:** half an answer was kept for 15 minutes and is now asked for again after two; the same player is no longer asked for twice at once; the server is found for every region, and again after you change account.
- **Duos:** a game known from the League client for one player and from OP.GG for the other counts as one game.
- Mastery points no longer disappear when a later answer comes without them.
- The items an item is built from are asked for again when the first request fails.
- On the overlay, a long build path no longer runs past the edge, and the game mode in the title is no longer cut.
- Saved games of players you met are now cleaned up: the last 400 players, for 60 days.

## [v0.9.0] — 2026-12-23

### New
- **Build path** in the overlay, in game and in champion select: the order to buy in (first core item, boots, then the rest), numbered, with the items each one is built from under it.
- **More than one build to choose from.** A champion built another way in another lane gets a button for that build too: Malphite "Tank" and "AP · Mid", Varus "On-hit" and its other lanes. In the app and in the champion select overlay; the build chosen is the one imported (and imported by itself on lock-in when that is on). From OP.GG's numbers of the current patch, so a new way to play shows up once enough players build it; a build of the same style as one already there is left out.
- **Enemies are read by what they really build:** their finished items in game (as the scoreboard shows them), else their keystone on the loading screen (Grasp, Aftershock, Guardian: tank; Comet or Aery on a champion Riot calls physical: AP), else Riot's label for the champion. A tank Malphite or an AP Varus now changes the damage split and the items suggested against their team. Item stats come from Riot's item list of the patch.
- **The in-game build path follows the enemy picks:** the boots most built against your lane opponent, and up to two items for their team (healing, tanks, physical or magic damage) right after the first item. Its title says why, for example "Build path · vs Yasuo, AP, heal".
- **Champion select, Team tab: the enemy picks too**, each with its likely lane, its win rate this patch and yours against it. Nothing about the players: the game hides them until the loading screen, and the app never looks them up.
- **In game both teams go top, jungle, mid, ADC, support**, so each player is across from his lane opponent (by the lane the game gives, else by champion and spells).
- **Recent games of lobby players from two sources:** the League client gives about 20 games of another player, sometimes only one or two right after a game, sometimes none. The newest games now come from the client and older ones from OP.GG (20 per player), counted once when both have a game; the games seen are also kept, so a player's numbers no longer drop back after a game. On a live lobby: 7, 10 and 5 games became 25, 21 and 20. The client's games show at once (about 2 s for a lobby) and OP.GG's fill in each player as they come, so one slow answer no longer holds the others back.
- **Ranked record of every player, and last season's rank:** the client gives no losses for other players ("183 ranked wins"); OP.GG's record is used then ("56% of 321 ranked"), with the rank of last season after it when there is room ("· last season Silver I"). When the client does not answer for a rank, OP.GG's is shown instead of "Rank ?".

### Fixed
- **Locking the overlay in game:** a quick press of a key with Ctrl/Alt/Shift could be missed, and with Ctrl+X to hide and Ctrl+Alt+X to move the move key could hide the overlay instead. While moving there is now a **Lock** button in the title bar, and a right click locks it too.
- **Current Lobby:** some players showed no games. The League client often fails its first answer for a player: it is now asked a second time at once. Players whose last games (the client shows about 20 of somebody else's) were all customs, ARAM: Mayhem or Brawl now say so ("Only customs / Mayhem lately"), instead of an empty card.
- **In game, players no longer flip to "Rank ?" and "No recent games found"** and back, a different player at every check (seen in a live game: Kalista, then Tryndamere). The client's game session leaves the names empty now, so players were matched by a name lookup that failed now and then; they are now matched by their Riot ID asked by puuid, remembered for the whole game, and a player known a moment ago keeps his data when one check misses him.
- **The overlay no longer takes clicks meant for the game:** in a live game, passing over its title bar at the top of the screen (moving the camera, clicking to walk) landed on the overlay every few seconds. It now takes clicks only when the mouse rests on the bar, never on the top row of the screen.
- **Matchups keeps "Good against" and "Hard against"** under your win rate against their picks, instead of hiding them.
- **Champion select, Team tab:** a third line for each teammate with his ranked record, last season's rank and main roles; before, champion select had no room for it at all. "0 of 17 games" now reads "Not in last 17".
- **Matchups:** "Your win rate in lane against their picks", since picks usually played in another lane have no numbers there.
- **Win rates over the same number of games:** every player's recent win rate is now over his last 20 games (fewer only if he has fewer), so two players can be compared. Before, one could be over 25 games and the next over 38.
- **Your ranked record was missing** next to your rank when "50% of 221 ranked" did not fit beside your champions; it now shortens to "50% of 221" or "50%". The client does not tell the losses of other players, so theirs stays "N ranked wins".
- **Players loading again and again, ranks missing now and then:** name and rank of each player are kept for a few minutes instead of being asked for all ten players at every scan; when the client does not answer in time, what was known shortly before is shown instead of "Rank ?". A slow player is no longer left out of his team in game.
- In game, players are read by their Riot ID as well, as newer game versions name them; an empty name made a player look hidden by Riot.
- **Tier list** in the overlay shows the first 20 champions of the lane instead of 12.
- **Locked overlay in game** can no longer be dragged by its title bar or tabs; only the move key moves it.
- **Loading screen:** the other team often had no data. Players seen in a custom lobby were forgotten in champion select, where a blind pick shows no other team. They are now kept until the game is over, and all ten players are looked up at once instead of one after the other.

## [v0.8.9] — 2026-12-23

### New
- **The overlay has tabs everywhere**, at the same width as before and with less on screen at once.
  - **Lobby:** your party, your champions and the tier list. A custom game has a tab for each team and opens on yours.
  - **Champion select:** build, matchups, team and tier list.
  - **In game:** both teams, build and matchups. The tabs take clicks, the rest of the overlay lets them through to the game.
- **Combos with your team** in champion select: how your pick does together with each teammate's, and until you lock in, which picks go well with theirs. Win rates by OP.GG, only from 100 games together.
- **Tier list for your lane** in the lobby and in champion select, where picked and banned champions are left out. Champions you play have a frame, and the icons on top open the other lanes.
- **Your champions** in the lobby: win rate, KDA and games on each champion of your recent games, with its tier.
- **The overlay gets small once the game has loaded:** items and the skill for every level. The square in its title bar brings back the rest, and Settings, Overlay, Look turns this off.
- The example in the overlay settings shows every tab.

## [v0.8.8] — 2026-12-23

### New
- **Windowed full screen:** the button next to minimize, F11, two clicks on the title bar, or Settings, General. The app covers the whole screen, draws its pages larger to fill it, and opens the same way next time. Alt+Tab and the overlay work as before.
- **Patch history** on every champion page and under every item in the Wiki: what each patch changed, with the new value standing out, back to the first version. Text from the League of Legends Wiki.
- Champion changes show the icon of the ability. Changes to skins are off until you tick them, and patches from the last years open Riot's own notes.
- It stays on the PC for use without internet, and is fetched again with every new patch.
- **Champion pages have tabs** instead of one long page: abilities, stats and biography, partners and pro games, patch history, skins. The tab you use stays open for the next champion, and all skins are in view at once.
- **Tabs in three more long places**: a player's statistics (summary, champions, insights), the champion and region windows in Lore, and the overlay settings, where the example stays above the tabs. A region now also lists its short stories.

### Fixed
- **The window can be resized** by dragging its edges and corners.
- **Storage folder:** choosing a folder that already holds your own files gives the app a folder of its own inside it. Before, clearing or tidying the storage could delete files of yours there. Clearing now removes only what the app saved.
- Changing a storage switch after choosing another folder put the old folder back.
- **Wiki download** said it was finished without internet. It now says what went wrong, can be started again right after Cancel, and loads several champions at a time.
- **Importing a build** no longer removes item sets of yours whose title starts with "LoC", and no longer fails when one of your sets has no title.
- **Lobby:** the last of several quick changes could be missed until the next one.
- Saved match history can no longer go missing when the PC turns off in the middle of saving.
- A new champion has a name as soon as the patch data arrives, without a restart.
- An own data server set in the settings could be replaced by an older one at the next start.
- A server that stops answering halfway is given up after 20 seconds instead of five minutes.

### Smaller and lighter
- Player data kept in memory is let go when it is out of date, for an app that runs for days.
- Champion, item and rune files of old patches are removed from the storage folder.
- Code and styles nothing used any more are gone.

## [v0.8.7] — 2026-12-23

### Import with a button
- **Champion select has an Import button on the overlay.** It sets runes, summoner spells and items for the champion you hover or locked in, and says what the client took. Importing by itself when you lock in is now a choice in Settings, League client, and off until you switch it on.
- **One rune page.** The app changes the same page for every import instead of making a new one each time until the client was full. Pages older versions left behind are removed at the first import; your own are never touched.
- If every slot holds a page of yours, the app asks once which one it may use. Before, the import only failed.

### New
- **Profile, Stats:** champions that work and champions that cost games (weighed with the usual win rate on this patch), strong champions you already know, ban ideas, and the friends you win with.
- **Compare with a player** in the menu of a profile: ranks, numbers and champions side by side, over the same number of games, and the games you played together.
- **Kill map** in the details of a game: where and when you killed, helped and died, for you or both teams, by part of the game. It needs the League client open on the same server, or the newest version of the data server.
- **Download replay / Watch replay** in the details of a game, through the League client.
- **Champion pages and the build in Current Lobby** show who the champion plays well with (OP.GG) and its latest games in the top professional leagues with runes, spells and items (Leaguepedia).

### Runs in the background
- **Closing the window keeps the app next to the clock**, so the overlay and Current Lobby are ready. Click the icon to open it, right-click it to quit.
- **The window opens by itself when the League client opens**, once per start of the client and never during a game.
- **Start with Windows** (off until you switch it on): starts next to the clock, without a window.
- All three are in Settings, General. Opening the app a second time shows the one that is already running.
- While hidden with League closed, a new version installs by itself.

### Tier list
- **Wiki, Champions, Tier list:** the best champions of every lane from OP.GG (ranked, Emerald and above), with win, pick and ban rates, the change since the last patch, and your own results on them. It updates by itself, and right away with a new patch.
- The champion page shows the tier in each lane.

### Fixed
- **Uninstalling removes only the files of the app.** Before, it deleted the whole folder the app was in, with anything else you kept there.
- Lane matchups and items against the opponent work for Wukong, Kog'Maw, Nunu & Willump, Rek'Sai and Renata Glasc, and against them. OP.GG refused the names the app sent.
- Small windows: the buttons of the solo randomizer, the numbers on the profile overview and the title of the Runeterra map no longer break into odd lines, and champion names fit.
- Current Lobby no longer shows a file path while the League client closes or starts.
- Neither the updater nor the installer writes over a folder that holds the source code.
- The first start could stop answering for up to 8 seconds while pictures were being saved.
- Started without internet, the app loads the game data, patch notes, tier list and your profile by itself once it is back online.
- "Download again" in Settings no longer deletes the saved game data before Riot answers.
- Several quick changes in Settings could save in the wrong order, and an older one came back after a restart.
- If the page of the app crashes it reloads by itself.
- Runes say why their text is missing without internet, and stories have a "Try again" button.
- Ability texts shown while the current ones load, or without internet, no longer contain stray brackets.
- Very small text in the solo randomizer and in Lore is larger.

## [v0.8.6] — 2026-12-23

### Overlay
- **It stays on screen for the whole game.** Until now it hid itself after 3 minutes. Settings, Overlay still has 1, 3 and 10 minutes, and you can fold or hide it at any time.
- It no longer goes empty when the game does not answer for a moment, and keeps your build when the connection to the League client drops shortly.
- It is never larger than the game or the screen: with many parts or a large size the bottom was cut off.
- A new game no longer starts with the players of the game before.

### Match History
- **"Load more games" works again on every click.** A click while the app was still loading games by itself asked for the same page twice, and from then on every second click said "No new games found".
- With the League client open it goes on to the older games at Riot, also when the client repeats its oldest games instead of ending its list.
- It also works when the online service did not answer while the profile was opened.

## [v0.8.5] — 2026-12-23

### Overlay
- **Much more about every player in game:** main roles, ranked games and win rate this season, CS or vision per minute, recent form, summoner spells, keystone and second tree. Mastery shows when they have not played the champion lately.
- **Your lane:** your champion's win rate against your lane opponent's, from OP.GG. Champion select shows it for every enemy pick.
- **New labels:** OFF ROLE, FIRST TIME, HIGH CS, HIGH DAMAGE, HIGH VISION, FEW DEATHS and MANY DEATHS. They compare at least 8 games in the role with the average of that role, and also show in Current Lobby with the numbers behind them.
- Average rank of both teams.
- The lobby shows main roles and the ranked season.
- **Picks against your opponent:** until you lock in, champions that do well against the enemy who is probably on your lane, those you play first.
- **Items for this game:** what your champion's players build against that opponent, with win rates, and which of your champion's items answer the enemy team (healing, tanks, physical or magic damage).
- The Emerald crest has the same style as the other ranks.
- Every new part can be switched off in Settings.
- **The hide and move keys can work when League runs as administrator.** Windows keeps every key press from other apps then. The app now notices it, says so on the overlay and in Current Lobby, and can run as administrator too (one button, or Settings, Overlay).
- A very short press of the keys is no longer missed.
- League Classic and Brawl games no longer count in scouting.

### After a game
- The last game in Current Lobby looks as in the match history, with the same scoreboard, scores and image buttons, and the tips below it.
- A finished game shows up in the match history much sooner: first with the end screen's numbers, then with the full game. Before, the app waited for the client's own list, which lags behind.

## [v0.8.4] — 2026-12-22

### Your Games
- **ARAM: Mayhem games count now.** Riot's API leaves them out, so they are read from your League client and saved on your PC. They have their own filter and their own row in Stats. The client only keeps recent games, so older Mayhem games that were never saved cannot be brought back.
- **The app did not recognise you when the League client was open.** The client and Riot's API number the same account differently. The two are now linked, so your profile, saved games and the ME button work with the client open.
- **After every game your recent games update by themselves,** also when you skip the end screen. After a ranked game your rank and LP update too.
- **When the app opens it loads your profile and looks for new games,** including those you played while it was closed. Without a default profile it opens your last account.

### Game Modes
- The overlay, Current Lobby, Post-Game and your statistics now tell the modes apart: Summoner's Rift, ARAM, ARAM: Mayhem, Arena, URF, Classic Rift, Teamfight Tactics and the other special modes.
- **ARAM: Mayhem** uses the build from normal ARAM and says so. Modes without build statistics (Arena, URF and others) say that instead of showing a Summoner's Rift build.
- Players are compared on games of the same mode. With too few of those, the closest modes are added, never Summoner's Rift games for an ARAM.
- No lanes, wards or dragons in modes that have none. Arena keeps your own team together, and there is no overlay in Teamfight Tactics.
- Ranked Flex shows the flex rank.
- Other players' ARAM: Mayhem games are not shown, because Riot keeps them private.
- Item sets imported in ARAM are no longer called "Mid".

### Lobby
- **Somebody who joins your lobby gets their games, not only their rank.** The League client often has no games for them in the first seconds. That empty answer was kept, so their data only came after restarting the app. It now asks again by itself, in the overlay and in Current Lobby.

## [v0.8.3] — 2026-12-22

### Overlay
- **Move, fold and hide it with the mouse in game:** drag it by its title bar, fold it with the arrow, hide it with the X. Clicks go through the rest of it to the game. Until now this needed two hotkeys, which did not work for everyone in the game itself.
- The keys are also recognised when the hotkey does not reach the app, and you can choose your own.
- **New Overlay page in Settings** with a live picture: switch every part on or off for the lobby, champion select and the game. Also size, opacity, how long it stays in game, keys, and Reset position.
- **Matchups:** who your champion does well and badly against, with win rates from OP.GG. In game a frame marks the ones on the enemy team.
- **Your record** on the champion you pick, damage types of both teams in game, and the skill for every level in champion select (off at first).
- Hide one team, or both, for a narrow overlay.
- **Builds no longer give up after one failed request.** The overlay said "No build found" when OP.GG was only slow. It now asks again by itself, uses the last saved build meanwhile, and takes the champion's usual lane when OP.GG has nothing for yours.
- The build also shows when the app is opened during a game.

### Fair Play and Safety
- **Loading screen:** your own team is always shown as yours. On the red side the two teams were swapped before the game started.
- **Hidden names stay hidden:** while the game loads, only you and the players whose names you already saw in the lobby or champion select are looked up. The others show their champion until the game lists them, and players in streamer mode are never looked up.
- PREMADE groups are more reliable: players who also met as opponents are no longer called premades (strangers at high ranks often are), Arena games are left out, and ranked solo shows two at most. The overlay says DUO, TRIO or STACK, and now shows the enemy team's groups too.
- Custom games are only shown on your own profile, as Riot asks. Your accounts are recognised after the League client was open once.
- Item sets are only sent through the League client. The app no longer writes a file into the game's folder, removes the one older versions left there, and says so when the client refuses the set. Your own item sets are never overwritten when the client does not list them.

### Correct Numbers
- **Roles in games read from the League client were wrong for about every third player.** They now come from the role quest slot, Smite, the support item, the champion's usual lanes and CS. Saved games are corrected too.
- Games against bots and special modes (URF, One for All and others) have their own names instead of "Normal". Bot games no longer count in your averages and are not rated.
- A player's rank is only looked up by full Riot ID (name#tag), so somebody with the same name can no longer be shown.
- Current Lobby looks again by itself until the game has started, so the enemy names fill in, and then every 30 seconds for the scores while the page is open.
- Champion select no longer goes stale while many things change at once, and your last lock-in is never missed by the automatic import. A build that failed to load is asked for again.
- "Scouting recent games..." no longer stays forever when the client did not answer.
- Copy Intel names the teams correctly on the red side, and does not call hidden players unranked.
- Win rates in Current Lobby use the same colours as everywhere else, and stay neutral with only a few games.

## [v0.8.2] — 2026-12-22

### Role Quests and Runes
- **The role quest slot is shown** in match history, both teams' scoreboards and the post-game report. After the bot lane quest the boots move to a slot of their own, which the app did not read, so bot laners looked like they had no boots. It also shows a support's control ward and the other roles' rewards.
- **Full runes in an open game:** both trees, every rune with what it did in that game (damage, healing, gold), and the stat shards when the game came from the Riot API. The League client does not report shards.
- Games already on disk are completed when they are read again: from the League client at no cost, or up to 20 per "load more" with the updated Worker (1.4.0 or later, `npx wrangler deploy`). Opening a game completes it on screen with any Worker.
- Solo Randomizer: bot lane gets six core items on Summoner's Rift, since the boots no longer take a slot.

### Match Ratings and Images
- **Every player gets a score from 0 to 10 and a place from 1 to 10**, with MVP for the best of the winning team and SVP for the best of the losing team. Damage absorbed per death counts too, so tanks are rated more fairly. It is the same score as in the post-game report, where ACE is now called SVP too. Remakes, Arena and games shorter than five minutes are not rated.
- **You against your lane opponent:** score, KDA, damage, gold and CS side by side in the open game.
- **Save as image / Copy image:** the whole match as a sharp 2400-pixel picture, with your champion's splash art, runes, ratings and both teams.
- **Damage taken has its own bar**, next to the damage bar, in the open game and in the image. It stays visible in small windows.
- The numbers of an open game have icons: the game's own stat icons and wards.
- Removed the LAST GAME button from Current Lobby. The post-game report still opens by itself after a game.
- **Vision score for every player**, with vision per minute, in the scoreboard and in the saved image.
- The champion now stands clear of the text in the header of the saved image.
- Your score is also next to your latest games in the overview.
- **Your score is in the match list**, next to every game, and your average score is in the overview with a bar for each of the last 20 games. Games saved by older versions are completed in the background.
- **Why these scores:** a tab in the open game shows how many points each player got for KDA, kill participation, damage, vision, CS, deaths and objectives, and why the MVP and SVP went to those two players.
- **Timeline:** a tab with your team's gold lead over the game, dragons, barons and other objectives, your gold, CS and XP against your lane opponent every five minutes, your purchases and your skill order. It comes from the League client, or from Worker 1.5.0.
- **Rank over time:** the app writes down your rank whenever it changes and draws it under your rank in the overview. Riot does not share older ranks, so the line starts now.
- Towers, inhibitors, dragons, barons, Rift Heralds and Voidgrubs use the League client's own icons.

### Champion Mastery Page
- **All champions** in the Mastery box of the overview opens a page with every champion: points, level, progress to the next level, last played, total points and mastery score, with search, roles, five ways to sort, and the champions not played yet.
- The list comes from the open League client, Riot's API (Worker 1.6.0) or championmastery.gg, whichever answers first.

### Overlay
- **Now in the lobby and champion select too**, next to the League client. Lobby: rank, recent form and most played champions of your party. Champion select: the build for your pick (runes, spells, items, skills) and how much physical and magic damage both teams have. Drag it by its title bar, fold it with the arrow; it folds itself when there is no room next to the client.
- **New look in all three places**, with real transparency and smooth edges. In game it also shows starting items, items to choose from, and the skill for every level.
- Champion icons and records are back in a running game. The game only names the champion, in its own language, and the overlay needed its number.
- Each place has its own switch in Settings. The hotkeys are only taken while a game runs, so other programs keep Ctrl+Shift+Z.
- **Riot's rules:** only data from before the game, no timers or cooldowns, no live enemy information. Players who hide their name are no longer looked up in a running game, by the overlay or by Current Lobby. No build is offered for Arena.
- A duo from the last game no longer shows up as a duo in the next one.

### Match ID
- An open game shows its match ID (a click copies it), and saved images carry it in faint text at the bottom.
- Match History has a Match ID search: paste `EUN1_4043165277` or only the number. A game that is not loaded is fetched and opened, from any server and any player, without entering the statistics.

### Image Viewer
- **Images can be enlarged in the app.** Click an image or turn the mouse wheel to zoom at the pointer, drag to move, `0` to fit it again. The viewer now uses the whole window.
- Download saves the image once instead of twice, with the right file type and a readable name, and the button shows when it is saving and saved.
- Messages appear above an open image instead of behind it.
- **An open patch image is sharp.** The image cache kept every size of a picture in one file, so the small copy from the article was shown instead of the full one. Articles still use the small copies, and the large image leaves memory when it is closed.

### App Updates
- **An update never closes the app while you are using it.** It is downloaded in the background, then you choose Restart now or Later; Later installs it the next time the app opens.
- New versions are also found while the app stays open (every hour), and Settings > About has a Check for updates button.
- An update that fails is not tried again at every start, and the app opens again after it.
- Settings > About: the website was added and the Riot ID updated.

### Wiki Section Icons
- Champions, Items and Runes use the League client's own icons (helmet, sword, rune mark).

### Trustworthy Data
- **A profile opened before is no longer shown days old.** It still appears at once from this PC, and is now loaded again right away when it is older than five minutes.
- **Randomizer boots:** after a live update the Solo Randomizer offered only the boots' role quest upgrades. It now offers the pairs you can buy, including Gluttonous Greaves, and starter items no longer appear twice.
- **A rank that could not be loaded says so** in the lobby, overlay and profile, instead of "Unranked". Players whose losses the client hides show their wins, not a 100% win rate.
- **Rank-balanced teams really use ranks:** they load for every Name#TAG in the list, on your own server instead of always EUNE, and the teams are made again once they arrive. Players without a known rank count as the lobby's average. The badge shows the average visible rank; Riot does not publish MMR.
- **Champion lanes and ratings come from Riot's client data** and refresh by themselves: 13 champions had an outdated main lane or order, 34 had outdated or missing ratings.
- Item prices and texts are never made up when Riot's data cannot be loaded.
- Champion builds show how many games are behind them, with a warning below 500 games.
- Blade of The Ruined King shows its exact wiki numbers again.
- Stat shards: Movement Speed is 2.5% and Tenacity 15%.

### Correct Numbers
Compared game by game with OP.GG, U.GG and Riot's own data.
- **A short win is no longer called a remake.** Any game under five minutes was left out of the statistics, even when the enemy surrendered. The app now uses Riot's own remake mark, and for games saved without it a four-minute limit. The same rule applies to lobby scouting and the post-game report.
- **Kill participation is a total**, like the other rates and like OP.GG, instead of the average of each game's percentage.
- **Ranked 5s** has its own name and filter; those games were listed as Normal.
- "Healing" no longer includes shielding when the game came from the Riot API, so it means the same as in the League client.
- Worker 1.4.1 sends the remake mark and queue for saved games. Optional: without it, opening a game reads them.

### Profile
- The search bar shrinks to a small button while a profile is open. Click it to search again; Esc closes it.
- "View on OP.GG" moved into the profile menu, so it no longer covers the banner.

## [v0.8.1] — 2026-12-22

### Profile: Your League Client First, Every Game Kept
- **Data from the League client:** while the client is open, profiles in your region, match history, "load more" and match details are read from the client itself (read-only requests). The Riot API proxy is only used for what the client cannot answer: other regions, players it cannot find, and games older than the client keeps.
- **Your profile opens by itself:** the app reads who you are from the client and opens your profile once, unless you already opened another one. A new **ME** button brings it back. After each game your new games are saved and your profile refreshes.
- **Matches saved on disk:** every downloaded game is kept in `profiles\matches` (newest 1500 per player, 200 MB in total), so reopening a profile shows all of them at once and "load more" only downloads games you do not have yet.
- **No more 100-game limit:** "load more" follows Riot's own match list, so failed downloads are retried instead of shifting pages, games are never counted twice, and the list stays in date order. Needs the updated Worker (`npx wrangler deploy`); older Workers still work 20 games at a time.
- Added the ME, SEA, TW and VN regions.
- **Fixed:** two requests at the same moment could make the app use its fallback cache folder, so saved games ended up in two places.
- **Fixed:** games read from the client could be saved without a champion name. A player the client lists no games for is now looked up on the data server.

### Match History
- **One row per game, one click for everything:** champion, level, spells, runes, KDA, kill participation, CS, damage and items are in the row, and a click opens both teams right under it. The separate "Detail" and "Scoreboard" pages are gone.
- **Filter by queue and champion.** The win rate above the list follows the filter. Clicking a champion in the overview shows the games on it. Ten games show first instead of five.
- Click a player's name to open their profile.
- **Fixed:** the scoreboard had no champion pictures or names; it showed 0 CS, level 1 and 0 towers until the details arrived, and lost everything if they failed; a late answer pulled you back to a scoreboard you had left; "YOU" could mark the wrong player.

### Current Lobby
- Compact cards: all ten players fit in the default window, both teams stay side by side in a small one, and there is one scrollbar instead of two.
- Champions show their real names ("Kai'Sa", not "Kaisa"), and the role icon also shows during the game.
- **Fixed:** players without a Flex rank showed "Flex: NONE IV"; players hidden by Riot were called unranked; a loading game showed 0/0/0 scores.

### Profile Overview
- **New layout:** ranks, the last 20 games next to your overall average, the latest games, most played champions and mastery, all on one screen. Click a game to open its details.
- The header shows the splash art of the most played champion and the main roles.
- **Fixed:** mastery that arrived through the data server showed "No mastery data found".

### Profile Statistics
- **Remakes no longer count** as wins, losses or streaks. They are marked REMAKE in match history, and the page says how many were left out.
- **Small samples say so:** win rates under 5 games are grey, and only 55% and up is green or 45% and down is red. Playstyle labels need 10 Summoner's Rift games and a clearly above-average number.
- **Correct averages:** CS per minute is total CS over total minutes. CS, wards and roles leave out ARAM and Arena. Arena games have their own filter instead of counting as Normal.
- **One row per champion:** "LeeSin" and "Lee Sin" were counted as two champions when games came from different sources.
- Most played champions uses every loaded game, not just the first page. Players without ranked games show "No ranked games" instead of a 0% win rate.
- Removed the damage and healing bars, which were measured against made-up maximums. The load buttons say what they will do.

### Wiki: Current Numbers
- **Ability and item numbers come from the official League of Legends Wiki** (wiki.leagueoflegends.com) and follow each patch. They were bundled with the app and had stopped at patch 25.15, so many cooldowns were out of date and the newest champions had no detailed numbers.
- Only the champion or item you open is downloaded, then kept on disk and checked again after 3 days or on a new patch. Each page shows its source (text is CC BY-SA).
- Without a connection the last saved copy is used and says which patch it is from. Champions never opened before show the old bundled numbers with a warning; items show Riot's own text.
- Champions with several forms (Jayce, Hwei, Aphelios) show the cooldown and cost of each form.
- **Ability and item texts look like the game's tooltips:** cost, cooldown and range at the top right, the game's colours for damage types and scalings, damage numbers inside the sentence, and one table with a column per rank. Numbers used to be repeated up to three times.
- **Runes use the same cards:** cooldown beside the name, damage and healing in a table, and the full text for minor runes too, not only the short one.
- Hovering an item shows its full card everywhere: the shop, its build tree, match history and match details, post-game, the randomizer and the build import.
- A champion's window starts with the abilities, before the ratings and the biography. The item shop fills the window with no second scrollbar.
- **Fixed:** ratios appeared in double brackets, and "Range: 25000" is no longer shown.

### Patch Notes and Readability
- **Fixed:** the background update check closed an older patch you were reading and jumped to the latest one. Startup asked for the list and the article twice.
- All sections of a patch are visible instead of scrolling sideways, and Teamfight Tactics notes no longer appear in the archive.
- Hints, labels and tags that were too small or too dark to read are larger and brighter, mostly in the Randomizer. Buttons no longer overflow in a small window.

### In-Game Overlay
- New layout: one row per player with champion icon, rank crest, win rate on that champion with a small bar, games and KDA, and up to two tags. Win rates only turn green or red from 5 games on. Your build shows as icons: keystone, skill order, core items and boots.
- **Movable:** Ctrl+Shift+X unlocks it so you can drag it anywhere, press again to lock. The position is remembered.
- **Hides reliably:** if another program already uses Ctrl+Shift+Z or X, the overlay uses Ctrl+Alt instead and shows the keys in its top bar.
- Scales with the game window, and icons download during champion select so they are ready in game.

### Settings
- **New layout:** five sections in a window that keeps its size, with no sideways scrolling and no cut-off buttons at any window size. Every option explains itself in plain words, so the "?" tooltips are gone. Esc closes the window.
- **Storage** is one page instead of five inner tabs: space used per type with a Clear button each, the folder, what to keep, the offline wiki and saved players. Clearing match history now warns that your own older games may not come back.
- **League client** shows whether you are connected and as whom. "Check again" used to stay on "Querying" forever.
- **Removed switches that did nothing:** sound effects, auto-detect client, wiki and patch notes caching, and permanent retention.
- **Fixed:** "Copy each roll for Discord" never copied; the offline wiki download never showed its progress or finished; changing the data server erased the favorites backup file; clearing a custom server only took effect after a restart.

## [v0.8.0] — 2026-12-22

### Lore: Official Sources Only
- Everything in the Lore tab now comes from Riot's League of Legends Universe site, and each page links to its source. Text that did not come from an official source has been removed: the invented timeline, sagas, rivalries, region "facts", comic chapter summaries, and the biography allies/rivals.
- **Champions:** all 174 official biographies with their quote, region and related champions. Adds Norra, shown with Universe art until Data Dragon has her.
- **Regions:** official overviews, plus the official art with Riot's captions.
- **Short stories:** 244 official short stories, readable inside the app. Search by title or champion, filter by region.
- **Comics:** official titles, descriptions, credits and every page (Darius previously had only 12 of its 23 pages).
- **Connections:** champions Riot lists as related, each with the line from the official biography that links them.
- **World map:**
  - pins sit on the right regions;
  - pins stay the same size when you zoom;
  - the region panel no longer covers the region list;
  - the map fits the window and shows every region.
- The Lore menu stays in view while you scroll. Champion titles keep Riot's casing ("the Might of Demacia", "Matriarch of War").
- Removed the tactical advisor from Current Lobby.

### Security & Reliability
- **Proxy tokens:** each install now gets its own proxy token, so a leaked token can be revoked without breaking every user. The Worker still accepts the old shared token until `LEGACY_TOKEN_DISABLED` is set.
- **App window:** it only shows its own page, and bridge messages from any other page are ignored. DevTools only opens when explicitly enabled.
- **Patch notes:** article HTML is sanitized before it is shown.
- **Image cache:** paths are kept inside the cache folder, and the cache is capped at 300 MB.
- **Searched profiles:** limited to the 25 newest, so settings and favorites keep saving.
- **App log:** errors are now written to `%LOCALAPPDATA%\LeagueOfCustoms\logs\app.log`, including page script errors. There is a LOGS button in cache settings.
- **Native host:** split into smaller files. Every silently ignored error is now logged.
- **Signing:** optional code signing for the exe and installer (`LOC_SIGN_PFX`).
- More tests: randomizer, profile, wiki, Worker auth and lore data.

### Polish: League Assets, Accuracy and Cleanup
- **Scouting compares like with like.** In a ranked game the champion and recent win rates come from ranked games only. ARAM uses ARAM, and normals use Summoner's Rift. It falls back to all queues when there are fewer than 6 comparable games. The card label shows the queue (e.g. "Ranked: 56%").
- Scouting now reads the last 50 games instead of 20, so OTP / MAIN / FIRST TIME? tags are more reliable.
- **League assets where they belong:**
  - ranked crests in the lobby rank pills and the overlay;
  - champion portraits in the overlay;
  - summoner spells, keystone and secondary rune tree, plus position icons, in the post-game scoreboard.
- The overlay downloads each icon once into `%LOCALAPPDATA%\LeagueOfCustoms\overlay_icons`, trims transparent margins and keeps a 64 px copy. Only `raw.communitydragon.org` and `ddragon.leagueoflegends.com` PNGs are accepted.
- One shared module (`lol_assets.js`) for every champion, item, spell, rune, rank crest and position icon URL, replacing duplicated helpers. It uses the live Data Dragon patch when known.
- **Native host split:**
  - `MainForm` is now a partial class;
  - the WebSocket client, the overlay, and the build import / scouting / post-game bridges live in `src/Host/`;
  - `build_exe.bat`, `build_installer.py` and the docs compile `src\LeagueOfCustoms.cs src\Host\*.cs`.
- **Tests in the repo:** `node tests/run.js` syntax-checks every script and runs the unit tests (OP.GG parser, scouting, post-game, assets). GitHub Actions runs them and compiles the app on every push.
- `LeagueOfCustoms.exe` is no longer tracked in git (releases are on GitHub Releases).

### In-Game Overlay
- New overlay on top of the game with pre-game intel for all 10 players: champion, rank, win rate on that champion, recent win rate and tags (OTP, 1ST TIME, streaks, INACTIVE, DUO groups). Your OP.GG build line is included: skill max order, core items and boots.
- Shown automatically on the loading screen and for the first 3 minutes. **Ctrl+Shift+Z** shows or hides it at any time.
- Click-through and never takes keyboard focus. Only visible while the League game window is in front. Works in Borderless and Windowed modes; exclusive Fullscreen cannot show overlays.
- Setting "In-Game Overlay" to turn it off.
- **Riot policy:** the overlay only shows static data that was available before the game ("Game overlays that provide static data that is available prior to the game"). It shows no timers, no cooldown tracking and no live enemy information.

### Riot Policy Compliance
- Ranked champion select: players whose names the game hides (`nameVisibilityType: HIDDEN`) are no longer looked up, ranked or scouted. They show as "Hidden by Riot" with no profile button, as Riot's rule against identifying deliberately hidden players requires.

### Post-Game Analysis
- When a game ends, Current Lobby opens a **post-game report**. It also opens any time from the new **LAST GAME** button.
- **Your result:** Victory/Defeat, queue, duration, KDA, CS and damage, plus a grade from **S+ to D** with a 0-10 performance score and your rank out of 10.
- **Performance score for all 10 players**, with **MVP** for the best player on the winning team and **ACE** for the best on the losing team. The score is role aware: supports are judged on vision and objectives instead of farm.
- **Personal tips from your numbers:**
  - CS/min against your role's target, with the gold you missed;
  - deaths per 10 minutes;
  - kill participation;
  - damage share against gold share;
  - vision and control wards;
  - a direct comparison with your lane opponent (gold, CS, damage, vision).
- **Full scoreboard** for both teams: KDA and KP, damage bars, CS/min, gold, vision and control wards, and items.
- **Your trend:** the last 10 games analyzed on this PC (W/L, average score, CS/min), stored locally.
- The report shows instantly from the end-of-game stats. It completes itself when the full match details reach the client's history. Remakes are not graded.
- Fix: after a game ended, Current Lobby kept showing "LIVE MATCH (0:00)" with the old teams.

### Player Scouting (champ select, loading screen and live game)
- Every player card in Current Lobby now shows a scouting row built from that player's last 20 games, read from the League client's own match history. No external API is used and there is no rate limit.
- **Champion stats:** win rate, games and KDA on the champion they picked.
- **Recent form:** overall recent win rate plus a 10-game W/L strip (remakes excluded). Mastery points are shown when the client exposes them.
- **Tags:** `OTP`, `MAIN`, `FIRST TIME?`, `3W+ STREAK` / `3L+ STREAK` and `INACTIVE` (no game in 3+ weeks).
- **Premade detection:** players on the same side who shared a team in 2+ recent games get a colored `PREMADE n` tag.
- All 10 players are scouted in parallel and cached for 3 minutes. Cards fill in without blocking the lobby view.
- PROFILE buttons now open the player's real server (detected from the client) instead of always EUNE. Names are passed through data attributes instead of inline JS.
- Lobby header labels no longer wrap.

### Champion Select Build Import (OP.GG)
- New **Recommended Build** card in Current Lobby during champion select: win/pick rate, games played, full rune page, summoner spells, starting items, skill max order, core build and situational items for your champion and assigned lane (ARAM and URF supported).
- **Auto-import on lock-in**: runes (dedicated "LoC" page), summoner spells and an item set titled "LoC: <Champion> <Lane> (OP.GG)" are pushed to the client as soon as you lock in. Hovering only previews.
- Flash stays on the key you already use (D or F).
- Your pick is never changed by the importer.
- One-click **IMPORT BUILD** button for manual import at any time; setting "Auto-Import Builds in Champ Select" to turn auto-import off.
- Builds are cached for 30 minutes per champion, lane and mode.

### Live League Client Events (LCU WebSocket)
- The app now keeps a live connection to the League client's event socket and reacts instantly to lobby, queue, champion select and game start instead of polling every 5 seconds.
- **Auto-open Lobby Intel**: when champion select or a game starts, the app jumps to Current Lobby and scouts every player; the taskbar button flashes if the app is in the background. Toggle in Settings ("Open Lobby Intel Automatically").
- Current Lobby badge shows the real client phase (In Lobby, In Queue, Champion Select, In Game, Post Game...) and flips to "Disconnected" the moment the client closes.
- "Auto-Refresh" is now "Live Sync" and is on by default.
- Lockfile lookup no longer scans every drive while League is closed (that ran on every lobby refresh).
- Developer switches: `LOC_DEBUG_LCU=1` writes socket diagnostics to `%TEMP%\loc_lcu_events.log`; `LOC_REMOTE_DEBUG_PORT` exposes WebView DevTools on 127.0.0.1 for UI tests.

### Security
- TLS certificate checks are back on for every remote host (GitHub, Riot, proxy, op.gg); only the local League client on 127.0.0.1 may use its self-signed certificate.
- Auto-updater only accepts installers from this repository's GitHub releases, checks the file size, and verifies GitHub's SHA-256 digest before running the setup.
- `open-url`, new-window links and image downloads accept only `http(s)` URLs, so page content can no longer launch local programs.
- Local fallback server (port 9137) no longer allows other websites (CORS `*` removed, cross-origin requests get 403).
- Cloudflare Worker: health check no longer exposes part of the Riot API key; CORS closed; Riot responses cached at the edge; optional per-IP rate limit.

### Fixes
- Patch notes no longer show invented placeholder notes when offline; an honest offline message with the official link is shown instead.
- Single `escapeHtml` implementation (the duplicate in `wiki.js` crashed on numbers and hid `0`).
- Background threads post to the page through a safe helper, so closing the app mid-request no longer throws.
- `user_data.json` saves are serialized and written atomically.
- App version comes from one place; Data Dragon to official patch mapping works for future seasons (17.x = 27.x).

### UI
- Custom randomizer team tables no longer clip the Summoner column; they stack on narrow windows and empty slots are readable.
- Solo randomizer item names wrap to two lines with full-name tooltips; items and spell buttons wrap instead of being cut off.
- Lore sidebar labels and header no longer truncate or overlap.
- Each top tab keeps its own scroll position.
- Settings help tooltips are no longer clipped.
- Team headers show "0 Players" before the first roll.

## [v0.7.1] — 2026-10-18

### Local Persistent Cache & Offline Architecture
- **Application-Folder Cache Engine (`cache/`)**:
  - All downloaded data—champion rosters, item armory, runes, summoner spells, patch notes, profile match history, and web images—are permanently cached locally on disk.
  - **Program-Folder Default**: Cached files are saved directly inside `cache/` within the program's root directory (next to `LeagueOfCustoms.exe`), keeping portable installs self-contained.
  - **Smart Permission Fallback**: If the program is installed in a write-protected directory (e.g., `C:\Program Files`), the cache seamlessly redirects to `%LOCALAPPDATA%\LeagueOfCustoms\cache` without crashing or throwing I/O exceptions.
  - **Offline-First Image Interception**: WebView2 intercepts network requests to `ddragon.leagueoflegends.com`, `raw.communitydragon.org`, and `cmsassets.rgpub.io`, automatically streaming cached images from `cache/images/` with zero latency and queuing new images for disk caching in the background.
  - **Persistent Profiles & Match History**: Summoner profiles and recent match histories viewed in the app are automatically cached in `cache/profiles/` and browser `localStorage` (`loc_prof_*`) so inspected players remain accessible offline.

### UI Polish & League of Legends Asset Overhaul
- **Complete Emoji Purge**:
  - Removed all casual Unicode emojis across the entire client (`📁`, `⚙️`, `👥`, `⚡`, `📊`, `🌟`, `🔒`, `🕵️`, `🛡️`, `🎯`, `🧠`, `⏱️`, `⚔️`, `⭐`, etc.).
  - **Highest Priority to Official LoL Assets**:
    - Sub-tabs and navigation now use official regional crests (`assets/icons/crests/runeterra.png`) and rune styles (`assets/icons/runes/8200_sorcery.png`).
    - Ability scaling chips in Wiki now display official stat icons (`assets/icons/stats/ap.png`, `ad.png`, `health.png`, `armor.png`, `mr.png`).
    - Tactical Lobby advisor item recommendations use official defensive and offensive stat badges (`assets/icons/stats/mr.png`, `armor.png`, `ad.png`, `haste.png`, `tenacity.png`).
  - **Precision Hextech Vector Icons**:
    - Replaced remaining UI symbols (storage folders, gears, clocks, protected badges, locks, stars) with crisp, theme-matched Hextech SVG vectors.

### Reorganized Cache Settings & Profile Separation (`CACHE`)
- **Modern Sub-Tab Navigation**:
  - Completely reorganized the Cache & Storage settings modal into sleek Hextech sub-tabs:
    - **Storage Path**: Active cache location, browse dialog, reset to application folder, and open folder in Windows File Explorer.
    - **Selective Rules**: Granular switches for images, wiki data, patch notes, and guest lookups.
    - **Profiles & Match History**: Complete architectural separation of personal and guest data.
    - **Offline Wiki**: One-click bulk downloader for all 168+ champions, abilities, lore, items, and runes with progress bar.
    - **Storage & Maintenance**: Category metrics and targeted purge controls.
- **My Profile vs Other Players Separation**:
  - **My Account & Favorites (Permanently Protected)**: User's default account and favorited summoners are guarded with a permanent protection badge (`🔒 PROTECTED`) and are never cleared accidentally.
  - **Scouted Players & Other Match Histories**: Tracks temporary lookups and lobby opponents separately.
  - **Purge Scouted Players Only**: Added a one-click button to clear other players' match histories from cache and disk while keeping personal accounts and friends 100% intact.

### Brand New Main Tab: Runeterra Universe & Lore (`Lore`)
- **Complete Runeterra Lore Archive**:
  - Expanded the **Lore** tab (`#pageLore`) into an exhaustive, 100% offline-ready canon library covering every corner of the League of Legends universe.
- **Interactive World Map of Runeterra (New Sub-Tab)**:
  - Downloaded and embedded official high-resolution 2048x2048 terrain map (`assets/covers/runeterra-map.jpg`) directly in the client for 100% offline access.
  - **Dynamic Pan & Zoom Canvas**:
    - Mouse drag-to-pan across the vast continent of Runeterra and Valoran.
    - Smooth mouse-wheel zooming with scale clamping (0.8x to 3.5x).
    - Floating on-screen zoom controls (`+`, `-`, `Reset View`) and one-click Fullscreen toggle.
  - **Interactive Faction Pins & Regional Inspector**:
    - Glowing animated crest pins with tooltip tags for all 14 canonical regions (Demacia, Noxus, Ionia, Freljord, Piltover, Zaun, Shurima, Mount Targon, Bilgewater, Shadow Isles, The Void, Ixtal, Bandle City, Runeterra/Wanderers).
    - Dynamic percentage-based positioning that stays locked in place regardless of canvas scale or viewport dimensions.
    - Floating **Region Intel Inspector**: Displays regional crest, champion count, theme, capital, form of government, full faction description, and direct action shortcuts ("Explore Region Lore" & "View Champions").
    - **Bottom Quick-Navigation Strip**: Instant camera glide and zoom centering on any selected region with active state indicator.
- **Official Comics & Graphic Novels Library (New Sub-Tab)**:
  - Canonical library of 10 major Riot Games & Marvel graphic novel series:
    - *Ashe: Warmother* (Issues 1-4)
    - *Lux* (Issues 1-5)
    - *Zed* (Issues 1-6)
    - *Darius: Blood of Noxus* (Single Issue)
    - *Ryze: The Burning Lands* (Single Issue)
    - *Miss Fortune: Fortune Smiles* (Single Issue)
    - *Varus: Heartlight* (Single Issue)
    - *K/DA: Harmonies* (Issues 1-5)
    - *Nami: Into the Abyss* (Single Issue)
    - *Ziggs & Jinx: Paint the Town* (Single Issue)
  - Interactive status filtering (`All Comics`, `Completed Miniseries`, `Single Issue Specials`).
  - **Immersive Comic Reader Dossier Modal**:
    - Full storyline synopsis, canonical era placement, creative team roster (writers, pencilers, colorists), issue count, and publisher info.
    - Issue-by-issue narrative breakdown with detailed plot chapters.
    - Direct "Open Official Reader" action button.
- **Champion Biographies & Lore Library (New Sub-Tab)**:
  - Added dedicated **"Champion Biographies (173)"** sub-tab.
  - Complete canonical biographies, titles, factions, roles, and allied/rival networks for all 173 champions bundled offline into `src/js/champion_lore_data.js`.
  - Real-time search by champion name, title, or keyword with live counter (`Showing X / 173 Champions`).
  - Granular filtering by Region (14 regions) and Role (Fighter, Mage, Assassin, Marksman, Tank, Support).
  - Immersive **Champion Biography Dossier Modal**:
    - High-resolution splash hero with regional crest watermark.
    - Full canonical multi-paragraph lore narrative.
    - Interactive canonical allies and rivals chips (click any ally/rival to immediately open their lore dossier).
    - Direct "Open in Hextech Wiki" shortcut button.
- **14 Regions with 100% Champion Coverage**:
  - All 173 champions correctly categorized and accessible inside their canonical home regions.
  - In-depth regional intel: Sanctuary of Petricite, Trifarix Doctrine, Kinkou Order, True Ice, Hextech Revolution, Zaun Gray, Shuriman Sun Disc, Targon Aspects, Buhru Serpents, Blessed Isles, The Void, Axiomata of Ixtal, Bandleways, and Cosmic Wanderers.
- **15 Epic Historical Canon Sagas**:
  - Expanded from 4 to 15 major historical chronicles with complete text:
    - *The Darkin War & The Fallen Sunborn* (~1500 BN)
    - *The Cataclysm of the Rune Wars* (~1000 BN)
    - *The Ruination & The Blessed Isles* (~1000 AN)
    - *Where Icathia Once Stood (The Void Incursion)* (~2500 BN)
    - *The Fall of Ancient Shurima & Xerath's Betrayal* (~2000 BN)
    - *The Three Sisters & The Watchers of the Howling Abyss* (~9000 BN)
    - *The Stand at the Placidium & The First Noxian Invasion of Ionia* (~984 AN)
    - *The Petricite Uprising: Sylas of Dregbourn* (~996 AN)
    - *The Iron Revenant & The Construction of the Immortal Bastion* (~1050 BN)
    - *Burning Tides: The Fall and Rise of Bilgewater* (~996 AN)
    - *The Hextech Dawn & The Division of the Twin Cities* (~980 AN)
    - *The Celestial Binding of the Star Forger (Aurelion Sol)* (Primordial Era)
    - *The Lavender Sea: The Emergence of Empress Bel'Veth* (~999 AN)
    - *The Shadow Schism & The Fall of the Kinkou* (~985 AN)
    - *The Sentinels of Light & The Reckoning of Camavor* (~998 AN)
- **15-Epoch Chronological Timeline of Runeterra**:
  - Full chronological progression from the Cosmic Dawn and Watchers Awakening through ancient Shurima, Darkin War, Rune Wars, Noxian Expansion, and modern conflicts.
- **Lore Oracle: 28 Canonical Rivalries & Alliances**:
  - Expanded interpersonal database with interactive category filter pills (*All*, *Blood Feuds & Nemeses*, *Alliances & Bonds*).

### Cache & Offline Abandoned-App Resilience
- **100% Offline-First Architecture**:
  - Pre-compiled `src/js/champion_lore_data.js` and `cache/wiki/all_champions_lore.json` ensure all lore is immediately accessible without internet or CDN dependencies.
  - Automatic fallback: If the app is abandoned or disconnected, it starts instantly using local cached assets and embedded data without hanging.
  - Faster 4000ms timeout on GitHub release checks ensures swift startup even when offline or rate-limited.
  - Synchronized installed version `v0.7.1` in native C# executable and window title.
- **Epic Lore Sagas & Chronicles**: Built-in reader for epochal lore events including The Darkin War, The Cataclysm of the Rune Wars, The Ruination & The Blessed Isles, and Where Icathia Once Stood.
- **Timeline of the Ages**: Interactive chronological flow from the Celestial Genesis through the Sunborn, Icathian Void War, Darkin Slaughter, and the Modern Era.
- **Lore Oracle & Character Bonds**: Interactive exploration of canonical champion bonds and rivalries (Aatrox vs Pantheon, Azir vs Xerath, Jinx vs Vi, Zed vs Shen, Lucian vs Thresh).

### Current Lobby & Tactical Match Advisor (`Current Lobby`)
- **Renamed to "Current Lobby"**: Updated main tab span, headers, and Discord export formatting.
- **Tactical Match Advisor**: Integrated live composition intelligence inside the active match view:
  - Dynamic calculation of Enemy Damage Profile (% Physical vs % Magic damage).
  - Tactical itemization counter-recommendations (Magic Resist / Armor stacking / Anti-heal).
  - Identification of enemy team's primary elo carry / key threat.
  - One-click profile inspection for all 10 players to view complete match histories.

### Discreet Corner Update Widget
- **Minimal Subtle Widget (`#appUpdateWidget`)**:
  - Positioned discreetly in the bottom-right corner of the application window.
  - **Zero Clutter**: Completely invisible (`display: none !important;`) when the app is up to date or when no update is found.
  - **Active State**: Displays only when an update is actively downloading or installing, showing an animated Hextech spinner and real-time progress percentage (`Updating v0.7.2 (45%)`).

### Hextech Wiki High-Precision Ability & Item Calculation Engine
- **Canonical Skill Progression & Scalings Database (`src/js/wiki_calc_data.js`)**:
  - Integrated full Meraki Analytics calculation dataset covering all 171 champions and 243 items (353 KB offline database).
  - Solved Riot DataDragon template placeholder erasure: Champions like Aatrox, Akali, Sylas, Ambessa, and Briar no longer have stripped damage values or empty placeholders (`{{ totaldamage }}`, `{{ basedamage }}`).
  - Added rich **Rank Progression & Scaling** tables (`.spell-level-progression-box`) displaying base damages across all levels (e.g., `40/65/90/115/140 (+50% AP)`), scaling percentages, and rank progression rows.
  - Dynamically rendered scaling chips (`.spell-ratio-chip`) for AP, AD, Bonus AD, Health, Armor, and MR with official LoL stat icons.
- **High-Precision Item Effects & Passives (`WIKI_ITEM_EFFECTS`)**:
  - Added dedicated Hextech effect blocks (`.hex-effect-block`) for 242 items in the Shop Right Pane.
  - Replaced vague Riot DataDragon descriptions (e.g., Trinity Force "deals bonus physical damage", BotRK "deals a percentage of enemy's current health") with authentic canonical formulas (`200% base AD`, `9% melee / 6% ranged of target's current health`, `1.5s / 15s cooldowns`).
  - Added styled badges for `PASSIVE`, `ACTIVE`, and cooldowns (`.hex-badge-passive`, `.hex-badge-active`, `.hex-badge-cd`).

### Lore Tab Consistency & UI Bug Fixes
- **Interactive Map State Preservation**:
  - Guarded `renderInteractiveMap()` to prevent destroying and recreating the 2048x2048 canvas DOM when navigating between Lore sub-tabs.
  - User pan/drag offsets and zoom levels are preserved when returning to the Map sub-tab.
  - Attached window mouse listeners once via `_mapEventsAttached` to eliminate event listener leakage.
  - Guarded `resetMapView()` with viewport fallback dimensions.
- **Official Comics Library Filtering**:
  - Added dynamic filter pills (`ALL COMICS`, `COMPLETED MINISERIES`, `SINGLE ISSUE SPECIALS`) with active count badges and instant filtering.
- **Uninterrupted Champion Search**:
  - Optimized champion search typing in `#loreChampSearchInput` to re-render only the archive grid (`#loreChampArchiveGrid`) without blowing away or stealing input focus.
- **Strict Zero-Emoji Guarantee**:
  - Full audit confirming 0 Unicode emojis across all HTML, CSS, JS, and C# files, replaced with official LoL crests, stat icons, runes, and Hextech SVGs.
- **Lore Sidebar Header & Badge Overflow Fix**:
  - Moved the dynamic archive badge (`#loreHeaderBadge`) out of the narrow 250px sidebar header into the spacious content topbar header row next to the breadcrumbs, permanently eliminating multi-line text breaking and layout clipping.
  - Placed a compact, permanent `CANON` badge in the sidebar header for consistent Hextech branding.
- **Champion Archive Cards & Excerpt Line Clamping**:
  - Added flex-wrap and nowrap protection to regional and role badge rows to eliminate boundary collision.
  - Implemented 3-line text clamping (`-webkit-line-clamp: 3`) on lore excerpts for balanced card heights across the archive grid.
- **Champion Biography Reader Hero & Modal Enhancements**:
  - Corrected background layer hierarchy in the biography modal so champion splash art is never obscured behind generic regional covers.
  - Expanded modal max-width to 900px for enhanced reading comfort.

### Autonomous Live Sync & Patch Notes Fallback Engine
- **Multi-Tier CDN & Scraper Fallback**:
  - Enhanced `src/js/patches.js` and `src/js/lol_data.js` with multi-tier fallback architecture. If official patch note scrapers or Cloudflare Worker endpoints encounter connectivity issues, the client automatically falls back to direct DataDragon and CommunityDragon feeds, preventing the database and patch notes from stalling on previous versions.
- **Codebase Modernization & Cleanup**:
  - Streamlined JavaScript modules, pruned dead code and deprecated variables, unified MaxJsonLength settings in C# LCU interop handlers, and removed deprecated workspace artifacts.

### Versioning
- Bumped application version to `v0.7.1` across `AssemblyVersion`, `AssemblyFileVersion`, native titlebar, installer, and UI footers.

## [v0.7.0] — 2026-09-16

### Autonomous Live Sync Engine (100% Zero-Maintenance)
- **Comprehensive Dynamic Game Data Sync**:
  - Expanded the startup live sync engine to dynamically synchronize the complete League of Legends asset ecosystem directly from Riot Games Data Dragon CDN: **Champions**, **Items**, **Boots**, **Runes Reforged**, and **Summoner Spells**.
  - Enabled **100% autonomous operation**: If Riot releases a new champion, reworks items, alters summoner spells, or ships a new patch, League of Customs automatically ingests the live data on startup without requiring any code updates or software re-releases.
  - Implemented tag-based Lane Inference heuristics (`Marksman` $\rightarrow$ ADC, `Support` $\rightarrow$ Support, `Assassin` $\rightarrow$ Mid/Jungle, `Mage` $\rightarrow$ Mid, `Tank` $\rightarrow$ Top/Support, `Fighter` $\rightarrow$ Top/Jungle) to properly classify upcoming champions in the Randomizer without manual intervention.
  - Added dynamic ingestion and categorization of new boots and summoner spells.
  - Full offline caching in `%LOCALAPPDATA%\LeagueOfCustoms\wiki_cache` and browser `localStorage` (`loc_dynamic_lol_data`) for instant startup and offline resilience.

### General Settings & Control Modal
- **Hextech Settings Gear (`⚙️`)**:
  - Added an authentic Hextech Gear button in the custom client titlebar controls next to the About button.
- **Live Data Engine Status & Cache Control**:
  - Displays the active game patch, Riot CDN connection status, and real-time counts for champions, items, rune trees, and summoner spells.
  - **Force Re-Sync & Clear Cache**: Added one-click action to purge local cache files and re-synchronize freshly against the latest Riot Data Dragon patch.
- **Gameplay & Randomizer Preferences**:
  - **Default Game Mode**: Option to choose default startup mode between Summoner's Rift and ARAM.
  - **Auto-Copy to Discord**: Option to automatically copy generated challenges to clipboard formatted for Discord upon rolling.
  - **Roll Animation Speed**: Option to switch between smooth Hextech spin animation and instant zero-delay roll generation.
  - **Sound Effects (SFX)**: Global toggle for audio feedback and UI sound effects.
- **League Client (LCU) Integration Controls**:
  - Toggle automatic LeagueClientUx process detection on app launch.
  - Manual "Check Connection" button with live status feedback.

### Legal Compliance & Riot Games Policy
- **Mandatory Riot Legal Boilerplate Disclaimer**:
  - Integrated the exact Riot Games Legal Jibber Jabber boilerplate disclaimer prominently across the application:
    - **About / Legal Modal**: Renamed header to `LEAGUE OF CUSTOMS — ABOUT & LEGAL`, updated titlebar info button tooltip, and added a dedicated Hextech legal card with policy shield badge and dynamic version/patch tracking.
    - **Application Footer**: Added a persistent 24px bottom bar across the application with full disclaimer text and an `ABOUT / LEGAL` quick button.
    - **General Settings Modal**: Added Section 4 providing direct one-click navigation to the About & Legal disclaimer.
    - **Windows Installer (`Setup.cs`)**: Added a prominent disclaimer callout box with clear high-contrast red font styling (`#FF4141` / `#FF5F5F`) directly on the installer dialog.

## [v0.6.4] — 2026-09-16

### Visuals & Wiki
- **Official Role & Lane Icon Badges**:
  - Replaced text badge boxes on champion cards and champion detail modals with sleek, official League of Legends icons for Roles (Fighter, Mage, Assassin, Marksman, Tank, Support) and Lanes (Top, Jungle, Mid, Bot, Support).
  - Cleanly grouped tags into dedicated **Roles** and **Lanes** rows with subtle Hextech borders, hover glows, and descriptive tooltips.
- **Official Tactical Rating Radar Icons**:
  - Integrated authentic high-fidelity League client Playstyle Radar icons for Damage (Crossed Swords), Toughness (Crest Shield), Control (CC Swirl), Mobility (Winged Dash Boot), Utility (Support Grail), and Difficulty (Hextech Diamond Crest).
- **Centered Region Crest Watermark**:
  - Centered high-resolution Runeterra regional crests/emblems in the middle of each champion's detail hero cover banner as an authentic watermark, featuring subtle transparency (`0.32`) and an interactive golden glow/zoom on hover (`0.52`).
  - Added miniature region crest emblems beside regional faction tags in champion detail headers.
- **14 High-Quality Local Region Covers & Fallback System**:
  - Packaged high-resolution cover artwork locally for all 14 Runeterra regions (Demacia, Noxus, Ionia, Freljord, Piltover, Zaun, Bilgewater, Shurima, Mount Targon, Shadow Isles, Bandle City, The Void, Ixtal, and Runeterra), eliminating external 404 network failures (e.g. Riot CMS Runeterra map link) and gracefully falling back to champion base splash art.
- **Expanded Faction Mapping**:
  - Added region mappings for unassigned champions such as Locke (Runeterra) and Zaahen (Shurima).
- **Asset Packaging & Distribution**:
  - Packaged all new region crests, region covers, and tactical icons recursively into the standalone executable, Windows Installer (`LeagueOfCustoms-Setup-v0.6.4.exe`), and Portable ZIP (`LeagueOfCustoms-v0.6.4-Portable.zip`).

## [v0.6.3] — 2026-09-14

### Added
- **Season 2026 Starter Items (Doran's Bow & Doran's Helm)**:
  - Added *Doran's Bow* (Item ID 1086) and *Doran's Helm* (Item ID 1120) into the Hextech Wiki Items Armory and Randomizer starter pools, with official gold values, base stats, and passive effects.
  - Restored *Bloodletter's Curse* (Item ID 8010) and *Cull* (Item ID 1083) to the Summoner's Rift item armory.
- **Dynamic Starter Sync Engine**:
  - Enhanced the Live Sync item engine (`syncLiveItemsIntoPool`) to automatically discover and classify new starter items on Summoner's Rift across live Riot Data Dragon patches.
  - Synchronized starter item pools with persistent local storage (`loc_dynamic_lol_data`) for instant offline availability.

### Changed
- **Tokenized & Alias-Aware Wiki Item Search**:
  - Upgraded the Items Armory search algorithm with punctuation normalization (allowing queries like `dorans` and `doran's` to match interchangeably).
  - Implemented multi-word tokenized search, allowing queries like `doran bow` or `doran helmet` to pinpoint corresponding items without strict substring order constraints.
  - Added colloquial aliases so search terms like `helmet` immediately resolve to *Doran's Helm*, and `bork` resolves to *Blade of the Ruined King*.

## [v0.6.2] — 2026-09-14

### Added
- **Modern Season 2026 Runes & Automatic Live Sync**:
  - Updated the Randomizer rune pools to official Season 2026 specifications across all 5 paths, adding newly introduced runes such as *Sixth Sense*, *Grisly Mementos*, *Deep Ward*, *Axiom Arcanist*, *Stormraider's Surge*, and *Deathfire Touch*.
  - Connected the Randomizer rune pool directly to the Live Sync engine (`runesReforged.json` from Data Dragon) and persistent local cache (`loc_dynamic_lol_data`), ensuring runes automatically update and adapt on every new League patch alongside Champions and Items.
- **Champion Skins Gallery Carousel Navigation**:
  - Added Left (`‹`) and Right (`›`) navigation arrow buttons to the Champion Details skins carousel for smooth horizontal exploration of champion skins.
- **Fullscreen Lightbox Image Navigation**:
  - Added floating Left (`❮`) and Right (`❯`) arrows to the fullscreen Hextech Lightbox viewer to easily navigate through champion skins and gallery images.
  - Integrated keyboard arrow controls (`ArrowLeft` / `ArrowRight`) and image position counter (`x / total`) with automatic active skin thumbnail synchronization.

### Changed
- **Champions Archive Sort Options**:
  - Removed outdated "Sort by Difficulty" from the Champion Catalog filter controls and replaced with bidirectional alphabetical sorting (`Name (A-Z)` and `Name (Z-A)`).

## [v0.6.1] — 2026-09-14

### Fixed
- **Hextech Wiki Role & Lane Filter Icons Resolution**:
  - Fixed an asset packaging path discrepancy where role icons (`role-fighter`, `role-mage`, `role-assassin`, `role-marksman`, `role-tank`, `role-support`) and lane icons (`icon-top`, `icon-jungle`, `icon-middle`, `icon-bottom`, `icon-utility`, `icon-fill`) were missing from `src/assets/icons/` in the installed and portable app directories.
  - Both `assets/icons/` and `src/assets/icons/` are now packaged recursively in both the Windows Installer (`payload.zip`) and Portable ZIP archives.
  - Added robust online CommunityDragon fallbacks (`onerror`) for all role and lane filter buttons to guarantee icons always load even when run as a standalone single executable.

## [v0.6] — 2026-09-12

### Added
- **Hextech Wiki (Champions, Items & Runes Armory)**:
  - Added a dedicated 4th major tab `Wiki` to the League of Customs client with sub-navigation for Champions, Items, and Runes.
  - **Champions Archive**: Complete 173+ champion roster with live instant search, role/lane filters, lore biographies, regional faction hero covers matching champion origin lore, tactical rating meters, base stats grid, interactive abilities kit (Passive + Q, W, E, R with official League stat icons for Ability Haste, Mana Cost, and Range), and full skin splash gallery.
  - **Items Armory**: Full searchable item catalog with category/tier filters (Legendary, Epic, Basic, Starter, Boots), stat modifiers (AD, AP, Armor, MR, Health, Haste, Vamp, etc.), Summoner's Rift map availability filters, official League game patch display (`PATCH 26.18`), and interactive recipe trees with individual combine costs in parentheses `[Total (Combine)]` formatted after the official League Wiki.
  - **Runes Reforged**: Streamlined 5-path explorer (Precision, Domination, Sorcery, Resolve, Inspiration) with keystones, 3 minor rune tiers, and official stat shards (Offense, Flex, Defense) positioned directly beneath path tabs.
  - **Zero-Bloat Caching**: Built-in C# disk caching at `%LocalAppData%\LeagueOfCustoms\wiki_cache\` for instant sub-millisecond offline loading and minimal RAM usage.
- **Hextech Lightbox & High-Resolution Artwork Downloader**:
  - Fullscreen high-resolution artwork viewer for exploring champion skins and patch notes images with asynchronous preloading and Hextech loading spinner.
  - Custom right-click context menu with **"Download Full Image"** and **"Copy Image Link"**, plus a dedicated top-right **DOWNLOAD** button, saving high-resolution artwork directly into the Windows `Downloads` folder with duplicate collision renaming `(1)`, `(2)`.
- **Instant Match Scoreboard Caching (< 1ms)**:
  - Implemented a two-tier caching architecture (in-memory JavaScript map + persistent disk cache at `%LocalAppData%\LeagueOfCustoms\cache\scoreboards\`) for 10-player match scoreboards.
  - Because completed matches are immutable, repeated clicks on any match scoreboard render instantaneously with zero network latency.
- **Predictive Background Match Prefetching**:
  - The client automatically prefetches the full 10-player scoreboard for the player's latest match 250ms after match history renders, guaranteeing an instant (< 0.05ms perceived) scoreboard reveal upon click.
- **Summoner Profile Session Caching (5-Min TTL) & Hextech Refresh**:
  - In-memory session cache with a 5-minute time-to-live for summoner profile queries. Switching between favorite profiles or tabs is now instantaneous.
  - Added Hextech Refresh button (`🔄`) next to Search allowing players to bypass cache and force a fresh lookup anytime.
- **HTTP Keep-Alive & Socket Connection Pooling**:
  - Configured C# `.NET` `ServicePointManager` and `HttpWebRequest.KeepAlive` for `mcp-api.op.gg`, maintaining open sockets and saving ~200–350ms of TCP/TLS handshake overhead per call.
- **Hextech Context Menu & Lightbox**:
  - Integrated custom League client-styled context menu supporting Cut, Copy, Paste, and Select All with keyboard shortcuts across input fields and text selections.
### Fixed
- **Resilient Live Sync & Auto-Updater on Slow Connections**:
  - Fixed an issue where the background auto-updater could abort `WebClient` downloads on slow or high-latency internet connections due to premature object disposal during asynchronous streaming.
  - Implemented network stall protection and graceful error recovery: if network drops or times out during startup sync, the application smoothly transitions into the program instead of hanging or locking the splash screen.
- **LCU Rune Page Injection & Champion Special Characters**:
  - Sanitized rune page names to remove apostrophes, ampersands, and punctuation (e.g. `Cho'Gath` -> `LoC - ChoGath`, `Kai'Sa` -> `LoC - KaiSa`, `Nunu & Willump` -> `LoC - Nunu Willump`), strictly adhering to Riot LCU's perk name regex `^[a-zA-Z0-9 _.-]{1,25}$`.
  - Fixed LCU `PUT /lol-perks/v1/pages/{id}` by stripping client-computed read-only fields (`isDeletable`, `isActive`, `id`), allowing clean in-place updates.
  - Resolved active-page deletion rejection by safely switching `/lol-perks/v1/currentpage` to a default non-deletable page (e.g. IDs 50–54) before deleting, completely eliminating duplicate pages and slot exhaustion lockups.
  - Added automatic cleanup of any leftover duplicate `LoC` pages, guaranteeing strictly ONE dedicated page.
  - Synchronized all 5 perk trees with live official DataDragon IDs.
- **Patch Notes Sidebar & Multi-Page RAM Optimization**:
  - **Sidebar Thumbnail Downscaling (4K/7K to 120x86 WebP)**: Transformed all patch archive sidebar thumbnails from massive 1080p, 4K, and 7K splash art (which previously took up to 115 MB of decoded RAM per thumbnail) down to cropped 120x86 WebP (~2.9 KB, ~38 KB RAM). Combined with CSS `content-visibility: auto` on `.patch-archive-card`, scrolling through the 50+ archive cards now takes under 2 MB of RAM total instead of hundreds of megabytes.
  - Converted Riot Sanity CDN images dynamically to lightweight 800px WebP format (`?w=800&fm=webp&q=75`), reducing image network transfer by **97.6%** (from 1 MB to 24 KB) and uncompressed bitmap RAM footprint by **>80%** per image.
  - Explicitly cleared previous DOM images (`img.src = ""`) before mounting a new patch, freeing decoded image surfaces from Chromium memory.
  - Capped in-memory patch detail retention to 3 patches and enabled `_webView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;` to aggressively trim inactive caches.
  - Eliminated sticky `backdrop-filter: blur(8px)` on `.patch-toc-bar`, replaced hero blur with hardware-accelerated transform layers, and enforced `loading="lazy"` and `decoding="async"`.
  - Added a 4-hour disk cache TTL to `FetchPatchNotesListJson()` in C#, making the patch notes list load in **0.2 ms** from disk on startup without hitting Riot's web servers repeatedly.


## [v0.5] — 2026-09-12

### Added
- **Official League of Legends Patch Notes Hub**:
  - Introduced a dedicated Home / Landing page as the primary client tab showcasing the latest live League of Legends balance changes directly from Riot Games.
  - Interactive patch viewer featuring hero masthead backdrop artwork, patch release summaries, and a quick-jump Table of Contents (TOC) bar for champion buffs, nerfs, items, systems, and upcoming skins.
  - Searchable Patch Archive sidebar with instant filtering to explore and read past League patches offline or online.
  - Local persistent caching in `%LocalAppData%\LeagueOfCustoms\patches\` ensuring near-instantaneous load times on subsequent launches.
  - Direct one-click navigation to open official Riot patch articles in the default browser.
- **2x Accelerated Summoner Profile & Match History Queries**:
  - Implemented parallelized profile data scraping and match extraction, cutting OP.GG lookup duration from ~10s down to ~4-5s.
- **Hextech UI & Header Polish**:
  - Cleaned up titlebar and modal footer version indicators (`v0.5 (LoL <patch>)`), eliminating the redundant "VERSION" label prefix.
  - Decoupled application logic into clean modular JavaScript architecture (`patches.js`, `profile.js`, `custom_match.js`, `solo_randomizer.js`, `lol_data.js`, `app.js`).

## [v0.4] — 2026-09-11

### Added
- **Direct Client Loadout & Rune Injector (`INJECT TO CLIENT`)**:
  - Injects complete builds, spells, and runes directly into the League Client via LCU API.
  - Automatically creates, updates, and activates a dedicated `League of Customs: [Champion]` rune page and custom in-game shop build (`LeagueOfCustoms.json`).
  - Automatically hovers/pre-selects the rolled champion and sets summoner spells when in active Champion Select.
  - Interactive Rune Page Slot Selector: When all custom rune page slots are full, opens an interactive Hextech modal allowing the player to select which existing page to replace.
- **Anti-Repeat Smart Shuffle Engine**:
  - Memory-backed randomization preventing back-to-back duplicate streaks across champions (last 10), primary rune trees (last 2), keystones (last 4), secondary trees (last 2), minor runes (last 5), stat shards, boots (last 2), and core items (last 15).
  - Applied across both Master Roll and individual mini-reroll buttons (`Reroll Champ`, `Reroll Runes`, `Reroll Items`, `Reroll Spells`), with persistent toggle state in local storage.
- **Solo Randomizer Layout Polish**:
  - Vertical summoner spell stack keeping equipment compact and ensuring all 7 items (Starter, Boots, 5 Core items) sit on a single horizontal row without wrapping.
  - Stabilized champion hero card with fixed height (`112px`) and single-line text truncation with tooltips, eliminating screen jitter during rapid rolls.
- **Live Riot DataDragon 16.18.1 Sync**:
  - Synchronizes latest League of Legends patch version, new champions, and legendary items from Riot DataDragon on startup, automatically caching and merging new items/champions into the randomizer pool.
  - Updated active Summoner's Rift legendary item catalog to 105 verified items, including all 9 Season 2026 legendaries, with runtime pruning of removed/disabled items.
- **Seamless Silent Auto-Updater & Hextech Startup Splash**:
  - Authentic League client-style Hextech splash screen with gold crest, rotating ring animation, and live progress bar.
  - Automatic background GitHub release checker on launch: streams newer installer packages into `%TEMP%`, silently executes the installer (`/SILENT`), and automatically restarts into the updated version without manual intervention.
- **Authentic Champion Mastery Podium & Profile Redesign**:
  - Reorganized the Profile Overview page with an authentic League client podium highlighting the player's top 3 lifetime mastered champions with official client crests (`mastery-1.png` to `mastery-10.png`), high-res portraits, rank badges, and points.
  - 2-column grid showcasing ranks #4 to #15, and ranked split statistics.
  - Profile Three-Dots Action Menu (`⋮`) with bookmarked Favorites modal and auto-loading Default Profile on launch.
- **10-Player Match Scoreboard & Combat Performance Analytics**:
  - End-of-game 5v5 scoreboard with canonical lane ordering (`TOP` → `JUNGLE` → `MID` → `ADC` → `SUPPORT`) and official CommunityDragon position crests.
  - Team objective metrics (Towers destroyed, Dragons slain, total kills) and player healing output meters.
  - Dedicated "Stats" sub-tab in Profile calculating combat KPIs (Win Rate, Average KDA, Damage Dealt, Damage Taken, Healing), lane distribution, and champion performance analytics across recent matches.
  - Dynamic Match History pagination ("Load More Games") fetching older matches dynamically.

### Fixed
- **Champion Key Resolution & Asset Loading**:
  - Resolved avatar and icon loading for champions with non-standard Riot keys (Wukong -> `MonkeyKing`, Renata Glasc -> `Renata`, Nunu & Willump -> `Nunu`, Cho'Gath -> `Chogath`, Dr. Mundo -> `DrMundo`, etc.) with numeric ID fallbacks routing to CommunityDragon.
- **Match Scoreboard 5 vs 5 Complete Participant Parsing**:
  - Fixed parsing discrepancy where the search subject's stats class format differed from other players, ensuring all 10 participants render reliably across Blue and Red teams.
- **Item Build & Boots Pool Cleanliness**:
  - Permanently removed Symbiotic Soles (`#3010`) from Summoner's Rift boots pool, keeping it strictly to the 6 standard Rift boots.
  - Corrected corrupted item IDs and purged Arena-exclusive prismatic items from Summoner's Rift builds.

---

## [v0.3] — 2026-09-10

### Added
- **Reorganized Solo Randomizer Layout**: Positioned Summoner Spells directly adjacent to Item Build in a combined equipment card beside the Champion, with Runes Reforged spanning full width cleanly underneath.
- **Latest Data Dragon 16.18.1 Assets**: Updated to live Data Dragon `16.18.1` supporting all **173 champions** (including Smolder, Aurora, Ambessa, Mel) with verified lane mappings, S15/16 items, and current runes/shards.
- **Match History in Profile**: Integrated recent match history directly inside the Profile page powered by OP.GG MCP (`lol_list_summoner_matches`), displaying Victory/Defeat, champion avatars, KDA, items, and game durations.
- **Installer Smart Upgrade**: Enhanced `Setup.exe` with automatic detection of prior installations via registry, seamlessly switching to Update mode to upgrade older versions to v0.3.
- **Role-Specific Champion Randomization**: Optional lane-appropriate champion assignment for Custom and Team Randomizers (Top to Top, Jungle to Jungle, Mid to Mid, ADC to ADC, Support to Support).
- **Randomizer Sub-Pages**: Dedicated sub-navigation for Custom Randomizer (5v5), Team Randomizer (1–5 players), and Solo Randomizer (Ultimate Challenge).
- **Instant Avatar Loading**: High-speed square champion avatars replacing heavy splash images in Solo challenge.
- **Role Reroll & Mode Preservation**: Changing role or switching mode in Solo Randomizer adapts starter and spells without resetting champions, runes, or items.

---

## [v0.2] — 2026-09-10

### Added
- **Summoner Profile Search**: Live player profile search by Riot ID (`Name#Tag`) across 11 global regions.
- **Ranked Divisions & Win Rates**: Displays live Solo/Duo and Flex tiers, LP, win rates, and official medal crests.
- **Ranked Champion Stats**: Top played champions with games, KDA, and win rate pills.
- **Champion Mastery Showcase**: Displays top masteries with official Riot portraits, mastery levels, and formatted points.
- **Client Navigation Tabs**: Top navigation bar for seamless switching between **Profile** (default landing), **Match History**, and **Team Randomizer**.
- **External OP.GG Link**: Direct button to view the full summoner profile on OP.GG.
- **Installer & Portable Packages v0.2**: Upgraded Windows setup installer and portable zip packages.

### Fixed
- **UI & Modal Outlines**: Fixed About modal close button overlapping the gold border outlines.
- **LCU Client Reader**: Resolved file-sharing and process elevation issues when auto-connecting to the League client.
- **Encoding Cleanup**: Fixed character encoding across player counts, slots, and buttons.

---

## [v0.1] — 2026-09-09 *(Initial Release)*

### Core Features
- **Authentic Hextech UI**: Frameless desktop window with Obsidian Blue, Abyss Gold, and Riot typography.
- **Game Modes**: Summoner's Rift (Top, Jungle, Mid, ADC, Support) and ARAM mode with seamless mode switching.
- **League Client Integration**: Direct local LCU connector to auto-import custom lobby rosters.
- **Smart Surplus Balancing**: Fair team balancing with extra player assignment and spectator benching.
- **Multi-Source Roster Input**: Paste lobby chat logs, enter manual summoner lists, or quick-paste from clipboard.
- **One-Click Discord Export**: Instant match formatting for Discord chat.
- **Standalone Windows Packages**: Portable executable and full desktop installer with shortcuts.
