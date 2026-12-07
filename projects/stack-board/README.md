# StackBoard portfolio assets

Studio North is the fictional workspace used for the screenshot gallery and recording. Application media was captured from the actual application on an isolated local Supabase stack with normal sign-in. See the manifest for the completed inventory and file metadata.

- [Verification report](VERIFICATION_REPORT.md)
- [Portfolio copy](PORTFOLIO_CONTENT.md)
- [Portfolio integration handover](PORTFOLIO_HANDOVER.md)
- [Cloudinary inventory](CLOUDINARY_ASSETS.md)
- [Demo video poster](public/videos/stack-board-demo-poster.webp)
- [Asset manifest](ASSET_MANIFEST.json)
- [Hosted verification checklist](../../docs/MANUAL_TASKS.md)
- [Studio North seed and data guide](sources/demo/README.md)
- [Screenshot capture states](sources/demo/stack-board-capture-plan.json)
- [Recording and export guide](sources/video/README.md)

The `public/` tree contains portfolio assets. The `sources/` tree contains editable diagram and cover renderers, recording and capture scripts, and the authenticated demo seed.

## Media archive

The repository retains the cover, demo poster, four SVG diagrams, and the editable rendering and capture scripts. The [Cloudinary inventory](CLOUDINARY_ASSETS.md) links the hosted gallery and product demo.

The original PNGs, WebP delivery copies, MP4, and source WebM recordings are in the sibling `StackBoard Archives` folder in the workspace's parent directory. The archive is named `stack-board-58f4a88-media.tar.gz` and contains 80 media files. Each media member was read back and checked against its original SHA-256 hash before removing the repository copy. Local archive storage is separate from the checkout and Cloudinary and is on the same machine.

**Archive SHA-256** `1a7827292002eaafaab53f55a725644f862598dab04d4ac4b1529fc9f867cee7`

Use the manifest's `archivePath` values as archive member names. The archive also contains the pre-cleanup manifest and `MEDIA_CHECKSUMS.json`. To restore a source file into the checkout, run `tar -xzf "<archive-path>" "<archive-member>"` from the repository root. Keep restored media outside Git during editing unless it belongs in the public repository.
