import {
  meetingInstructions,
  needsPhone,
  type Caller,
  type MeetingMethodFields,
  type MeetingMethodKind,
  type MeetingMethodOption,
} from "@/lib/booking/meeting";
import { ApiError, first, query, type CloudflareEnv } from "./types";

/** A stored meeting method (Asetukset → Tapaamistavat). */
export type MeetingMethodRow = MeetingMethodFields & {
  active: number;
  sort_order: number;
};

const columns = "id,name,kind,active,sort_order,details,location,link,caller";
const row = (value: MeetingMethodRow): MeetingMethodFields => ({
  id: value.id,
  name: value.name,
  kind: value.kind,
  details: value.details,
  location: value.location,
  link: value.link,
  caller: value.caller,
});
export const meetingMethodOption = (value: MeetingMethodFields): MeetingMethodOption => ({
  ...value,
  instructions: meetingInstructions(value),
});

/** Methods the customer may choose for one service, in display order. */
export const methodsForService = (db: D1Database, serviceId: string) =>
  query<MeetingMethodRow>(
    db,
    `SELECT ${columns} FROM meeting_methods m
     JOIN meeting_method_services ms ON ms.method_id = m.id
     WHERE ms.service_id = ? AND m.active = 1 ORDER BY m.sort_order, m.name`,
    serviceId,
  );

/** All active methods per service, for the public booking service list. */
export async function methodsByService(db: D1Database, serviceIds: string[]) {
  const map = new Map<string, MeetingMethodRow[]>();
  if (!serviceIds.length) return map;
  const rows = await query<MeetingMethodRow & { service_id: string }>(
    db,
    `SELECT ${columns.split(",").map((c) => `m.${c}`).join(",")}, ms.service_id FROM meeting_methods m
     JOIN meeting_method_services ms ON ms.method_id = m.id
     WHERE m.active = 1 AND ms.service_id IN (${serviceIds.map(() => "?").join(",")})
     ORDER BY m.sort_order, m.name`,
    ...serviceIds,
  );
  for (const row of rows) {
    const list = map.get(row.service_id) ?? [];
    list.push(row);
    map.set(row.service_id, list);
  }
  return map;
}

/** The admin panel: every method and the service choices, plus the services. */
export async function adminMeetingMethods(db: D1Database) {
  const [methods, links, services] = await Promise.all([
    query<MeetingMethodRow>(db, `SELECT ${columns} FROM meeting_methods ORDER BY sort_order, name`),
    query<{ method_id: string; service_id: string }>(db, "SELECT method_id, service_id FROM meeting_method_services"),
    query<{ id: string; slug: string; name: string; active: number; sort_order: number }>(
      db,
      "SELECT id, slug, name, active, sort_order FROM services ORDER BY sort_order, name",
    ),
  ]);
  const byMethod = new Map<string, string[]>();
  const byService = new Map<string, string[]>();
  for (const link of links) {
    byMethod.set(link.method_id, [...(byMethod.get(link.method_id) ?? []), link.service_id]);
    byService.set(link.service_id, [...(byService.get(link.service_id) ?? []), link.method_id]);
  }
  return {
    methods: methods.map((method) => ({ ...method, serviceIds: byMethod.get(method.id) ?? [] })),
    services: services.map((service) => ({ ...service, meetingMethodIds: byService.get(service.id) ?? [] })),
  };
}

export type MeetingMethodInput = {
  id?: string;
  name: string;
  kind: MeetingMethodKind;
  active: boolean;
  sortOrder: number;
  details: string;
  location: string;
  link: string;
  caller: Caller;
};

