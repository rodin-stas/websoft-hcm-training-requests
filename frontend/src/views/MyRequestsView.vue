<script setup lang="ts">
import type { RequestDetails } from "@training/types";
import { ref } from "vue";
import { useRouter } from "vue-router";
import RequestFormDialog from "../components/RequestFormDialog.vue";
import RequestsTable from "../components/RequestsTable.vue";
import { requestRoute } from "../router";

const router = useRouter();
const formOpen = ref(false);

// Поданную заявку сразу открываем: видно, у кого она на согласовании.
function opened(request: RequestDetails): void {
  void router.push(requestRoute("my", request.id));
}
</script>

<template>
  <div class="section-view">
    <RequestsTable scope="my">
      <template #actions>
        <v-btn color="primary" variant="flat" prepend-icon="$plus" @click="formOpen = true">Новая заявка</v-btn>
      </template>
    </RequestsTable>
    <RequestFormDialog v-model="formOpen" @created="opened" />
    <router-view />
  </div>
</template>
