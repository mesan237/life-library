import { getApp, requireUser } from "#lib/server/app.ts";
import { formText } from "#lib/server/forms.ts";
import { ROUTINE_MESSAGES } from "#lib/server/practice-form.ts";
import {
  createRoutine,
  deleteRoutine,
  listRoutines,
  moveInRoutine,
  moveRoutine,
  renameRoutine,
  type Direction,
} from "#lib/server/practice/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/** Routines (UX spec §7.7): plain form posts; up and down buttons instead of dragging. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const routines = await listRoutines({ db }, user.id);
  const deleting = url.searchParams.get("delete");
  return {
    routines,
    confirmDelete: routines.some((routine) => routine.id === deleting) ? deleting : null,
    renaming: url.searchParams.get("rename"),
  };
};

const directionOf = (form: FormData): Direction =>
  formText(form, "direction") === "down" ? "down" : "up";

export const actions: Actions = {
  create: async ({ locals, request }) => {
    const user = requireUser(locals);
    const name = formText(await request.formData(), "name");
    const { db, clockFor } = await getApp();
    const result = await createRoutine({ db, clock: clockFor(user.id) }, user.id, name);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Account not found");
      return fail(400, { message: ROUTINE_MESSAGES[result.reason], name });
    }
    redirect(303, "/routines");
  },

  rename: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const routineId = formText(form, "routine");
    const name = formText(form, "name");
    const { db, clockFor } = await getApp();
    const result = await renameRoutine({ db, clock: clockFor(user.id) }, user.id, routineId, name);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Routine not found");
      return fail(400, { message: ROUTINE_MESSAGES[result.reason], renameId: routineId, name });
    }
    redirect(303, "/routines");
  },

  move: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const { db } = await getApp();
    const result = await moveRoutine({ db }, user.id, formText(form, "routine"), directionOf(form));
    if (!result.ok) error(404, "Routine not found");
    redirect(303, "/routines");
  },

  moveHabit: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const { db } = await getApp();
    const result = await moveInRoutine(
      { db },
      user.id,
      formText(form, "practice"),
      directionOf(form)
    );
    if (!result.ok && result.reason === "not_found") error(404, "Practice not found");
    redirect(303, "/routines");
  },

  delete: async ({ locals, request }) => {
    const user = requireUser(locals);
    const routineId = formText(await request.formData(), "routine");
    const { db } = await getApp();
    if (!(await deleteRoutine({ db }, user.id, routineId))) error(404, "Routine not found");
    redirect(303, "/routines?deleted");
  },
};
