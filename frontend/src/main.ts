// Ядро и утилитные классы (d-flex, ga-3, text-medium-emphasis…); палитра цветов Material не нужна.
import "vuetify/styles/core";
import "vuetify/styles/utilities";
import "./styles/portal.css";
import { createPinia } from "pinia";
import { createApp } from "vue";
import { createVuetify } from "vuetify";
import { aliases, mdi } from "vuetify/iconsets/mdi-svg";
import { ru } from "vuetify/locale";
import vuetifyLayers from "vuetify/lib/styles/layers.css?inline";
import App from "./App.vue";
import { router } from "./router";

const ROOT = ".training-requests-app";

// Порядок CSS-слоёв задаёт их первое упоминание на странице. Стили темы Vuetify дописывает в <head>,
// а наши стили лежат во фрагменте внутри <body>, то есть ниже. Без этой строки первым упоминался бы
// слой утилит из стилей темы, и он оказался бы слабее слоя компонентов: классы цвета (text-primary)
// проигрывали бы стилям компонентов. Объявляем порядок слоёв в самом начале <head>.
const layersOrder = document.createElement("style");
layersOrder.textContent = vuetifyLayers;
document.head.prepend(layersOrder);

const vuetify = createVuetify({
  // Светлая тема, как у портала (по умолчанию Vuetify берёт тему из настроек системы).
  // scope: CSS темы, который Vuetify генерирует на лету, действует только внутри приложения.
  theme: { defaultTheme: "light", scope: ROOT },
  // Всплывающие окна по умолчанию переносятся в body, за пределы корня, и стили приложения
  // с префиксом на них не действуют. Оставляем их внутри корня.
  defaults: { global: { attach: ROOT } },
  // Иконки — SVG из @mdi/js: в сборку попадают только используемые, шрифт не нужен.
  icons: { defaultSet: "mdi", aliases, sets: { mdi } },
  locale: { locale: "ru", messages: { ru } },
});

createApp(App).use(createPinia()).use(router).use(vuetify).mount(ROOT);
