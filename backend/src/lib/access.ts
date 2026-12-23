// Кто работает с приложением: руководитель, отдел обучения. Руководители и подчинённые —
// коробочными функциями tools по функциональным руководителям из карточки сотрудника.
import type { CurrentUser } from "@training/types";

type Requests = typeof import("./requests");

/** Библиотека приложения из lib/ по имени файла. */
function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

/** Пользователь и его права: от них зависят видимые заявки, действия и бюджеты. Считается раз на запрос. */
export interface Viewer {
  /** Числом: только внутри сервера, для SQL и сравнений. В ответ API id уходит строкой (см. CurrentUser). */
  id: number;
  isTrainingDepartment: boolean;
  /** Прямые подчинённые. Есть хотя бы один — пользователь руководитель. */
  subordinates: number[];
}

/** Непосредственный руководитель сотрудника (правило 3) или undefined. */
export function managerOf(personId: number): number | undefined {
  // По типам — документ, на деле функция отдаёт запись каталога collaborators (проверено на стенде).
  const boss = tools.get_uni_user_boss(personId) as unknown as CollaboratorCatalogDocumentTopElem | undefined;

  if (boss == undefined) {
    return undefined;
  }

  return OptInt(boss.id);
}

/** Состоит ли сотрудник в группе «Отдел обучения» (код training_department). */
function isTrainingDepartment(personId: number): boolean {
  const row = ArrayOptFirstElem(XQuery(`sql:
    SELECT TOP 1 collaborator_id FROM dbo.group_collaborators
    WHERE code = 'training_department' AND collaborator_id = ${SqlLiteral(personId)}`));
  return row != undefined;
}

/** Id группы «Отдел обучения» или undefined, если группы нет. */
export function trainingDepartmentId(): number | undefined {
  const row = ArrayOptFirstElem(XQuery<{ id: XmlElem<number> }>(`sql:
    SELECT TOP 1 id FROM dbo.groups WHERE code = 'training_department'`));
  return (row == undefined ? undefined : row.id.Value);
}

export function viewerOf(userId: number): Viewer {
  return {
    id: userId,
    isTrainingDepartment: isTrainingDepartment(userId),
    subordinates: tools.get_sub_person_ids_by_func_manager_id(userId, "collaborator", true) as number[],
  };
}

/** Кто вошёл и какие разделы приложения ему показывать. user — curUser шаблона API, viewer — его права. */
export function currentUser(user: CollaboratorDocumentTopElem, viewer: Viewer): CurrentUser {
  const isManager = ArrayCount(viewer.subordinates) > 0;
  // Запрос по заявкам — только если раздел не положен по роли.
  const isApprover = isManager || viewer.isTrainingDepartment || lib<Requests>("requests").isApproverOfAny(viewer);
  return {
    id: String(viewer.id),
    fullname: user.fullname(),
    isManager: isManager,
    isApprover: isApprover,
    isTrainingDepartment: viewer.isTrainingDepartment,
  };
}
