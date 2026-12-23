<script setup lang="ts">
import type { BudgetInfo } from "@training/types";
import { ref, watch } from "vue";
import { apiGet } from "../api/client";
import { useLoad } from "../composables/useLoad";
import { formatMoney } from "../labels";
import { useRequestsStore } from "../stores/requests";

const requests = useRequestsStore();

// Год бюджета — год даты начала обучения, поэтому кроме текущего нужен и следующий.
const currentYear = new Date().getFullYear();
const years = [currentYear - 1, currentYear, currentYear + 1];
const year = ref(currentYear);

const { data: budgets, loading, error, load } = useLoad(() => apiGet("budget", { year: year.value }));

// Согласование и отмена двигают резерв, поэтому остаток перечитываем после каждого действия.
watch([year, () => requests.revision], load, { immediate: true });

function usedPercent(budget: BudgetInfo): number {
  return budget.limit > 0 ? Math.min(100, ((budget.reserved + budget.charged) / budget.limit) * 100) : 100;
}
</script>

<template>
  <v-card border flat class="budget-summary mb-4">
    <v-card-item>
      <v-card-title class="text-title-medium">Остаток бюджета</v-card-title>
      <template #append>
        <v-btn-toggle v-model="year" mandatory density="compact" variant="outlined" divided>
          <v-btn v-for="item in years" :key="item" :value="item" size="small">{{ item }}</v-btn>
        </v-btn-toggle>
      </template>
    </v-card-item>
    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-alert v-if="error" type="error" density="compact" class="mx-4 mb-2" :text="error" />
    <v-table density="compact" fixed-header class="budget-summary__table">
        <thead>
          <tr>
            <th>Центр затрат</th>
            <th class="text-end">Лимит</th>
            <th class="text-end">В резерве</th>
            <th class="text-end">Списано</th>
            <th class="text-end">Доступно</th>
            <th style="width: 160px"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="budget in budgets" :key="budget.id">
            <td>{{ budget.costCenter.name }}</td>
            <td class="text-end">{{ formatMoney(budget.limit) }}</td>
            <td class="text-end">{{ formatMoney(budget.reserved) }}</td>
            <td class="text-end">{{ formatMoney(budget.charged) }}</td>
            <td class="text-end font-weight-medium" :class="{ 'text-error': budget.available <= 0 }">
              {{ formatMoney(budget.available) }}
            </td>
            <td>
              <v-progress-linear
                :model-value="usedPercent(budget)"
                :color="usedPercent(budget) >= 90 ? 'error' : 'primary'"
                height="6"
                rounded
              />
            </td>
          </tr>
          <tr v-if="budgets?.length === 0">
            <td colspan="6" class="text-medium-emphasis">На {{ year }} год бюджетов нет</td>
          </tr>
        </tbody>
    </v-table>
  </v-card>
</template>

<style scoped>
/* У отдела обучения бюджетов много: таблица прокручивается сама и не вытесняет список заявок. */
.budget-summary {
  flex-shrink: 0;
}

.budget-summary__table :deep(.v-table__wrapper) {
  max-height: 180px;
}
</style>
