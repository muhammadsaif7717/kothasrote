#!/usr/bin/env python3
"""
Psycode Bridge MCP Server (Zero-Dependency Python Stdlib)

Runs:
  1. An MCP JSON-RPC 2.0 stdio server for Antigravity
  2. A local RFC 6455 WebSocket server on ws://127.0.0.1:47832 for the
     "Psycode Bridge" Chrome extension installed in the user's personal Chrome.
"""

import asyncio
import base64
from datetime import date, datetime, timedelta
import hashlib
import json
import re
import struct
import subprocess
import sys
import uuid
from pathlib import Path


WS_HOST = "127.0.0.1"
WS_PORT = 47833
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

active_ws_writer: asyncio.StreamWriter | None = None
pending_requests: dict[str, asyncio.Future] = {}


# ---------------- Project File Parsers ----------------

def clamp_yt_title(title: str) -> str:
    t = title.strip()
    if len(t) > 100:
        t = t[:100].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return t


def probe_video_format(mp4_path: Path) -> dict:
    try:
        out = subprocess.check_output(
            [
                "ffprobe", "-v", "error", "-select_streams", "v:0",
                "-show_entries", "stream=width,height", "-of", "json", str(mp4_path)
            ],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        streams = json.loads(out).get("streams") or []
        if streams:
            w = int(streams[0].get("width", 0))
            h = int(streams[0].get("height", 0))
            return {"width": w, "height": h, "format": "long" if w > h else "short"}
    except Exception:
        pass
    return {"width": 0, "height": 0, "format": "short"}


def parse_posting_md(md_path: Path, is_long: bool) -> dict:
    text = md_path.read_text(encoding="utf-8")

    def extract_after(label_regex: str) -> str:
        pattern = rf"{label_regex}.*?```text\n(.*?)\n```"
        m = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
        return m.group(1).strip() if m else ""

    if is_long:
        t_a = clamp_yt_title(extract_after(r"\*\*Title A\*\*"))
        t_b = clamp_yt_title(extract_after(r"\*\*Title B\*\*"))
        t_c = clamp_yt_title(extract_after(r"\*\*Title C\*\*"))
        titles = [t for t in (t_a, t_b, t_c) if t]
        yt_title = titles[0] if titles else clamp_yt_title(md_path.parent.name.replace("-", " "))
    else:
        yt_title = clamp_yt_title(extract_after(r"##\s*1\.\s*SEO Title"))
        titles = [yt_title] if yt_title else []

    yt_desc = extract_after(r"##\s*2\.\s*SEO Description")
    yt_tags = extract_after(r"##\s*3\.\s*Tags")

    pl_m = re.search(r"-\s*\*\*Playlist:\*\*\s*`([^`]+)`", text)
    playlist = pl_m.group(1).strip() if pl_m else "What Happens Inside Your Body"

    ic_m = re.search(r"-\s*\*\*Info Card 1\s*\(`([^`]+)`\)", text)
    info_card_time = ic_m.group(1).strip() if ic_m else "0:45"

    info_cards = []
    for m in re.finditer(r"-\s*\*\*Info Card\s*\d+\s*\(`([^`]+)`\):\*\*\s*\*?([^*\n]+)\*?", text):
        info_cards.append({"time": m.group(1).strip(), "target": m.group(2).strip()})

    return {
        "yt_title": yt_title,
        "yt_titles": titles,
        "yt_description": yt_desc,
        "yt_tags": yt_tags,
        "playlist": playlist,
        "info_card_time": info_card_time,
        "info_cards": info_cards,
        "category": "Science & Technology",
        "fb_caption": f"{yt_title}\n\n{yt_desc}".strip(),
        "fb_tags": [t.strip() for t in yt_tags.split(",") if t.strip()],
    }


def parse_upload_details(md_path: Path) -> dict:
    text = md_path.read_text(encoding="utf-8")

    def extract_block(heading: str) -> str:
        pattern = rf"###\s*{re.escape(heading)}\s*\n```text\n(.*?)\n```"
        m = re.search(pattern, text, re.DOTALL)
        return m.group(1).strip() if m else ""

    yt_tags = extract_block("YouTube Tags")
    fb_tags_raw = extract_block("Facebook Tags") or yt_tags
    fb_tags = [t.strip() for t in fb_tags_raw.split(",") if t.strip()]

    yt_title = clamp_yt_title(extract_block("YouTube Title"))

    return {
        "yt_title": yt_title,
        "yt_titles": [yt_title] if yt_title else [],
        "yt_description": extract_block("YouTube Description"),
        "yt_tags": yt_tags,
        "playlist": "Psycode Originals",
        "info_card_time": "",
        "category": "",
        "fb_caption": extract_block("Facebook Caption & Hashtags"),
        "fb_tags": fb_tags,
    }


def parse_posting_details(md_path: Path) -> dict:
    """Parse Bengali story-video-maker output/posting_details.md."""
    text = md_path.read_text(encoding="utf-8")

    def extract_after(heading_regex: str) -> str:
        pattern = rf"{heading_regex}.*?```text\n(.*?)\n```"
        m = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
        return m.group(1).strip() if m else ""

    yt_title = clamp_yt_title(extract_after(r"##\s*১\.\s*YouTube SEO টাইটেল"))
    yt_desc = extract_after(r"##\s*২\.\s*YouTube SEO ডেসক্রিপশন")
    yt_tags = extract_after(r"##\s*৩\.\s*YouTube ট্যাগস")
    pinned_comment = extract_after(r"##\s*৪\.\s*পিন কমেন্ট")
    fb_caption = extract_after(r"##\s*৫\.\s*Facebook ক্যাপশন") or f"{yt_title}\n\n{yt_desc}".strip()
    fb_tags = [t.strip() for t in yt_tags.split(",") if t.strip()]

    return {
        "yt_title": yt_title,
        "yt_titles": [yt_title] if yt_title else [],
        "yt_description": yt_desc,
        "yt_tags": yt_tags,
        "pinned_comment": pinned_comment,
        "playlist": "",
        "info_card_time": "",
        "category": "Entertainment",
        "fb_caption": fb_caption,
        "fb_tags": fb_tags,
    }


def load_channel_config() -> dict:
    cfg = Path(__file__).resolve().parent.parent / "channel_config.json"
    if cfg.exists():
        try:
            return json.loads(cfg.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def resolve_project_files(project_dir: str) -> dict:
    p = Path(project_dir).expanduser().resolve()
    if not p.exists():
        raise FileNotFoundError(f"Project directory not found: {p}")
    mp4s = list(p.glob("*.mp4"))
    if not mp4s:
        raise FileNotFoundError(f"No .mp4 file found in {p}")
    mp4_path = mp4s[0]
    vid_info = probe_video_format(mp4_path)
    is_long = vid_info["format"] == "long"

    thumbs_abc = [str(p / f"thumb-{k}.png") for k in ("A", "B", "C") if (p / f"thumb-{k}.png").exists()]
    thumb = p / "thumb.png"
    if not thumb.exists():
        if thumbs_abc:
            thumb = Path(thumbs_abc[0])
        else:
            pngs = list(p.glob("*.png"))
            thumb = pngs[0] if pngs else None
    thumb_16x9 = p / "thumb_16x9.png"
    yt_thumb = thumb_16x9 if thumb_16x9.exists() else thumb

    srts = list(p.glob("*.srt"))
    if (p / "subtitle.srt").exists():
        srt = p / "subtitle.srt"
    elif (p / "captions.srt").exists():
        srt = p / "captions.srt"
    else:
        srt = srts[0] if srts else None

    posting_details_md = p / "posting_details.md"
    posting_md = p / "posting.md"
    upload_md = p / "upload_details.md"
    if posting_details_md.exists():
        channel = "story-video-maker"
        meta = parse_posting_details(posting_details_md)
    elif posting_md.exists():
        channel = "cosmoclad"
        meta = parse_posting_md(posting_md, is_long=is_long)
    elif upload_md.exists():
        channel = "psycode"
        meta = parse_upload_details(upload_md)
    else:
        raise FileNotFoundError(f"Neither posting_details.md, posting.md, nor upload_details.md found in {p}")

    return {
        "project_dir": str(p),
        "channel": channel,
        "format": vid_info["format"],
        "width": vid_info["width"],
        "height": vid_info["height"],
        "mp4": str(mp4_path),
        "thumb": str(thumb) if thumb else "",
        "thumb_16x9": str(yt_thumb) if yt_thumb else "",
        "thumbs": thumbs_abc if (is_long and len(thumbs_abc) >= 2) else ([str(yt_thumb)] if yt_thumb else []),
        "srt": str(srt) if srt else "",
        "meta": meta,
    }


def get_next_schedule_slot(xlsx_path: Path = Path(__file__).resolve().parent.parent / "docs" / "published_video.xlsx") -> tuple[str, str]:
    """Read the newest (top, Row 2) scheduled Date & Time from published_video.xlsx and return the next 2x/day slot (12:00 PM / 07:00 PM)."""
    try:
        import openpyxl
        wb = openpyxl.load_workbook(xlsx_path, read_only=True)
        ws = wb.active
        newest_date_str, newest_time_str = None, None
        for row in ws.iter_rows(min_row=2, values_only=True):
            if row and row[0]:
                if len(row) >= 2 and row[1]:
                    newest_date_str = str(row[1]).strip()
                if len(row) >= 3 and row[2]:
                    newest_time_str = str(row[2]).strip()
                break  # Row 2 is always the newest entry
        wb.close()
        if newest_date_str:
            for fmt in ("%b %d, %Y", "%Y-%m-%d", "%m/%d/%Y"):
                try:
                    d = datetime.strptime(newest_date_str, fmt).date()
                    if newest_time_str and "12:00" in newest_time_str:
                        return d.strftime("%b %-d, %Y"), "07:00 PM"
                    return (d + timedelta(days=1)).strftime("%b %-d, %Y"), "12:00 PM"
                except ValueError:
                    continue
    except Exception:
        pass
    now = datetime.now()
    target = now.date() if now.hour < 11 else (now.date() + timedelta(days=1))
    return target.strftime("%b %-d, %Y"), "12:00 PM"


def normalize_schedule_date(date_str: str) -> str:
    s = date_str.strip()
    if not s:
        return ""
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%b %d, %Y", "%B %d, %Y", "%d %b %Y", "%d %B %Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%m/%d/%Y")
        except ValueError:
            continue
    return s


# ---------------- Minimal RFC 6455 WebSocket Server ----------------

def ws_encode_text(text: str) -> bytes:
    data = text.encode("utf-8")
    length = len(data)
    if length < 126:
        header = struct.pack("!BB", 0x81, length)
    elif length < 65536:
        header = struct.pack("!BBH", 0x81, 126, length)
    else:
        header = struct.pack("!BBQ", 0x81, 127, length)
    return header + data


def ws_encode_pong(payload: bytes) -> bytes:
    length = len(payload)
    return struct.pack("!BB", 0x8A, length) + payload


async def ws_read_frame(reader: asyncio.StreamReader) -> tuple[int, bytes] | None:
    try:
        header = await reader.readexactly(2)
    except asyncio.IncompleteReadError:
        return None
    b1, b2 = header[0], header[1]
    opcode = b1 & 0x0F
    masked = bool(b2 & 0x80)
    length = b2 & 0x7F
    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]
    mask_key = await reader.readexactly(4) if masked else b""
    payload = await reader.readexactly(length)
    if masked:
        payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))
    return opcode, payload


