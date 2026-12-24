<script setup lang="ts">
import { computed } from 'vue'
import { useBackupStore } from '@/stores/backup'
import AppIcon from './AppIcon.vue'

/** Backup and settings are reachable from the header of every tab. */
const backup = useBackupStore()
const due = computed(() => backup.loaded && backup.status.suggestion !== null)
</script>

<template>
  <RouterLink to="/backup" class="glass-button" :aria-label="due ? '备份中心，建议备份' : '备份中心'">
    <AppIcon name="backup" />
    <span v-if="due" class="glass-button__dot" aria-hidden="true" />
  </RouterLink>
  <RouterLink to="/settings" class="glass-button" aria-label="设置">
    <AppIcon name="gear" />
  </RouterLink>
</template>

<style scoped>
.glass-button {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--touch);
  height: var(--touch);
  border: 0.5px solid var(--glass-edge);
  border-radius: 50%;
  background: var(--surface);
  color: var(--text);
}

.glass-button:active {
  background: var(--sunken);
}

.glass-button__dot {
  position: absolute;
  top: 9px;
  right: 9px;
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--surface);
  border-radius: 50%;
  background: var(--accent);
}
</style>
