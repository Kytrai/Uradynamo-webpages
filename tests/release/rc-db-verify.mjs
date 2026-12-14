// Release-candidate database verification (local, disposable state only).
//
//   node tests/release/rc-db-verify.mjs           (run after `npm run build:cloudflare`)
//
// Uses the real `wrangler d1 migrations apply --local` path (the same tool and
// d1_migrations bookkeeping production uses) on throw-away state under
// .wrangler/rc/. Never touches remote resources.
//
//  1. FRESH    all canonical migrations on an empty DB; schema inventory.
//  2. UPGRADE  migrations 0001–0004 only, realistic pre-calendar data, snapshot,
//              then the remaining migrations; every legacy row compared.
//  3. FAILURE  a COPY of 0005 with a deliberately failing last statement on a
//              disposable DB: is anything half-applied or wrongly recorded?
//  4. API      the built Worker on the upgraded DB: new booking, group,
//              series, blocks, cancellation + invariants A–I (API + DB).
//  5. RACE     calendar-revision false-conflict measurement.
//  6. DB       integrity checks and direct trigger-level guard probes.
import { spawn, spawnSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const ROOT = process.cwd();
const RC = join(ROOT, '.wrangler', 'rc');
// Local state key: must match the root (local-only) wrangler.jsonc, which `wrangler dev` below uses.
const DB_ID = /"database_id"\s*:\s*"([^"]+)"/.exec(readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8'))[1];
const PORT = 8811, TURNSTILE_PORT = 8812, EMAIL_PORT = 8813;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = { email: 'rc-admin@example.test', password: 'RC verify admin 2026' };
const results = [];
const evidence = {};
let failed = 0;

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
}
const section = (t) => console.log(`\n=== ${t} ===`);

function wrangler(args, { allowFail = false } = {}) {
  const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && !allowFail) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed:\n${(r.stderr || r.stdout).slice(-1500)}`);
  return r;
}

/** A config whose only job is: binding DB, this migrations dir. */
function makeEnv(name, migrationFiles) {
  const dir = join(RC, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'migrations'), { recursive: true });
  for (const f of migrationFiles) cpSync(join(ROOT, 'migrations', f), join(dir, 'migrations', f));
  writeFileSync(join(dir, 'wrangler.jsonc'), JSON.stringify({
    name: `rc-${name}`, compatibility_date: '2026-10-01',
    d1_databases: [{ binding: 'DB', database_name: 'rc', database_id: DB_ID, migrations_dir: 'migrations' }],
  }));
  return { dir, config: join(dir, 'wrangler.jsonc'), state: join(dir, 'state') };
}
const migrate = (env, opts) => wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', env.state, '-c', env.config], opts);
function sql(env, command) {
  const r = wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', env.state, '-c', env.config, '--json', '--command', command]);
  const parsed = JSON.parse(r.stdout.slice(r.stdout.indexOf('[')));
  return parsed[parsed.length - 1].results;
}
function sqlFile(env, text) {
  const file = join(env.dir, `q-${randomUUID()}.sql`);
  writeFileSync(file, text);
  return wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', env.state, '-c', env.config, '--file', file]);
}
function trySql(env, command) {
  const r = wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', env.state, '-c', env.config, '--json', '--command', command], { allowFail: true });
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}` };
}
const canonical = readdirSync(join(ROOT, 'migrations')).filter((f) => f.endsWith('.sql')).sort();

/** Helsinki wall clock → UTC ms (two-pass offset, DST-correct for real dates). */
function helsinki(date, time) {
  const naive = Date.parse(`${date}T${time}:00Z`);
  let guess = naive;
  for (let i = 0; i < 2; i++) {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(guess));
    const g = (t) => p.find((x) => x.type === t).value;
    guess += naive - Date.parse(`${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}:00Z`);
  }
  return guess;
}
const schemaOf = (env) => sql(env, "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != 'd1_migrations' ORDER BY type,name");

// ───────────────────────────── 1. FRESH ─────────────────────────────
section('1. FRESH DATABASE');
const fresh = makeEnv('fresh', canonical);
const freshRun = migrate(fresh, { allowFail: true });
check('all canonical migrations apply to an empty DB', freshRun.status === 0, canonical.join(', '));
const applied = sql(fresh, 'SELECT name FROM d1_migrations ORDER BY id').map((r) => r.name);
check('d1_migrations records every migration in order', JSON.stringify(applied) === JSON.stringify(canonical), applied);
const freshSchema = schemaOf(fresh);
const byType = (t) => freshSchema.filter((o) => o.type === t).map((o) => o.name);
evidence.freshSchema = { tables: byType('table'), indexes: byType('index'), triggers: byType('trigger') };
for (const t of ['bookings', 'booking_slot_locks', 'booking_series', 'booking_groups', 'booking_series_exceptions',
  'availability_blocks', 'availability_block_series', 'availability_block_exceptions', 'email_outbox', 'admin_users', 'admin_sessions',
  'meeting_methods', 'meeting_method_services', 'holiday_exclusions']) {
  check(`table ${t} exists`, byType('table').includes(t));
}
for (const t of ['booking_no_overlap', 'booking_no_block_overlap', 'booking_no_recurring_block_overlap', 'block_no_booking_overlap',
  'block_series_no_booking_overlap', 'booking_release_locks', 'booking_no_reactivate', 'booking_interval_immutable',
  'booking_series_insert', 'booking_groups_insert', 'blocks_insert', 'block_series_insert',
  'holidays_insert', 'holidays_update', 'holidays_delete']) {
  check(`trigger ${t} exists`, byType('trigger').includes(t));
}
for (const i of ['bookings_time', 'booking_locks_owner', 'bookings_series', 'bookings_group', 'availability_blocks_date', 'outbox_due', 'admin_sessions_user',
  'meeting_methods_order', 'meeting_method_services_service', 'bookings_meeting_method',
  'holiday_custom_one_off', 'holiday_custom_annual']) {
  check(`index ${i} exists`, byType('index').includes(i));
}
const lockPk = sql(fresh, "SELECT sql FROM sqlite_master WHERE name = 'booking_slot_locks'")[0].sql;
check('slot locks keyed by (resource, minute): one owner per minute', /PRIMARY KEY\(resource, slot_start_utc\)/.test(lockPk));
check('bookings has nullable series_id/occurrence_index/group_id',
  ['series_id', 'occurrence_index', 'group_id'].every((c) => sql(fresh, 'PRAGMA table_info(bookings)').some((r) => r.name === c && r.notnull === 0)));
