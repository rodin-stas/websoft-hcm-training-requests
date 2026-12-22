import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import type { Plugin as PostcssPlugin } from "postcss";
import prefixSelector from "postcss-prefix-selector";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import vuetify from "vite-plugin-vuetify";

// Корень приложения на странице портала. Все стили приложения получают этот префикс,
// чтобы стили Vuetify не меняли шапку и меню портала.
const ROOT_CLASS = ".training-requests-app";
const OUT_DIR = resolve(import.meta.dirname, "../build");

/**
 * Шаблон HCM вставляет index.html внутрь страницы портала, поэтому вместо целого документа
 * собираем фрагмент: корневой div, стили и скрипт. Файл сохраняем с BOM, иначе HCM прочитает
 * кириллицу не в той кодировке.
 */
function portalFragment(): Plugin {
  return {
    name: "portal-fragment",
    apply: "build",
    closeBundle() {
      const file = resolve(OUT_DIR, "index.html");
      const html = readFileSync(file, "utf8");
      const styles = html.match(/<style[^>]*>[\s\S]*?<\/style>/g) ?? [];
      const scripts = html.match(/<script[^>]*>[\s\S]*?<\/script>/g) ?? [];
      const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? "";
      const fragment = [body.trim(), ...styles, ...scripts].join("\n");

      // HCM исполняет всё между <% и %> как серверный код: такой текст в сборке сломал бы страницу.
      if (fragment.includes("<%")) {
        throw new Error("В собранном фронте встретилось «<%»: HCM примет это за серверный код");
      }
      writeFileSync(file, "\uFEFF" + fragment, "utf8");
    },
  };
}

/**
 * Портал задаёт html { font-size: 10px }, а Vuetify считает размеры в rem от 16px.
 * Без пересчёта весь интерфейс становится в 1,6 раза мельче, поэтому rem переводим в px.
 */
function remToPx(): PostcssPlugin {
  return {
    postcssPlugin: "rem-to-px",
    Declaration(decl) {
      decl.value = decl.value.replace(/(\d*\.?\d+)rem\b/g, (_, n: string) => `${Number(n) * 16}px`);
    },
  };
}

export default defineConfig({
  plugins: [vue(), vuetify({ autoImport: true }), viteSingleFile(), portalFragment()],
  css: {
    postcss: {
      plugins: [
        remToPx(),
        // :root, html и body плагин сам заменяет корнем приложения. Без префикса остаются
        // селекторы корня и раскладка страницы портала (класс режима есть только у нашей страницы).
        prefixSelector({
          prefix: ROOT_CLASS,
          exclude: [/^\.training-requests-app\b/, /^body\.mode-training_requests\b/],
        }),
      ],
    },
  },
  build: {
    outDir: OUT_DIR,
    // В build/ лежит и собранный бэк: очищать папку целиком нельзя.
    emptyOutDir: false,
  },
});
