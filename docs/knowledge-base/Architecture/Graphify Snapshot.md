# Graphify Snapshot

The existing 4 December 2026 Graphify snapshot is in `graphify-out/` at the repository root. Its report records 3,344 nodes,
6,047 edges and 229 communities, including inferred relationships. The review used it for repository orientation and
cross-checked portfolio diagrams against the source, migrations and runtime configuration.

Graphify was absent from PATH and its graph export was not regenerated for the 7 December portfolio pass. The generated
graph still represents the earlier revision. The [architecture sources](../../../projects/stack-board/sources/diagrams/render.py)
and [verification report](../../../projects/stack-board/VERIFICATION_REPORT.md) cover the current portfolio snapshot.

## Repository cleanup · 7 December 2026

The checkout keeps application source, tests, migrations, the knowledge base, and the four public-facing diagrams. The
workflow drafts now live in `docs/examples/github/`. The [portfolio package](../../../projects/stack-board/README.md)
indexes verified Cloudinary media and the independent archive. The CLI remained unavailable during cleanup. The graph
payload and interactive HTML still reflect the 4 December extraction.
