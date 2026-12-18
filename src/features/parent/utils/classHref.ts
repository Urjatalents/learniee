/**
 * Where a Parent's class page lives. A group class opens under
 * `/parent/group-classes/[id]`, so the menu keeps "Group classes"
 * highlighted and "Back" returns to that list. Every other class stays
 * under `/parent/my-classes/[id]`.
 */
export function parentClassHref(enrollmentId: string, isGroup: boolean, query = ""): string {
  const base = isGroup ? "/parent/group-classes" : "/parent/my-classes";

  return `${base}/${enrollmentId}${query}`;
}

export function parentClassListHref(isGroup: boolean): string {
  return isGroup ? "/parent/group-classes" : "/parent/my-classes";
}
