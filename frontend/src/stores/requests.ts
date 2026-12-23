import type { ErrorCode, Id, RequestDetails, RequestInput, WorkflowAction } from "@training/types";
import { defineStore } from "pinia";
import { ref } from "vue";
import { ApiFailure, apiPost } from "../api/client";

/** Отказы, после которых данные на экране устарели: заявку уже сдвинул кто-то другой. */
const STALE: ErrorCode[] = ["wrong_stage", "not_found", "forbidden"];

/**
 * Изменения заявок. После каждого растёт revision: списки, бюджет и открытая карточка
 * следят за ним и перечитывают данные с сервера.
 */
export const useRequestsStore = defineStore("requests", () => {
  const revision = ref(0);

  async function changed(result: Promise<RequestDetails>): Promise<RequestDetails> {
    try {
      const request = await result;
      revision.value++;
      return request;
    } catch (error) {
      if (error instanceof ApiFailure && STALE.includes(error.error.code)) revision.value++;
      throw error;
    }
  }

  function create(input: RequestInput): Promise<RequestDetails> {
    return changed(apiPost("create", input));
  }

  function changeCost(id: Id, cost: number): Promise<RequestDetails> {
    return changed(apiPost("update", { id, cost }));
  }

  function act(id: Id, action: WorkflowAction, comment?: string): Promise<RequestDetails> {
    return changed(apiPost("action", { id, action, comment }));
  }

  return { revision, create, changeCost, act };
});
