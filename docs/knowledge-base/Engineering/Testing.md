# Testing

Unit and server tests (Vitest), database tests (pgTAP), browser tests (Playwright). The GitHub Actions workflow is an inactive draft under `docs/examples/github/`.
Do not run tests that write data against the hosted project.

- Board drag-and-drop and the timeline are tested on both the built app and the development server (`pnpm test:e2e:dev`).
- How to run: [TESTING](../../TESTING.md)
- Latest results: [VERIFICATION](../../VERIFICATION.md)
