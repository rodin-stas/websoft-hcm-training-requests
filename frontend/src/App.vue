<script setup lang="ts">
import { computed } from "vue";
import { SECTIONS } from "./router";
import { useNoticesStore } from "./stores/notices";
import { useUserStore } from "./stores/user";

const userStore = useUserStore();
const notices = useNoticesStore();

// Разделы без прав не показываем; сервер всё равно проверяет права на каждый запрос.
const tabs = computed(() => SECTIONS.filter((section) => userStore.canOpen(section.access)));
</script>

<template>
  <v-app>
    <v-app-bar absolute flat density="compact" border="b">
      <span class="text-title-large ms-4 me-6">Внешнее обучение</span>
      <v-tabs color="primary">
        <v-tab v-for="tab in tabs" :key="tab.name" :to="{ name: tab.name }">{{ tab.title }}</v-tab>
      </v-tabs>
      <v-spacer />
      <span v-if="userStore.user" class="text-body-medium text-medium-emphasis me-4">{{ userStore.user.fullname }}</span>
    </v-app-bar>

    <v-main scrollable>
      <v-alert
        v-if="userStore.loadError"
        type="error"
        class="ma-4"
        title="Не удалось открыть приложение"
        :text="userStore.loadError"
      />
      <router-view v-else-if="userStore.user" />
      <v-progress-linear v-else indeterminate color="primary" />
    </v-main>

    <v-snackbar-queue v-model="notices.queue" location="bottom right" timeout="5000" />
  </v-app>
</template>
