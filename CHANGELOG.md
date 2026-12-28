# Changelog

Notable changes to GH Arcade, newest first. The site deploys from `main` on every push, so there are no version numbers; entries are grouped by the date they reached `main`. The [roadmap](README.md#roadmap) lists what is planned.

## 2026-12-28

### Added

- Hub: Share today's results copies or shares a line with every daily played today and its score, with a link to the arcade. It shows once you have played one.

### Fixed

- A two-player TURNS match counts toward the games played in the Trophies panel and the Insert Another Coin trophy, as a versus match does.

## 2026-12-27

### Added

- Neon Pong, Neon Snake and Star Siege: choose PHONES on the title or pause screen to add a phone for either player or both. Player 1 can also play solo, against the CPU or in a daily challenge. Off until the site names a pairing service in `shared/phone-host.ts`.
- Hub: several filters can be on at once, and only games that match all of them are shown. On a gamepad, LB and RB go along the filters and A turns one on or off.
- Shared result links include the score to beat (`?beat=<score>`), shown on the menu and as the outcome on the game-over screen for one run without affecting saved records.
- Hub: a Not played filter, a line with games to try next based on what you play most, and a Surprise me button that opens one you have not played. The trophy for playing every game shows how far you are.
- Hub: the cards of Neon Mines and Neon Nonogram show Continue while an unfinished board is saved, and open on it.
- Neon Breakout: share a level from the editor as a link with SHARE. Opening a link loads the level to play or edit without overwriting your saved level unless you choose to replace it, and a bad link shows a message on the menu.
- Drift Rig has a Daily mode: the same asteroid field and the same enemies for everyone on a given date, with its own best, streak and shared link.
- Drift Rig: Share and your place in the top five on the end screen, a way back to the menu, and a Settings page in the pause menu with volume, sound, colors, rumble, speed and the touch controls.
- Neon Pinball and Neon Echo have a TURNS mode for two players on one device: each plays a run, passing the controller, and the higher score wins. Turn runs do not change high scores, dailies or trophies.
- Settings: a Game controls section where the keys and gamepad buttons that only one game has can be changed and reset, such as Neon Stack's rotate and hold or Neon Pinball's flippers. The games' help text follows.
- Star Siege: co-op works by touch. Each half of the screen steers and fires its own cannon.
- Settings: copy and paste a backup under Your data to move progress between devices without a file.
- Neon Crates has a Daily mode: a new level every day, the same for everyone, made in the browser from the date and proven by the game's own solver. Up to 1,000 points at par, less 50 for each hint, with its own best, streak, past days and shared link. The total of the 15 levels stays as it is.

### Fixed

- Every Phaser game: Enter and Space work on the page's own buttons (Pause, Fullscreen, the rotate hint), and Enter follows the Arcade link, instead of acting in the game.
- Drift Rig: the press that picks an upgrade, resumes or starts a run no longer fires the brake as well.
- Drift Rig: 1, 2 and 3 pick an upgrade with the fire key held and on every keyboard layout, a held arrow key no longer spins the cards, and thrust and fire keys held through a pick keep working.
- Hub: legacy daily scores are folded with one storage scan per page, and changes from another tab redraw the cards only for keys they show.
- Drift Rig: the Sympathetic charge upgrade now hurts the enemies around a breaking rock. Before, it never damaged anything.
- Neon Golf: pausing, losing the window's focus or losing the gamepad while charging a shot cancels it, instead of playing it on resume.
- Drift Rig: enemies no longer appear on screen when the rig is away from the middle of the arena.
- Hub: after Jump to in the Trophies panel, down on a gamepad or Tab goes to that game's links, and the panel's header no longer covers the focused one.
- Game pages can be zoomed by pinching beside the game, and the hub's Trophies buttons are spoken as they read, so voice control finds them.
- Star Siege and Astro Blaster: in a Daily, the mothership and the saucer now come at the same times and from the same sides for everyone, whether or not the earlier ones were shot.
- Star Siege: the aliens march at the same speed on every screen. The last ones used to be about 20% faster on a 144 Hz screen than on a 60 Hz one.
- Snake, Pong and Star Siege: the two-player help names the keys each seat really uses after they are changed on the hub.
- Neon Crates: a level played at full speed counts again after one that was slowed by the speed assist. Before, the next levels recorded no play, score or trophy until you went back to the menu.
- Merging a backup keeps the Breakout level you drew on this device instead of mixing it with the one in the backup.
- Drift Rig: the rig and the field no longer shake on screens faster than 60 Hz or with the speed assist on.
- Drift Rig: a Fullscreen button, as in every other game, and the page's Pause button turns into Resume while the game is paused.
- Sky Guard: blasts still in the air after the last dome falls finish as effects only and no longer add to the score, award spare domes or count toward trophies.
- Drift Rig: its menus follow your own keys and gamepad buttons, the Brake button follows the touch button size, each finger's stick shows where it started, and the colorblind palette works. Haulers no longer have the color of ore.
- Drift Rig: Counterweight says what it does, the hauler is drawn at the size it can be hit, and the pause menu's Sound label follows the mute key. A small mark shows when the sound is off.
- Screen readers: every game page has a heading, a main landmark and a named canvas, and the menus, the pause menu and the results are read out.
- Neon Golf: a second finger no longer changes or fires the shot being aimed. Neon Bubbles: letting go of the mouse outside the canvas now fires, instead of leaving the aim on.
- Hub: the keyboard keeps its place after a key or gamepad button is changed and when the cards are redrawn.
- Neon Crates: restoring a backup keeps the level you pasted last.
- Two-player games: when one gamepad drops out, the other stays with its player, and a new one goes to the seat without a pad.
- Start hints in Neon Breakout and Neon Runner follow rebound keys and use touch wording on touch screens, and the start hints in Neon Breakout and Neon Snake stop blinking when Reduced motion is on.
- Star Siege: head-on shots always cancel, also at low frame rates, and in co-op the aliens aim at both players.
- Neon Stack: a piece can no longer be kept off the stack forever by turning it against the floor.
- Neon Crates: the hint search now stops at a memory cap on large pasted levels and stores less per position.
- The licenses of the libraries and fonts the site uses are published with it, linked at the bottom of the hub.

## 2026-12-26

### Fixed

- Hub: gamepad players can focus and open past Daily replay links in the Trophies panel.
- Runs slowed by the speed assist no longer change the bests, best times and streaks a game keeps for itself, as the settings promise. Records you already have stay.
- Runs slowed by the speed assist count as plays and have their own top five, shown in the Trophies panel and on the game-over screen. Best scores, daily results and trophies stay as they were.
- Neon Mines and Neon Nonogram: a daily link opens on DAILY also when an unfinished board is saved. CONTINUE stays beside it.
- Neon Echo no longer calls a first run a new best when the arcade best is higher, a lost Breakout custom level no longer plays the winner's jingle, Trophy Case counts only real trophies, and choosing B for a gamepad action keeps the settings open.
- The arcade checks each file it saved for offline play against the build before using it, and loads a damaged one again. An update is only saved when every file in it is the right version.

## 2026-12-25

### Added

- Drift Rig: a mining rig with real momentum in an asteroid field. Match speed with a rock to drill it, collect the ore, fit upgrades and hold off a growing swarm. It moved here from its own repository and gained touch and gamepad controls, a pause menu, sound, best scores and four trophies. It is the first game here that runs on three.js instead of Phaser.

## 2026-12-20

### Added

- Hub: open trophies directly from a game card or jump between games in the Trophies panel.

### Fixed

- Cycling the speed setting while paused no longer disqualifies a run played entirely at full speed, and a full-speed rematch is not marked assisted by the previous match.

## 2026-12-07

### Fixed

- Neon Mines and Neon Nonogram: keep this device's unfinished board intact when merging a backup instead of splicing fields across devices.
- PauseController: pause running games when the browser tab or window becomes hidden (`Phaser.Core.Events.HIDDEN`), preserving the clock in Neon Mines and Neon Nonogram.

## 2026-12-04

### Added

- Hub: a search box finds games by title, description or tag as you type. Press / to jump to it and Esc to clear it.
- Hub: a game added in the last 30 days carries a New marker until you have played it.
- Neon Golf: hot-seat stroke play for 2 to 4 players on one device. Each player holes out in turn, the scorecard shows everyone, and the fewest strokes wins.
- Neon Breakout and Neon Maze have a Daily mode: the same power-up drops in Breakout and the same chaser choices in Maze for everyone on a given UTC date, each with its own result and streak.
- Hub: the Trophies panel links each game's earlier daily results, and the days you missed in the last week, to a replay of that day's challenge. Replays do not count toward today's result or the streak.
- Hub: the daily line shows how many of today's daily challenges you have played and links the ones still waiting. Three new arcade trophies reward daily play: 25 dailies, 5 games' dailies in one day, and a 7-day streak.
- Neon Crates has a hint: press H, LB on a gamepad or the HINT button to see which crate to push next and which way, or to learn that the position can no longer be solved. A solve that used a hint does not earn the par trophy.
- Neon Crates plays your own levels: choose CUSTOM LEVEL on the level select and paste one in standard box-pushing notation. It says why a level is rejected, and keeps your best for each.
- Neon Pinball has a second table, Cascade: pick Classic or Cascade on the menu. Cascade has sloping lanes and a diagonal run of bumpers. Both tables share one best score.
- Neon Breakout has a level editor: pick EDITOR on the menu, paint bricks of 1 to 3 hits with mouse, touch, keyboard or gamepad, then play your level. Custom levels do not count for best scores or trophies.
- Game speed assist: slow every game to 85% or 70% from Settings on the hub or a game's pause menu. A slowed run is marked as an assist run and sets no best scores, daily results or trophies.
- Neon Mines and Neon Nonogram keep an unfinished board when the page closes: the menu offers CONTINUE, with the time already played. A daily board is offered only on its own day.
- Neon Stack has a TURNS mode for two players on one device: each plays a run, passing the controller, and the higher score wins. Turn runs do not change high scores, dailies or trophies.
- Two-player modes: each player's keys can be changed in Settings under Player 1 / Player 2 keys, and put back to the defaults.

### Changed

- The clocks in Neon Mines, Neon Nonogram and Neon Match's Timed mode keep real time on a slow device. Before, they ran slow whenever the frame rate dropped below 20 frames a second.
- Neon Nonogram's help says the clock starts with your first cell.
- Neon Echo keeps a best score for Classic and for Blitz, which score on different scales. Neon Four's win trophies now need the normal or hard CPU, as in Pong and Tanks; trophies already earned are kept. Neon Glide hides BEST until you have one.
- Neon Four's hard CPU thinks about ten times faster and spreads its thinking across frames, so slow phones no longer freeze during its turn.

### Fixed

- Neon Stack: tapping soft drop no longer plunges the piece many rows. Before, the first frame of a soft drop spent the gravity time saved up since the last row, which at low levels could carry the piece to the floor.
- Neon Pong: a ball at top speed no longer passes through a paddle on a slow frame.
- Gamepad: a button still held when a new screen opens no longer counts as a fresh press. Choosing MAIN MENU from the pause menu with A now stays on the menu, RESTART no longer starts the run with a jump or a shot, and Neon Four no longer drops a disc you did not aim.
- Star Siege: the aliens' first shot of a run no longer depends on the run before it (which also made Daily runs differ), a shot in flight no longer scores after the game is over, and fast shots no longer pass through the last thin rows of a shield.
- Astro Blaster: a Daily wave's rocks no longer drift out of step between players when a rock would have appeared next to the ship.
- Neon Glide: on touch, lifting a second finger no longer cuts the thrust while the first is still held.
- Neon Tanks: a tap near your tank no longer fires with the previous aim. A shot needs a drag that moved the barrel.
- Neon Golf: wall bounces make their sound and rumble from the first stroke of every hole, not only the first hole.
- Neon Mines: a number you open shows at once, even while an earlier flood is still playing out.
- Neon Breakout: the paddle no longer stays squashed when two balls hit it close together.
- Merging a backup unlocks Trophy Case when the two saves hold ten trophies between them.
- A backup no longer includes a saved value a restore would refuse, which made the whole file unusable. A damaged key binding in saved settings falls back to the default key.
- A shared daily link is good for the visit it opened: after a run from it, choosing DAILY on the menu plays today's challenge instead of the linked day again.
- Hub: the Trophies count and the cards update when progress changes in a game you return from or in another tab.
- Restoring or merging a backup refuses a file far too large to be one, instead of freezing the page while reading it.
- Neon Runner: on touch, a quick swipe down slides at once instead of starting with a hop.
- Choosing SHARE with a gamepad no longer ends in an error. When the browser will not share or copy, a small panel shows your result and link with a Copy button; B or Esc returns to the options.
- A first visit to the arcade no longer downloads the game card pictures twice.

## 2026-12-03

### Added

- **Neon Circuit:** a wire-rotation puzzle. Turn the tiles until power from the source reaches the whole board; boards grow from 5x5 to 12x9 against a clock that gains time with each solve. Has a Daily mode.
- **Neon Four:** the classic four-in-a-row board game. Drop discs into a 7 by 6 grid against the CPU at three strengths, where each win scores more the fewer discs it took and the run lasts until the CPU beats you, or play a friend on one device, first to 3 games.
- **Neon Echo:** a sequence memory game. Four pads in a diamond, each with its own color, note and shape, play a growing pattern to repeat before the timing ring drains. Classic (3 lives), Blitz (a new pattern every round, 1 life, double points) and a Daily pattern.
- **Sky Guard:** a defense shooter. Fire bursting shots from a central spire to stop meteors, splitters, darts and a meteor-dropping carrier before they reach your five domes, chaining blasts for a rising multiplier. Has a Daily mode.
- **Neon Nonogram:** picture-logic puzzles in 5x5, 10x10 and 15x15 that always solve by logic alone with no guessing, with drag painting, clue feedback, a best time per size and a daily puzzle.
- **Neon Glide:** a one-button cave flyer. Hold to thrust through an endless cavern that narrows and speeds up, dodge spikes, blocks and sliding gates, and chain orbs for a multiplier of up to x8. Has a Daily mode.

## 2026-11-18

### Added

- Links to the arcade and to each game now show a preview when shared: the game's title, description and screenshot (a grid of games for the hub). Every page also has a meta description and a canonical URL for search engines.
- A missing or mistyped address on the site shows an arcade-style "No cabinet" page with a link back to the hub, instead of GitHub's generic 404.

### Fixed

- A new version of the arcade now takes over as soon as it has downloaded: the hub reloads into it and says "Arcade updated", and a game in progress says the update loads next time. Before, an update waited until every arcade tab and the installed app were closed.

## 2026-11-16

### Added

- Neon Crates turns a crate pink and shows an undo prompt when a push leaves it where it can never reach a target.
- Neon Match has a Daily mode: a Moves game on the same boards for everyone on a given UTC date, with its own result and streak.

### Changed

- The arcade's fonts are served from the site itself instead of Google Fonts, so pages make no requests to any other host and the fonts work offline from the first visit.

## 2026-11-15

### Added

- Seven new games:
  - **Neon Lander:** land a thrusting lander on a pad over rough terrain, with gravity, pad width and wind getting tougher each stage. Has a Daily mode.
  - **Neon Mines:** clear a minefield from number clues on easy, medium or hard boards, with a best time for each and a daily board.
  - **Neon Golf:** nine mini golf holes with sand, water, boost pads and sliding blockers.
  - **Neon Crates:** 15 box-pushing puzzles with undo, a par for each level and a level select.
  - **Neon Match:** a match-3 with line and bomb gems, in Timed and Moves modes.
  - **Neon Bubbles:** a bubble shooter with bank shots, dropping clusters, a creeping ceiling and a Daily mode.
  - **Neon Tanks:** an artillery duel on destructible terrain, against the CPU at three difficulties or two players on one device.
- "Reset best scores" in Settings also clears the per-mode bests in Neon Match and the best times in Neon Mines.

- Astro Blaster and Star Siege have a Daily mode: the same rocks and saucer in Astro, and the same alien fire and mothership in Siege (solo), for everyone on a given UTC date.
- A shared daily result links to its day, so a friend who opens it after midnight UTC still plays the same board. An earlier day plays as a challenge that does not count toward today's result or your streak.
- Neon Pong: EASY CPU and HARD CPU modes beside VS CPU. The Table Champion and Clean Sheet trophies need the normal or the hard CPU.
- After your first finished run, the arcade asks the browser to keep saved progress when the device is low on space. Settings, under "Your data", says whether it is protected.

### Changed

- Hub: resetting trophies or best scores and restoring or merging a backup ask for confirmation in the page, so a gamepad can answer. Cancel is selected first.
- The daily challenge label looks the same in Neon Hop, Neon Runner, Neon Snake and Neon Stack: the date, and your best for the day under it.
- Node 22.13 or newer is required (it was 22.12), and pull requests are checked on Node 22.13 as well as Node 24.

### Fixed

- The pause menu's SOUND label updates immediately when Mute is pressed.
- Neon Maze: being caught on the same tick as eating the last dot now costs a life instead of clearing the level.
- Restoring or merging a backup that cannot be saved (for example when the browser is out of room) puts back what was on the device instead of leaving it wiped.
- Settings warns when the key or gamepad button chosen for Pause or Mute already does something in a game (the flippers in Neon Pinball, hold in Neon Stack, fire in Astro Blaster).
- A daily challenge that ends on 0 points now counts as played: the hub stops offering it and the streak carries on.
- The average in the Trophies panel no longer counts two-player matches, which have no score.
- Resetting trophies or restoring a backup now sticks when a game is open mid-run in another tab.
- Touch: tapping RESUME no longer makes the hopper hop in Neon Hop or moves the paddle in Neon Pong.
- Neon Snake: the daily challenge starts with the same first food for everyone, including after PLAY AGAIN or an earlier run on the page.

## 2026-11-14

### Added

- A game's address can name a menu mode: `games/stack/?mode=daily` opens the menu with DAILY selected. Hub cards use it while today's daily challenge is unplayed, and a shared daily result links to it.
- Neon Snake has a Daily mode as well: food and bonus stars follow the same sequence for everyone on a given UTC date.
- Hub: the Settings and Trophies panels can be worked with a gamepad. Up and down move between controls and scroll the panel, left and right change a slider, A presses a button or ticks a box, and B cancels a key that is waiting to be rebound.
- Games pause themselves when a gamepad disconnects, as they do when the tab loses focus.
- The screen stays on while a run is in progress, so playing with a gamepad no longer lets a phone or laptop dim or lock mid-game. It is free to sleep again on pause, on the menu and at game over.
- Hub: a line says how long until the next daily challenge (it changes at midnight UTC), and an open hub moves its Daily chips on to the new day by itself.
- Gamepads rumble on impacts (crashes, lost lives, line clears) in every game, on gamepads and browsers that support it. In two-player games only the player it happened to feels it. Settings and the pause menu have a switch for it.
- Neon Maze has a second maze layout. Levels alternate between the two, and CONTRIBUTING.md explains how to add more.

## 2026-11-13

### Added

- Installed app shortcuts open the first four featured games directly, following the game registry's order.
- Neon Hop and Neon Runner have a Daily mode too: the same traffic, river and bonus orbs in Hop, and the same course in Runner, for everyone on a given UTC date.
- The on-screen touch options are available in the pause menu's settings too.
- Gamepad buttons can be remapped in Settings, for every action that already had a rebindable key. The change applies to each player's gamepad.
- A SHARE option on the game-over screen: it hands the game, the score and (for a daily run) the date to the browser's share sheet, or copies them.
- Hub: games with a daily challenge have a `daily` filter and show today's result on their card; the Trophies panel lists recent daily results and the current streak.
- Settings can merge a backup into what is on the device, keeping the trophies and best scores of both, as well as replace it.
- Each game keeps its five highest scores: the game-over screen says when a run made the list, and the Trophies panel shows it with dates.
- Hub: the chosen tag filter is remembered between visits, like the sort order.
- A notice when the browser is blocking saved data, so players know their scores and trophies will not be kept.

### Changed

- The games now run on Phaser 4. Game authors: glows go through `addGlow()` from `shared/ui.ts`, since Phaser 4 replaces `preFX` with filters.

### Fixed

- The Arcade, Pause and Fullscreen buttons no longer cover the corners of the game in windows close to its own shape.
- A rebound Pause or Mute key now works in two-player modes too.
- Neon Pinball: with the left-handed touch layout, holding the left half of the screen launches the ball.
- Menu help text, and Neon Pinball's in-game help, name the keys you chose in Settings instead of the defaults.

## 2026-11-12

### Added

- Settings in the pause menu: volume, sound, reduced motion and colors can be changed without leaving a game, by keyboard, gamepad or touch.
- Neon Stack has a Daily mode: everyone gets the same piece order on a given UTC date, with a best score per day.
- Touch options in Settings (on touch devices): on-screen button size, a left-handed layout and vibration on press.
- Unit tests (Vitest), ESLint and a pull request check.
- A Content-Security-Policy on every built page: the arcade loads only its own files and Google Fonts.
- An ARCADE option on the game-over and match result screens.
- Hub: sort by recently played, most played or name; trophy progress and a last-played marker on each card; average score and lifetime totals in the Trophies panel.
- Settings has a "Your data" section: download a backup of trophies, stats, best scores and settings, restore one, or reset best scores.
- Notices when the arcade is ready to play offline and when it has updated, and install instructions on iPhone and iPad.
- `SECURITY.md`, `CONTRIBUTING.md` and this changelog.

### Changed

- `npm run new-game` scaffolds a game with a menu, a game scene and the shared game-over screen, escapes the title safely, and prints the remaining manual steps.
- The build runs on Node 24; Node 22.12 or newer is required.
- The deploy workflow uses current, SHA-pinned actions with least-privilege permissions, and Dependabot watches npm and GitHub Actions.

### Fixed

- A new version arriving while you play no longer reloads the game mid-run.
- Neon Runner: falling into a floor gap now ends the run.
- Neon Pinball: the right flipper key is `/` instead of `M`, which also toggled mute. Ball 1 of a new game always has its ball save.
- Resuming from the pause menu no longer also performs a game action.
- Two-player games: either player can use the pause menu and the match result screen. Pong and Snake versus matches now count as plays, and Snake versus has a Menu option on touch and gamepad.
- Trophies earned in an abandoned run no longer appear on a later game-over screen.
- Settings and trophies no longer overwrite each other when the arcade is open in two tabs.
- Rebound keys work on "press start" screens, prompts show the current key, and the settings dialog refuses a key that another action already uses.
- Reduced motion follows the operating system until you set it yourself.
- Malformed saved data no longer stops the hub from rendering.
- A game that fails to start shows a message and a link back to the arcade instead of a permanent LOADING label.
- Neon Stack: auto-shift keeps going after tapping the opposite direction.
- Neon Maze: a caught chaser's eyes no longer pass through a wall cell.
- Neon Hop: logs slide in from off screen instead of popping into view.
- Astro Blaster: the next wave no longer starts after game over.

## 2026-09-27

### Added

- The arcade hub with tag filters, thumbnails and saved high scores.
- Ten games: Neon Breakout, Neon Snake, Neon Stack, Astro Blaster, Neon Runner, Star Siege, Neon Hop, Neon Pong, Neon Maze and Neon Pinball.
- Keyboard, gamepad and touch controls, with two-player modes in Snake, Siege and Pong.
- Pause menu, shared game-over screen, trophies and per-game stats.
- Settings: volume, reduced motion, a colorblind-friendly palette and key rebinding.
- Installable PWA with offline play.