async def handle_ws_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    global active_ws_writer
    try:
        raw_req = await reader.readuntil(b"\r\n\r\n")
    except Exception:
        writer.close()
        return

    req_text = raw_req.decode("utf-8", errors="ignore")
    m = re.search(r"Sec-WebSocket-Key:\s*(\S+)", req_text, re.IGNORECASE)
    if not m:
        writer.write(b"HTTP/1.1 400 Bad Request\r\n\r\n")
        await writer.drain()
        writer.close()
        return

    key = m.group(1).strip()
    accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode("utf-8")).digest()).decode("utf-8")
    handshake = (
        "HTTP/1.1 101 Switching Protocols\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
    )
    writer.write(handshake.encode("utf-8"))
    await writer.drain()

    active_ws_writer = writer

    try:
        while True:
            frame = await ws_read_frame(reader)
            if frame is None:
                break
            opcode, payload = frame
            if opcode == 0x8:  # close
                break
            if opcode == 0x9:  # ping
                writer.write(ws_encode_pong(payload))
                await writer.drain()
                continue
            if opcode == 0x1:  # text
                try:
                    msg = json.loads(payload.decode("utf-8"))
                except Exception:
                    continue
                if msg.get("type") == "ping":
                    writer.write(ws_encode_text(json.dumps({"type": "pong"})))
                    await writer.drain()
                    continue
                req_id = msg.get("id")
                if req_id and req_id in pending_requests:
                    fut = pending_requests.pop(req_id)
                    if not fut.done():
                        fut.set_result(msg)
    except Exception:
        pass
    finally:
        if active_ws_writer is writer:
            active_ws_writer = None
        try:
            writer.close()
        except Exception:
            pass


