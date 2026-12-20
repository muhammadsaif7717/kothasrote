#!/usr/bin/env python3
"""One command for every step.
  python3 video.py doctor                              is this computer ready?
  python3 video.py new   PROJECT --script S --voice V  make a project folder from the script and the voiceover
  python3 video.py time  PROJECT [--method pauses]     match the story rows to the voice
  python3 video.py check PROJECT [--shape wide]        list layout mistakes
  python3 video.py board PROJECT [--shape wide]        contact sheets of every row
  python3 video.py still PROJECT --row 4,9 | --t 12.5  full-size pictures
  python3 video.py sound PROJECT [--music file]        music + effects + voice
  python3 video.py render PROJECT [--shape wide]       the finished video (tall = 1080x1920, wide = 1920x1080)
  python3 video.py verify PROJECT [--shape wide]       measure the finished file and make a sheet from it"""
import argparse, json, pathlib, random, re, shutil, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
PLAIN = lambda s: re.sub(r'\s+', '', s)


def node(*a):
    r = subprocess.run(['node', str(HERE / 'render.mjs'), *map(str, a)])
    if r.returncode:
        sys.exit(r.returncode)


def rows_of(proj):
    js = "const fs=require('fs'),vm=require('vm');const x={window:{}};vm.createContext(x);vm.runInContext(fs.readFileSync(process.argv[1],'utf8')+';window.S=STORY',x);console.log(JSON.stringify({rows:x.window.S.rows.map(r=>r.say),lang:x.window.S.lang||'bn'}))"
    r = subprocess.run(['node', '-e', js, str(proj / 'story.js')], capture_output=True, text=True, encoding='utf8')
    if r.returncode:
        sys.exit('story.js has a mistake:\n' + r.stderr[:900])
    return json.loads(r.stdout)


def voice_of(proj):
    v = sorted(proj.glob('voice.*'))
    return v[0] if v else sys.exit('no voice file in the project. The video cannot be made without the voiceover.')


def doctor(_):
    ok = True
    def say(good, name, fix):
        nonlocal ok
        ok &= bool(good)
        print(('ok      ' if good else 'MISSING ') + name + ('' if good else '  ->  ' + fix))
    v = subprocess.run(['node', '-v'], capture_output=True, text=True).stdout.strip() if shutil.which('node') else ''
    say(v and int(v[1:].split('.')[0]) >= 22, 'Node.js 22 or newer ' + v, 'https://nodejs.org')
    for t in ('ffmpeg', 'ffprobe'):
        say(shutil.which(t), t, 'macOS: brew install ffmpeg | Windows: winget install ffmpeg | Linux: apt install ffmpeg')
    try:
        import numpy
        say(True, 'numpy', '')
    except ImportError:
        say(False, 'numpy', f'{sys.executable} -m pip install numpy')
    src = (HERE / 'render.mjs').read_text()
    probe = subprocess.run(['node', '-e', "const fs=require('fs'),path=require('path');" + src[src.index('const finders'):src.index('const chrome =')] + "process.exit(finders.some(p=>p&&fs.existsSync(p))?0:1)"]) if v else None
    say(probe and probe.returncode == 0, 'Google Chrome', 'https://www.google.com/chrome (or set CHROME_PATH)')
    stt = []
    for m in ('faster_whisper', 'whisper'):
        if __import__('importlib.util').util.find_spec(m):
            stt.append(m)
    print('optional: speech-to-text ' + (', '.join(stt) if stt else 'not installed. Timing will use the pauses in the voice. For tighter timing: ' + f'{sys.executable} -m pip install faster-whisper'))
    print('READY' if ok else 'NOT READY')
    sys.exit(0 if ok else 1)


def new(a):
    proj = a.project
    if (proj / 'story.js').exists():
        sys.exit(f'{proj} already has a story. Choose another folder name.')
    for f, what in ((a.script, 'script'), (a.voice, 'voiceover')):
        if not f or not pathlib.Path(f).is_file():
            sys.exit(f'I need both files. The {what} is missing.')
    proj.mkdir(parents=True, exist_ok=True)
    shutil.copy(a.script, proj / ('script' + pathlib.Path(a.script).suffix))
    shutil.copy(a.voice, proj / ('voice' + pathlib.Path(a.voice).suffix.lower()))
    if pathlib.Path(a.script).suffix.lower() in ('.txt', '.md'):
        text = pathlib.Path(a.script).read_text(encoding='utf8')
        s = [x.strip() for x in re.findall(r'[^।.!?…\n]+[।.!?…]*["”’)]*', text) if x.strip()]
        rows = ',\n'.join(f"    {{ say: {json.dumps(x, ensure_ascii=False)} }}" for x in s)
    else:
        rows = "    { say: '' }"
    (proj / 'story.js').write_text("const STORY = {\n  lang: 'bn',\n  seed: " + str(random.randint(2, 9999)) + ",       // another number = other faces, houses and colours\n  mark: '',         // the user's own page name, only if they gave one\n  cast: {},\n  music: [{ row: 1, mood: 'warm' }],\n  rows: [\n" + rows + "\n  ],\n};\n", encoding='utf8')
    (proj / 'extra.js').write_text("// extra.js - drawings made only for this story: SETS.myPlace = (v, q, t) => {...}; PROPS.myThing = (o, t) => {...}; ITEMS.myThing = (o, t) => {...};\n", encoding='utf8')
    (proj / 'timing.js').write_text('window.TIMING = null;\n')
    print(f'made {proj}. Next: write the scenes in story.js')


