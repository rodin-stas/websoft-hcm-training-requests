<script setup lang="ts">
import type { Stage, Status } from "@training/types";
import { STAGE_LABELS, STATUS_COLORS, STATUS_LABELS } from "../labels";

defineProps<{
  status: Status;
  stage: Stage;
  /** Этап под статусом (в таблице) или в строку рядом (в карточке). */
  stacked?: boolean;
}>();
</script>

<template>
  <div class="d-flex ga-1" :class="stacked ? 'flex-column align-start' : 'align-center ga-2'">
    <v-chip :color="STATUS_COLORS[status]" size="small" variant="tonal" label>{{ STATUS_LABELS[status] }}</v-chip>
    <!-- Этап уточняет статусы «ожидает» и «согласована»; у отклонённой и отменённой этап один и совпал бы со статусом. -->
    <span v-if="status === 'waiting' || status === 'approved'" class="text-body-small text-medium-emphasis">
      {{ STAGE_LABELS[stage] }}
    </span>
  </div>
</template>
