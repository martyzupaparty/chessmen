# chessmen: chess review

Review your chess games with the Stockfish 18 chess engine, running entirely in your browser. No account, no subscription, no limit on how many games you review.

![A move graded brilliant, with the coach, the evaluation graph and the move list](store-assets/screenshot-1-review.png)

## What it does

- **Load your games:** type a Chess.com or Lichess username, paste a PGN, or open or drop a .pgn file.
- **Review button on Chess.com:** once a game is over, one click opens it in chessmen.
- **Every move graded,** from brilliant and best to inaccuracy, mistake and blunder, with an accuracy score for each player and an evaluation graph.
- **A coach** explains each move and shows the engine's best move and line.
- **Retry your mistakes:** go back to the position and find a better move yourself; the engine checks it.
- **Play your own lines** on the board and see the engine's evaluation as you go, even past the end of the game: after a resignation or a timeout, play on yourself or let the engine play its best move (**B**).
- **Draw arrows of possible moves:** right-click a piece and drag to a square it can move to (hold Shift, Ctrl or Alt for other colours). Right-click a square for a circle. A left click clears them.
- **Opening trainer:** the opening mistakes from your own games become flashcards, repeated on a spaced-repetition schedule until you find the right move.

**Private by design:** the engine runs on your computer, and your games, analyses and trainer cards stay in your browser. chessmen only connects to Chess.com and Lichess, to download the games you ask for. See the [privacy policy](PRIVACY.md).

**Fair play:** the Review button only appears after a game has ended. chessmen never shows analysis during a game.

## Install

**As a Chrome extension (from this source):**

1. Download this repository: **Code → Download ZIP**, then unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.

**As a web page on your own computer (Windows):** double-click `Start chessmen.bat`. It opens chessmen in your browser. On Mac or Linux, run `python3 serve.py` in the folder.

Opening `index.html` directly doesn't work: browsers block the chess engine on files opened that way.

## Building the store package

```powershell
powershell -ExecutionPolicy Bypass -File build-extension.ps1
```

This makes `dist\chess-review-<version>.zip`, the file for the Chrome Web Store.

## Tests

Start the local server (`Start chessmen.bat`, or `python3 serve.py`) and open <http://127.0.0.1:8642/tests/>. The page runs the tests for the parts that don't need the board or the engine: reading PGNs and Chess.com games (`pgn.js`), grading moves (`grading.js`) and the trainer's cards and schedule (`srs.js`). The page and the engine live in `app.js`.

## Licence

chessmen is free software under the [GNU General Public License v3](LICENSE.txt). It is built on [Stockfish](https://stockfishchess.org/) (GPL v3) and [chess.js](https://github.com/jhlywa/chess.js) (BSD 2-clause), with the Cburnett chess pieces (GPL v2 or later) and opening names from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0). See [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

chessmen is not affiliated with or endorsed by Chess.com or Lichess.
