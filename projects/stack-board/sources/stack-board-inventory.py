"""Optimize screenshots and rebuild the manifest and Cloudinary inventory from checked files."""
import json
from pathlib import Path
import subprocess
from xml.etree import ElementTree as ET

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
PLAN = json.loads((ROOT / "sources/demo/stack-board-capture-plan.json").read_text())
FEATURED = {1, 3, 5, 7, 11, 16, 17, 24}
DIAGRAMS = [
    ("architecture", "System architecture", "Nuxt and Nitro on Vercel connect to Supabase PostgreSQL, Auth, Storage and Realtime, with optional Resend delivery."),
    ("database-architecture", "Database architecture", "Selected foreign key relationships between StackBoard workspaces, projects, tasks and supporting records."),
    ("realtime-flow", "Realtime collaboration", "A task move starts as an optimistic client update, commits in PostgreSQL and reconciles across authorized tabs."),
    ("auth-security", "Authentication and authorization", "Supabase sessions identify the caller and authorize data through RLS, project-scoped RPCs and private Storage policies."),
]


def inspect(path):
    fmt = path.suffix[1:].upper()
    if fmt == "SVG":
        svg = ET.parse(path).getroot()
        width, height = (int(svg.get(key)) for key in ("width", "height"))
    elif fmt == "MP4":
        probe = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                         "-show_streams", "-show_format", "-of", "json", str(path)])
        details = json.loads(probe)
        stream = details["streams"][0]
        width, height = stream["width"], stream["height"]
        assert (width, height, stream["codec_name"], stream["r_frame_rate"]) == (1920, 1080, "h264", "30/1")
        assert 60 <= float(details["format"]["duration"]) <= 90
    else:
        with Image.open(path) as source:
            source.verify()
        with Image.open(path) as source:
            width, height = source.size
            assert source.format == fmt
    return {"format": fmt, "width": width, "height": height, "fileSizeBytes": path.stat().st_size}


def optimize(path, mobile):
    with Image.open(path) as source:
        assert source.size == ((780, 1688) if mobile else (2880, 1800))
        canvas = ImageOps.contain(source.convert("RGB"), (780, 1688) if mobile else (1920, 1200))
        output = path.with_suffix(".webp")
        canvas.save(output, quality=94, method=6, exact=True)
        return output


def build():
    assets = []

    def add(path, category, title, description, featured=False, local_only=False):
        target = ROOT / path
        present = target.is_file()
        folder = None if local_only else f"portfolio/stack-board/{category}"
        item = {
            "id": target.stem,
            "filename": target.name,
            "path": path,
            "category": category,
            "title": title,
            "description": description,
            "alt": description if target.suffix != ".mp4" else "StackBoard product tour of Studio North in the desktop and phone interfaces.",
            **(inspect(target) if present else {key: None for key in ("format", "width", "height", "fileSizeBytes")}),
            "displayOrder": len(assets) + 1,
            "featured": featured,
            "status": "completed" if present else "requires-manual-capture",
            "uploadStatus": "local-only" if local_only else "pending" if present else "blocked",
            "cloudinaryFolder": folder,
            "cloudinaryPublicId": target.stem if folder else None,
            "cloudinaryUrl": None,
        }
        assets.append(item)
        return item

    add("public/cover/stack-board-cover.webp", "cover", "StackBoard project cover",
        "StackBoard branding beside the actual Atlas Kanban board.", True, local_only=True)
    for screen, _, _, _, title, description, *_ in PLAN:
        category = "mobile" if screen.startswith("mobile-") else "desktop"
        path = f"public/screenshots/{category}/stack-board-{screen}.png"
        item = add(path, category, title, description, category == "desktop" and int(screen[:2]) in FEATURED)
        if item["status"] == "completed":
            output = optimize(ROOT / path, category == "mobile")
            item["deliveryVariant"] = {"filename": output.name, "path": str(output.relative_to(ROOT)), **inspect(output)}
    for key, title, description in DIAGRAMS:
        add(f"public/diagrams/stack-board-{key}.svg", "diagrams", title, description)
    add("public/videos/stack-board-product-demo.mp4", "videos", "StackBoard product demo",
        "A recorded walkthrough of Studio North, from project planning and task updates through reporting and mobile.", True)
    add("public/videos/stack-board-demo-poster.webp", "videos", "StackBoard demo video poster",
        "The Atlas Kanban board in Studio North with tasks across five populated columns.", local_only=True)

    (ROOT / "ASSET_MANIFEST.json").write_text(json.dumps({"project": "stack-board", "assets": assets}, indent=2, ensure_ascii=False) + "\n")
    table = []
    for a in assets:
        if a["status"] != "completed":
            continue
        dims = f'{a["width"]} × {a["height"]}'
        delivery = a.get("deliveryVariant")
        upload = f'`{a["cloudinaryFolder"]}` · `{a["cloudinaryPublicId"]}`' if a["cloudinaryFolder"] else "Local cover" if a["category"] == "cover" else "Local video poster"
        info = f'{a["format"]} · {dims} · {a["fileSizeBytes"]:,} B'
        if delivery:
            info += f' / WebP · {delivery["width"]} × {delivery["height"]} · {delivery["fileSizeBytes"]:,} B'
        path = f'[{a["filename"]}]({a["path"]})'
        if delivery:
            path += f' / [WebP]({delivery["path"]})'
        url = "—" if a["cloudinaryFolder"] is None else a["cloudinaryUrl"] or "Confirm after upload"
        table.append(f'| {path} | {a["category"]} | {upload} | {info} | {a["description"]} | {a["uploadStatus"]} | {url} |')
    header = """# Cloudinary assets

Use `portfolio/stack-board/desktop`, `mobile`, `diagrams` and `videos` as the respective asset folders. The suggested public IDs are filename stems and assume Cloudinary dynamic folders. In fixed-folder mode, copy the actual folder-prefixed public ID from the asset details. The URL and upload status are unset until an upload is verified.

Keep the cover and demo poster local. Upload the WebP listed for each screenshot as the image delivery source and retain the original PNG in this package. Use image resource type for screenshots and SVGs and video resource type for the MP4. Verify responsive widths, dimensions, zoom, video playback and the original after delivery. Use the existing portfolio media helpers and keep the actual public ID and confirmed URL in the manifest.

| Local asset | Category | Folder and public ID | Format, dimensions and size | Description | Upload status | Cloudinary URL |
| --- | --- | --- | --- | --- | --- | --- |
"""
    (ROOT / "CLOUDINARY_ASSETS.md").write_text(header + "\n".join(table) + "\n")


if __name__ == "__main__":
    build()
