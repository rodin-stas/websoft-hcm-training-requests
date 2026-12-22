<script setup lang="ts">
import { onMounted, ref } from "vue";

// Каркас: проверяем, что фронт открывается в портале и достаёт до шаблона API.
const apiAnswer = ref("…");

onMounted(async () => {
  const response = await fetch("/custom_web_template.html?object_code=training_requests_api&action=ping");
  apiAnswer.value = await response.text();
});
</script>

<template>
  <v-app>
    <v-main scrollable>
      <v-container fluid>
        <v-card title="Заявки на внешнее обучение" subtitle="Каркас приложения">
          <v-card-text>Ответ API: {{ apiAnswer }}</v-card-text>
        </v-card>
      </v-container>
    </v-main>
  </v-app>
</template>