check('five default meeting methods seeded in display order',
  JSON.stringify(sql(fresh, 'SELECT name FROM meeting_methods ORDER BY sort_order').map((r) => r.name)) ===
    JSON.stringify(['Puhelu', 'Teams', 'Zoom', 'WhatsApp-videopuhelu', 'Paikan päällä']));
check('every service offers at least one meeting method',
  sql(fresh, 'SELECT count(*) AS n FROM services s WHERE NOT EXISTS (SELECT 1 FROM meeting_method_services ms WHERE ms.service_id = s.id)')[0].n === 0);
check('the introductory discussion offers every meeting method',
  sql(fresh, "SELECT count(*) AS n FROM meeting_method_services ms JOIN services s ON s.id = ms.service_id WHERE s.slug = 'tutustumiskeskustelu'")[0].n === 5);
check('fourteen default Finnish holidays seeded, all enabled and built in',
  sql(fresh, 'SELECT count(*) AS n FROM holiday_exclusions WHERE builtin = 1 AND enabled = 1 AND holiday_key IS NOT NULL')[0].n === 14
    && sql(fresh, 'SELECT count(*) AS n FROM holiday_exclusions')[0].n === 14);
check('fresh DB quick_check ok (D1 forbids integrity_check)', sql(fresh, 'PRAGMA quick_check')[0].quick_check === 'ok');
check('fresh DB has no foreign key violations', sql(fresh, 'PRAGMA foreign_key_check').length === 0);
const reapply = migrate(fresh, { allowFail: true });
check('re-running apply is a no-op (nothing duplicated)', reapply.status === 0 && /No migrations to apply/i.test(reapply.stdout + reapply.stderr));

// ──────────────────────────── 2. UPGRADE ────────────────────────────
section('2. UPGRADE FROM PRE-CALENDAR (0004) SCHEMA');
const pre = canonical.filter((f) => f < '0005');
const upgrade = makeEnv('upgrade', pre);
migrate(upgrade);
check('old schema built from real migrations 0001–0004', sql(upgrade, 'SELECT count(*) AS n FROM d1_migrations')[0].n === pre.length, pre);
check('old schema has no calendar tables yet', sql(upgrade, "SELECT count(*) AS n FROM sqlite_master WHERE name IN ('booking_series','booking_groups','availability_blocks')")[0].n === 0);

// Realistic legacy data (what production holds before 0005).
const pw = (p) => { const s = randomBytes(16); return `pbkdf2-sha256$100000$${s.toString('base64')}$${pbkdf2Sync(p.normalize('NFKC'), s, 100000, 32, 'sha256').toString('base64')}`; };
const T0 = Date.parse('2026-10-01T09:00:00Z');
const legacy = [
  // [id, service, date, time, status, source, name, email]
  ['b0000001-0000-4000-8000-000000000001', 'fysioterapia', '2026-11-02', '10:00', 'confirmed', 'web', 'Aino Asiakas', 'aino@example.test'],
  ['b0000001-0000-4000-8000-000000000002', 'fysioterapia', '2026-11-02', '12:00', 'confirmed', 'web', 'Bertta Bäck', 'bertta@example.test'],
  ['b0000001-0000-4000-8000-000000000003', 'uraohjaus', '2026-11-03', '09:00', 'confirmed', 'admin', 'Cecilia Öhman', 'cecilia@example.test'],
  ['b0000001-0000-4000-8000-000000000004', 'uraohjaus', '2026-11-04', '14:00', 'confirmed', 'web', 'Daniel D\'Angelo', 'daniel@example.test'],
  ['b0000001-0000-4000-8000-000000000005', 'tutustumiskeskustelu', '2026-11-05', '11:00', 'confirmed', 'web', 'Eeva Esimerkki', 'eeva@example.test'],
  ['b0000001-0000-4000-8000-000000000006', 'opinto-ohjaus', '2026-11-09', '15:00', 'confirmed', 'web', 'Fredrik Fält', 'fredrik@example.test'],
  ['b0000001-0000-4000-8000-000000000007', 'personal-training', '2026-11-10', '09:00', 'confirmed', 'web', 'Greta Gröndahl', 'greta@example.test'],
  ['b0000001-0000-4000-8000-000000000008', 'fysioterapia', '2026-11-12', '13:00', 'confirmed', 'web', 'Hanna Hämäläinen', 'hanna@example.test'],
  ['b0000001-0000-4000-8000-000000000009', 'fysioterapia', '2026-11-16', '10:00', 'cancelled', 'web', 'Iida Ikonen', 'iida@example.test'],
  ['b0000001-0000-4000-8000-000000000010', 'uraohjaus', '2026-11-17', '12:00', 'cancelled', 'admin', 'Juha Järvinen', 'juha@example.test'],
  ['b0000001-0000-4000-8000-000000000011', 'fysioterapia', '2026-09-14', '10:00', 'confirmed', 'web', 'Kalle Kuusi', 'kalle@example.test'],
  ['b0000001-0000-4000-8000-000000000012', 'uraohjaus', '2026-09-15', '13:00', 'confirmed', 'web', 'Laura Lehto', 'laura@example.test'],
];
const durations = { fysioterapia: 60, uraohjaus: 60, 'opinto-ohjaus': 60, 'personal-training': 60, tutustumiskeskustelu: 30 };
const svcId = { uraohjaus: '10000000-0000-4000-8000-000000000001', 'opinto-ohjaus': '10000000-0000-4000-8000-000000000002',
  fysioterapia: '10000000-0000-4000-8000-000000000003', 'personal-training': '10000000-0000-4000-8000-000000000004',
  tutustumiskeskustelu: '10000000-0000-4000-8000-000000000005' };