async def send_to_extension(action: str, payload: dict, timeout: float = 180.0) -> dict:
    if active_ws_writer is None:
        raise RuntimeError(
            "Psycode Bridge Chrome Extension is not connected. "
            "Make sure Chrome is open with the Psycode Bridge extension enabled (and click Reconnect in its popup if needed)."
        )
    req_id = str(uuid.uuid4())
    loop = asyncio.get_running_loop()
    fut = loop.create_future()
    pending_requests[req_id] = fut

    frame = ws_encode_text(json.dumps({"id": req_id, "action": action, "payload": payload}))
    active_ws_writer.write(frame)
    await active_ws_writer.drain()

    try:
        res = await asyncio.wait_for(fut, timeout=timeout)
    except asyncio.TimeoutError:
        pending_requests.pop(req_id, None)
        raise TimeoutError(f"Timed out waiting for Chrome Extension response for '{action}'")

    if not res.get("ok"):
        raise RuntimeError(res.get("error") or "Unknown error from Chrome Extension")
    return res.get("result", {})


# ---------------- MCP Tool Definitions ----------------

TOOLS = [
    {
        "name": "bridge_status",
        "description": "Check if the Psycode Bridge Chrome Extension is connected in the user's personal Chrome and list open YouTube Studio / Meta Business Suite tabs.",
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "upload_youtube_short",
        "description": "Upload a Psycode or CosmoClad project folder (Short or Long Video, auto-detected via ffprobe) to YouTube Studio in the user's personal Chrome. Fills Title/Titles A/B/C, Description, Thumbnail/Thumbnails A/B/C, Playlist, Category, Subtitles (.srt), Related Video (Shorts) or End Screen + Info Card (Long), sets Visibility to Unlisted (unless schedule_date is explicitly passed), and STOPS before clicking Save/Publish.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_dir": {"type": "string", "description": "Absolute path to project folder"},
                "related_video_title": {"type": "string", "description": "Optional Long Video title to search and link in Shorts Related Video"},
                "schedule_date": {"type": "string", "description": "Optional explicit schedule date (leave empty to publish as Unlisted)"},
                "schedule_time": {"type": "string", "description": "Optional explicit schedule time (leave empty to publish as Unlisted)"}
            },
            "required": ["project_dir"],
        },
    },
    {
        "name": "upload_youtube_video",
        "description": "Upload a CosmoClad or Psycode YouTube video (16:9 Long Video or 9:16 Short, auto-detected via ffprobe) to YouTube Studio in the user's personal Chrome, and STOPS before clicking Save/Publish.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_dir": {"type": "string", "description": "Absolute path to project folder"},
                "related_video_title": {"type": "string", "description": "Optional Long Video title to search and link in Shorts Related Video"},
                "schedule_date": {"type": "string", "description": "Optional schedule date (auto-calculated from published_video.xlsx for Psycode if omitted)"},
                "schedule_time": {"type": "string", "description": "Optional schedule time (auto-calculated as 07:00 AM or 08:00 PM for Psycode if omitted)"}
            },
            "required": ["project_dir"],
        },
    },
    {
        "name": "upload_facebook_reel",
        "description": "Upload a Psycode project folder to Facebook Reels via Meta Business Suite (Psycode page 1239379869267449) in the user's personal Chrome. Uploads MP4, Caption & Hashtags, Thumbnail, adds Tags one-by-one, advances Next -> Edit -> Next -> Share, selects Schedule with optional date and 08:00 PM time, and STOPS before clicking Schedule.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project_dir": {"type": "string", "description": "Absolute path to project folder"},
                "schedule_date": {"type": "string", "description": "Optional schedule date (e.g. 'Jan 7, 2027' or '2027-01-07')"},
                "schedule_time": {"type": "string", "description": "Optional schedule time (default '08:00 PM')"},
            },
            "required": ["project_dir"],
        },
    },
    {
        "name": "inspect_chrome_tab",
        "description": "Inspect buttons and inputs on an open YouTube Studio or Meta Business Suite tab in the user's personal Chrome.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "url_match": {"type": "string", "description": "Substring of the tab URL to inspect, e.g. 'studio.youtube.com' or 'business.facebook.com'"}
            },
            "required": ["url_match"],
        },
    },
]


