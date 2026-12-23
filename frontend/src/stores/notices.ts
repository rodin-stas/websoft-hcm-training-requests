import { defineStore } from "pinia";
import { ref } from "vue";
import { errorText } from "../api/client";

interface Notice {
  text: string;
  color: "success" | "error";
}

/**
 * Сообщения внизу экрана: об успехе действия и об ошибках, которые не относятся к полю формы.
 * Очередь для v-snackbar-queue: следующее сообщение не затирает предыдущее.
 */
export const useNoticesStore = defineStore("notices", () => {
  const queue = ref<Notice[]>([]);

  function show(text: string, color: Notice["color"] = "success"): void {
    queue.value.push({ text, color });
  }

  function error(reason: unknown): void {
    show(errorText(reason), "error");
  }

  return { queue, show, error };
});