const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
let seedSql = `UPDATE booking_settings SET max_days_ahead = 150 WHERE id = 1;
UPDATE services SET buffer_after = 0, description = description WHERE slug = 'fysioterapia';
INSERT INTO availability_exceptions(id,date,kind,start_time,end_time,reason) VALUES
 ('e0000001-0000-4000-8000-000000000001','2026-12-24','closed',NULL,NULL,'Jouluaatto'),
 ('e0000001-0000-4000-8000-000000000002','2026-11-14','open','10:00','12:00','Lauantaivastaanotto');
INSERT INTO admin_users(id,email,password_hash,must_change_password,password_changed_at,created_at,updated_at)
 VALUES('rc-admin',${q(ADMIN.email)},${q(pw(ADMIN.password))},0,${T0},${T0},${T0});
INSERT INTO admin_sessions(token_hash,email,csrf_token,expires_at,created_at,admin_user_id,auth_method)
 VALUES('legacy-session-hash','rc-admin@example.test','legacy-csrf',${T0 + 3600000},${T0},'rc-admin','password');
INSERT INTO contact_requests(id,idempotency_key,request_hash,name,email,phone,message,created_at) VALUES
 ('c0000001-0000-4000-8000-000000000001','c0000001-0000-4000-8000-0000000000aa','hash-c1','Maija Meikäläinen','maija@example.test','040 111 2222','Toivoisin torstaiaamuja.',${T0});
INSERT INTO rate_limits(key,count,window_end) VALUES('legacy-rate-key',3,${T0 + 60000});
INSERT INTO content_entries(key,locale,draft,published_value,version,updated_at,updated_by) VALUES('rc-legacy','fi','{"title":"Vanha"}','{"title":"Vanha"}',3,${T0},'owner');
`;
legacy.forEach(([id, slug, date, time, status, source, name, email], i) => {
  const starts = helsinki(date, time), ends = starts + durations[slug] * 60000;
  const endMin = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + durations[slug];
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
  const created = T0 + i * 60000;
  seedSql += `INSERT INTO bookings(id,public_reference,service_id,customer_name,customer_email,customer_phone,starts_at,ends_at,occupied_start,occupied_end,
 timezone,booking_date,start_time,end_time,status,source,notes,idempotency_key,request_hash,calendar_revision,created_at,updated_at,cancelled_at)
 VALUES(${[id, id, svcId[slug], name, email, i % 3 ? null : '+358 40 123 45' + i, starts, ends, starts, ends, 'Europe/Helsinki', date, time, endTime,
    status, source, i === 3 ? 'Ei "erityistoiveita"; kiitos.' : null, `k${id.slice(1)}`, `h-${i}`].map(q).join(',')},(SELECT revision FROM booking_settings WHERE id = 1),${created},${created},${status === 'cancelled' ? created + 1000 : 'NULL'});\n`;
  if (status === 'confirmed') {
    seedSql += `INSERT INTO booking_slot_locks(slot_start_utc,booking_id) WITH RECURSIVE s(slot) AS (SELECT ${starts} UNION ALL SELECT slot + 60000 FROM s WHERE slot + 60000 < ${ends}) SELECT slot,${q(id)} FROM s;\n`;
  }
  seedSql += `INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES('booking.created',${q(id)},${q(source)},${created});\n`;
  if (status === 'cancelled') seedSql += `INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES('booking.cancelled',${q(id)},'owner',${created + 1000});\n`;
});
seedSql += `INSERT INTO email_outbox(id,event_type,entity_type,entity_id,recipient,payload,status,attempts,provider_message_id,last_error,next_attempt_at,first_attempt_at,created_at,sent_at) VALUES
 ('o0000001-0000-4000-8000-000000000001','booking-confirmation','booking','b0000001-0000-4000-8000-000000000001','aino@example.test','{"subject":"Varausvahvistus","text":"t","html":"h"}','sent',1,'re_legacy_1',NULL,${T0},${T0},${T0},${T0 + 5000}),
 ('o0000001-0000-4000-8000-000000000002','booking-admin','booking','b0000001-0000-4000-8000-000000000001','owner','{"subject":"Uusi varaus","text":"t","html":"h"}','sent',1,'re_legacy_2',NULL,${T0},${T0},${T0},${T0 + 5000}),
 ('o0000001-0000-4000-8000-000000000003','booking-confirmation','booking','b0000001-0000-4000-8000-000000000002','bertta@example.test','{"subject":"Varausvahvistus","text":"t","html":"h"}','pending',2,NULL,'resend_http_503',${T0 + 120000},${T0},${T0},NULL),
 ('o0000001-0000-4000-8000-000000000004','booking-cancellation','booking','b0000001-0000-4000-8000-000000000009','iida@example.test','{"subject":"Varaus peruttu","text":"t","html":"h"}','failed',10,NULL,'resend_http_422',${T0},${T0},${T0},NULL);
`;
sqlFile(upgrade, seedSql);

