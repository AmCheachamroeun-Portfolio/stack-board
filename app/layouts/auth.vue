<template>
  <main class="flex min-h-full items-center justify-center overflow-y-auto px-4 py-10">
    <div class="w-full max-w-sm">
      <NuxtLink to="/login" class="mb-6 flex justify-center" aria-label="StackBoard sign in"
        ><StackLogo :size="34" wordmark
      /></NuxtLink>
      <div class="glass rounded-xl border border-(--glass-border) p-6 shadow-float"><slot /></div>
    </div>
  </main>
</template>
