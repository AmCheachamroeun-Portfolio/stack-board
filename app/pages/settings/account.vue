<script setup lang="ts">
import { ImageUp, LogOut } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { deleteAccountSchema, passwordSchema } from '#shared/schemas'
import type { Database } from '#shared/types/database.types'
import type { ThemeChoice } from '~/composables/useTheme'
import { useWorkspace } from '~/features/workspaces/queries'
import { queryKeys } from '~/features/queryKeys'

useHead({ title: 'Account settings' })
const route = useRoute()
const router = useRouter()
const db = useDb()
const client = useQueryClient()
const userId = useUserId()
const { context } = useWorkspace()
const profile = computed(() => context.data.value?.profile)
const ui = useUiStore()
const { prefs } = usePrefs()
const savePrefs = useSavePrefs()
const { preference, setTheme } = useTheme()
const upload = useImageUpload()
const signOut = useSignOut()
const leaving = useLeaving()
const tabs = ['profile', 'preferences', 'notifications', 'security'] as const
const tab = computed(() => tabs.find((t) => t === route.query.tab) ?? 'profile')
const refresh = () =>
  Promise.all(
    [queryKeys.context.all, queryKeys.members.all, queryKeys.board.all].map((queryKey) =>
      client.invalidateQueries({ queryKey }),
    ),
  )

const name = ref('')
watch(
  () => profile.value?.full_name,
  (value) => {
    name.value = value ?? ''
  },
  { immediate: true },
)
const saveProfile = useMutation({
  mutationFn: (patch: { full_name?: string; avatar_path?: string | null }) =>
    affected(db.from('profiles').update(patch).eq('id', userId.value!).select('id')),
  onSuccess: refresh,
})
const uploading = ref(false)
async function chooseAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  uploading.value = true
  try {
    const old = profile.value?.avatar_path
    const result = await upload(file, `users/${userId.value!}`)
    await saveProfile.mutateAsync({ avatar_path: result.path })
    await result.removeOld(old)
  } catch (error) {
    toast.error(toMessage(error, 'The photo could not be uploaded.'))
  } finally {
    uploading.value = false
  }
}

type NotificationPatch = Database['public']['Tables']['notification_preferences']['Update']
const notify = computed(() => context.data.value?.notification_preferences)
const saveNotify = useMutation({
  mutationFn: (patch: NotificationPatch) =>
    affected(db.from('notification_preferences').update(patch).eq('user_id', userId.value!).select('user_id')),
  onSettled: () => client.invalidateQueries({ queryKey: queryKeys.context.all }),
})
const kinds = [
  ['task_assigned', 'Assigned to me', 'Someone assigns you a task.'],
  ['task_mentioned', 'Mentions', 'Someone @mentions you in a comment.'],
  ['comment_added', 'Comments', 'New comments on tasks you report, are assigned to or follow.'],
  ['status_changed', 'Status changes', 'Those tasks move between columns, including to done.'],
  [
    'watched_updates',
    'Followed tasks',
    'Hear about tasks you follow, and about new due dates, new priorities and archiving on all your tasks.',
  ],
  ['auto_follow', 'Follow tasks I create', 'New tasks you create are followed for you.'],
  ['deadlines', 'Deadlines', 'Tasks due tomorrow or overdue (checked daily).'],
  ['sprint_updates', 'Sprints', 'A sprint with your work starts or completes.'],
] as const
const capabilities = useQuery({
  queryKey: queryKeys.capabilities.of(),
  queryFn: () => $fetch<{ email: boolean; accountDeletion: boolean }>('/api/capabilities'),
  staleTime: Infinity,
  retry: false,
})

const password = reactive({ next: '', confirm: '', error: '', pending: false })
async function changePassword() {
  const parsed = passwordSchema.safeParse(password.next)
  password.error = !parsed.success
    ? parsed.error.issues[0]!.message
    : password.next !== password.confirm
      ? 'The passwords do not match'
      : ''
  if (password.error) return
  password.pending = true
  const { error } = await db.auth.updateUser({ password: password.next })
  password.pending = false
  if (error) password.error = toMessage(error)
  else {
    password.next = password.confirm = ''
    toast.success('Password updated')
  }
}

