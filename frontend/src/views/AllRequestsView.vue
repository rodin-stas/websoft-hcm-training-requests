<script setup lang="ts">
import RequestsTable from "../components/RequestsTable.vue";
</script>

<template>
  <div class="section-view">
    <RequestsTable scope="all" with-employee />
    <router-view />
  </div>
</template>
