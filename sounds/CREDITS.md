# Sound credits

docs/STYLE.md §9 asks for public-domain or CC0 sounds only, each under 100 KB.

Every sound here was **made for this game** by `tools/build-sounds.py`. Each one is
synthesised from scratch out of noise and sine waves, with no recordings and no
samples, so nothing in it belongs to anyone else. These files are dedicated to the
public domain under **CC0 1.0** (https://creativecommons.org/publicdomain/zero/1.0/).
To remake them, run `python3 tools/build-sounds.py` (it needs numpy and ffmpeg).

| File | Moment | How it's made | Size |
|---|---|---|---|
| `barrage.mp3` | Barrage (an attack with munitions) | A low rumble of filtered noise, with six distant guns, each a soft knock and a sinking low tone. 1.8 s | 11 KB |
| `whistle.mp3` | Attack (over the top) | A trench whistle at about 2,850 Hz, with the pea's trill (27 times a second) and a little breath. 0.7 s | 5 KB |
| `typewriter.mp3` | The order slip | Four keystrokes, each a type-bar click, a platen knock and a faint ring. 0.6 s | 4 KB |
| `paper.mp3` | Newspaper and commander cards | Band-limited noise shaped by about seventy tiny crinkles. 0.7 s | 5 KB |
| `telegraph.mp3` | Telegrams | A sounder clicking out dit-dah-dit-dit-dah: each down-click and up-click is a short wooden knock. 0.9 s | 6 KB |
| `bell.mp3` | End of the war | A single church bell: nine bell partials (hum, prime, minor third, fifth, nominal and upper partials), each a pair of close tones for the slow beat, plus the clapper's strike. 4.5 s | 27 KB |
| `wind.mp3` | Background (optional, ☰ → Background sound) | A low wind with slow gusts and four far-off guns, made to loop every 16 seconds. 17 s | 67 KB |

## Using a real recording instead
To swap in a real public-domain or CC0 recording (for example from freesound.org,
filtered to CC0), save it as an MP3 under 100 KB with the same file name. Then add a
row below with its title, author, link and licence. `tests/run.mjs` checks that every
sound file is named in this file and is under 100 KB.

| File | Title and author | Source | Licence |
|---|---|---|---|
| (none yet) | | | |
