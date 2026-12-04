# Design system

Calm, compact and legible. Glass is used where it helps you keep your place, and nowhere it would hurt reading.

## Logo

Three offset layers on a dark rounded tile. They read as a stack and as cards travelling across columns, and their
stagger traces an "S". Component: `app/components/common/StackLogo.vue`; favicon: `public/favicon.svg`. Layer colours,
front to back: `#1f7a69`, `#3aa892`, `#7fd6c2`, on `#16201e`.

Keep at least a quarter of the mark's width clear around it, and do not recolour or rotate it.

## Colour

Tokens are CSS variables in `app/assets/css/main.css`, defined for light and dark separately.

| Token                 | Light     | Dark      | Use                           |
| --------------------- | --------- | --------- | ----------------------------- |
| `--background`        | `#f4f2ee` | `#131416` | Page                          |
| `--surface`           | `#fffefc` | `#1c1e20` | Cards, tables, forms          |
| `--surface-sunken`    | `#eceae4` | `#17181a` | Wells and lanes               |
| `--foreground`        | `#1c1e1d` | `#eceeec` | Text                          |
| `--muted-foreground`  | `#5c625f` | `#a4aba8` | Secondary text (`text-muted`) |
| `--subtle-foreground` | `#6f746f` | `#8b928f` | Hints (`text-subtle`)         |
| `--primary`           | `#17705f` | `#4bbfa6` | Actions and selection         |
| `--destructive`       | `#b3362d` | `#ee7a70` | Irreversible actions          |
| `--warning`           | `#96600c` | `#dfae54` | Attention                     |

Eight named accent colours are used for projects, columns and labels. Colour never carries meaning alone: priority,
status and overdue states also have an icon or text. Charts use two series colours chosen to stay distinct for
colour-vision differences.

## Materials

| Class         | Where                              | Notes                 |
| ------------- | ---------------------------------- | --------------------- |
| `glass`       | Sidebar and top navigation         | Translucent with blur |
| `glass-float` | Menus, palette, floating panels    | Nearly opaque         |
| solid surface | Cards, forms, tables, task content | Always opaque         |

In CSS, write `-webkit-backdrop-filter` before `backdrop-filter`: in the other order the build keeps only Safari's.

Both glass classes fall back to solid colours when blur is unsupported or the person asks for reduced transparency. The
background has a faint warm and viridian light so the glass has something to show.

## Type, space, shape

- Geist Variable, with system and Khmer-capable fallbacks. Base size 13 px.
- Radii: 5, 7, 10 and 14 px. Three shadows: card, raised, floating.
- Density: `comfortable` (default) or `compact`, a per-person preference.

## Motion

120–180 ms, used to show where something came from. `prefers-reduced-motion` reduces animation to effectively none.

## Components

Base controls live in `app/components/ui`, written in the shadcn-vue style on Reka UI primitives with
class-variance-authority. Merge classes with `cn()`.

`components.json` is included for the shadcn-vue generator, but these tokens differ from its defaults (for example,
`muted` here is a text colour). Review and adapt anything the generator adds.

## States

Every data screen has a loading skeleton, an empty state that says what to do next, and an error state with retry. No
`alert()` dialogs. Destructive actions ask for confirmation.

## Responsive

| Width   | Behaviour                                                         |
| ------- | ----------------------------------------------------------------- |
| Phone   | Navigation in a drawer, task panel full width, calendar as a list |
| Tablet  | Toolbar wraps, lanes scroll sideways                              |
| Desktop | Collapsible sidebar, task panel on the right                      |

## Accessibility

Target: WCAG 2.2 AA. Visible focus rings, labelled controls, dialogs and menus with keyboard support, and keyboard
alternatives to dragging. A formal audit has not been done; contrast and screen-reader behaviour should be checked
before claiming conformance.
