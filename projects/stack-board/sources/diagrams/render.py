"""Render the four editable StackBoard diagrams with the Python standard library."""
from html import escape
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "public" / "diagrams"
W = 1440
INK = "#152622"
MUTED = "#405952"
LINE = "#7d948a"


def label(x, y, value, size=20, weight=400, color=INK):
    return (
        f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" '
        f'fill="{color}">{escape(value)}</text>'
    )


def box(x, y, width, heading, lines, *, dark=False, height=104):
    fill, title, text = ("#1b3930", "#ffffff", "#d0e6dd") if dark else ("#ffffff", INK, MUTED)
    return [
        f'<rect x="{x}" y="{y}" width="{width}" height="{height}" rx="17" fill="{fill}" stroke="#c9d9d0"/>',
        label(x + 21, y + 34, heading, 23, 650, title),
        *[label(x + 21, y + 63 + offset * 19, line, 16, 400, text) for offset, line in enumerate(lines)],
    ]


def arrow(*points, dashed=False):
    route = " ".join(f"{x},{y}" for x, y in points)
    pattern = ' stroke-dasharray="8 6"' if dashed else ""
    return f'<polyline points="{route}" fill="none" stroke="{LINE}" stroke-width="2.4"{pattern} marker-end="url(#arrow)"/>'


def panel(x, y, width, height, heading):
    return [
        f'<rect x="{x}" y="{y}" width="{width}" height="{height}" rx="26" fill="#eaf1eb" stroke="#d8e5da"/>',
        label(x + 22, y + 32, heading, 17, 700, MUTED),
    ]


def render(name, heading, description, height, items, footer):
    intro = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{height}" viewBox="0 0 {W} {height}" role="img" aria-labelledby="title description">',
        f'<title id="title">{escape(heading)}</title><desc id="description">{escape(description)}</desc>',
        f'<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto"><path d="M0 0 7 3.5 0 7Z" fill="{LINE}"/></marker></defs>',
        f'<rect width="{W}" height="{height}" rx="30" fill="#f6f7f2"/>',
        '<g font-family="Inter, system-ui, sans-serif">',
        '<rect x="44" y="42" width="12" height="12" rx="4" fill="#3c7860"/>',
        label(67, 54, "STACKBOARD / ENGINEERING", 16, 700, MUTED),
        label(44, 107, heading, 46, 720),
        label(46, 140, description, 18, 400, MUTED),
    ]
    end = [
        f'<path d="M44 {height - 61}H1396" stroke="#dae4dc"/>',
        label(46, height - 31, footer, 16, 500, MUTED),
        "</g></svg>",
    ]
    (OUT / f"stack-board-{name}.svg").write_text("\n".join(intro + items + end) + "\n")


OUT.mkdir(parents=True, exist_ok=True)
render("architecture", "System architecture", "A browser-rendered Nuxt app backed by Supabase, with Nitro for server-only operations.", 794, [
    *panel(44, 174, 1352, 263, "BROWSER CLIENT  /  VERCEL HOSTING"),
    *panel(44, 468, 1352, 243, "SUPABASE  /  MANAGED BACKEND"),
    arrow((352, 272), (398, 272)),
    arrow((898, 272), (974, 272)),
    arrow((508, 437), (508, 454), (352, 454), (352, 518), (212, 518), (212, 537)),
    arrow((596, 437), (596, 537)),
    arrow((742, 437), (742, 453), (888, 453), (888, 537)),
    arrow((812, 437), (812, 445), (1193, 445), (1193, 537)),
    arrow((1130, 321), (1130, 426), (692, 426), (692, 537)),
    arrow((1368, 269), (1380, 269), (1380, 374), (1368, 374), dashed=True),
    *box(68, 224, 284, "User browser", ["Authenticated application UI", "Direct Supabase client access"], dark=True),
    *box(398, 220, 500, "Nuxt + Vue", ["SPA, route redirects and UI"], dark=True, height=75),
    *box(398, 308, 240, "Vue Query", ["Server state and cache"], height=104),
    *box(658, 308, 240, "Pinia", ["Client UI and workspace state"], height=104),
    *box(974, 220, 394, "Nitro API", ["Invites, account deletion, file verification", "Vercel Cron → maintenance endpoint"]),
    *box(974, 338, 394, "Resend", ["Optional invitation and digest delivery"], height=74),
    *box(68, 537, 284, "Supabase Auth", ["Session and OAuth providers", "Authenticated request identity"]),
    *box(376, 537, 385, "PostgreSQL + PostgREST", ["Authorized table operations and RPCs", "RLS policies and transactional writes"], dark=True),
    *box(785, 537, 260, "Storage", ["Private attachments", "Project-scoped access"]),
    *box(1069, 537, 299, "Realtime", ["Postgres Changes, broadcast", "and presence"]),
    label(379, 679, "pg_cron schedules database jobs where enabled.", 16, 500, MUTED),
], "Solid arrows show service calls or subscriptions. Dashed arrows mark optional delivery.")

