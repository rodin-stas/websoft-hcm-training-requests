<script setup lang="ts">
import type { ListScope, RequestItem, Status } from "@training/types";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { apiGet } from "../api/client";
import { useLoad } from "../composables/useLoad";
import { formatDate, formatDateTime, formatMoney, STATUS_OPTIONS } from "../labels";
import { requestRoute, sectionOf } from "../router";
import { useRequestsStore } from "../stores/requests";
import StatusChip from "./StatusChip.vue";

const props = defineProps<{
  scope: ListScope;
  /** Показывать сотрудника и поиск по ФИО: в «Моих заявках» сотрудник всегда один. */
  withEmployee?: boolean;
}>();

const route = useRoute();
const router = useRouter();
const requests = useRequestsStore();

const page = ref(1);
const pageSize = ref(20);
const status = ref<Status | null>(null);
/** Что набрано в поле поиска, и что уходит на сервер: после паузы в наборе и без крайних пробелов. */
const search = ref<string | null>(""); // null после крестика «очистить»
const query = ref("");

const headers = computed(() => [
  { title: "№", key: "code", width: 90 },
  ...(props.withEmployee ? [{ title: "Сотрудник", key: "employee" }] : []),
  { title: "Обучение", key: "trainingName" },
  { title: "Сроки", key: "dates", width: 200 },
  { title: "Стоимость", key: "cost", align: "end" as const, width: 140 },
  { title: "Статус", key: "status", width: 230 },
  { title: "Подана", key: "createdAt", width: 150 },
]);

const { data: result, loading, error, load } = useLoad(() =>
  apiGet("list", {
    scope: props.scope,
    search: query.value,
    status: status.value ?? undefined,
    page: page.value,
    pageSize: pageSize.value,
  }),
);

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(search, (value) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => (query.value = (value ?? "").trim()), 400);
});

// Новый фильтр или раздел — с первой страницы. Оба watch срабатывают в одном цикле,
// поэтому смена фильтра на второй странице даёт один запрос, а не два.
watch([status, query, () => props.scope], () => (page.value = 1));
watch([page, pageSize, status, query, () => props.scope, () => requests.revision], load, { immediate: true });

const openedId = computed(() => route.params.id);

function open(item: RequestItem): void {
  void router.push(requestRoute(sectionOf(route), item.id));
}

function rowProps({ item }: { item: RequestItem }): Record<string, unknown> {
  return { class: item.id === openedId.value ? "requests-table__row--opened" : "" };
}
</script>

<template>
  <div class="requests-table">
    <div class="d-flex flex-wrap ga-3 align-center mb-3">
      <slot name="actions" />
      <v-spacer />
      <v-text-field
        v-if="withEmployee"
        v-model="search"
        label="Поиск по ФИО"
        prepend-inner-icon="$search"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        max-width="320"
      />
      <v-select
        v-model="status"
        :items="STATUS_OPTIONS"
        label="Статус"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        max-width="240"
      />
    </div>

    <v-alert v-if="error" type="error" density="compact" class="mb-3" :text="error" />

    <v-data-table-server
      v-model:page="page"
      v-model:items-per-page="pageSize"
      :headers="headers"
      :items="result?.items ?? []"
      :items-length="result?.total ?? 0"
      :loading="loading"
      :items-per-page-options="[10, 20, 50, 100]"
      :row-props="rowProps"
      class="requests-table__table"
      density="comfortable"
      fixed-header
      hover
      disable-sort
      no-data-text="Заявок нет"
      loading-text="Загрузка…"
      @click:row="(_event: Event, row: { item: RequestItem }) => open(row.item)"
    >
      <template #[`item.employee`]="{ item }">
        <div>{{ item.employee.fullname }}</div>
        <div class="text-body-small text-medium-emphasis">{{ item.subdivision.name }}</div>
      </template>
      <template #[`item.trainingName`]="{ item }">
        <div>{{ item.trainingName }}</div>
        <div class="text-body-small text-medium-emphasis">{{ item.provider }}</div>
      </template>
      <template #[`item.dates`]="{ item }">
        {{ formatDate(item.startDate) }} – {{ formatDate(item.finishDate) }}
      </template>
      <template #[`item.cost`]="{ item }">{{ formatMoney(item.cost) }}</template>
      <template #[`item.status`]="{ item }">
        <StatusChip :status="item.status" :stage="item.stage" stacked />
      </template>
      <template #[`item.createdAt`]="{ item }">{{ formatDateTime(item.createdAt) }}</template>
    </v-data-table-server>
  </div>
</template>

<style scoped>
/* Таблица занимает остаток высоты раздела, прокручиваются только строки, шапка и листание на месте. */
.requests-table,
.requests-table__table {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.requests-table__table :deep(.v-table__wrapper) {
  flex: 1;
}

.requests-table__table :deep(tbody tr) {
  cursor: pointer;
}

.requests-table__table :deep(.requests-table__row--opened) {
  background: rgba(var(--v-theme-primary), 0.08);
}
</style>
