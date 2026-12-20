"""Background music and small sound effects, made from scratch with numpy, then mixed under the voice."""
import json, subprocess
import numpy as np

SR = 44100
R = np.random.default_rng(5)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
tt = lambda d: np.arange(int(d * SR)) / SR


def smooth(x, n):
    return np.convolve(x, np.ones(n) / n, 'same')


def noise(d, lo=1, hi=60):
    """soft noise: lo = smoothing (bigger = darker), hi = rumble removed"""
    x = R.normal(size=int(d * SR) + 8)[:int(d * SR)]
    x = smooth(x, lo)
    return (x - smooth(x, hi)) / (np.std(x) + 1e-9) * .2


def fade(x, a=.01, b=.05):
    n = len(x)
    i, o = min(n, int(a * SR)), min(n, int(b * SR))
    x = x.copy()
    x[:i] *= np.linspace(0, 1, i) if i else 1
    if o:
        x[-o:] *= np.linspace(1, 0, o)
    return x


def tone(f, d, k=6, h=(1, .3, .1)):
    t = tt(d)
    return sum(a * np.sin(2 * np.pi * f * (i + 1) * t) for i, a in enumerate(h)) * np.exp(-k * t)


def hits(d, times, fn):
    out = np.zeros(int(d * SR) + SR)
    for s in times:
        x = fn()
        a = int(s * SR)
        if a < len(out):
            x = x[:len(out) - a]
            out[a:a + len(x)] += x
    return out[:int(d * SR)] if d > 1 else out


def fx(name, d=None, run=False):
    if name == 'pop':
        t = tt(.09)
        return fade(np.sin(2 * np.pi * (330 * t + 2600 * t * t)) * np.exp(-28 * t) * .5, .002, .02)
    if name == 'steps':
        d = max(.5, d or 1.4)
        return hits(d, np.arange(.05, d, .24 if run else .42), lambda: fade(noise(.09, 14, 300) * np.exp(-36 * tt(.09)) + .5 * tone(82, .09, 40), .002, .02) * R.uniform(.7, 1))
    if name == 'knock':
        return hits(1.2, [0, .2, .4], lambda: tone(190, .16, 34, (1, .5, .3)) * .9)
    if name == 'door':
        return np.r_[fade(noise(.12, 8, 200) * np.exp(-20 * tt(.12)), .002, .02), np.zeros(int(.12 * SR)), tone(96, .3, 16, (1, .6, .3)) * .9]
    if name == 'thud':
        return tone(62, .5, 9, (1, .5, .2)) + np.pad(fade(noise(.1, 20, 300), .002, .05), (0, int(.5 * SR) - int(.1 * SR))) * .8
    if name == 'boom':
        t = tt(1.6)
        return np.sin(2 * np.pi * (46 * t + 16 * (1 - np.exp(-7 * t)) / 7 * 4)) * np.exp(-3 * t)
    if name == 'slap':
        return fade(noise(.16, 3, 60) * np.exp(-30 * tt(.16)) * 2, .001, .02)
    if name == 'break':
        return hits(1.1, np.sort(R.uniform(0, .4, 14)), lambda: tone(R.uniform(1800, 5200), .3, 18, (1, .4)) * .22)
    if name == 'ring':
        d = d or 2
        t = tt(d)
        return .35 * np.sin(2 * np.pi * np.where((t * 14).astype(int) % 2, 880, 1109) * t) * ((t % 1.5) < .8)
    if name == 'buzz':
        t = tt(d or .9)
        return .5 * np.sign(np.sin(2 * np.pi * 148 * t)) * ((t % .45) < .3) * .5
    if name == 'bell':
        return tone(1245, 1.4, 4, (1, .5, .3, .2)) * .5
    if name == 'ding':
        return np.r_[tone(1046, .12, 8), tone(1568, .9, 5)] * .45
    if name == 'coin':
        return np.r_[tone(1975, .07, 6), tone(2637, .5, 8)] * .35
    if name == 'paper':
        return hits(.6, [0, .16, .3], lambda: fade(noise(.12, 2, 14), .01, .06) * .8)
    if name == 'tick':
        d = d or 2
        return hits(max(1.01, d), np.arange(0, d, .5), lambda: tone(2100, .03, 160) * .5)
    if name == 'heart':
        d = max(1.1, d or 2)
        return hits(d, [x + y for x in np.arange(0, d, .86) for y in (0, .2)], lambda: tone(56, .2, 18, (1, .4)))
    if name == 'horn':
        return fade(tone(392, .5, 1, (1, .6, .5, .3)) + tone(494, .5, 1, (1, .5, .4)), .02, .08) * .3
    if name == 'shine':
        return hits(1.3, np.arange(8) * .06, lambda: tone(R.choice([1046, 1318, 1568, 2093]), .6, 6) * .16)
    if name == 'thunder':
        return fade(smooth(R.normal(size=int(2.6 * SR)), 260) * 18 * np.exp(-1.5 * tt(2.6)), .03, .6)
    # beds: run for the whole scene
    d = d or 4
    t = tt(d)
    if name == 'rain':
        return noise(d, 4, 40) * .35
    if name == 'road':
        return noise(d, 90, 2400) * .32 * (1 + .3 * np.sin(t * .7))
    if name == 'water':
        return noise(d, 40, 700) * .22 * (1 + .5 * np.sin(t * 1.1))
    if name == 'birds':
        return hits(max(1.01, d), np.sort(R.uniform(0, d, max(1, int(d / 2.3)))), lambda: fade(np.sin(2 * np.pi * (R.uniform(2300, 3300) * tt(.16) + 260 * np.sin(2 * np.pi * 13 * tt(.16)) / 13)), .02, .05) * .07)
    if name == 'crickets':
        return np.sin(2 * np.pi * 4100 * t) * (np.sin(2 * np.pi * 17 * t) > .2) * ((t % 1.3) < .6) * .025
    return None


