---
name: story-video-maker
description: Turn a finished story script plus its finished voiceover into a 2D cartoon story video with moving characters, places, speech bubbles, smooth camera, music and small sound effects. Makes a vertical 9:16 video for Facebook first, then offers a 16:9 video for YouTube. Use when someone gives a script and a voiceover and wants a story video ("make a video from this story", "গল্পটা দিয়ে ভিডিও বানাও", "এই স্ক্রিপ্ট আর ভয়েস দিয়ে ভিডিও বানাও"), wants a change in a video made with this skill, or wants to set this skill up.
---

# Story Video Maker

Input: **a script and its voiceover**. Output: **a video**. Every picture is drawn by code on the user's computer, so no
account, API key or paid service is needed.

Talk to the user in their own language, short and plain. Run every command yourself.

## What this skill does not do
It only makes videos. It does not write scripts, make voices, or make thumbnails, cover pictures, titles, descriptions or
hashtags. If the user asks for one of these, say in one line that this skill only makes the video, and carry on.

## 1. Ask for both files first ⛔
Before any other work you need:
1. the **script** (pasted text, .txt, .md or .docx)
2. the **voiceover** of that script (mp3, wav, m4a)

If one is missing, ask for it and stop. Do not write a script yourself, do not record or generate a voice, and do not start
drawing from the script alone. Suggested words: "ভিডিও বানাতে ২টা জিনিস লাগবে: স্ক্রিপ্ট আর ভয়েসওভার। ২টাই দেন।"

In the same message you may ask one optional thing: whether they want their page name as a small watermark. With no answer,
leave it out. Never invent a name.

## 2. First time on a computer
`python3 <skill>/tools/video.py doctor` and fix what it marks MISSING. Ask before installing anything. It needs Node.js 22+,
ffmpeg, Python with numpy, and Google Chrome. Speech-to-text is optional.
An internet connection is needed while drawing, for the Bangla font.

## 3. Make the project
Save pasted text or a .docx as plain `.txt` first, with only the words that are spoken. Then:

    python3 <skill>/tools/video.py new <folder> --script script.txt --voice voice.mp3

Put `<folder>` where the user wants it, otherwise in the folder they are working in. Never inside the skill.

## 4. Design, then write the scenes
Read `references/scene-guide.md` (how to write `story.js`) and `references/visual-rules.md` (what makes it look right)
**before** writing. `example/story.js` is a small finished story.

- Read the whole script. List the people (age, job, means), the places and the turning points.
- Design a cast that belongs to this story only: different face shape, skin, hair, clothes and colours for everybody.
- Keep every word of the script in the `say` fields, in order, unchanged. One row = one sentence or one clause, about 2–6 s.
- Every row shows what its words say. If the story needs a place or thing that does not exist yet, draw it in `extra.js`.

Then match to the voice and check:

    python3 <skill>/tools/video.py time  <folder>
    python3 <skill>/tools/video.py check <folder>
    python3 <skill>/tools/video.py board <folder>

`time` warns when the rows differ from the script: fix `story.js`. If it says the recording does not match the script,
ask the user whether it is the right file. Run `time` again whenever the row texts change.

**Look at every board page yourself** and fix what is wrong until `check` is clean and the pictures follow the story.
Use `still --row 4,9` for a closer look.

## 5. Show the storyboard ⛔
Send the board pages with one or two sentences and ask if anything should change. Skip this stop if the user already said to
make the whole video without asking.

## 6. Sound and the 9:16 video
    python3 <skill>/tools/video.py sound  <folder>
    python3 <skill>/tools/video.py render <folder>
    python3 <skill>/tools/video.py verify <folder>

Run `render` in the background: it can take longer than the video itself. Look at the sheet `verify` makes. Then give the
user `out/video_tall.mp4` (1080×1920).

## 7. Ask about YouTube ⛔
After the 9:16 video is delivered, ask: **"YouTube-এর জন্য 16:9 ভিডিওও বানাব?"**
- No: finished.
- Yes: the same story is framed again for the wide screen (not cropped). Run `check`, `board`, `render` and `verify` again with
  `--shape wide`, look at the boards, fix what only breaks in wide (`camWide` in a row changes the camera for wide only), and
  deliver `out/video_wide.mp4` (1920×1080).

Never make the 16:9 version without a yes.

## Changes later
Find the row by its time (`timing.js`), fix it, look at that row with `still`, then render again. Picture-only changes need no
new `sound` step unless movement, bubbles or sound effects changed.

## Rules
- Do not save names, page names, passwords or keys from the user anywhere except the watermark they asked for.
- Tell the user honestly what is done, what was not checked and what went wrong.