async def handle_tool_call(name: str, args: dict) -> dict:
    if name == "bridge_status":
        if active_ws_writer is None:
            return {"connected": False, "message": "Extension not connected yet to ws://127.0.0.1:47832"}
        return await send_to_extension("status", {})

    if name == "inspect_chrome_tab":
        return await send_to_extension("inspect_tab", {"urlMatch": args.get("url_match", "")})

    if name in ("upload_youtube_short", "upload_youtube_video"):
        files = resolve_project_files(args["project_dir"])
        meta = files["meta"]
        cfg = load_channel_config()
        # YouTube uploads default to Unlisted (user manually schedules/publishes using Excel Date & Time).
        # Only schedule on YouTube if caller explicitly provides schedule_date.
        sched_date = args.get("schedule_date", "")
        sched_time = args.get("schedule_time", "")
        payload = {
            "channel": files["channel"],
            "yt_channel_id": cfg.get("youtube_channel_id", ""),
            "format": files["format"],
            "mp4": files["mp4"],
            "thumb": files["thumb_16x9"],
            "thumbs": files["thumbs"],
            "srt": files["srt"],
            "title": meta["yt_title"],
            "titles": meta["yt_titles"],
            "description": meta["yt_description"],
            "tags": meta["yt_tags"],
            "playlist": meta["playlist"],
            "category": meta["category"],
            "info_card_time": meta["info_card_time"],
            "info_cards": meta.get("info_cards", []),
            "related_video_title": args.get("related_video_title", ""),
            "schedule_date": sched_date,
            "schedule_time": sched_time,
        }
        return await send_to_extension("youtube_upload", payload, timeout=300.0)

    if name == "upload_facebook_reel":
        files = resolve_project_files(args["project_dir"])
        meta = files["meta"]
        cfg = load_channel_config()
        sched_date = args.get("schedule_date", "")
        sched_time = args.get("schedule_time", "")
        if not sched_date or not sched_time:
            auto_date, auto_time = get_next_schedule_slot()
            sched_date = sched_date or auto_date
            sched_time = sched_time or auto_time
        payload = {
            "channel": files["channel"],
            "fb_business_id": cfg.get("facebook_business_id", ""),
            "fb_asset_id": cfg.get("facebook_asset_id", ""),
            "format": files["format"],
            "mp4": files["mp4"],
            "thumb": files["thumb"],
            "title": meta["yt_title"],
            "caption": meta["fb_caption"],
            "tags": meta["fb_tags"],
            "schedule_date": normalize_schedule_date(sched_date),
            "schedule_time": sched_time,
        }
        return await send_to_extension("facebook_upload", payload, timeout=300.0)

    raise ValueError(f"Unknown tool: {name}")


