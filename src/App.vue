<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import DialogHost from './components/DialogHost.vue'
import TabBar from './components/TabBar.vue'
import ToastHost from './components/ToastHost.vue'
import SheetHost from './features/sheets/SheetHost.vue'
import { useLedgerStore } from './stores/ledger'

const route = useRoute()
const ledger = useLedgerStore()

/** Opening the database normally takes a few milliseconds, so a message would only flicker. */
const slow = ref(false)
onMounted(() => setTimeout(() => (slow.value = true), 1500))
</script>

<template>
  <main v-if="ledger.ready">
    <RouterView v-slot="{ Component }">
      <KeepAlive :include="['PlanView', 'WishlistView', 'WardrobeView']">
        <component :is="Component" :key="route.meta.tab ? undefined : route.fullPath" />
      </KeepAlive>
    </RouterView>
  </main>
  <main v-else class="startup">
    <section v-if="ledger.failure" class="startup__message" role="alert">
      <h1>账本暂时打不开</h1>
      <p>{{ ledger.failure }}</p>
      <button type="button" class="button button--primary" @click="ledger.reconnect()">重试</button>
      <p class="foot">如果使用的是无痕浏览，请改用普通窗口打开。</p>
    </section>
    <p v-else-if="slow" class="muted" role="status">正在打开账本…</p>
  </main>

  <TabBar v-if="ledger.ready && route.meta.tab" />
  <SheetHost />
  <DialogHost />
  <ToastHost />
</template>

<style scoped>
.startup {
  display: grid;
  place-items: center;
  min-height: 100dvh;
  padding: 32px;
}

.startup__message {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  max-width: 340px;
  text-align: center;
}

.startup__message h1 {
  font-size: var(--fs-title);
}

.startup__message p {
  color: var(--text-2);
}
</style>