const confirmation = ref('')
const deletion = useMutation({
  mutationFn: () =>
    $fetch('/api/account/delete', {
      method: 'POST',
      body: deleteAccountSchema.parse({ confirmation: confirmation.value }),
    }),
  onSuccess: async () => {
    leaving.value = true
    await db.auth.signOut({ scope: 'local' })
    window.location.assign('/register')
  },
})
const canDelete = computed(() => confirmation.value.trim().toLowerCase() === profile.value?.email.toLowerCase())
const card = 'rounded-xl bg-surface p-4 shadow-card'
const row = 'flex items-center justify-between gap-4 border-t py-2.5 first:border-t-0'
const themes: [ThemeChoice, string][] = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
]
type PrefPatch = Database['public']['Tables']['user_preferences']['Update']
const set = (patch: PrefPatch) => savePrefs.mutate(patch)
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">Account</h1>
      <template #actions
        ><UiButton variant="ghost" size="sm" @click="signOut"><LogOut />Sign out</UiButton></template
      >
      <template #toolbar>
        <div class="flex overflow-x-auto px-3 pb-2 sm:px-4">
          <div class="flex rounded-lg bg-active p-0.5" role="group" aria-label="Section">
            <button
              v-for="value in tabs"
              :key="value"
              type="button"
              class="rounded-md px-2.5 py-1 text-xs font-medium text-muted capitalize aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
              :aria-pressed="tab === value"
              @click="router.replace({ query: { tab: value } })"
            >
              {{ value }}
            </button>
          </div>
        </div>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <UiSkeleton v-if="!profile" class="mx-auto h-64 max-w-2xl" />
      <div v-else class="mx-auto flex max-w-2xl flex-col gap-3 pb-8">
        <form
          v-if="tab === 'profile'"
          :class="card"
          class="flex flex-col gap-3"
          @submit.prevent="
            name.trim() &&
            saveProfile.mutate({ full_name: name.trim() }, { onSuccess: () => void toast.success('Profile saved') })
          "
        >
          <div class="flex items-center gap-3">
            <UserAvatar :name="profile.full_name" :path="profile.avatar_path" :size="56" />
            <label
              class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-surface px-2.5 text-xs font-medium shadow-card focus-within:ring-2 focus-within:ring-ring hover:shadow-raised"
            >
              <ImageUp class="size-3.5" />{{ uploading ? 'Uploading…' : 'Upload photo' }}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                class="sr-only"
                :disabled="uploading"
                @change="chooseAvatar"
              />
            </label>
            <UiButton
              v-if="profile.avatar_path"
              variant="ghost"
              size="sm"
              @click="saveProfile.mutate({ avatar_path: null })"
              >Remove</UiButton
            >
          </div>
          <UiField v-slot="{ id }" label="Full name"
            ><UiInput :id="id" v-model="name" maxlength="80" autocomplete="name"
          /></UiField>
          <UiField v-slot="{ id }" label="Email" hint="Used to sign in and to match invitations."
            ><UiInput :id="id" :model-value="profile.email" disabled
          /></UiField>
          <div class="flex justify-end">
            <UiButton
              type="submit"
              variant="primary"
              :disabled="!name.trim() || name.trim() === profile.full_name"
              :loading="saveProfile.isPending.value"
              >Save</UiButton
            >
          </div>
        </form>

        <section v-else-if="tab === 'preferences'" :class="card">
          <div :class="row">
            <span>Theme</span
            ><UiSelect
              :model-value="preference"
              class="w-44"
              aria-label="Theme"
              @update:model-value="setTheme($event as ThemeChoice)"
              ><option v-for="[v, l] in themes" :key="v" :value="v">{{ l }}</option></UiSelect
            >
          </div>
          <div :class="row">
            <span>Density</span
            ><UiSelect
              :model-value="prefs?.density ?? 'comfortable'"
              class="w-44"
              aria-label="Density"
              @update:model-value="set({ density: String($event) })"
              ><option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option></UiSelect
            >
          </div>
          <div :class="row">
            <span>Collapse sidebar</span><UiSwitch v-model="ui.sidebarCollapsed" label="Collapse sidebar" />
          </div>
          <div :class="row">
            <span>Open projects in</span
            ><UiSelect
              :model-value="prefs?.default_view ?? 'board'"
              class="w-44"
              aria-label="Default project view"
              @update:model-value="set({ default_view: String($event) })"
              ><option value="board">Board</option>
              <option value="list">List</option>
              <option value="table">Table</option>
              <option value="calendar">Calendar</option></UiSelect
            >
          </div>
          <div :class="row">
            <span>Date format</span
            ><UiSelect
              :model-value="prefs?.date_format ?? 'medium'"
              class="w-44"
              aria-label="Date format"
              @update:model-value="set({ date_format: String($event) })"
              ><option value="medium">3 Dec 2026</option>
              <option value="dmy">03/12/2026</option>
              <option value="mdy">12/03/2026</option>
              <option value="iso">2026-12-03</option></UiSelect
            >
          </div>
          <div :class="row">
            <span>Time format</span
            ><UiSelect
              :model-value="prefs?.time_format ?? '24h'"
              class="w-44"
              aria-label="Time format"
              @update:model-value="set({ time_format: String($event) })"
              ><option value="24h">24-hour</option>
              <option value="12h">12-hour</option></UiSelect
            >
          </div>
          <p class="pt-2 text-[0.6875rem] text-subtle">
            Theme and sidebar are remembered on this device; the rest follow your account.
          </p>
        </section>

        <section v-else-if="tab === 'notifications' && notify" :class="card">
          <!-- A setting the database does not have yet is left out rather than shown as off. -->
          <div v-for="[key, label, hint] in kinds.filter(([k]) => notify![k] !== undefined)" :key="key" :class="row">
            <div>
              <p class="font-medium">{{ label }}</p>
              <p class="text-xs text-muted">{{ hint }}</p>
            </div>
            <UiSwitch
              :model-value="notify[key]"
              :label="label"
              @update:model-value="saveNotify.mutate({ [key]: $event === true })"
            />
          </div>
          <div :class="row">
            <div>
              <p class="font-medium">Email digest</p>
              <p class="text-xs text-muted">
                {{
                  capabilities.data.value?.email
                    ? 'A daily summary of unread notifications.'
                    : 'Not available: email is not configured for this installation.'
                }}
              </p>
            </div>
            <UiSwitch
              :model-value="notify.email_enabled"
              label="Email digest"
              :disabled="!capabilities.data.value?.email"
              @update:model-value="saveNotify.mutate({ email_enabled: $event === true })"
            />
          </div>
        </section>

        <template v-else-if="tab === 'security'">
          <form :class="card" class="flex flex-col gap-3" @submit.prevent="changePassword">
            <h2 class="font-semibold">Password</h2>
            <input type="email" :value="profile.email" autocomplete="username" class="hidden" readonly />
            <UiField v-slot="{ id }" label="New password" :error="password.error"
              ><UiInput :id="id" v-model="password.next" type="password" autocomplete="new-password"
            /></UiField>
            <UiField v-slot="{ id }" label="Repeat new password"
              ><UiInput :id="id" v-model="password.confirm" type="password" autocomplete="new-password"
            /></UiField>
            <div class="flex justify-end">
              <UiButton type="submit" variant="primary" :disabled="!password.next" :loading="password.pending"
                >Update password</UiButton
              >
            </div>
          </form>
          <form :class="card" class="flex flex-col gap-2" @submit.prevent="canDelete && deletion.mutate()">
            <h2 class="font-semibold text-destructive">Delete account</h2>
            <p class="text-xs text-muted">
              Removes your profile, your personal workspace and any workspace where you are the only member. Transfer
              ownership of shared workspaces first. This cannot be undone.
            </p>
            <p v-if="capabilities.data.value && !capabilities.data.value.accountDeletion" class="text-xs text-warning">
              Unavailable: the server is missing its secret key.
            </p>
            <UiField v-slot="{ id }" :label="`Type ${profile.email} to confirm`"
              ><UiInput :id="id" v-model="confirmation" autocomplete="off"
            /></UiField>
            <div class="flex justify-end">
              <UiButton
                type="submit"
                variant="destructive"
                :disabled="!canDelete || capabilities.data.value?.accountDeletion === false"
                :loading="deletion.isPending.value"
                >Delete my account</UiButton
              >
            </div>
          </form>
        </template>
      </div>
    </div>
  </div>
</template>
