<script setup lang="ts">
import type { AllowedAction, Id } from "@training/types";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ApiFailure, apiGet, errorText } from "../api/client";
import { useLoad } from "../composables/useLoad";
import { formatDate, formatDateTime, formatMoney, STAGE_LABELS } from "../labels";
import { sectionOf } from "../router";
import { useNoticesStore } from "../stores/notices";
import { useRequestsStore } from "../stores/requests";
import StatusChip from "./StatusChip.vue";

const props = defineProps<{ id: Id }>();

const route = useRoute();
const router = useRouter();
const requests = useRequestsStore();
const notices = useNoticesStore();

const { data, loading, error: loadError, load } = useLoad(async () => {
  const [request, history] = await Promise.all([
    apiGet("get", { id: props.id }),
    apiGet("history", { id: props.id }),
  ]);
  return { request, history };
});
const request = computed(() => (loadError.value ? undefined : data.value?.request));
const history = computed(() => data.value?.history ?? []);

// После любого изменения заявок (в том числе своего действия здесь) карточка перечитывается.
watch([() => props.id, () => requests.revision], load, { immediate: true });

// Панель выезжает справа поверх списка; закрытие — возврат к адресу раздела.
const open = ref(false);
onMounted(() => (open.value = true));

function close(): void {
  void router.push({ name: sectionOf(route) });
}

// ---------- Действия ----------

/**
 * Как выглядит действие. Отказ — с обязательным комментарием, отмена — с подтверждением,
 * изменение стоимости — с новым значением; остальные выполняются сразу.
 * Подписи совпадают с названиями действий в документообороте HCM.
 */
interface ActionView {
  label: string;
  tone: "primary" | "danger" | "neutral";
  dialog?: { kind: "comment" | "confirm" | "cost"; title: string };
}

const ACTIONS: Record<AllowedAction, ActionView> = {
  boss_approve: { label: "Согласовать", tone: "primary" },
  training_approve: { label: "Согласовать", tone: "primary" },
  pay: { label: "Оплачено", tone: "primary" },
  finish: { label: "Обучение пройдено", tone: "primary" },
  boss_reject: { label: "Отклонить", tone: "danger", dialog: { kind: "comment", title: "Отклонить заявку" } },
  training_reject: { label: "Отклонить", tone: "danger", dialog: { kind: "comment", title: "Отклонить заявку" } },
  cancel: { label: "Отменить заявку", tone: "danger", dialog: { kind: "confirm", title: "Отменить заявку?" } },
  change_cost: { label: "Изменить стоимость", tone: "neutral", dialog: { kind: "cost", title: "Изменить стоимость" } },
};

const COLORS = { primary: "primary", danger: "error", neutral: undefined } as const;

const working = ref<AllowedAction | null>(null);
const dialogAction = ref<AllowedAction | null>(null);
const dialog = computed(() => (dialogAction.value ? ACTIONS[dialogAction.value].dialog : undefined));
const dialogOpen = computed({
  get: () => dialogAction.value !== null,
  set: (value) => {
    if (!value) dialogAction.value = null;
  },
});
const comment = ref("");
const cost = ref<number | string>("");
const dialogError = ref("");

function start(action: AllowedAction): void {
  if (!ACTIONS[action].dialog) {
    void perform(action);
    return;
  }
  comment.value = "";
  cost.value = request.value?.cost ?? "";
  dialogError.value = "";
  dialogAction.value = action;
}

// Поля проверяет сервер (комментарий к отказу, стоимость больше нуля): его текст и показываем.
async function perform(action: AllowedAction): Promise<void> {
  working.value = action;
  try {
    const result =
      action === "change_cost"
        ? await requests.changeCost(props.id, Number(cost.value))
        : await requests.act(props.id, action, comment.value.trim() || undefined);
    dialogAction.value = null;
    notices.show(`Готово. Заявка: «${STAGE_LABELS[result.stage]}»`);
  } catch (error) {
    // В открытом окне ошибку показываем там же, иначе — внизу экрана.
    if (dialogAction.value) {
      dialogError.value = error instanceof ApiFailure ? (error.error.fields?.cost ?? error.message) : errorText(error);
    } else {
      notices.error(error);
    }
  } finally {
    working.value = null;
  }
}
</script>

