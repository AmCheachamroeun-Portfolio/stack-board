# StackBoard portfolio handover

The portfolio repository already contains the StackBoard project entry, content, local cover, and demo poster. Use the [project copy](PORTFOLIO_CONTENT.md) for descriptions, features, and engineering evidence. The project slug is `stack-board`.

## Media and integration reference

- Cover — [StackBoard cover](public/cover/stack-board-cover.webp), mapped to `coverLight` in the portfolio media registry.
- Demo — the [Cloudinary MP4](https://res.cloudinary.com/df3cyznc/video/upload/stack-board-product-demo.mp4), paired with the [local 1920 × 1080 poster](public/videos/stack-board-demo-poster.webp).
- Featured screenshots — Dashboard (01), Overview (03), Kanban (05), Task details (07), Timeline (11), Analytics (16), Workload (17), and Dark mode (24). The [delivery inventory](CLOUDINARY_ASSETS.md) lists the full desktop and mobile galleries.
- Diagrams — system architecture, database architecture, realtime flow, and authentication and authorization. The delivery inventory links both the local SVGs and the hosted copies.

The existing `src/data/projectMedia.ts` registry resolves Cloudinary public IDs and bundles the cover and poster from the local project asset folders. Use the [manifest](ASSET_MANIFEST.json) for asset dimensions, captions, and delivery URLs. Restore editable originals from the [archive](README.md#media-archive) when updating the published media.

## Project page order

Lead with the cover, overview, live and source links, and demo video. Follow with featured screenshots, functionality, architecture and security, engineering challenges, and the verification results. Keep the mobile gallery and remaining screenshots after the main case study.

[Live demo](https://stack-board.vercel.app/) · [StackBoard source](https://github.com/AmCheachamroeun-Portfolio/stack-board) · [Portfolio repository](https://github.com/AmCheachamroeun-Portfolio/amcheachamroeun-portfolio)
