"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminAction } from "@/lib/admin/auth";
import { deleteMedia, MediaError, mediaErrorMessages, updateMediaAlt } from "@/lib/cms/media";
import { getPageDefinition } from "@/lib/cms/pages";
import { ContentConflictError, ContentValidationError, publishPage, restoreRevision, saveDraft } from "@/lib/cms/store";
import { getDb } from "@/lib/db";
import { errorInfo, logEvent } from "@/lib/log";

export type SaveResult =
  | { ok: true; version: number; savedAt: string; message: string }
  | { ok: false; conflict?: boolean; message: string; issues?: { path: string; message: string }[] };

function db() {
  const sql = getDb();
  if (!sql) throw new Error("Database not configured");
  return sql;
}

function authError(error: unknown) {
  const m = (error as Error).message;
  return m === "Unauthorized" || m === "Forbidden";
}

/** Saves the draft. Autosave passes revision=false; "Tallenna" passes true. */
export async function saveContentAction(input: {
  key: string;
  content: unknown;
  version: number;
  revision: boolean;
}): Promise<SaveResult> {
  try {
    const admin = await requireAdminAction();
    if (!getPageDefinition(input.key)) return { ok: false, message: "Tuntematon sivu." };
    const version = z.number().int().min(0).parse(input.version);
    const result = await saveDraft(db(), input.key, input.content, version, admin, { revision: input.revision });
    revalidatePath(`/admin/esikatselu/${input.key}`);
    return { ok: true, version: result.draftVersion, savedAt: new Date().toISOString(), message: "Tallennettu" };
  } catch (error) {
    if (authError(error)) return { ok: false, message: "Istunto on vanhentunut. Kirjaudu uudelleen." };
    if (error instanceof ContentConflictError) {
      return { ok: false, conflict: true, message: "Sisältöä on muokattu toisessa ikkunassa. Lataa sivu uudelleen." };
    }
    if (error instanceof ContentValidationError) {
      return { ok: false, message: "Tarkista merkityt kentät.", issues: error.issues };
    }
    logEvent("error", "cms.save_error", errorInfo(error));
    return { ok: false, message: "Tallennus epäonnistui. Yritä uudelleen." };
  }
}

/** Publishes the saved draft and refreshes the public site immediately. */
export async function publishContentAction(input: { key: string }): Promise<{ ok: boolean; message: string; publishedAt?: string }> {
  try {
    const admin = await requireAdminAction();
    const def = getPageDefinition(input.key);
    if (!def) return { ok: false, message: "Tuntematon sivu." };
    await publishPage(db(), input.key, admin);
    logEvent("info", "cms.published", { key: input.key, userId: admin.userId });
    // Header/footer/settings and cross-page sections can change: refresh all public pages.
    revalidatePath("/", "layout");
    return { ok: true, message: "Julkaistu", publishedAt: new Date().toISOString() };
  } catch (error) {
    if (authError(error)) return { ok: false, message: "Istunto on vanhentunut. Kirjaudu uudelleen." };
    if (error instanceof ContentValidationError) return { ok: false, message: "Tarkista merkityt kentät ennen julkaisua." };
    logEvent("error", "cms.publish_error", errorInfo(error));
    return { ok: false, message: "Julkaisu epäonnistui. Yritä uudelleen." };
  }
}

export async function restoreRevisionAction(input: { key: string; revisionId: number }): Promise<{ ok: boolean; message: string }> {
  try {
    const admin = await requireAdminAction();
    if (!getPageDefinition(input.key)) return { ok: false, message: "Tuntematon sivu." };
    await restoreRevision(db(), input.key, z.number().int().positive().parse(input.revisionId), admin);
    revalidatePath(`/admin/sisalto/${input.key}`);
    return { ok: true, message: "Versio palautettu luonnokseksi. Julkaise, kun olet tarkistanut sen." };
  } catch (error) {
    if (authError(error)) return { ok: false, message: "Istunto on vanhentunut. Kirjaudu uudelleen." };
    logEvent("error", "cms.restore_error", errorInfo(error));
    return { ok: false, message: "Palautus epäonnistui." };
  }
}

export async function updateAltAction(input: { id: string; alt: string }): Promise<{ ok: boolean; message: string }> {
  try {
    await requireAdminAction();
    await updateMediaAlt(db(), z.uuid().parse(input.id), z.string().max(300).parse(input.alt));
    revalidatePath("/", "layout");
    return { ok: true, message: "Kuvaus tallennettu." };
  } catch (error) {
    if (authError(error)) return { ok: false, message: "Istunto on vanhentunut. Kirjaudu uudelleen." };
    return { ok: false, message: "Tallennus epäonnistui." };
  }
}

export async function deleteMediaAction(input: { id: string }): Promise<{ ok: boolean; message: string }> {
  try {
    const admin = await requireAdminAction();
    await deleteMedia(db(), z.uuid().parse(input.id));
    logEvent("info", "cms.media_deleted", { mediaId: input.id, userId: admin.userId });
    revalidatePath("/admin/kuvat");
    return { ok: true, message: "Kuva poistettu." };
  } catch (error) {
    if (authError(error)) return { ok: false, message: "Istunto on vanhentunut. Kirjaudu uudelleen." };
    if (error instanceof MediaError) return { ok: false, message: mediaErrorMessages[error.code] };
    logEvent("error", "cms.media_delete_error", errorInfo(error));
    return { ok: false, message: "Poisto epäonnistui." };
  }
}