/** Create or update one method. Rows are never deleted: history stays readable. */
export async function saveMeetingMethod(env: CloudflareEnv, input: MeetingMethodInput, now = Date.now()) {
  const id = input.id ?? crypto.randomUUID();
  const values = [
    input.name,
    input.kind,
    input.active ? 1 : 0,
    input.sortOrder,
    input.details,
    input.location,
    input.link,
    input.caller,
    now,
  ];
  if (input.id) {
    const result = await env.DB.batch([
      env.DB.prepare(
        `UPDATE meeting_methods SET name = ?, kind = ?, active = ?, sort_order = ?, details = ?,
         location = ?, link = ?, caller = ?, updated_at = ? WHERE id = ?`,
      ).bind(...values, id),
      env.DB.prepare("INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)").bind(
        "meeting_method.updated",
        id,
        "owner",
        now,
      ),
    ]);
    if (!result[0].meta.changes) throw new ApiError("not_found", 404);
  } else {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO meeting_methods(id,name,kind,active,sort_order,details,location,link,caller,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(id, ...values, now),
      env.DB.prepare("INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)").bind(
        "meeting_method.created",
        id,
        "owner",
        now,
      ),
    ]);
  }
  return { id };
}

/**
 * Replace the methods allowed for one service. The service must offer at least
 * one method so the customer always sees how the meeting happens.
 */
export async function assignServiceMeetingMethods(
  env: CloudflareEnv,
  serviceId: string,
  methodIds: string[],
  now = Date.now(),
) {
  if (!methodIds.length) throw new ApiError("validation", 422, { fields: { methodIds: "Valitse vähintään yksi tapaamistapa." } });
  const [service, methods] = await Promise.all([
    first<{ id: string }>(env.DB, "SELECT id FROM services WHERE id = ?", serviceId),
    query<{ id: string }>(env.DB, `SELECT id FROM meeting_methods WHERE id IN (${methodIds.map(() => "?").join(",")})`, ...methodIds),
  ]);
  if (!service) throw new ApiError("not_found", 404);
  if (methods.length !== new Set(methodIds).size) throw new ApiError("validation", 422, { fields: { methodIds: "Tuntematon tapaamistapa." } });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM meeting_method_services WHERE service_id = ?").bind(serviceId),
    ...methodIds.map((methodId) =>
      env.DB.prepare("INSERT INTO meeting_method_services(method_id,service_id) VALUES(?,?)").bind(methodId, serviceId),
    ),
    env.DB.prepare("INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)").bind(
      "meeting_method.services_updated",
      serviceId,
      "owner",
      now,
    ),
  ]);
  return { ok: true };
}

/**
 * The server-side gate for every booking path: the chosen method must be
 * allowed for the service and active. A service with exactly one method picks
 * it automatically (the customer sees it as information), a service with
 * several requires an explicit choice, and a legacy service with none stays
 * without a method. Phone/WhatsApp methods require the customer's number.
 */
export async function resolveMeetingMethod(
  db: D1Database,
  serviceId: string,
  requestedId: string | undefined,
  phone: string | undefined,
): Promise<MeetingMethodRow | null> {
  const allowed = await methodsForService(db, serviceId);
  if (!allowed.length) {
    if (requestedId) throw new ApiError("validation", 422, { fields: { meetingMethodId: "Tämä tapaamistapa ei ole käytössä." } });
    return null;
  }
  let method = requestedId ? allowed.find((m) => m.id === requestedId) : undefined;
  if (!method && !requestedId && allowed.length === 1) method = allowed[0];
  if (!method) {
    throw new ApiError("validation", 422, {
      fields: {
        meetingMethodId: requestedId
          ? "Valittu tapaamistapa ei ole käytössä tälle palvelulle."
          : "Valitse tapaamistapa.",
      },
    });
  }
  if (needsPhone(method.kind) && !phone) {
    throw new ApiError("validation", 422, { fields: { phone: "Lisää puhelinnumero, jotta voimme sopia puhelun." } });
  }
  return method;
}

/** Method name and instructions for the emails, resolved from the booking row. */
export async function bookingMeetingMethod(db: D1Database, methodId: string | null) {
  if (!methodId) return null;
  const method = await first<MeetingMethodRow>(db, `SELECT ${columns} FROM meeting_methods WHERE id = ?`, methodId);
  return method ? row(method) : null;
}
