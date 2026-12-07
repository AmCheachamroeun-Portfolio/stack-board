# StackBoard product demo

Record actual Studio North sessions on the disposable stack. At 1920 × 1080, use English and light theme until the dark-mode section. Keep the mobile segment at 390 × 844 and center that recording on the export canvas. Close browser chrome and popovers where practical. Only capture the studio’s fictional account and workspace.

| Approximate time | Screen and action                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 0–4 s            | StackBoard title and “Modern Project Management & Team Collaboration.”                                                                 |
| 4–13 s           | Dashboard → workspace Portfolio → Atlas Overview. Hold on project health and progress.                                                 |
| 13–25 s          | Atlas Board. Move **Optimize dashboard API queries** from In Progress to In Review. Open the task panel and complete a checklist item. |
| 25–43 s          | Atlas Timeline, Calendar, workspace Roadmap, Sprint 02 backlog, then milestones. Hold briefly for labels and dates.                    |
| 43–54 s          | Workspace Workload, personal Time and Atlas Analytics.                                                                                 |
| 54–72 s          | Review automation, project templates, Release handoff notes, search for “onboarding” and Inbox.                                        |
| 72–85 s          | Atlas Kanban in dark mode, mobile My Tasks, then “Built by Am Cheachamroeun” and “Full-Stack Developer.”                               |

Use cuts between screens and avoid zooming into controls. The editor splices real recorded video, adds the brand title cards, and outputs silent 1920 × 1080 H.264 MP4 with 30 FPS and fast-start metadata.

```bash
node projects/stack-board/sources/video/stack-board-record.mjs /tmp/stack-board-studio-north.json /tmp/stack-board-recordings
python3 projects/stack-board/sources/video/stack-board-edit.py /tmp/stack-board-recordings
```

The source cut changes a task status and a checklist item. Before repeating those clips, restore the task to In Progress and uncheck the verification item in the disposable workspace. Take the reference stills first so the original demo state is available for gallery comparisons. PyPI Pillow and FFmpeg are used for offline editing. The source renderer uses the macOS Helvetica Neue font path.

The [published poster](../../public/videos/stack-board-demo-poster.webp) uses the frame at 1.1 seconds in the archived `stack-board-03-kanban.webm`. See the [media archive](../../README.md#media-archive) to recover raw clips for re-editing. It preserves the recording’s 1920 × 1080 framing and is encoded as lossless WebP.