<template>
  <v-navigation-drawer
    :model-value="open"
    location="right"
    temporary
    absolute
    width="560"
    @update:model-value="(value: boolean) => !value && close()"
  >
    <v-toolbar density="compact" color="surface" border="b">
      <v-toolbar-title class="text-title-medium">
        Заявка {{ request ? `№ ${request.code}` : "" }}
      </v-toolbar-title>
      <v-btn icon="$close" aria-label="Закрыть" @click="close" />
    </v-toolbar>
    <v-progress-linear v-if="loading" indeterminate color="primary" />

    <v-alert v-if="loadError" type="error" class="ma-4" :text="loadError" />

    <div v-else-if="request" class="pa-4">
      <StatusChip :status="request.status" :stage="request.stage" class="mb-1" />
      <h2 class="text-title-large mb-4">{{ request.trainingName }}</h2>

      <dl class="request-panel__fields">
        <dt>Провайдер</dt>
        <dd>{{ request.provider }}</dd>
        <dt>Сроки</dt>
        <dd>{{ formatDate(request.startDate) }} – {{ formatDate(request.finishDate) }}</dd>
        <dt>Стоимость</dt>
        <dd>{{ formatMoney(request.cost) }}</dd>
        <dt>Сотрудник</dt>
        <dd>{{ request.employee.fullname }}</dd>
        <dt>Подразделение</dt>
        <dd>{{ request.subdivision.name }}</dd>
        <dt>Бюджет</dt>
        <dd>{{ request.year }} год</dd>
        <dt>Подана</dt>
        <dd>{{ formatDateTime(request.createdAt) }}</dd>
        <template v-if="request.approver">
          <dt>Решает</dt>
          <dd>{{ request.approver.fullname }}</dd>
        </template>
      </dl>

      <div v-if="request.allowedActions.length" class="d-flex flex-wrap ga-2 mb-6">
        <v-btn
          v-for="action in request.allowedActions"
          :key="action"
          :color="COLORS[ACTIONS[action].tone]"
          :variant="ACTIONS[action].tone === 'primary' ? 'flat' : 'outlined'"
          :loading="working === action"
          :disabled="working !== null && working !== action"
          @click="start(action)"
        >
          {{ ACTIONS[action].label }}
        </v-btn>
      </div>

      <h3 class="text-title-medium mb-2">История</h3>
      <v-timeline density="compact" side="end" align="start" truncate-line="both">
        <v-timeline-item
          v-for="(entry, index) in history"
          :key="index"
          size="x-small"
          :dot-color="entry.toStage === 'rejected' ? 'error' : 'primary'"
        >
          <div class="text-body-medium">
            <strong>{{ entry.action }}</strong> — {{ entry.actor.fullname }}
          </div>
          <div class="text-body-small text-medium-emphasis">
            {{ formatDateTime(entry.date) }} ·
            <template v-if="entry.fromStage && entry.fromStage !== entry.toStage">
              {{ STAGE_LABELS[entry.fromStage] }} →
            </template>
            {{ STAGE_LABELS[entry.toStage] }}
          </div>
          <div v-if="entry.comment" class="request-panel__comment text-body-medium mt-1">{{ entry.comment }}</div>
        </v-timeline-item>
      </v-timeline>
    </div>
  </v-navigation-drawer>

  <v-dialog v-model="dialogOpen" max-width="480" :persistent="working !== null">
    <v-card :title="dialog?.title">
      <v-card-text>
        <template v-if="dialog?.kind === 'comment'">
          <v-textarea
            v-model="comment"
            label="Причина отказа"
            rows="3"
            autofocus
            :error-messages="dialogError"
            @update:model-value="dialogError = ''"
          />
        </template>
        <template v-else-if="dialog?.kind === 'cost'">
          <v-text-field
            v-model.number="cost"
            label="Новая стоимость"
            type="number"
            min="0"
            step="0.01"
            suffix="₽"
            autofocus
            :error-messages="dialogError"
            @update:model-value="dialogError = ''"
          />
          <p class="text-body-small text-medium-emphasis">
            После изменения заявка заново уходит на согласование руководителю. Если она уже была согласована, резерв в бюджете снимается.
          </p>
        </template>
        <template v-else>
          <p>Заявка будет отменена. Если она уже согласована, деньги вернутся в бюджет подразделения.</p>
          <v-alert v-if="dialogError" type="error" class="mt-3" density="compact" :text="dialogError" />
        </template>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="working !== null" @click="dialogOpen = false">Назад</v-btn>
        <v-btn
          v-if="dialogAction"
          :color="dialog?.kind === 'cost' ? 'primary' : 'error'"
          variant="flat"
          :loading="working !== null"
          @click="perform(dialogAction)"
        >
          {{ ACTIONS[dialogAction].label }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.request-panel__fields {
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: 6px 16px;
  margin: 0 0 24px;
}

.request-panel__fields dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}

.request-panel__fields dd {
  margin: 0;
}

.request-panel__comment {
  white-space: pre-line;
  border-left: 3px solid rgba(var(--v-theme-on-surface), 0.2);
  padding-left: 8px;
}
</style>