const TABLES = ['bookings', 'booking_slot_locks', 'email_outbox', 'audit_log', 'services', 'availability_rules', 'availability_exceptions',
  'booking_settings', 'admin_users', 'admin_sessions', 'contact_requests', 'rate_limits', 'content_entries', 'admin_magic_links', 'media', 'videos'];
const ORDER = { bookings: 'id', booking_slot_locks: 'booking_id,slot_start_utc', email_outbox: 'id', audit_log: 'id', services: 'id', availability_rules: 'id',
  availability_exceptions: 'id', booking_settings: 'id', admin_users: 'id', admin_sessions: 'token_hash', contact_requests: 'id', rate_limits: 'key',
  content_entries: 'key', admin_magic_links: 'id', media: 'id', videos: 'id' };
const snapshot = (env) => Object.fromEntries(TABLES.map((t) => [t, sql(env, `SELECT * FROM ${t} ORDER BY ${ORDER[t]}`)]));
const before = snapshot(upgrade);
evidence.before = { counts: Object.fromEntries(TABLES.map((t) => [t, before[t].length])) };
check('legacy seed: 12 bookings (8 future confirmed, 2 cancelled, 2 past)', before.bookings.length === 12, evidence.before.counts);
check('legacy seed: slot locks only for confirmed bookings', before.booking_slot_locks.every((l) => before.bookings.find((b) => b.id === l.booking_id)?.status === 'confirmed'));

// Remaining canonical migrations, applied exactly as production would run them.
for (const f of canonical.filter((f) => f >= '0005')) cpSync(join(ROOT, 'migrations', f), join(upgrade.dir, 'migrations', f));
const upRun = migrate(upgrade, { allowFail: true });
check('remaining migrations apply on the populated old DB', upRun.status === 0, (upRun.stdout.match(/0\d{3}_[a-z_]+\.sql/g) ?? []).join(', '));
check('d1_migrations now lists all canonical migrations', JSON.stringify(sql(upgrade, 'SELECT name FROM d1_migrations ORDER BY id').map((r) => r.name)) === JSON.stringify(canonical));
const after = snapshot(upgrade);
const NEWCOLS = ['series_id', 'occurrence_index', 'group_id', 'meeting_method_id'];
const strip = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !NEWCOLS.includes(k)));
for (const t of TABLES) {
  if (t === 'services' && canonical.includes('0006_upcoming_services.sql')) {
    const existing = after.services.filter(row => before.services.some(old => old.id === row.id));
    // 0006 closes uraohjaus; 0007 shortens the introductory discussion to 15
    // minutes and keeps uraohjaus and opinto-ohjaus closed until 2027.
    const touched = ['uraohjaus', 'opinto-ohjaus', 'tutustumiskeskustelu'];
    const expected = before.services.map(row => touched.includes(row.slug)
      ? {
          ...row,
          active: ['uraohjaus', 'opinto-ohjaus'].includes(row.slug) ? 0 : row.active,
          duration_minutes: row.slug === 'tutustumiskeskustelu' ? 15 : row.duration_minutes,
          updated_at: existing.find(current => current.id === row.id).updated_at,
        }
      : row);
    check('0006 and 0007 change only the intended service fields', JSON.stringify(existing) === JSON.stringify(expected));
    const added = after.services.filter(row => !before.services.some(old => old.id === row.id));
    check('0006 adds exactly three inactive services', added.length === 3
      && added.every(row => ['erityinen-tuki', 'hieronta', 'urheiluhieronta'].includes(row.slug) && row.active === 0));
    continue;
  }
  if (t === 'booking_settings' && canonical.includes('0006_upcoming_services.sql')) {
    // services_update (0001) fires once per changed service row: 0006 closes
    // uraohjaus, and 0007's single UPDATE touches three rows (tutustumiskeskustelu,
    // uraohjaus, opinto-ohjaus). 0008 changes no services; 0009 seeds its
    // holidays before creating its revision triggers, so it adds nothing.
    check('0006 and 0007 invalidate in-flight availability', JSON.stringify(after[t]) === JSON.stringify(
      before[t].map(row => ({ ...row, revision: row.revision + 4 }))));
    continue;
  }
  const a = JSON.stringify(after[t].map(strip)), b = JSON.stringify(before[t]);
  check(`${t}: every legacy row unchanged (${before[t].length} rows)`, a === b);
}
check('no legacy booking received a series_id / occurrence_index / group_id / meeting_method_id',
  after.bookings.every((b) => b.series_id === null && b.occurrence_index === null && b.group_id === null
    && b.meeting_method_id === null));
check('legacy IDs, statuses, customer details, timestamps preserved (spot check)', (() => {
  const d = after.bookings.find((b) => b.id === 'b0000001-0000-4000-8000-000000000004');
  const c = after.bookings.find((b) => b.id === 'b0000001-0000-4000-8000-000000000009');
  return d.customer_name === "Daniel D'Angelo" && d.notes === 'Ei "erityistoiveita"; kiitos.' && c.status === 'cancelled' && c.cancelled_at === before.bookings[8].cancelled_at;
})());
check('upgraded schema identical to fresh-install schema', JSON.stringify(schemaOf(upgrade)) === JSON.stringify(freshSchema));
evidence.after = { counts: Object.fromEntries(TABLES.map((t) => [t, after[t].length])) };

