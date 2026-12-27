# Pipes and Nonogram

Two puzzle games for the browser, on phones, tablets and PCs. In English and German.

- **[Play Pipes](https://renjarp7.github.io/webgames/pipes/)**: connect the dots and fill the whole board. 47 packs with 8,639 levels,
  daily puzzles and random levels.
- **[Play Nonogram](https://renjarp7.github.io/webgames/nonogram/)**: fill in pictures from number clues. Levels, a daily puzzle and
  random puzzles.

## How it is built

HTML, CSS and one script of its own per game. No libraries, no ads, no requests to other servers.
To try it on your own computer:

    python3 -m http.server 8000

Then open `http://localhost:8000/pipes/`. Double-clicking `index.html` is not enough: browsers do not
load the level files that way, and most do not store cookies.

## Progress

Your progress stays on your device, in cookies that belong to the game's folder (about 6 KB at most):

- `pipes_done`: the result of every level (par, one move over, two or more over)
- `pipes_boards`: unfinished boards. When it gets too full, the oldest ones are dropped.
- `pipes_state` and `nonogram_state`: settings and counters, for Nonogram also the boards

Every visit extends the cookies. Safari may still delete them if you don't play for 7 days. To be
safe, keep the code from *Settings → Back up progress*.

## New levels

`make_levels.py` converts the app's level packs. It expects this folder to be named `webgames/` and to
sit inside a checkout of the app. Add new levels at the end of a pack, because progress is stored by
pack and level number.

## Origin and licence

The games are based on Pipes and Nonogram from [Modern Apps](https://github.com/vayun-mathur/Modern-Apps)
by Vayun Mathur. The rules, the colours and the original set of levels come from there. The browser
version and additional levels are new (December 2026).

Like the original, everything is licensed under the [GNU General Public License, version 3](LICENSE).
