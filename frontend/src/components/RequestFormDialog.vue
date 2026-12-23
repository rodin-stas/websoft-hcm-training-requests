<script setup lang="ts">
import type { FieldErrors, RequestDetails, RequestInput } from "@training/types";
import { reactive, ref, watch } from "vue";
import { ApiFailure } from "../api/client";
import { useNoticesStore } from "../stores/notices";
import { useRequestsStore } from "../stores/requests";

const open = defineModel<boolean>({ required: true });
const emit = defineEmits<{ created: [request: RequestDetails] }>();

const requests = useRequestsStore();
const notices = useNoticesStore();

/** Стоимость до ввода пустая, а не 0: так поле не приходится сначала очищать. */
type RequestForm = Omit<RequestInput, "cost"> & { cost: number | null };

function empty(): RequestForm {
  return { trainingName: "", provider: "", cost: null, startDate: "", finishDate: "" };
}

const form = reactive<RequestForm>(empty());
const errors = ref<FieldErrors>({});
const saving = ref(false);

// Каждое открытие — чистая форма.
watch(open, (value) => {
  if (value) {
    Object.assign(form, empty());
    errors.value = {};
  }
});

// Поля проверяет сервер и возвращает ошибку по каждому полю: правила и тексты в одном месте.
async function submit(): Promise<void> {
  // Enter в поле отправляет форму в обход заблокированной кнопки: второй запрос завёл бы вторую заявку.
  if (saving.value) return;

  saving.value = true;
  errors.value = {};
  try {
    const request = await requests.create({
      ...form,
      trainingName: form.trainingName.trim(),
      provider: form.provider.trim(),
      cost: Number(form.cost),
    });
    open.value = false;
    notices.show(`Заявка ${request.code} подана`);
    emit("created", request);
  } catch (error) {
    if (error instanceof ApiFailure && error.error.fields) {
      errors.value = error.error.fields;
    } else {
      notices.error(error);
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" :persistent="saving">
    <!-- Форма вокруг всей карточки: Enter в поле и кнопка «Подать заявку» отправляют её одинаково. -->
    <v-form @submit.prevent="submit">
      <v-card title="Новая заявка на обучение">
        <v-card-text>
          <v-text-field
            v-model="form.trainingName"
            label="Название обучения"
            :error-messages="errors.trainingName"
            autofocus
          />
          <v-text-field v-model="form.provider" label="Провайдер" :error-messages="errors.provider" />
          <v-text-field
            v-model.number="form.cost"
            label="Стоимость"
            type="number"
            min="0"
            step="0.01"
            suffix="₽"
            :error-messages="errors.cost"
          />
          <div class="d-flex ga-4">
            <v-text-field v-model="form.startDate" label="Начало" type="date" :error-messages="errors.startDate" />
            <v-text-field
              v-model="form.finishDate"
              label="Окончание"
              type="date"
              :min="form.startDate"
              :error-messages="errors.finishDate"
            />
          </div>
          <p class="text-body-small text-medium-emphasis">
            Бюджет берётся за год даты начала. После подачи заявка уходит на согласование руководителю.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="saving" @click="open = false">Отмена</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="saving">Подать заявку</v-btn>
        </v-card-actions>
      </v-card>
    </v-form>
  </v-dialog>
</template>
