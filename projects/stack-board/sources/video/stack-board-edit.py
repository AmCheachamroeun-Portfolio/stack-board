"""Assemble real Playwright WebM clips into a 1080p H.264 portfolio cut."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = "/System/Library/Fonts/HelveticaNeue.ttc"
SIZE = (1920, 1080)
CLIPS = [
    ("01-workspace", 0.7, 4.8), ("02-project", 0.7, 3.8),
    ("03-kanban", 0.7, 5.5), ("04-task", 0.7, 6.0),
    ("05-timeline", 0.65, 3.7), ("06-calendar", 0.65, 3.7),
    ("07-roadmap", 0.65, 3.7), ("08-sprint", 0.65, 3.7), ("09-milestones", 0.65, 3.0),
    ("10-workload", 0.65, 3.7), ("11-time", 0.65, 3.7), ("12-analytics", 0.65, 3.7),
    ("13-automation", 0.65, 3.7), ("14-templates", 0.65, 3.0), ("15-notes", 0.65, 3.7),
    ("16-search", 1.65, 4.2), ("17-inbox", 0.55, 2.7),
    ("18-dark", 0.65, 3.7), ("19-mobile", 0.65, 3.7),
]


def run(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", *map(str, args)], check=True)


def card(path, title, subheading):
    image = Image.new("RGB", SIZE, "#13251e")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((54, 54, 1866, 1026), 44, outline="#3a544a", width=2)
    x, y = 906, 309
    draw.rounded_rectangle((x, y, x + 108, y + 108), 28, fill="#243b31")
    for dx, dy, width, color in [(35, 20, 48, "#7fd6c2"), (24, 42, 53, "#3aa892"), (19, 64, 48, "#1f7a69")]:
        draw.rounded_rectangle((x + dx, y + dy, x + dx + width, y + dy + 23), 8, fill=color)
    title_font = ImageFont.truetype(FONT, 86, index=1)
    subtitle_font = ImageFont.truetype(FONT, 36)
    draw.text((960, 480), title, anchor="mt", font=title_font, fill="#f7fbf4")
    draw.text((960, 615), subheading, anchor="mt", font=subtitle_font, fill="#b8d1c2")
    image.save(path)


def encode(input_args, output, duration, mobile=False):
    geometry = (
        "scale=-2:990,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:0x13251e,setsar=1"
        if mobile else "scale=1920:1080,setsar=1"
    )
    run(*input_args, "-t", duration, "-vf", f"{geometry},fps=30,format=yuv420p",
        "-an", "-c:v", "libx264", "-preset", "fast", "-crf", 19, output)


def duration(path):
    result = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                                      "format=duration", "-of", "json", str(path)])
    return float(json.loads(result)["format"]["duration"])


def assemble(raw):
    with tempfile.TemporaryDirectory(prefix="stackboard-edit-") as tmp:
        work = Path(tmp)
        pieces = []
        for title, subtitle, seconds, key in [
            ("StackBoard", "Modern Project Management & Team Collaboration", 4.0, "intro"),
            ("Built by Am Cheachamroeun", "Full-Stack Developer", 4.5, "outro"),
        ]:
            card(work / f"{key}.png", title, subtitle)
            encode(["-loop", "1", "-i", work / f"{key}.png"], work / f"{key}.mp4", seconds)
        pieces.append(work / "intro.mp4")
        for name, start, length in CLIPS:
            source = raw / f"stack-board-{name}.webm"
            target = work / f"{name}.mp4"
            # WebM screen records can omit format duration. ffmpeg clips naturally at the end.
            encode(["-ss", start, "-i", source], target, length, name.endswith("mobile"))
            pieces.append(target)
        pieces.append(work / "outro.mp4")
        playlist = work / "playlist.txt"
        playlist.write_text("".join(f"file '{piece.name}'\n" for piece in pieces))
        output = ROOT / "public/videos/stack-board-product-demo.mp4"
        run("-f", "concat", "-safe", 0, "-i", playlist, "-c", "copy", "-movflags", "+faststart", "-map_metadata", "-1", output)
        seconds = duration(output)
        if not 60 <= seconds <= 90:
            raise ValueError(f"Unexpected duration: {seconds:.2f}s")
        print(f"{output.name}: {seconds:.2f}s")


if __name__ == "__main__":
    assemble(Path(sys.argv[1]))
