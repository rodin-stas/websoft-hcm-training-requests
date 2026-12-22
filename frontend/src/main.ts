import "vuetify/styles/core";
import "./styles/portal.css";
import { createPinia } from "pinia";
import { createApp } from "vue";
import { createVuetify } from "vuetify";
import App from "./App.vue";

const ROOT = ".training-requests-app";

const vuetify = createVuetify({
  // Светлая тема, как у портала (по умолчанию Vuetify берёт тему из настроек системы).
  // scope: CSS темы, который Vuetify генерирует на лету, действует только внутри приложения.
  theme: { defaultTheme: "light", scope: ROOT },
  // Всплывающие окна по умолчанию переносятся в body, за пределы корня, и стили приложения
  // с префиксом на них не действуют. Оставляем их внутри корня.
  defaults: { global: { attach: ROOT } },
});

createApp(App).use(createPinia()).use(vuetify).mount(ROOT);
