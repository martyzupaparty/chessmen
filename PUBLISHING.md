# Publishing chessmen: chess review on the Chrome Web Store

## What's ready

| File | What it's for |
|---|---|
| `dist\chess-review-1.4.0.zip` | The file you upload. Make it again after any change with `build-extension.ps1` (below). |
| `dist\chess-review\` | The same files unzipped, to try the store version in your own Chrome first. |
| `store-assets\` | Store icon (128×128), three screenshots (1280×800) and the small promo tile (440×280). |
| `PRIVACY.md` | The privacy policy. The store needs it at a public web address (step 1). |
| `LICENSE.txt`, `THIRD-PARTY-NOTICES.txt` | The licence (GNU GPL v3) and credits. These are needed because the Stockfish engine is GPL v3. Both are inside the zip. |

To build the zip again (run in this folder):

```powershell
powershell -ExecutionPolicy Bypass -File build-extension.ps1
```

## Steps (these need your Google account)

1. **Put the privacy policy online.** The simplest way is a public GitHub repository with this folder. The repository then also holds the source code, which suits the GPL, and the link to `PRIVACY.md` is your privacy-policy address. Any public page you control also works, such as Google Sites.
   Leave out `dist` (it's built from the rest).
2. **Try the store version once.** Open `chrome://extensions` and turn on *Developer mode*. Remove any earlier copy you loaded before (it may still be called chessmen), so you don't get two Review buttons on chess.com. Then click *Load unpacked* and choose `dist\chess-review`.
3. **Register as a developer** at <https://chrome.google.com/webstore/devconsole>:
   - Sign in with the Google account you want to publish under. Its email can't be changed later.
   - Accept the developer agreement and pay the one-time registration fee; the page shows the amount.
   - Under *Account*, set the publisher name and a contact email, and verify that email. This contact email is shown on your store page.
   - If it asks whether you are a *trader*: a free extension you make no money from is usually *non-trader*.
4. **Add the extension:** *Items → New item*, then upload `dist\chess-review-1.4.0.zip`.
5. **Store listing tab:** fill it in with the text below, and upload the files in `store-assets\`.
6. **Privacy tab:** use the answers below.
7. **Distribution tab:** *Free*. Set visibility to *Public*, or *Unlisted* if you want to share the link with a few people first. Choose all regions.
8. **Submit for review.** You'll get an email when it's approved or if the reviewers have questions.

**Updating later:** raise `"version"` in `manifest.json` (for example to 1.4.1), run the build again, then on the item's *Package* page upload the new zip and submit it.

## Before you submit

- **Its own look.** chessmen no longer copies Chess.com's Game Review. It has:
  - its own name, chessmen: chess review, everywhere;
  - a violet-and-slate theme and a lavender board;
  - rounded-square grade badges with their own colours and icons;
  - its own logo, a magnifying glass over a chessboard.

  The source of the logo is `icons\logo.svg`. Keep it that way in future changes: store policy forbids imitating another company's product.
- **Keep the Stockfish source available.** The GPL requires the engine's source to stay available as long as you distribute it. `THIRD-PARTY-NOTICES.txt` points to nmrugg/stockfish.js on GitHub. To be safe, fork that repository to your own GitHub account (one click), so a copy stays available even if the original changes.

## Store listing text

**Name:** chessmen: chess review (comes from `manifest.json`)

**Summary** (comes from `manifest.json`): Review your chess games with Stockfish 18, right in your browser.

**Category:** Games, or Education.

**Language:** English

**Description:**

```
chessmen: chess review analyses your chess games with the Stockfish 18 chess engine, running entirely in your browser. No account, no subscription, no limit on how many games you review.

• Load your games: type a Chess.com or Lichess username, paste a PGN, or open or drop a .pgn file.
• On Chess.com, a Review button appears once a game is over: one click opens it in chessmen.
• Every move is graded, from brilliant and best to inaccuracy, mistake and blunder, with an accuracy score for each player and an evaluation graph.
• A coach explains each move and shows the engine's best move and line.
• Retry your mistakes: go back to the position and find a better move yourself; the engine checks it.
• Play your own lines on the board and see the engine's evaluation as you go, even past the end of the game: see how it could have gone on after a resignation or a timeout.
• Draw arrows of a piece's possible moves on the board (right-click and drag) to think through your options.
• Opening trainer: the opening mistakes from your own games become flashcards, repeated on a spaced-repetition schedule until you find the right move. Export your cards to keep a backup or move them to another browser.

Private by design: the engine runs on your computer, and your games, analyses and trainer cards stay in your browser. chessmen only connects to Chess.com and Lichess, to download the games you ask for.

Fair play: the Review button only appears after a game has ended. chessmen never shows analysis during a game.

chessmen is free software under the GNU GPL v3, built on Stockfish and chess.js. It is not affiliated with Chess.com or Lichess.
```

**Screenshots** (upload in this order):

1. `screenshot-1-review.png`: a move graded brilliant, with the coach, the graph and the move list.
2. `screenshot-2-summary.png`: the summary, with accuracy and grade counts.
3. `screenshot-3-trainer.png`: an opening-trainer card.

All three use Morphy's 1858 "Opera Game", so no real player's account appears.

**Store icon:** `store-icon-128.png`. **Small promo tile:** `promo-tile-440x280.png`.

## Privacy tab answers

**Single purpose:**

```
chessmen: chess review analyses the user's chess games with the Stockfish engine, running in the browser, so they can review their moves and practise their opening mistakes.
```

**Host permission justification** (for the content script on www.chess.com):

```
On Chess.com game pages, chessmen shows a "Review" button after the game has ended. To know when that is, it checks the status of the game on the page with chess.com (when the page opens, when the game-over dialog appears, and every 30 seconds while a game is in progress and the tab is in view). When the user clicks the button, the extension reads that game's moves, clock times and player names from chess.com and opens them in the chessmen page. It reads nothing else on chess.com and sends nothing to any other server.
```

The extension asks for no other permissions. If the dashboard lists anything else, the uploaded zip isn't the current build.

**Remote code:** *No, I am not using remote code.* All code, including the Stockfish engine (WebAssembly), is inside the package.

**Data usage:** tick none of the data types. Nothing is sent to you or to any server you run. The only requests go to Chess.com's and Lichess's public APIs, for games the user asks for, and the privacy policy says so. Then tick the three certifications.

**Privacy policy URL:** the public address of `PRIVACY.md` from step 1.

**Test instructions for the reviewers** (optional field):

```
No account or login is needed. Click the toolbar icon to open chessmen. On the "PGN / File" tab, paste any PGN and click Analyze, or on the Lichess or Chess.com tab type any public username and click "Find games", then click a game. To see the Chess.com button, open any finished game at https://www.chess.com/game/live/<id>: a "Review" button appears at the bottom right.
```
