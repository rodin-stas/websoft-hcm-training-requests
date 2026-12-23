import {
  createRouter,
  createWebHashHistory,
  type RouteLocationNormalizedLoaded,
  type RouteLocationRaw,
  type RouteRecordRaw,
} from "vue-router";
import RequestPanel from "../components/RequestPanel.vue";
import { useUserStore, type SectionAccess } from "../stores/user";
import AllRequestsView from "../views/AllRequestsView.vue";
import ApprovalsView from "../views/ApprovalsView.vue";
import MyRequestsView from "../views/MyRequestsView.vue";

export type Section = "my" | "approvals" | "all";

/** Разделы в порядке вкладок. По ним строятся и маршруты, и вкладки в App. */
export const SECTIONS: { name: Section; title: string; access?: SectionAccess; component: RouteRecordRaw["component"] }[] = [
  { name: "my", title: "Мои заявки", component: MyRequestsView },
  { name: "approvals", title: "Согласование", access: "approve", component: ApprovalsView },
  { name: "all", title: "Все заявки", access: "all", component: AllRequestsView },
];

declare module "vue-router" {
  interface RouteMeta {
    access?: SectionAccess;
  }
}

/** Карточка заявки — дочерний маршрут раздела: #/my/123 — «Мои заявки» с открытой справа заявкой 123. */
export function requestRoute(section: Section, id: string): RouteLocationRaw {
  return { name: `${section}-request`, params: { id } };
}

/** Раздел, в котором открыт текущий адрес. */
export function sectionOf(route: RouteLocationNormalizedLoaded): Section {
  return (route.matched[0]?.name as Section | undefined) ?? "my";
}

// Адрес в hash: шаблон портала отдаёт одну страницу /_wt/training_requests, а всё после # браузер на сервер не шлёт.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...SECTIONS.map(
      (section): RouteRecordRaw => ({
        path: `/${section.name}`,
        name: section.name,
        component: section.component,
        meta: { access: section.access },
        children: [{ path: ":id", name: `${section.name}-request`, component: RequestPanel, props: true }],
      }),
    ),
    { path: "/:pathMatch(.*)*", redirect: { name: "my" } },
  ],
});

// Чужой раздел по прямой ссылке не открываем, ведём в «Мои заявки». Если пользователя загрузить
// не удалось, App покажет ошибку вместо разделов.
router.beforeEach(async (to) => {
  const user = useUserStore();
  await user.load();
  if (user.user !== null && !user.canOpen(to.matched[0]?.meta.access)) {
    return { name: "my" };
  }
  return true;
});
