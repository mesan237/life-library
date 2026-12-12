import { getApp, requireUser } from "#lib/server/app.ts";
import { getDiscovery } from "#lib/server/library/index.ts";
import { formText } from "#lib/server/forms.ts";
import {
  COMPLETION_MESSAGES,
  PRACTICE_MESSAGES,
  readPracticeForm,
} from "#lib/server/practice-form.ts";
import {
  changeSchedule,
  deletePractice,
  editPractice,
  experimentProgress,
  getPractice,
  listRoutines,
  recentRecord,
  requeuePractice,
  retryRiskCheck,
  risksOf,
  setActionDone,
  setRoutine,
  stopHabit,
} from "#lib/server/practice/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params, url, depends }) => {
  // The page polls this while the risk check runs.
  depends("app:practice");
  const user = requireUser(locals);
  const { db, clockFor } = await getApp();
  const clock = clockFor(user.id);
  const practice = await getPractice({ db }, user.id, params.id);
  if (!practice) error(404, "Practice not found");
  const discovery = practice.discoveryId
    ? await getDiscovery({ db }, user.id, practice.discoveryId)
    : null;
  const risk = (await risksOf({ db }, user.id, [practice])).get(practice.id);
  const progress =
    practice.state === "experimenting"
      ? await experimentProgress({ db, clock }, user.id, practice.id)
      : null;
  const record =
    practice.state === "established"
      ? await recentRecord({ db, clock }, user.id, practice.id)
      : null;
  const routines =
    practice.state === "experimenting" || practice.state === "established"
      ? (await listRoutines({ db }, user.id)).map(({ id, name }) => ({ id, name }))
      : [];
  const reviewed = url.searchParams.get("reviewed");
  return {
    practice,
    risk,
    progress,
    record,
    routines,
    routineSaved: url.searchParams.has("routine"),
    reviewed:
      reviewed === "integrated" || reviewed === "adjusted" || reviewed === "dropped"
        ? reviewed
        : null,
    stopped: url.searchParams.has("stopped"),
    requeued: url.searchParams.has("requeued"),
    adopted: url.searchParams.has("adopted"),
    scheduled: url.searchParams.has("scheduled"),
    discovery: discovery ? { id: discovery.id, text: discovery.text } : null,
    editing: url.searchParams.has("edit") && practice.state === "queued",
    changingSchedule:
      url.searchParams.has("schedule") &&
      (practice.state === "experimenting" || practice.state === "established"),
    confirmDelete: url.searchParams.has("delete"),
  };
};

export const actions: Actions = {
  edit: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const input = readPracticeForm(await request.formData());
    const { db, clockFor, queue } = await getApp();
    const clock = clockFor(user.id);
    const result = await editPractice({ db, clock, queue }, user.id, params.id, input);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      if (result.reason === "not_queued")
        return fail(409, {
          message: "This Practice has been adopted, so it can't be edited here any more.",
          ...input,
        });
      return fail(400, { message: PRACTICE_MESSAGES[result.reason], ...input });
    }
    redirect(303, `/practices/${params.id}`);
  },

  schedule: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const weekdays = form.getAll("weekday").map((value) => Number(value));
    const { db, clockFor } = await getApp();
    const clock = clockFor(user.id);
    const result = await changeSchedule({ db, clock }, user.id, params.id, weekdays);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(result.reason === "schedule_empty" ? 400 : 409, {
        message: COMPLETION_MESSAGES[result.reason],
        scheduleForm: true,
        weekdays,
      });
    }
    redirect(303, `/practices/${params.id}?scheduled`);
  },

  actionDone: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const done = formText(await request.formData(), "done") === "1";
    const { db, clockFor } = await getApp();
    const clock = clockFor(user.id);
    const result = await setActionDone({ db, clock }, user.id, params.id, done);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(409, { message: COMPLETION_MESSAGES[result.reason] });
    }
    redirect(303, `/practices/${params.id}`);
  },

  retryRiskCheck: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clockFor, queue } = await getApp();
    const clock = clockFor(user.id);
    const result = await retryRiskCheck({ db, clock, queue }, user.id, params.id);
    if (!result.ok && result.reason === "not_found") error(404, "Practice not found");
    redirect(303, `/practices/${params.id}`);
  },

  routine: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const routineId = formText(await request.formData(), "routine");
    const { db, clockFor } = await getApp();
    const result = await setRoutine(
      { db, clock: clockFor(user.id) },
      user.id,
      params.id,
      routineId === "" ? null : routineId
    );
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(409, {
        message:
          result.reason === "not_habit"
            ? "Only a Habit can be in a Routine."
            : "That Routine no longer exists.",
      });
    }
    redirect(303, `/practices/${params.id}?routine`);
  },

  stop: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clockFor } = await getApp();
    const result = await stopHabit({ db, clock: clockFor(user.id) }, user.id, params.id);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(409, { message: "Only an Established Habit can be stopped." });
    }
    redirect(303, `/practices/${params.id}?stopped`);
  },

  requeue: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db, clockFor } = await getApp();
    const result = await requeuePractice({ db, clock: clockFor(user.id) }, user.id, params.id);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Practice not found");
      return fail(409, { message: "Only an inactive Habit can go back in the Adoption Queue." });
    }
    redirect(303, `/practices/${params.id}?requeued`);
  },

  delete: async ({ locals, params }) => {
    const user = requireUser(locals);
    const { db } = await getApp();
    if (!(await deletePractice({ db }, user.id, params.id))) error(404, "Practice not found");
    redirect(303, "/practices?deleted");
  },
};