render("database-architecture", "Database relationships", "Selected PostgreSQL entities and the foreign keys that connect them.", 920, [
    *panel(44, 172, 1352, 132, "IDENTITY AND WORKSPACE"),
    *panel(44, 325, 1352, 272, "PROJECT AND PLANNING"),
    *panel(44, 618, 1352, 220, "TASK-RELATED RECORDS"),
    arrow((302, 252), (367, 252)), arrow((1072, 252), (1008, 252)),
    arrow((1220, 286), (1220, 313), (310, 313), (310, 382)),
    arrow((338, 425), (370, 425)), arrow((338, 425), (350, 425), (350, 369), (823, 369), (823, 382)),
    arrow((338, 425), (350, 425), (350, 365), (1200, 365), (1200, 382)),
    arrow((218, 469), (218, 534), (538, 534)),
    arrow((504, 468), (504, 505), (580, 505), (580, 508)),
    arrow((824, 468), (824, 505), (789, 505), (789, 508)),
    arrow((1203, 468), (1203, 605), (892, 605), (892, 667)),
    arrow((719, 597), (719, 608), (342, 608), (342, 667)),
    arrow((719, 597), (719, 667)),
    arrow((719, 597), (719, 608), (1211, 608), (1211, 667)),
    *box(68, 209, 234, "User profiles", ["auth.users → profiles"], height=76),
    *box(367, 209, 641, "workspace_members", ["user_id → profiles.id  ·  workspace_id → workspaces.id"], height=76),
    *box(1072, 209, 296, "workspaces", ["Tenant boundary"], height=76, dark=True),
    *box(68, 382, 270, "projects", ["workspace_id → workspaces"], dark=True, height=87),
    *box(370, 382, 266, "board_columns", ["project_id → projects"], height=87),
    *box(674, 382, 299, "sprints / milestones", ["Each has project_id"], height=87),
    *box(1011, 382, 357, "Project-level dependents", ["project_members, custom_fields,", "automation_rules → projects"]),
    *box(538, 508, 361, "tasks", ["project_id, column_id, sprint_id,", "milestone_id and parent_id"], dark=True, height=89),
    *box(68, 667, 425, "Discussion and files", ["comments, attachments and time_entries", "reference a task and its project"]),
    *box(507, 667, 425, "Relationships and values", ["task_relationships references two tasks.", "task_field_values references task and field."]),
    *box(946, 667, 422, "Notifications", ["User and optional workspace, project", "and task references"]),
    label(71, 811, "task_dependencies separately stores blocking_task_id and blocked_task_id.", 16, 500, MUTED),
], "Arrows show parent-to-dependent groups. Optional and composite keys are summarized.")