// ──────────────────────────── 3. FAILURE ────────────────────────────
section('3. MIGRATION FAILURE SAFETY (disposable copy)');
const failEnv = makeEnv('failure', pre);
migrate(failEnv);
const broken = `${readFileSync(join(ROOT, 'migrations', '0005_recurring_calendar.sql'), 'utf8')}\n-- RC test only: deliberate failure at the very end.\nINSERT INTO rc_table_that_does_not_exist(x) VALUES(1);\n`;
writeFileSync(join(failEnv.dir, 'migrations', '0005_recurring_calendar.sql'), broken);
const failRun = migrate(failEnv, { allowFail: true });
check('failing migration is reported as a failure (non-zero exit)', failRun.status !== 0, (failRun.stderr.match(/no such table[^\n]*/) ?? [''])[0]);
const failRecorded = sql(failEnv, "SELECT count(*) AS n FROM d1_migrations WHERE name = '0005_recurring_calendar.sql'")[0].n;
check('failed migration is NOT recorded as applied', failRecorded === 0);
const leftovers = sql(failEnv, "SELECT name FROM sqlite_master WHERE name IN ('booking_series','booking_groups','availability_blocks','block_no_booking_overlap')").map((r) => r.name);
const partialCols = sql(failEnv, 'PRAGMA table_info(bookings)').filter((r) => NEWCOLS.includes(r.name)).map((r) => r.name);
evidence.localFailure = { leftovers, partialCols };
check('local: no half-applied schema left behind (transactional)', leftovers.length === 0 && partialCols.length === 0, evidence.localFailure);
writeFileSync(join(failEnv.dir, 'migrations', '0005_recurring_calendar.sql'), readFileSync(join(ROOT, 'migrations', '0005_recurring_calendar.sql')));
check('after the fix, re-running apply succeeds (restore-forward)', migrate(failEnv, { allowFail: true }).status === 0);

// 0006 is data-only: a failure must also roll back its service updates/inserts.
if (canonical.includes('0006_upcoming_services.sql')) {
  const beforeFailure6 = snapshot(failEnv);
  const migration6 = readFileSync(join(ROOT, 'migrations', '0006_upcoming_services.sql'), 'utf8');
  writeFileSync(join(failEnv.dir, 'migrations', '0006_upcoming_services.sql'),
    `${migration6}\nINSERT INTO rc_table_that_does_not_exist(x) VALUES(1);\n`);
  check('0006 failure reports non-zero exit', migrate(failEnv, { allowFail: true }).status !== 0);
  check('0006 failure leaves all previous rows unchanged', JSON.stringify(snapshot(failEnv)) === JSON.stringify(beforeFailure6));
  check('0006 failure is not marked applied', sql(failEnv,
    "SELECT count(*) AS n FROM d1_migrations WHERE name = '0006_upcoming_services.sql'")[0].n === 0);
  writeFileSync(join(failEnv.dir, 'migrations', '0006_upcoming_services.sql'), migration6);
  check('0006 fixed retry applies successfully', migrate(failEnv, { allowFail: true }).status === 0);
}

// ────────────────────────────── 4. API ──────────────────────────────
section('4. BUILT WORKER ON THE UPGRADED DB: new features + invariants A–I');
if (!existsSync(join(ROOT, '.open-next', 'worker.js'))) throw new Error('Run npm run build:cloudflare first.');
const mails = [];
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });
const turnstileSrv = createServer(async (req, res) => {
  const { response = '' } = JSON.parse((await readBody(req)) || '{}');
  const [action, verdict] = String(response).split(':');
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ success: verdict === 'ok', hostname: '127.0.0.1', action }));
}).listen(TURNSTILE_PORT, '127.0.0.1');
const emailSrv = createServer(async (req, res) => {
  const m = JSON.parse((await readBody(req)) || '{}');
  mails.push({ key: req.headers['idempotency-key'], to: m.to, subject: m.subject });
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: `rc-${mails.length}` }));
}).listen(EMAIL_PORT, '127.0.0.1');
const dev = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--port', String(PORT), '--ip', '127.0.0.1',
  '--persist-to', upgrade.state, '--var', `APP_BASE_URL:${BASE}`, '--var', 'RESEND_API_KEY:rc-key', '--var', 'EMAIL_FROM:RC <rc@example.test>',
  '--var', 'ADMIN_EMAIL:owner@example.test', '--var', `RESEND_API_URL:http://127.0.0.1:${EMAIL_PORT}/emails`,
  '--var', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY:rc', '--var', 'TURNSTILE_SECRET_KEY:rc', '--var', `TURNSTILE_VERIFY_URL:http://127.0.0.1:${TURNSTILE_PORT}/v`,
  '--var', 'RATE_LIMIT_SECRET:rc'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
