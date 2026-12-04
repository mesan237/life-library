import { formText } from "#lib/server/forms.ts";
import { getApp, requireUser } from "#lib/server/app.ts";
import {
  addCategory,
  CATEGORY_LIMITS,
  deleteCategory,
  getCategory,
  listCategories,
  renameCategory,
  type CategoryFailure,
} from "#lib/server/library/index.ts";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const messages: Record<CategoryFailure, string> = {
  name_empty: "Give the Category a name.",
  name_too_long: `Keep the name under ${String(CATEGORY_LIMITS.nameLength)} characters.`,
  name_taken: "You already have a Category with that name.",
  not_found: "That Category no longer exists.",
  uncategorized: "Uncategorized can't be renamed or deleted.",
};

export const load: PageServerLoad = async ({ locals, url }) => {
  const user = requireUser(locals);
  const { db } = await getApp();
  const categories = await listCategories({ db }, user.id);
  const moved = url.searchParams.get("moved");
  return {
    categories,
    renamingId: url.searchParams.get("rename"),
    confirmDelete: categories.find(
      (category) => category.id === url.searchParams.get("delete") && !category.isUncategorized
    ),
    deleted: url.searchParams.get("deleted"),
    moved: moved === null ? null : Number(moved),
  };
};

export const actions: Actions = {
  add: async ({ locals, request }) => {
    const user = requireUser(locals);
    const name = formText(await request.formData(), "name");
    const { db } = await getApp();
    const result = await addCategory({ db }, user.id, name);
    if (!result.ok) return fail(400, { addMessage: messages[result.reason], addName: name });
    redirect(303, "/categories");
  },

  rename: async ({ locals, request }) => {
    const user = requireUser(locals);
    const form = await request.formData();
    const categoryId = formText(form, "categoryId");
    const name = formText(form, "name");
    const { db } = await getApp();
    const result = await renameCategory({ db }, user.id, categoryId, name);
    if (!result.ok && (result.reason === "not_found" || result.reason === "uncategorized"))
      return fail(400, { message: messages[result.reason] });
    if (!result.ok)
      return fail(400, {
        renameMessage: messages[result.reason],
        renameId: categoryId,
        renameName: name,
      });
    redirect(303, "/categories");
  },

  delete: async ({ locals, request }) => {
    const user = requireUser(locals);
    const categoryId = formText(await request.formData(), "categoryId");
    const { db } = await getApp();
    const name = (await getCategory({ db }, user.id, categoryId))?.name ?? "";
    const result = await deleteCategory({ db }, user.id, categoryId);
    if (!result.ok) return fail(400, { message: messages[result.reason] });
    const params = new URLSearchParams({ deleted: name, moved: String(result.moved) });
    redirect(303, `/categories?${params}`);
  },
};
