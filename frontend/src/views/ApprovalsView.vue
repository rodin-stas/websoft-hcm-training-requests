<script setup lang="ts">
import { ref } from "vue";
import BudgetSummary from "../components/BudgetSummary.vue";
import RequestsTable from "../components/RequestsTable.vue";

// «Ждут решения» — текущие, «Решал я» — те, что пользователь раньше согласовал или отклонил.
const scope = ref<"pending" | "decided">("pending");
</script>

<template>
  <div class="section-view">
    <BudgetSummary />
    <RequestsTable :scope="scope" with-employee>
      <template #actions>
        <v-btn-toggle v-model="scope" mandatory density="compact" variant="outlined" color="primary" divided>
          <v-btn value="pending">Ждут решения</v-btn>
          <v-btn value="decided">Решал я</v-btn>
        </v-btn-toggle>
      </template>
    </RequestsTable>
    <router-view />
  </div>
</template>