CHORDS = {'warm': ([[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74]], 84), 'happy': ([[62, 66, 69], [67, 71, 74], [64, 67, 71], [69, 73, 76]], 108),
          'sad': ([[57, 60, 64], [53, 57, 60], [60, 64, 67], [52, 55, 59]], 66), 'tense': ([[50, 53, 57], [50, 53, 58], [48, 52, 55], [49, 52, 55]], 76), 'hope': ([[55, 59, 62], [62, 66, 69], [64, 67, 71], [60, 64, 67]], 78)}


def music(mood, d):
    ch, bpm = CHORDS.get(mood, CHORDS['warm'])
    beat = 60 / bpm
    out = np.zeros(int((d + 4) * SR))

    def put(x, s):
        a = int(s * SR)
        x = x[:max(0, len(out) - a)]
        out[a:a + len(x)] += x
    bar, n = beat * 4, 0
    pat = {'happy': [0, 2, 1, 2, 0, 2, 1, 2], 'tense': [0, 0, 1, 0, 2, 0, 1, 0]}.get(mood, [0, 1, 2, 1, 2, 1, 0, 1])
    while n * bar < d:
        c = ch[n % 4]
        L = bar + 1
        t = tt(L)
        env = np.minimum(1, t / .9) * np.minimum(1, (L - t) / 1)
        put(sum(np.sin(2 * np.pi * hz(m) * t + np.sin(t * 4.2 + m) * .06) + .4 * np.sin(2 * np.pi * hz(m) * 1.003 * t) for m in c) * env * .05, n * bar)
        put(np.sin(2 * np.pi * hz(c[0] - 24) * t) * env * .1, n * bar)
        for k, q in enumerate(pat):  # soft plucks
            if R.random() < (.95 if mood == 'happy' else .78):
                put(tone(hz(c[q] + 12), 1.5, 3.4, (1, .28, .12, .05)) * R.uniform(.06, .1), n * bar + k * beat / 2 + R.uniform(0, .012))
        if n % 2 and mood != 'tense':
            put(tone(hz(c[n % 3] + 24), 1.8, 2.6, (1, .2)) * .05, n * bar + beat * R.choice([1, 2, 3]))
        n += 1
    wet = out.copy()
    for dl, g in ((.19, .3), (.31, .22), (.47, .15)):
        k = int(dl * SR)
        wet[k:] += out[:-k] * g
    return wet[:int(d * SR)]


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def build(voice, cues, out, music_gain=1.0, own_music=None):
    d = cues['dur']
    N = int(d * SR)
    v = decode(voice)[:N]
    v = np.pad(v, (0, N - len(v)))
    act = np.abs(v) > .02
    ref = np.sqrt(np.mean(v[act] ** 2)) if act.any() else .1
    v *= .14 / max(ref, 1e-4)
    m = np.zeros(N)
    if own_music:
        x = decode(own_music)
        x = np.tile(x, N // max(1, len(x)) + 1)[:N]
        m = x / (np.std(x) + 1e-9) * .042
    else:
        parts = cues['music']
        for i, p in enumerate(parts):
            a, b = p['t'], parts[i + 1]['t'] if i + 1 < len(parts) else d
            if p['mood'] in (None, 'none', 'off') or b - a < .5:
                continue
            x = fade(music(p['mood'], min(b + 1.2, d) - a), .8, 1.2)
            s = int(a * SR)
            x = x[:N - s]
            m[s:s + len(x)] += x / (np.std(x) + 1e-9) * .042
    n = int(.12 * SR)  # duck the music while the voice speaks
    k = np.sqrt(np.convolve(v[::100] ** 2, np.ones(n // 100) / (n // 100), 'same'))
    k = np.clip(k / .09, 0, 1)
    k = np.convolve(k, np.ones(176) / 176, 'same')
    duck = np.interp(np.arange(N), np.arange(len(k)) * 100, 1 - .58 * k)
    s = np.zeros(N)
    unknown = set()
    for q in cues['cues']:
        x = fx(q['n'], q.get('d'), q.get('run'))
        if x is None:
            unknown.add(q['n'])
            continue
        if q.get('bed'):
            x = fade(x, .4, .4)
        a = int(q['t'] * SR)
        x = x[:max(0, N - a)]
        s[a:a + len(x)] += x * (.13 if q.get('bed') else .2) * q.get('g', 1)
    if unknown:
        print('unknown sounds skipped:', ', '.join(sorted(unknown)))
    mix = v + m * duck * music_gain + s
    mix = np.tanh(mix * 1.1) / 1.1
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'loudnorm=I=-14:TP=-1.2:LRA=11', '-ar', '48000', '-ac', '2', str(out)], stdin=subprocess.PIPE)
    p.communicate(mix.astype(np.float32).tobytes())
    if p.returncode:
        raise SystemExit('the mix failed')
