# Kanban Duplicate Cards

Dragging a card to another column left a copy in the old column, even though that column's count said 0. Each further
move could add another copy. The data was correct throughout.

## Root cause

In plain words: the drag library picks up a piece of the page and moves it itself. Vue, which draws the page, believed
each card was a bigger group of pieces than the one the library moved, so afterwards it cleared away the group and
missed the card.

Technically: `TaskCard` was the direct item of the draggable list, and its template did not have a single root node.
Vue renders such a component as a fragment: a start marker, the nodes, and an end marker. SortableJS moves only the
element, and `vue-draggable-plus` puts it back by element index, which ignores markers and comments. The element ends
up outside its own markers, and when Vue removes the fragment it is left behind.

## Why the first fix failed

1. Originally the card's root was a context menu that adds placeholder nodes around the card.
2. The first fix (commit `63b5841`) wrapped the card in one `<div>`, and put an HTML comment above that `<div>` to
   explain why.
3. Vue keeps template comments in development and strips them from production builds. Under `pnpm dev` the comment and
   the `<div>` made two root nodes, so the component was a fragment again.
4. The fix was tested only on the production build, where it worked.

## Evidence

Reproduced in Chrome under `nuxt dev`, with real PostgreSQL and a stand-in for the Supabase APIs:

- The copy was on screen straight after the drop, before the server had answered.
- It still happened with live updates blocked, and with live updates blocked and the optimistic update switched off.
  So Realtime, Vue Query, the database functions and the data were not the cause.
- The old column's list contained the template comment.
- Removing only that comment stopped the duplication.

## Solution

`KanbanBoard.vue` now creates each draggable item itself:

```vue
<div v-for="task in lanes[column.id]" :key="task.id" :data-id="task.id" class="task-item rounded-lg">
  <TaskCard :task="task" />
</div>
```

Whatever `TaskCard` renders now moves inside that element. `TaskCard.vue` no longer needs a wrapper or a comment. The
query cache stays the only source of truth; the arrays given to the drag library only mirror it. The library did not
need replacing.

## Later change: the footer inside the drop area

Commit `736fd91` moved the "+ Add task" footer inside each column's draggable list so that the whole column body accepts
drops. Cards carry the class `task-item`, the list drags only `.task-item`, and positions are counted with
`newDraggableIndex`, which ignores the footer. The footer is also a `v-for` element, so the rule above still holds.

## Dependency trace

`KanbanBoard.vue` → `vue-draggable-plus` → SortableJS for the drag; `KanbanBoard.vue` → `TaskCard.vue` → `ContextActions`
→ Reka UI context menu for what each item renders; `drop()` → `features/tasks/mutations.ts` → `pendingWrites` →
query cache → back to the board's arrays. Graphify shows the library imports but not the link to `TaskCard.vue`, which
Nuxt imports automatically, so that step was traced in the source.

## Guards

- `tests/unit/draggableItems.test.ts`: every item of every `VueDraggable` must be a plain element with `v-for`.
- `tests/e2e/kanban.spec.ts`: one task moved more than 20 times, checked on the page after each move; drops below the
  footer; filtered, sorted and limited columns; touch; repeated and late live updates; the footer stays below all cards.
- `pnpm test:e2e:dev`: the board tests against the development server.

## Lesson

Test drag-and-drop on the server you actually run, not only on the production build.

Related: [[Features/Tasks|Tasks]] · [[Engineering/Testing|Testing]] · [Moving a card](../../ARCHITECTURE.md#moving-a-card)
