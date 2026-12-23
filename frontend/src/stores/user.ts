import type { CurrentUser } from "@training/types";
import { defineStore } from "pinia";
import { ref } from "vue";
import { apiGet, errorText } from "../api/client";

/** Кому виден раздел; без отметки — всем. */
export type SectionAccess = "approve" | "all";

/** Кто вошёл и какие разделы ему видны. Сервер всё равно проверяет права на каждый запрос. */
export const useUserStore = defineStore("user", () => {
  const user = ref<CurrentUser | null>(null);
  const loadError = ref("");
  let loading: Promise<void> | null = null;

  /** Загружает пользователя один раз; ошибку оставляет в loadError, App показывает её вместо разделов. */
  function load(): Promise<void> {
    loading ??= apiGet("me", {}).then(
      (result) => {
        user.value = result;
      },
      (error: unknown) => {
        loadError.value = errorText(error);
      },
    );
    return loading;
  }

  // «Согласование» — согласующим, «Все заявки» — руководителю (подчинённые) и отделу обучения (все).
  function canOpen(access?: SectionAccess): boolean {
    if (user.value === null) return false;
    if (access === "approve") return user.value.isApprover;
    if (access === "all") return user.value.isManager || user.value.isTrainingDepartment;
    return true;
  }

  return { user, loadError, load, canOpen };
});