let devLog = '';
dev.stdout.on('data', (d) => { devLog += d; }); dev.stderr.on('data', (d) => { devLog += d; });
for (let i = 0; ; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ }
  if (i > 90) throw new Error(`worker did not start:\n${devLog.slice(-2000)}`);
  await new Promise((r) => setTimeout(r, 2000));
}
let ipN = 0;
const ip = () => `10.77.${Math.floor(++ipN / 250)}.${ipN % 250}`;
const api = async (path, { method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(`${BASE}${path}`, { method, headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': ip(), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const customer = (n) => ({ name: `RC Asiakas ${n}`, email: `rc${n}@example.test` });
const book = (date, time, n, service = 'fysioterapia') => api('/api/booking', { method: 'POST', body: { idempotencyKey: randomUUID(), turnstileToken: 'booking:ok', service, date, time, ...customer(n) } });
const group = (slots, n) => api('/api/booking/group', { method: 'POST', body: { idempotencyKey: randomUUID(), turnstileToken: 'booking:ok', service: 'fysioterapia', slots, ...customer(n) } });
const login = await api('/api/admin/password-login', { method: 'POST', body: { ...ADMIN, turnstileToken: 'admin-login:ok' } });
check('legacy admin account signs in after upgrade', login.status === 200);
const adminHeaders = { cookie: '', 'x-csrf-token': login.body.csrf };
{
  const r = await fetch(`${BASE}/api/admin/password-login`, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': ip() }, body: JSON.stringify({ ...ADMIN, turnstileToken: 'admin-login:ok' }) });
  adminHeaders.cookie = r.headers.get('set-cookie').split(';')[0];
  adminHeaders['x-csrf-token'] = (await r.json()).csrf;
}
const admin = (path, body) => api(path, { method: body ? 'POST' : 'GET', body, headers: adminHeaders });
const confirmedAt = async (date) => (await admin(`/api/admin/calendar?from=${date}&to=${date}`)).body.bookings.filter((b) => b.status === 'confirmed');

// New capabilities on the old database.
const single = await book('2026-11-02', '14:00', 'single');
check('upgraded DB: new normal booking', single.status === 201, single.body.booking?.id);
const grp = await group([{ date: '2026-11-03', time: '12:00' }, { date: '2026-11-04', time: '12:00' }], 'group');
check('upgraded DB: new multi-booking group', grp.status === 201 && grp.body.occurrences?.length === 2);
const series = await admin('/api/admin/booking-series', { idempotencyKey: randomUUID(), service: 'fysioterapia', ...customer('series'), startDate: '2026-11-19', time: '10:00', intervalWeeks: 1, weekdays: [4], occurrences: 4 });
check('upgraded DB: new weekly recurring booking (4 occurrences)', series.status === 201 && series.body.occurrences?.length === 4);
const block = await admin('/api/admin/availability-blocks', { date: '2026-11-24', start: '12:00', end: '13:00', reason: 'RC lounas' });
check('upgraded DB: one-off block', block.status === 201);
const rblock = await admin('/api/admin/availability-block-series', { weekdays: [3], start: '08:00', end: '09:30', validFrom: '2026-11-18', validUntil: '2027-01-27', reason: 'RC opetus' });
check('upgraded DB: recurring block', rblock.status === 201);
const occ = series.body.occurrences[1];
const cancelOne = await admin(`/api/admin/booking-series/${series.body.seriesId}/cancel`, { mode: 'single', date: occ.date, reason: 'RC' });
check('upgraded DB: cancel one recurring occurrence', cancelOne.status === 200 && cancelOne.body.cancelled?.length === 1);

// A. same slot twice
const a1 = await book('2026-11-25', '10:00', 'A1'), a2 = await book('2026-11-25', '10:00', 'A2');
check('A. two bookings for the exact same slot: only one succeeds', a1.status === 201 && a2.status === 409 && (await confirmedAt('2026-11-25')).filter((b) => b.start_time === '10:00').length === 1, [a1.status, a2.status, a2.body.error]);
// B. series overlapping existing booking
const seriesBefore = (await admin('/api/admin/availability')).body.series.length;
const bPre = await book('2026-12-02', '15:00', 'Bpre');
const b2 = await admin('/api/admin/booking-series', { idempotencyKey: randomUUID(), service: 'fysioterapia', ...customer('B2'), startDate: '2026-11-25', time: '15:00', intervalWeeks: 1, weekdays: [3], occurrences: 3 });
const seriesAfter = (await admin('/api/admin/availability')).body.series.length;
check('B. recurring booking overlapping an existing booking: conflict, no partial series',
  bPre.status === 201 && b2.status === 409 && b2.body.error === 'series_conflict' && seriesAfter === seriesBefore
  && (await confirmedAt('2026-11-25')).every((b) => b.start_time !== '15:00') && (await confirmedAt('2026-12-09')).every((b) => b.start_time !== '15:00'),
  { status: b2.status, conflicts: b2.body.details?.conflicts });
// C. one-off block
const c1 = await book('2026-11-24', '12:00', 'C');
check('C. booking inside a one-off block is rejected', c1.status === 409 && (await confirmedAt('2026-11-24')).length === 0, c1.body.error);
// D. recurring block (Wed 08:00–09:30 → 09:00 overlaps)
const d1 = await book('2026-12-09', '09:00', 'D');
check('D. booking inside a recurring block is rejected', d1.status === 409 && (await confirmedAt('2026-12-09')).length === 0, d1.body.error);
// E. 20-slot group
const twenty = [];
for (const date of ['2026-12-14', '2026-12-15', '2026-12-17']) for (const t of ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00']) if (twenty.length < 20) twenty.push({ date, time: t });
const e1 = await group(twenty, 'E');
const eRows = [...await confirmedAt('2026-12-14'), ...await confirmedAt('2026-12-15'), ...await confirmedAt('2026-12-17')];
check('E. 20-slot booking group succeeds atomically', e1.status === 201 && eRows.length === 20 && eRows.every((b) => b.group_id === e1.body.groupId));
const e21 = await group([...twenty.slice(0, 20), { date: '2026-12-18', time: '09:00' }], 'E21');
check('E. 21 slots refused before any write', e21.status === 422);
// F. conflicting group
const f1 = await group([{ date: '2026-12-21', time: '10:00' }, { date: '2026-11-25', time: '10:00' }], 'F');
check('F. conflicting group: zero appointments created', f1.status === 409 && (await confirmedAt('2026-12-21')).length === 0, f1.body.details?.conflicts);
// G. concurrent same slot
const g = await Promise.all(Array.from({ length: 10 }, (_, i) => book('2026-12-22', '11:00', `G${i}`)));
const gWins = g.filter((r) => r.status === 201).length;
check('G. 10 concurrent requests for one slot: exactly one winner', gWins === 1 && (await confirmedAt('2026-12-22')).length === 1, g.map((r) => r.status));
const gg = await Promise.all(Array.from({ length: 6 }, (_, i) => group([{ date: '2026-12-23', time: '13:00' }, { date: '2026-12-28', time: `${String(9 + i).padStart(2, '0')}:00` }], `GG${i}`)));
check('G. 6 concurrent groups sharing one slot: one winner, losers book nothing',
  gg.filter((r) => r.status === 201).length === 1 && (await confirmedAt('2026-12-28')).length === 1, gg.map((r) => r.status));
// H. cancel occurrence → history retained, lock freed
const hSeries = await admin('/api/admin/booking-series', { idempotencyKey: randomUUID(), service: 'fysioterapia', ...customer('H'), startDate: '2026-12-29', time: '14:00', intervalWeeks: 1, weekdays: [2], occurrences: 3 });
const hOcc = hSeries.body.occurrences[0];
const availBefore = (await api(`/api/booking/availability?service=fysioterapia&from=${hOcc.date}&to=${hOcc.date}`)).body.days[0]?.slots ?? [];
const hCancel = await admin(`/api/admin/booking-series/${hSeries.body.seriesId}/cancel`, { mode: 'single', date: hOcc.date, reason: 'RC H' });
const availAfter = (await api(`/api/booking/availability?service=fysioterapia&from=${hOcc.date}&to=${hOcc.date}`)).body.days[0]?.slots ?? [];
const hDetail = (await admin(`/api/admin/booking-series/${hSeries.body.seriesId}`)).body;
check('H. cancel occurrence: row kept as cancelled, exception recorded, slot bookable again',
  hCancel.status === 200 && !availBefore.includes('14:00') && availAfter.includes('14:00')
  && hDetail.occurrences.length === 3 && hDetail.occurrences.filter((o) => o.status === 'cancelled').length === 1 && hDetail.exceptions.length === 1);
evidence.cancelledOccurrenceId = hOcc.id;
// I. cancel series scope: future from 2nd occurrence
const iSeries = await admin('/api/admin/booking-series', { idempotencyKey: randomUUID(), service: 'fysioterapia', ...customer('I'), startDate: '2027-01-04', time: '09:00', intervalWeeks: 1, weekdays: [1], occurrences: 4 });
const iOcc = iSeries.body.occurrences;
const iCancel = await admin(`/api/admin/booking-series/${iSeries.body.seriesId}/cancel`, { mode: 'future', date: iOcc[2].date, reason: 'RC I' });
const iDetail = (await admin(`/api/admin/booking-series/${iSeries.body.seriesId}`)).body;
check('I. cancel this-and-future: exact scope, earlier occurrences untouched, all rows kept',
  iCancel.status === 200 && iCancel.body.cancelled.length === 2 && iDetail.occurrences.length === 4
  && iDetail.occurrences.slice(0, 2).every((o) => o.status === 'confirmed') && iDetail.occurrences.slice(2).every((o) => o.status === 'cancelled'));
const iAll = await admin(`/api/admin/booking-series/${iSeries.body.seriesId}/cancel`, { mode: 'all', date: iOcc[0].date, reason: 'RC I all' });
const iDetail2 = (await admin(`/api/admin/booking-series/${iSeries.body.seriesId}`)).body;
check('I. cancel whole series: remaining upcoming cancelled, rows kept, series cancelled',
  iAll.status === 200 && iDetail2.occurrences.length === 4 && iDetail2.occurrences.every((o) => o.status === 'cancelled') && iDetail2.series.status === 'cancelled',
  { status: iAll.status, body: iAll.body, occ: iDetail2.occurrences?.map((o) => o.status), series: iDetail2.series?.status });

// ───────────────────────────── 5. RACE ──────────────────────────────
section('5. CALENDAR-REVISION FALSE CONFLICTS (disjoint slots, concurrent)');
const days = [];
for (let d = new Date('2027-01-19T12:00:00Z'); days.length < 40; d.setUTCDate(d.getUTCDate() + 1)) if ([1, 2, 3, 4].includes(d.getUTCDay())) days.push(d.toISOString().slice(0, 10));
const hours = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00']; // Wed 08–09:30 is blocked
const pool = days.flatMap((date) => hours.map((time) => ({ date, time })));
let p = 0;
const take = () => pool[p++];
const race = {};
async function trial(kind, n) {
  const out = { trials: n, bothOk: 0, oneFailed: 0, codes: {} };
  for (let i = 0; i < n; i++) {
    const slotsFor = (k) => (k === 's' ? [take()] : [take(), take()]);
    const sx = slotsFor(kind[0]), sy = slotsFor(kind[1]);
    const mk = (k, sl, tag) => (k === 's' ? book(sl[0].date, sl[0].time, tag) : group(sl, tag));
    const [x, y] = await Promise.all([mk(kind[0], sx, `R${kind}${i}a`), mk(kind[1], sy, `R${kind}${i}b`)]);
    if (x.status === 201 && y.status === 201) out.bothOk++;
    else {
      out.oneFailed++;
      for (const [r, sl] of [[x, sx], [y, sy]]) if (r.status !== 201) {
        out.codes[`${r.status}:${r.body.error}`] = (out.codes[`${r.status}:${r.body.error}`] ?? 0) + 1;
        (out.failedSlots ??= []).push({ slots: sl, error: r.body.error, reported: r.body.details?.conflicts });
      }
    }
  }
  return out;
}
race.singleSingle = await trial('ss', 20);
race.singleGroup = await trial('sg', 20);
race.groupGroup = await trial('gg', 15);
evidence.raceLocal = race;
console.log(JSON.stringify(race, null, 1));
check('single + single on disjoint slots never conflict (singles do not bump the revision)', race.singleSingle.oneFailed === 0);
check('single + group on disjoint slots never conflict', race.singleGroup.oneFailed === 0);
check('group + group on disjoint slots never conflict after bounded retry', race.groupGroup.oneFailed === 0);

dev.kill('SIGTERM');
turnstileSrv.close(); emailSrv.close();
await new Promise((r) => setTimeout(r, 3000));

// ─────────────────────────────── 6. DB ──────────────────────────────
section('6. DATABASE INTEGRITY AFTER ALL OPERATIONS');
check('quick_check ok', sql(upgrade, 'PRAGMA quick_check')[0].quick_check === 'ok');
check('foreign_key_check clean', sql(upgrade, 'PRAGMA foreign_key_check').length === 0);
check('no two confirmed bookings overlap', sql(upgrade, `SELECT count(*) AS n FROM bookings a JOIN bookings b ON a.id < b.id
  WHERE a.status = 'confirmed' AND b.status = 'confirmed' AND a.occupied_start < b.occupied_end AND a.occupied_end > b.occupied_start`)[0].n === 0);
check('every confirmed booking holds exactly its minute locks', sql(upgrade, `SELECT count(*) AS n FROM bookings b WHERE b.status = 'confirmed'
  AND (SELECT count(*) FROM booking_slot_locks l WHERE l.booking_id = b.id) != (b.occupied_end - (b.occupied_start / 60000) * 60000 + 59999) / 60000`)[0].n === 0);
check('cancelled bookings hold no locks', sql(upgrade, `SELECT count(*) AS n FROM booking_slot_locks l JOIN bookings b ON b.id = l.booking_id WHERE b.status = 'cancelled'`)[0].n === 0);
check('every group occurrence belongs to an existing group with matching count', sql(upgrade, `SELECT count(*) AS n FROM booking_groups g
  WHERE g.occurrence_count != (SELECT count(*) FROM bookings b WHERE b.group_id = g.id)`)[0].n === 0);
check('every series occurrence belongs to an existing series', sql(upgrade, 'SELECT count(*) AS n FROM bookings b LEFT JOIN booking_series s ON s.id = b.series_id WHERE b.series_id IS NOT NULL AND s.id IS NULL')[0].n === 0);
check('no booking is both a series and a group occurrence', sql(upgrade, 'SELECT count(*) AS n FROM bookings WHERE series_id IS NOT NULL AND group_id IS NOT NULL')[0].n === 0);
const legacyNow = sql(upgrade, "SELECT * FROM bookings WHERE id LIKE 'b0000001-%' ORDER BY id");
check('all 12 legacy bookings still present and unchanged after every operation', JSON.stringify(legacyNow.map(strip)) === JSON.stringify(before.bookings));
check('legacy outbox rows unchanged after every operation', JSON.stringify(sql(upgrade, "SELECT * FROM email_outbox WHERE id LIKE 'o0000001-%' ORDER BY id")) === JSON.stringify(before.email_outbox));
const cancelledOcc = sql(upgrade, `SELECT status FROM bookings WHERE id = '${evidence.cancelledOccurrenceId}'`)[0];
check('cancelled occurrence row retained (history)', cancelledOcc?.status === 'cancelled');
// Direct SQL bypassing the application: the database itself refuses.
const rev = sql(upgrade, 'SELECT revision FROM booking_settings WHERE id = 1')[0].revision;
const taken = sql(upgrade, "SELECT * FROM bookings WHERE status = 'confirmed' AND id LIKE 'b0000001-%' LIMIT 1")[0];
const raw = (id, row, overrides = {}) => {
  const r = { ...row, id, public_reference: id, idempotency_key: id, calendar_revision: rev, status: 'confirmed', series_id: null, group_id: null, occurrence_index: null, cancelled_at: null, ...overrides };
  const cols = Object.keys(r);
  return `INSERT INTO bookings(${cols.join(',')}) VALUES(${cols.map((c) => q(r[c])).join(',')})`;
};
const dup = trySql(upgrade, raw('raw-dup-1', taken));
check('DB trigger refuses an overlapping confirmed booking (SLOT_UNAVAILABLE)', !dup.ok && /SLOT_UNAVAILABLE/.test(dup.out));
const stale = trySql(upgrade, raw('raw-stale-1', taken, { calendar_revision: rev - 1, starts_at: taken.starts_at + 86400000 * 400, ends_at: taken.ends_at + 86400000 * 400, occupied_start: taken.occupied_start + 86400000 * 400, occupied_end: taken.occupied_end + 86400000 * 400 }));
check('DB trigger refuses a booking validated against an old calendar (CALENDAR_CHANGED)', !stale.ok && /CALENDAR_CHANGED/.test(stale.out));
const blk = sql(upgrade, "SELECT * FROM availability_blocks LIMIT 1")[0];
const blocked = trySql(upgrade, raw('raw-blocked-1', taken, { booking_date: blk.date, starts_at: blk.starts_at, ends_at: blk.ends_at, occupied_start: blk.starts_at, occupied_end: blk.ends_at, start_time: blk.start_time, end_time: blk.end_time }));
check('DB trigger refuses a booking inside a one-off block (BLOCKED)', !blocked.ok && /BLOCKED/.test(blocked.out));
const reactivate = trySql(upgrade, "UPDATE bookings SET status = 'confirmed' WHERE id = 'b0000001-0000-4000-8000-000000000009'");
check('DB trigger refuses reactivating a cancelled booking', !reactivate.ok && /CANCELLED_BOOKING_IMMUTABLE/.test(reactivate.out));
check('direct-SQL probes changed nothing', sql(upgrade, "SELECT count(*) AS n FROM bookings WHERE id LIKE 'raw-%'")[0].n === 0);

evidence.counts = Object.fromEntries(['bookings', 'booking_groups', 'booking_series', 'booking_series_exceptions', 'availability_blocks', 'availability_block_series', 'email_outbox']
  .map((t) => [t, sql(upgrade, `SELECT count(*) AS n FROM ${t}`)[0].n]));
evidence.mailsDelivered = mails.length;
writeFileSync(join(RC, 'evidence.json'), JSON.stringify({ results, evidence }, null, 1));
console.log(`\n${results.length - failed}/${results.length} checks passed. Evidence: .wrangler/rc/evidence.json`);
process.exit(failed ? 1 : 0);
