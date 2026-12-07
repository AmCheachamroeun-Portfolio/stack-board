# StackBoard portfolio handover

**Slug** `stack-board`  
**Role** Full-Stack Developer · Am Cheachamroeun  
**Tagline** Modern Project Management & Team Collaboration Platform

StackBoard brings Kanban, sprint planning, timelines, team workload and time reporting into one real-time workspace for software and product teams. It uses Nuxt and Vue, Nitro, TanStack Vue Query, Pinia and Supabase PostgreSQL, Auth, Storage and Realtime. The project focuses on low-friction planning, realtime concurrency and workspace-scoped authorization. The [portfolio copy](PORTFOLIO_CONTENT.md) includes the full description, feature categories, stack and engineering narratives. Use the [verification report](VERIFICATION_REPORT.md) for test counts and performance context.

## Media

- **Cover** `public/cover/stack-board-cover.webp`. Bundle it as a local project asset alongside the existing project covers.
- **Featured screenshots** Dashboard (01), overview (03), Kanban (05), task details (07), Timeline (11), Analytics (16), Workload (17) and dark Kanban (24).
- **Desktop gallery** All 24 desktop views, in manifest order. Use project and task screenshots first, followed by planning and reporting.
- **Mobile gallery** Dashboard, Kanban, task details, My Tasks, Time and Khmer dashboard.
- **Video** `public/videos/stack-board-product-demo.mp4`. Pair it with the [1920 × 1080 Kanban poster](public/videos/stack-board-demo-poster.webp), extracted from the demo recording.
- **Diagrams** System, database, realtime flow and auth/security SVGs. Use the manifest alt text and offer a full-size view.

The [manifest](ASSET_MANIFEST.json) records paths, dimensions, alt text, display order and completion status for every asset. Use confirmed media entries when wiring the gallery. [Cloudinary setup and inventory](CLOUDINARY_ASSETS.md)

## Integration with the existing portfolio

1. Add the StackBoard project in the existing project content and translation structure. Use `stack-board` consistently in the content and media registry.
2. Put the local cover in `src/assets/projects/stack-board/covers/`. Follow the existing `coverLight` mapping in `src/data/projectMedia.ts`. Use the section’s existing fallback for dark theme if only one cover is configured.
3. Upload the selected WebP screenshot derivatives, SVGs and MP4 using the asset mapping. Use the final Cloudinary public ID in each media row and the filename stem for matching captions and alt text. Keep dimensions from the actual rendition.
4. Add the desktop, mobile, diagrams and video mappings in `src/data/projectMedia.ts`. Its helpers use the configured Cloudinary cloud name and produce responsive URLs. Bundle the poster at `src/assets/projects/stack-board/demo/stack-board-demo-poster.webp` and set the `poster` field to its filename. Only pass IDs that resolve in the intended resource type. In dynamic-folder mode the folder and public ID can be independent.
5. Reuse the existing project detail screen and gallery components. Add live and source links and verify keyboard navigation, enlargement, theme contrast, poster fallback and responsive delivery.
6. Build the portfolio locally and review its preview. Test the Cloudinary image requests and video playback before publishing.

## Recommended project page order

1. Hero with the local cover, role and short description.
2. Project overview.
3. Live demo and GitHub links.
4. Product demonstration video.
5. Featured screenshots.
6. Core functionality.
7. Project planning and collaboration.
8. Technology stack.
9. System architecture.
10. Database architecture.
11. Security and authorization, with the auth and realtime diagrams.
12. Engineering challenges and solutions.
13. Testing and performance.
14. Mobile experience and Khmer interface.
15. Full screenshot gallery.

Keep the hero, feature highlights and featured gallery concise. Put detailed engineering notes and the full gallery below the core presentation.

- [Live demo](https://stack-board.vercel.app/)
- [StackBoard source](https://github.com/AmCheachamroeun-Portfolio/stack-board)
- [Portfolio repository](https://github.com/AmCheachamroeun-Portfolio/amcheachamroeun-portfolio)
