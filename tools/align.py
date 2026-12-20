"""Find when each row and word of the story is spoken. Everything runs on this computer: no account, no key.
1. If a speech-to-text tool is installed (faster-whisper, openai-whisper or whisper-cli) its rough text is matched to the script.
2. Otherwise (or if the match is poor) the timing comes from the pauses in the recording."""
import difflib, json, os, re, shutil, subprocess, sys, unicodedata
import numpy as np

SR = 16000
PLAIN = lambda s: ''.join(ch for ch in unicodedata.normalize('NFC', s).lower() if unicodedata.category(ch)[0] in 'LMN')


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def pauses(x, least=.16):
    n = SR // 50
    rms = np.sqrt(np.mean(x[:len(x) // n * n].reshape(-1, n) ** 2, 1) + 1e-12)
    loud = rms > max(.004, np.percentile(rms, 92) * .075)
    out, i = [], 0
    while i < len(loud):
        if not loud[i]:
            j = i
            while j < len(loud) and not loud[j]:
                j += 1
            if (j - i) / 50 >= least or i == 0 or j == len(loud):
                out.append((i / 50, j / 50))
            i = j
        else:
            i += 1
    return out


def speech_words(path, lang, tmp):
    """[(word, start, end)] from whatever local speech-to-text exists, else None"""
    name = os.environ.get('WHISPER_MODEL')
    try:
        from faster_whisper import WhisperModel
        print('listening with faster-whisper ...', flush=True)
        seg, _ = WhisperModel(name or 'small', compute_type='int8').transcribe(str(path), language=lang, word_timestamps=True)
        return [(w.word, w.start, w.end) for s in seg for w in s.words or []]
    except ImportError:
        pass
    except Exception as e:
        print('faster-whisper failed:', str(e)[:160])
    try:
        import whisper
        print('listening with whisper ...', flush=True)
        r = whisper.load_model(name or 'small').transcribe(str(path), language=lang, word_timestamps=True, fp16=False)
        return [(w['word'], w['start'], w['end']) for s in r['segments'] for w in s.get('words', [])]
    except ImportError:
        pass
    except Exception as e:
        print('whisper failed:', str(e)[:160])
    model = os.environ.get('WHISPER_CPP_MODEL')
    if shutil.which('whisper-cli') and model and os.path.exists(model):
        print('listening with whisper-cli ...', flush=True)
        wav = os.path.join(tmp, '_stt.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(path), '-ac', '1', '-ar', '16000', wav], check=True)
        subprocess.run(['whisper-cli', '-m', model, '-l', lang, '-f', wav, '-oj', '-ml', '1', '-sow', '-of', wav], check=True, capture_output=True)
        d = json.load(open(wav + '.json', encoding='utf8', errors='replace'))
        return [(s['text'], s['offsets']['from'] / 1000, s['offsets']['to'] / 1000) for s in d['transcription'] if s['text'].strip()]
    return None


def by_text(script, heard):
    """times for script words by matching letters; returns (times, share of letters matched)"""
    A = ''.join(PLAIN(w) for w in script)
    B, T = '', []
    for w, s, e in heard:
        p = PLAIN(w)
        B += p
        T += [s + (e - s) * (k + .5) / max(1, len(p)) for k in range(len(p))]
    if not B or not A:
        return None, 0
    pts, hit = [], 0
    for m in difflib.SequenceMatcher(None, A, B, autojunk=False).get_matching_blocks():
        if m.size >= 2:
            hit += m.size
            pts += [(m.a + k, T[m.b + k]) for k in range(m.size)]
    if len(pts) < 8:
        return None, 0
    xs, ys = np.array(pts, float).T
    ys = np.maximum.accumulate(ys)
    f = lambda q: float(np.interp(q, np.r_[-1, xs, len(A)], np.r_[max(0, heard[0][1] - .05), ys, heard[-1][2]]))
    out, k = [], 0
    for w in script:
        n = len(PLAIN(w))
        out.append([f(k - .4), f(k + n - .6)])
        k += n
    return out, hit / len(A)


def by_pause(script, gaps, dur):
    """spread the letters over the spoken part of the recording, then pull sentence ends onto real pauses"""
    talk, t = [], 0
    for a, b in gaps + [(dur, dur)]:
        if a > t:
            talk.append((t, a))
        t = max(t, b)
    total = sum(b - a for a, b in talk)
    long = [g for g in gaps if g[1] - g[0] >= .2 and g[0] > .2 and g[1] < dur - .2]

    def at(q):
        for a, b in talk:
            if q <= b - a:
                return a + q
            q -= b - a
        return talk[-1][1]
    size = [len(PLAIN(w)) + 1 + (1.5 if re.search(r'[,;:]$', w) else 0) for w in script]
    cum = np.r_[0, np.cumsum(size)] / sum(size) * total
    spoken = lambda t: sum(max(0, min(b, t) - a) for a, b in talk)
    anchors = [(0, 0.0)]
    for i, w in enumerate(script[:-1]):  # sentence ends -> nearest pause that is still free
        if re.search(r'[।.!?…]["\'”’)]*$', w) and long:
            last = anchors[-1]
            est = last[1] + (cum[i + 1] - cum[last[0]]) * (total - last[1]) / max(.01, total - cum[last[0]])
            best = min(long, key=lambda g: abs(spoken(g[0]) - est) - min(.5, g[1] - g[0]) * .8)
            s = spoken(best[0])
            if abs(s - est) < max(.8, .16 * (cum[i + 1] - cum[last[0]]) + .5) and s > last[1] + .15:
                anchors.append((i + 1, s))
    anchors.append((len(script), total))
    q = np.interp(cum, [cum[a] for a, _ in anchors], [b for _, b in anchors])
    return [[at(q[i] + .015), at(q[i + 1])] for i in range(len(script))]


def align(rows, voice, lang='bn', method='auto', tmp='.'):
    x = load(voice)
    dur = len(x) / SR
    gaps = pauses(x)
    script = [(w, i) for i, r in enumerate(rows) for w in r.split() if PLAIN(w)]
    W = [w for w, _ in script]
    times, how = None, 'pauses'
    if method != 'pauses':
        heard = speech_words(voice, lang, tmp)
        if heard:
            times, share = by_text(W, heard)
            how = f'speech-to-text ({share:.0%} of the letters matched)'
            if share < .35:
                times = None
                print(f'the recording and the script match only {share:.0%}; using pauses instead. CHECK that this voice reads this script.')
                how = 'pauses'
    if times is None:
        times = by_pause(W, gaps, dur)
    words = [[w, round(s, 3), round(max(e, s + .05), 3), i] for (w, i), (s, e) in zip(script, times)]
    out = []
    for i in range(len(rows)):
        ws = [w for w in words if w[3] == i]
        s, e = (ws[0][1], ws[-1][2]) if ws else ((out[-1]['e'],) * 2 if out else (0, 0))
        g = min((g for g in gaps if abs(g[1] - s) < .45), key=lambda g: abs(g[1] - s), default=None)
        if i and g:  # a new row starts just before the voice does
            s = max(out[-1]['s'] + .4, g[1] - min(.12, (g[1] - g[0]) / 2))
            if ws and ws[0][1] < g[1]:
                ws[0][1] = round(min(g[1], ws[0][2] - .04), 3)
        out.append({'s': round(max(0, s), 3), 'e': round(e, 3)})
    return {'dur': round(dur + .7, 3), 'rows': out, 'words': words, 'how': how, 'voice_seconds': round(dur, 2)}
