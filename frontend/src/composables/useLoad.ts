import { ref, type Ref } from "vue";
import { errorText } from "../api/client";

/**
 * Загрузка с сервера, где показываем только ответ на последний запрос: если быстро листают,
 * печатают в поиске или переключают заявки, ответ на старый запрос, пришедший позже, отбрасывается.
 */
export function useLoad<T>(fetcher: () => Promise<T>): {
  data: Ref<T | undefined>;
  loading: Ref<boolean>;
  error: Ref<string>;
  load: () => Promise<void>;
} {
  const data = ref<T>() as Ref<T | undefined>;
  const loading = ref(false);
  const error = ref("");
  let last = 0;

  async function load(): Promise<void> {
    const current = ++last;
    loading.value = true;
    error.value = "";
    try {
      const result = await fetcher();
      if (current === last) data.value = result;
    } catch (reason) {
      if (current === last) error.value = errorText(reason);
    } finally {
      if (current === last) loading.value = false;
    }
  }

  return { data, loading, error, load };
}