# ---------------- MCP Stdio JSON-RPC Loop ----------------

def write_mcp_response(obj: dict):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


async def process_mcp_message(msg: dict):
    req_id = msg.get("id")
    method = msg.get("method", "")
    params = msg.get("params") or {}

    if req_id is None:
        return  # Notification

    try:
        if method == "initialize":
            result = {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "publisher-pro", "version": "1.0.0"},
            }
        elif method == "tools/list":
            result = {"tools": TOOLS}
        elif method == "tools/call":
            tool_name = params.get("name", "")
            tool_args = params.get("arguments") or {}
            out = await handle_tool_call(tool_name, tool_args)
            result = {
                "content": [{"type": "text", "text": json.dumps(out, indent=2, ensure_ascii=False)}]
            }
        elif method == "ping":
            result = {}
        else:
            write_mcp_response({
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32601, "message": f"Method not found: {method}"},
            })
            return

        write_mcp_response({"jsonrpc": "2.0", "id": req_id, "result": result})
    except Exception as e:
        write_mcp_response({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "isError": True,
                "content": [{"type": "text", "text": f"Error: {e}"}],
            },
        })


async def mcp_stdio_loop():
    loop = asyncio.get_running_loop()
    reader = asyncio.StreamReader()
    protocol = asyncio.StreamReaderProtocol(reader)
    await loop.connect_read_pipe(lambda: protocol, sys.stdin)

    while True:
        line = await reader.readline()
        if not line:
            break
        raw = line.decode("utf-8", errors="ignore").strip()
        if not raw:
            continue
        try:
            msg = json.loads(raw)
        except Exception:
            continue
        asyncio.create_task(process_mcp_message(msg))


async def keep_ws_server_bound():
    ws_server = None
    while ws_server is None:
        try:
            ws_server = await asyncio.start_server(handle_ws_client, WS_HOST, WS_PORT, reuse_address=True)
            return ws_server
        except OSError:
            await asyncio.sleep(2.0)


async def main():
    ws_task = asyncio.create_task(keep_ws_server_bound())
    try:
        await mcp_stdio_loop()
    finally:
        ws_task.cancel()
        if ws_task.done() and not ws_task.cancelled():
            srv = ws_task.result()
            if srv is not None:
                srv.close()
                await srv.wait_closed()


if __name__ == "__main__":
    asyncio.run(main())
