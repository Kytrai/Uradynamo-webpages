import { z } from 'zod';
import { ApiError, query, type CloudflareEnv } from './types';
import { localParts } from './time';
import { annualRuleMatches, holidayOnDate, nextHolidayDate, type HolidayRow } from '@/lib/booking/holidays';

const columns = `id,holiday_key,name,rule,month,day,offset_days,date,recurring,enabled,builtin`;

/** Every rule, enabled or not (admin panel and duplicate checks). */
export const allHolidays = (db: D1Database) =>
  query<HolidayRow>(db, `SELECT ${columns} FROM holiday_exclusions ORDER BY builtin DESC, name`);

export type AdminHoliday = HolidayRow & { nextDate: string | null };

/** Admin list: each exclusion with its next occurrence, so the date is always visible. */
export async function adminHolidays(db: D1Database, today = localParts(Date.now()).date): Promise<AdminHoliday[]> {
  const rows = await allHolidays(db);
  return rows.map(row => ({ ...row, nextDate: nextHolidayDate(row, today) }))
    .sort((a, b) => (a.nextDate ?? '9999-12-31').localeCompare(b.nextDate ?? '9999-12-31') || a.name.localeCompare(b.name));
}

const mutationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('toggle'), id: z.string().min(1).max(100), enabled: z.boolean() }),
  z.object({ action: z.literal('toggle-all'), enabled: z.boolean() }),
  z.object({
    action: z.literal('add'),
    date: z.iso.date(),
    name: z.string().trim().min(1).max(100),
    recurring: z.boolean().default(false),
  }),
  z.object({ action: z.literal('remove'), id: z.string().min(1).max(100) }),
]);

const auditStatement = (env: CloudflareEnv, action: string, entityId: string, actor: string, now: number) =>
  env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)')
    .bind(action, entityId, actor, now);

/** Validate and apply one admin holiday change. Configuration is read per request. */
export async function mutateHoliday(env: CloudflareEnv, raw: unknown, actor: string, now = Date.now()) {
  const input = mutationSchema.parse(raw);
  if (input.action === 'toggle') {
    const statements = [
      env.DB.prepare('UPDATE holiday_exclusions SET enabled = ? WHERE id = ?').bind(input.enabled ? 1 : 0, input.id),
      auditStatement(env, 'holiday.toggled', input.id, actor, now),
    ];
    const result = await env.DB.batch(statements);
    if (!(result[0].meta as unknown as { changes: number }).changes) throw new ApiError('not_found', 404);
    return { ok: true };
  }
  if (input.action === 'toggle-all') {
    await env.DB.batch([
      env.DB.prepare('UPDATE holiday_exclusions SET enabled = ? WHERE builtin = 1').bind(input.enabled ? 1 : 0),
      auditStatement(env, 'holidays.toggled_all', 'defaults', actor, now),
    ]);
    return { ok: true };
  }
  if (input.action === 'remove') {
    const result = await env.DB.batch([
      env.DB.prepare('DELETE FROM holiday_exclusions WHERE id = ? AND builtin = 0').bind(input.id),
      auditStatement(env, 'holiday.removed', input.id, actor, now),
    ]);
    if (!(result[0].meta as unknown as { changes: number }).changes) throw new ApiError('not_found', 404);
    return { ok: true };
  }

  const date = input.date;
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const rows = await allHolidays(env.DB);
  if (input.recurring) {
    // An annual custom date must not copy a built-in fixed date or another
    // annual custom entry. Movable holidays may occasionally share a date;
    // that year's overlap is legitimate and harmless.
    if (rows.some(row => annualRuleMatches(row, month, day))) throw new ApiError('holiday_exists', 409);
  } else {
    const duplicate = rows.some(row => row.rule === 'custom' && !row.recurring && row.date === date);
    if (duplicate || holidayOnDate(rows, date)) throw new ApiError('holiday_exists', 409);
  }
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO holiday_exclusions(id,holiday_key,name,rule,month,day,offset_days,date,recurring,enabled,builtin,created_at)
      VALUES(?,NULL,?,?,?,?,NULL,?,?,1,0,?)`)
      .bind(id, input.name, 'custom', month, day, date, input.recurring ? 1 : 0, now),
    auditStatement(env, 'holiday.added', id, actor, now),
  ]);
  return { ok: true, id };
}