def timing(a):
    import align
    S = rows_of(a.project)
    sc = next((p for p in a.project.glob('script.*') if p.suffix.lower() in ('.txt', '.md')), None)
    if sc and PLAIN(''.join(S['rows'])) != PLAIN(sc.read_text(encoding='utf8')):
        A, B = PLAIN(''.join(S['rows'])), PLAIN(sc.read_text(encoding='utf8'))
        k = next((i for i, (x, y) in enumerate(zip(A, B)) if x != y), min(len(A), len(B)))
        print(f'WARNING: the rows do not add up to the script. First difference near: "{B[max(0, k - 20):k + 25]}"')
    T = align.align(S['rows'], voice_of(a.project), S['lang'], a.method, str(a.project))
    (a.project / 'timing.js').write_text('window.TIMING = ' + json.dumps(T, ensure_ascii=False) + ';\n', encoding='utf8')
    lens = [T['rows'][i + 1]['s'] - T['rows'][i]['s'] for i in range(len(T['rows']) - 1)]
    print(f"timed by {T['how']}: {len(T['rows'])} rows, voice {T['voice_seconds']} s")
    for i, x in enumerate(lens):
        if x < .7 or x > 8:
            print(f'  look at row {i + 1}: {x:.1f} s')


def sound(a):
    import sound as snd
    node(a.project, 'cues')
    snd.build(voice_of(a.project), json.loads((a.project / 'cues.json').read_text()), a.project / 'mix.wav', a.music_gain, a.music)
    print(a.project / 'mix.wav')


def verify(a):
    f = a.project / 'out' / f'video_{a.shape}.mp4'
    p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height,duration', '-of', 'json', str(f)], capture_output=True, text=True).stdout)['streams']
    v, s = next(x for x in p if x['codec_type'] == 'video'), next((x for x in p if x['codec_type'] == 'audio'), None)
    d = float(v['duration'])
    print(f"{f}: {v['width']}x{v['height']}, {d:.1f} s, sound {'%.1f s' % float(s['duration']) if s else 'MISSING'}")
    e = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(f), '-vf', 'blackdetect=d=0.4', *(['-af', 'loudnorm=print_format=summary'] if s else []), '-f', 'null', '-'], capture_output=True, text=True).stderr
    print('black parts:', len(re.findall('black_start', e)), '| loudness:', (re.findall(r'Input Integrated:\s*(\S+)', e) or ['?'])[0], 'LUFS')
    o = a.project / 'out' / f'final_sheet_{a.shape}.jpg'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(f), '-vf', f"fps=1/{max(1, d / 24):.3f},scale={'480' if a.shape == 'wide' else '270'}:-2,tile={'4x6' if a.shape == 'wide' else '8x3'}", '-frames:v', '1', str(o)])
    print(o)


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('step', choices=['doctor', 'new', 'time', 'check', 'board', 'still', 'sound', 'render', 'verify'])
ap.add_argument('project', nargs='?', type=lambda p: pathlib.Path(p).expanduser().resolve())
for k in ('--script', '--voice', '--row', '--t', '--from', '--to', '--jobs', '--out', '--music'):
    ap.add_argument(k)
ap.add_argument('--music-gain', type=float, default=1.0)
ap.add_argument('--shape', choices=['tall', 'wide'], default='tall')
ap.add_argument('--method', choices=['auto', 'pauses'], default='auto')
a = ap.parse_args()
if a.step != 'doctor' and not a.project:
    sys.exit('name the project folder')
if a.step in ('check', 'board', 'still', 'render'):
    if a.step == 'render':
        voice_of(a.project)
        if not (a.project / 'mix.wav').exists():
            sys.exit('run the sound step first')
    extra = [x for k in ('row', 't', 'from', 'to', 'jobs', 'out') if getattr(a, k) for x in ('--' + k, getattr(a, k))]
    node(a.project, 'video' if a.step == 'render' else a.step, '--shape', a.shape, *extra)
else:
    {'doctor': doctor, 'new': new, 'time': timing, 'sound': sound, 'verify': verify}[a.step](a)