render("realtime-flow", "Realtime task collaboration", "A Kanban move is optimistic in the initiating tab and authoritative in PostgreSQL.", 766, [
    *panel(44, 171, 1352, 184, "INITIATING TAB AND DATABASE WRITE"),
    *panel(44, 384, 1352, 193, "COMMITTED CHANGES"),
    arrow((370, 269), (401, 269)), arrow((704, 269), (735, 269)), arrow((1038, 269), (1069, 269)),
    arrow((1222, 319), (1222, 423)),
    arrow((1069, 475), (1038, 475)), arrow((735, 475), (704, 475)), arrow((401, 475), (370, 475)),
    arrow((1222, 319), (1379, 319), (1379, 650), (1350, 650), dashed=True),
    *box(68, 217, 302, "1  Drag a task", ["Drop in a destination column", "at a supported insertion point."], dark=True),
    *box(401, 217, 303, "2  Patch cached cards", ["Cancel competing reads.", "Queue writes per board."]),
    *box(735, 217, 303, "3  Call move_task", ["PostgREST forwards the RPC", "using the caller’s session."]),
    *box(1069, 217, 303, "4  Commit move", ["Check project edit permission.", "Write order and activity in SQL."], dark=True),
    *box(1069, 423, 303, "5  Deliver change", ["Supabase Postgres Changes", "plus client broadcast hints."]),
    *box(735, 423, 303, "6  Receive in other tabs", ["Authorized project channel", "and RLS-visible task events."]),
    *box(401, 423, 303, "7  Reconcile", ["Patch a fresh card or queue", "a targeted card read."]),
    *box(68, 423, 302, "8  Show saved state", ["Merge authoritative data or", "fall back to a full board read."], dark=True),
    *box(402, 611, 947, "If the write fails", ["Undo the rejected optimistic change, preserve later pending edits, and refresh the affected data."], height=74),
], "Initiating tab also reconciles on settlement. Reconnected channels request a catch-up read.")

render("auth-security", "Authentication and access", "Supabase identifies the user. PostgreSQL and Storage enforce data access.", 800, [
    *panel(44, 172, 1352, 197, "IDENTITY AND SESSION"),
    *panel(44, 396, 1352, 315, "AUTHORIZATION BY REQUEST PATH"),
    arrow((377, 271), (414, 271)), arrow((747, 271), (784, 271)), arrow((1115, 271), (1152, 271)),
    arrow((1240, 316), (1240, 382), (403, 382), (403, 456)),
    arrow((1240, 382), (730, 382), (730, 456)),
    arrow((1240, 382), (1240, 456)),
    arrow((219, 560), (219, 592)), arrow((730, 560), (730, 592)), arrow((1240, 560), (1240, 592)),
    *box(68, 220, 309, "Sign in", ["Email/password or enabled", "Google and GitHub OAuth."], dark=True),
    *box(414, 220, 333, "Supabase Auth", ["Creates and refreshes the session.", "Auth callback completes redirects."]),
    *box(784, 220, 331, "Protected routes", ["Nuxt Supabase redirects users", "who need a session."]),
    *box(1152, 220, 216, "User JWT", ["Identifies the caller", "to backend services."], dark=True),
    *box(68, 456, 420, "PostgREST table reads and writes", ["Workspace membership and project role", "are enforced through RLS policies."]),
    *box(520, 456, 420, "Database RPC", ["Invoker operations use RLS. Privileged", "functions check caller permissions."]),
    *box(972, 456, 396, "Private attachment storage", ["Object policies restrict project access.", "Nitro checks session and attachment."], dark=True),
    *box(68, 592, 420, "Project scope", ["Workspace-visible or restricted projects."], height=75),
    *box(520, 592, 420, "Transactional checks", ["Writes use the intended project scope."], height=75),
    *box(972, 592, 396, "Verification", ["Uploader ownership, type and size."], height=75),
], "Nitro keeps privileged credentials server-side. Private Realtime channels also authorize project access.")
