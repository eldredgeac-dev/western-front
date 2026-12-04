#!/usr/bin/env python3
"""build-sounds.py — makes the game's sounds (docs/STYLE.md §9) from scratch.

Every sound is synthesised here from noise and sine waves: no recordings, so nothing
to license. They were made for this game and are dedicated to the public domain
(CC0); see sounds/CREDITS.md. To use a real public-domain recording instead, drop an
MP3 with the same name into sounds/ and note its source in sounds/CREDITS.md.

Run:   python3 tools/build-sounds.py        (needs numpy and ffmpeg; a building tool
                                             only — the game itself just plays the MP3s)
Writes sounds/<name>.mp3, mono, 22,050 samples a second, each well under 100 KB.
The same seed every time, so the files only change when this recipe does.
"""

import os
import subprocess
import tempfile
import wave

import numpy as np

RATE = 22050
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'sounds')
rng = np.random.default_rng(1914)


# ------------------------------------------------------------------ building blocks
def seconds(n):
    """A time axis n seconds long."""
    return np.arange(int(n * RATE)) / RATE


def noise(n):
    """White noise, n seconds."""
    return rng.standard_normal(int(n * RATE))


def band(x, low, high):
    """Keep only the frequencies between low and high (Hz), with soft edges."""
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    lo = 1 / (1 + (low / np.maximum(f, 1e-6)) ** 4) if low > 0 else 1
    hi = 1 / (1 + (f / high) ** 4)
    return np.fft.irfft(spec * lo * hi, len(x))


def decay(t, tau):
    """An exponential fade: 1 at t=0, 1/e after tau seconds."""
    return np.exp(-t / tau)


def place(out, sound, at):
    """Mix `sound` into `out` starting at `at` seconds."""
    i = int(at * RATE)
    j = min(len(out), i + len(sound))
    out[i:j] += sound[: j - i]


def fade(x, fade_in=0.005, fade_out=0.05):
    """Short fades at both ends, so nothing clicks."""
    a, b = int(fade_in * RATE), int(fade_out * RATE)
    x = x.copy()
    if a:
        x[:a] *= np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


def normal(x, peak=0.89):
    """Scale so the loudest moment is `peak` (about −1 dB)."""
    return x * (peak / max(1e-9, np.max(np.abs(x))))


def write(name, x, kbps=48):
    """Save as sounds/<name>.mp3 through a temporary WAV and ffmpeg."""
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, name + '.wav')
        with wave.open(wav, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(pcm.tobytes())
        mp3 = os.path.join(OUT, name + '.mp3')
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-ar', str(RATE),
                        '-codec:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1', mp3], check=True)
    print(f'sounds/{name}.mp3  {len(x) / RATE:.1f} s  {os.path.getsize(mp3) // 1024} KB')


# ------------------------------------------------------------------ the sounds
def thump(length, pitch, tau):
    """One distant gun: a low knock of filtered noise and a sinking sine."""
    t = seconds(length)
    body = band(noise(length), 20, 160) * decay(t, tau)
    knock = np.sin(2 * np.pi * pitch * t * (1 - 0.15 * t)) * decay(t, tau * 0.6)
    return fade(body * 0.8 + knock * 0.5, 0.025, 0.1)       # a soft start: far guns don't click


def barrage():
    """Distant artillery: a low rumble and a handful of guns, 1.8 s."""
    n = 1.8
    out = band(noise(n), 15, 90) * 0.25 * np.sin(np.pi * seconds(n) / n)    # the far-off bed
    for at in sorted(rng.uniform(0.0, 1.1, 6)):
        place(out, thump(0.8, rng.uniform(42, 62), rng.uniform(0.18, 0.32)) * rng.uniform(0.6, 1.0), at)
    return fade(normal(out), 0.01, 0.3)


def whistle():
    """A trench whistle: one short blast, the pea inside it trilling, 0.7 s."""
    n = 0.7
    t = seconds(n)
    trill = 1 + 0.045 * np.sin(2 * np.pi * 27 * t)                         # the pea
    phase = 2 * np.pi * np.cumsum(2850 * trill) / RATE
    tone = np.sin(phase) + 0.25 * np.sin(2 * phase)
    tone *= 0.75 + 0.25 * np.sin(2 * np.pi * 27 * t + 1.0)                 # the flutter
    breath = band(noise(n), 2200, 4200) * 0.18
    env = np.minimum(1, t / 0.03) * np.minimum(1, (n - t) / 0.09)
    return fade(normal((tone + breath) * env * 0.9), 0.003, 0.02)


def key_strike():
    """One typewriter key: the type bar's click, the platen's knock, a little ring."""
    t = seconds(0.09)
    click = band(noise(0.09), 2500, 9000) * decay(t, 0.003)
    knock = band(noise(0.09), 250, 1000) * decay(t, 0.012) * 1.6
    ring = np.sin(2 * np.pi * 1850 * t) * decay(t, 0.025) * 0.12
    return click + knock + ring


