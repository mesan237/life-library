import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  getSource,
  listDiscoveries,
  SOURCE_LIMITS,
  updateSource,
  type SourceFailure,
} from "#lib/server/library/index.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const messages: Record<SourceFailure, string> = {
  kind_invalid: "Choose what kind of Source this is.",
  name_empty: "Give the Source a name.",
  name_too_long: `Keep the name under ${String(SOURCE_LIMITS.nameLength)} characters.`,
  url_invalid: "That web address doesn't look right. It should start with https://",
  url_required: "A URL Source needs its web address.",
};

export const load: PageServerLoad = async ({ locals, params, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const source = await getSource({ db }, user.id, params.id);
  if (!source) error(404, "Source not found");
  const cursor = url.searchParams.get("cursor") ?? undefined;
  return {
    source,
    page: await listDiscoveries({ db }, user.id, { sourceId: source.id, cursor }),
    editing: url.searchParams.has("edit"),
  };
};

export const actions: Actions = {
  edit: async ({ locals, params, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const details = {
      kind: formText(form, "kind"),
      name: formText(form, "name"),
      url: formText(form, "url"),
    };
    const { db } = await getApp();
    const result = await updateSource({ db }, user.id, params.id, details);
    if (!result.ok) {
      if (result.reason === "not_found") error(404, "Source not found");
      return fail(400, { message: messages[result.reason], ...details });
    }
    redirect(303, `/sources/${params.id}`);
  },
};