def typewriter():
    """A few typewriter clacks, as an order is typed onto the slip, 0.6 s."""
    out = np.zeros(int(0.6 * RATE))
    at = 0.0
    for _ in range(4):
        place(out, key_strike() * rng.uniform(0.7, 1.0), at)
        at += rng.uniform(0.1, 0.15)
    return fade(normal(out), 0.001, 0.05)


def paper():
    """A sheet of newspaper picked up and shaken out, 0.7 s."""
    n = 0.7
    t = seconds(n)
    crackle = np.zeros(len(t))
    for at in rng.uniform(0, n - 0.05, 70):                                 # many tiny crinkles
        place(crackle, decay(seconds(0.03), rng.uniform(0.002, 0.008)) * rng.uniform(0.2, 1.0), at)
    swish = band(noise(n), 900, 6500)
    hump = np.sin(np.pi * t / n) ** 0.7
    out = swish * (0.25 + crackle) * hump
    return fade(normal(band(out, 400, 8000)), 0.01, 0.08)


def sounder_click(pitch, tau, gain):
    """The telegraph sounder's armature hitting its stop: a short wooden click."""
    t = seconds(0.06)
    tone = np.sin(2 * np.pi * pitch * t) + 0.5 * np.sin(2 * np.pi * pitch * 2.3 * t)
    snap = band(noise(0.06), 1500, 7000) * 0.6
    return (tone + snap) * decay(t, tau) * gain


def telegraph():
    """A telegraph sounder clicking out a few letters, 0.9 s."""
    out = np.zeros(int(0.9 * RATE))
    at = 0.02
    for mark in [0.05, 0.15, 0.05, 0.05, 0.15]:                             # dit dah dit dit dah
        place(out, sounder_click(1150, 0.010, 1.0), at)                      # down
        place(out, sounder_click(1650, 0.007, 0.55), at + mark)              # up
        at += mark + 0.08
    return fade(normal(out), 0.001, 0.05)


def bell():
    """A single church bell, struck once and left to ring, 4.5 s."""
    n = 4.5
    t = seconds(n)
    prime = 233.0                                                           # about B♭3
    # a bell's partials, relative to its prime, and how long each one rings
    partials = [(0.5, 1.0, 2.6), (1.0, 0.9, 2.0), (1.19, 0.75, 1.5), (1.5, 0.35, 1.1),
                (2.0, 0.7, 1.0), (2.51, 0.3, 0.6), (2.66, 0.25, 0.5), (3.01, 0.2, 0.4), (4.07, 0.12, 0.25)]
    out = np.zeros(len(t))
    for ratio, gain, tau in partials:
        f = prime * ratio
        # each partial is really two close ones, which gives the bell its slow beat
        out += gain * decay(t, tau) * (np.sin(2 * np.pi * f * t) + 0.6 * np.sin(2 * np.pi * (f + 0.7) * t + 1.3))
    strike = band(noise(n), 800, 6000) * decay(t, 0.012) * 0.6               # the clapper
    return fade(normal(out + strike), 0.001, 0.6)


def wind(period=16.0, extra=1.0):
    """Background: a low wind and far-off guns, made to loop every `period` seconds.

    The file holds the loop plus `extra` seconds of its own start again, so the game
    can loop it from 0.5 s to 0.5 s + period without a seam (an MP3 adds a few
    milliseconds of silence at the start).
    """
    t = seconds(period)
    # noise made periodic: built in the frequency domain, so the end meets the start
    spec = np.fft.rfft(rng.standard_normal(len(t)))
    f = np.fft.rfftfreq(len(t), 1 / RATE)
    gust = np.fft.irfft(spec / (1 + (f / 380) ** 3) / (1 + (60 / np.maximum(f, 1)) ** 2), len(t))
    swell = 0.6 + 0.4 * np.sin(2 * np.pi * t / period * 3) * np.sin(2 * np.pi * t / period * 2 + 0.7)
    out = gust * swell
    out = normal(out, 0.5)
    for at in [1.7, 6.2, 6.9, 11.4]:                                          # the far guns
        g = thump(1.2, rng.uniform(38, 48), 0.4) * 0.35
        i = int(at * RATE)
        k = np.arange(len(g))
        np.add.at(out, (i + k) % len(out), g)                                 # wraps round the loop
    out = normal(out, 0.7)
    return np.concatenate([out, out[: int(extra * RATE)]])


def main():
    os.makedirs(OUT, exist_ok=True)
    write('barrage', barrage())
    write('whistle', whistle())
    write('typewriter', typewriter())
    write('paper', paper())
    write('telegraph', telegraph())
    write('bell', bell())
    write('wind', wind(), kbps=32)


if __name__ == '__main__':
    main()
