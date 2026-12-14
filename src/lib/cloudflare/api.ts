import { z } from 'zod';
import { idempotencyKeySchema, emailSchema } from '@/lib/validation';
import { bookingCancellationEmail, bookingCancellationNotificationEmail } from '@/lib/email/templates';
import { ApiError, emailConfigured, first, OWNER_RECIPIENT, query, type CloudflareEnv } from './types';
import { availabilityRange, bookableServiceOptions, bookableServices, createD1Booking, enqueueEntity, lookupBooking, publicBooking, unreleasedServices, type Settings } from './booking';
import { blockSeriesDetail, calendarRange, cancelRecurringBlock, cancelSeries, createAvailabilityBlock, createBookingGroup, createBookingSeries,
  createRecurringBlock, lookupBookingGroup, previewBlockSeries, previewBookingGroup, previewBookingSeries, seriesDetail, skipRecurringBlockDate } from './recurrence';
import { getContact, listContacts } from './contact';
import { addLocalDays, localParts } from './time';
import { jsonBody, limitedBody, rateLimit, requireOrigin, turnstile } from './security';
import { accountInfo, logout, passwordLogin, redeemMagicLink, requestMagicLink, requireSession, sessionCookie, updateAccount } from './auth';
import { createContact } from './contact';
import { loadContent, loadEmailContent, saveContent } from './content';
import { deleteImage, mediaItem, uploadImage, type MediaRow } from './media';
import { startVideo,putVideo,completeVideo,deleteVideo,listVideos,videoItem } from './videos';
import { adminMeetingMethods, assignServiceMeetingMethods, saveMeetingMethod, type MeetingMethodInput } from './meeting-methods';
import { adminHolidays, mutateHoliday } from './holidays';
import { cancelReminders } from './outbox';

const json = (value: unknown,status = 200,headers: Record<string,string> = {}) => Response.json(value,{status,headers:{'Cache-Control':'no-store',...headers}});
const uuid = (value: unknown) => { const result = idempotencyKeySchema.safeParse(value); if (!result.success) throw new ApiError('validation',422); return result.data; };

async function route(request: Request, env: CloudflareEnv): Promise<Response> {
  const url = new URL(request.url), path = url.pathname, get = request.method === 'GET';
  if (path === '/api/config' && get) return json({turnstileSiteKey:env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null,
    emailConfigured:emailConfigured(env),bookingEnabled:emailConfigured(env)});
  if (path === '/api/health' && get) {
    await first(env.DB,'SELECT id FROM booking_settings WHERE id = 1');
    return json({ok:true});
  }
  if (path === '/api/booking/services' && get) return json({services:(await bookableServiceOptions(env.DB)).map(s => ({...s,duration:s.duration_minutes}))});
  if (path === '/api/booking/availability' && get) {
    await rateLimit(env,request,'availability',120,1);
    const service = (await bookableServices(env.DB)).find(s => s.slug === url.searchParams.get('service'));
    if (!service) throw new ApiError('unknown_service',404);
    const settings = (await first<Settings>(env.DB,'SELECT * FROM booking_settings WHERE id = 1'))!;
    const today = localParts(Date.now()).date, lastDate = addLocalDays(today,settings.max_days_ahead);
    const from = url.searchParams.get('from') ?? today, to = url.searchParams.get('to') ?? lastDate;
    if (!z.iso.date().safeParse(from).success || !z.iso.date().safeParse(to).success || from > to || from < today || to > lastDate) throw new ApiError('invalid_date');
    const days = await availabilityRange(env.DB,service.id,from,to);
    return json({service:{slug:service.slug,duration:service.duration_minutes},window:{today,lastDate},days});
  }
  if (path === '/api/booking/status' && get) {
    await rateLimit(env,request,'booking-status',30,1);
    const booking = await lookupBooking(env.DB,uuid(url.searchParams.get('key')));
    return json(booking ? {status:booking.status,booking:publicBooking(booking)} : {status:'not_found'});
  }
  if (path === '/api/booking/group/status' && get) {
    await rateLimit(env,request,'booking-status',30,1);
    const group = await lookupBookingGroup(env.DB,uuid(url.searchParams.get('key')));
    return json(group ? {status:group.status,group} : {status:'not_found'});
  }
  if (!get) requireOrigin(request,env);
  // Several explicit times for one service, booked together (booking_groups).
  // Preview is the authoritative re-check before submit; it writes nothing.
  if (path === '/api/booking/group/preview' && request.method === 'POST') {
    const body = await jsonBody(request);
    await rateLimit(env,request,'booking-preview',30,1);
    return json(await previewBookingGroup(env,body,Date.now(),true));
  }
  if (path === '/api/booking/group' && request.method === 'POST') {
    // Same gates as a single public booking (email, shared rate limit, Turnstile),
    // and the same all-or-nothing D1 path the admin uses (createBookingGroup).
    if (!emailConfigured(env)) throw new ApiError('email_not_configured',503);
    const body = await jsonBody(request);
    await rateLimit(env,request,'booking',10,60);
    const key = uuid(body.idempotencyKey);
    if (!await lookupBookingGroup(env.DB,key)) await turnstile(env,request,body.turnstileToken,'booking');
    const result = await createBookingGroup(env,body,key,'web');
    return json(result,result.replayed ? 200 : 201);
  }
  if (path === '/api/booking' && request.method === 'POST') {
    // Public booking promises an emailed confirmation and the owner learns of new
    // bookings by email, so it stays closed until email is configured. The D1
    // integrity path (createD1Booking) is identical either way.
    if (!emailConfigured(env)) throw new ApiError('email_not_configured',503);
    const body = await jsonBody(request);
    await rateLimit(env,request,'booking',10,60);
    // A completed retry can be returned without consuming a second single-use
    // challenge. createD1Booking still checks the complete request fingerprint.
    const key = uuid(body.idempotencyKey);
    if (!await lookupBooking(env.DB,key)) await turnstile(env,request,body.turnstileToken,'booking');
    const result = await createD1Booking(env,body,key);
    return json(result,result.replayed ? 200 : 201);
  }
  if (path === '/api/contact' && request.method === 'POST') {
    const body = await jsonBody(request);
    await rateLimit(env,request,'contact',5,10);
    await turnstile(env,request,body.turnstileToken,'contact');
    return json(await createContact(env,body,uuid(body.idempotencyKey)));
  }
  if (path === '/api/admin/login' && request.method === 'POST') {
    // Global state (also in /api/config), so it reveals nothing about the admin.
    // Checked first so a solved challenge is not spent on an impossible login.
    if (!emailConfigured(env) || !env.APP_BASE_URL) throw new ApiError('email_not_configured',503);
    const body = await jsonBody(request);
    await rateLimit(env,request,'admin-login',10,15);
    await turnstile(env,request,body.turnstileToken,'admin-login');
    const email = emailSchema.safeParse(body.email);
    if (!email.success) throw new ApiError('validation',422);
    await requestMagicLink(env,email.data);
    return json({ok:true});
  }
  if (path === '/api/admin/password-login' && request.method === 'POST') {
    // Works without email. Same per-IP limit and Turnstile as the email link;
    // the account itself locks after repeated wrong passwords (auth.ts).
    const body = await jsonBody(request);
    await rateLimit(env,request,'admin-login',10,15);
    await turnstile(env,request,body.turnstileToken,'admin-login');
    const credentials = z.object({email:z.string().trim().min(3).max(254),password:z.string().min(1).max(200)}).safeParse(body);
    if (!credentials.success) throw new ApiError('invalid_login',401);
    const session = await passwordLogin(env,credentials.data.email,credentials.data.password);
    return json({ok:true,csrf:session.csrf,mustChangePassword:session.mustChangePassword},200,{'Set-Cookie':sessionCookie(session.token)});
  }
  if (path === '/api/admin/verify' && request.method === 'POST') {
    await rateLimit(env,request,'admin-verify',20,15);
    const body = await jsonBody(request);
    const session = await redeemMagicLink(env,String(body.token ?? ''));
    return json({ok:true,csrf:session.csrf},200,{'Set-Cookie':sessionCookie(session.token)});
  }
  if (!path.startsWith('/api/admin/')) throw new ApiError('not_found',404);
  // Until a required password change is done, only these answer (others: 403 password_change_required).
  const accountRoute = path === '/api/admin/session' || path === '/api/admin/account' || path === '/api/admin/logout';
  const session = await requireSession(env,request,!get,Date.now(),accountRoute);
  if (path === '/api/admin/session' && get) return json({email:session.email,csrf:session.csrf_token,mustChangePassword:session.must_change_password === 1});
  if (path === '/api/admin/account' && get) return json(await accountInfo(env,session));
  if (path === '/api/admin/account' && request.method === 'POST') {
    const body = await jsonBody(request);
    await rateLimit(env,request,'admin-account',10,15);
    return json({ok:true,...await updateAccount(env,session,body)});
  }
  if (path === '/api/admin/videos' && get) return json({videos:(await listVideos(env.DB)).map(videoItem)});
  if (path === '/api/admin/videos' && request.method === 'POST') {
    const body = z.object({name:z.string().max(200),size:z.number().int().min(1).max(52428800),type:z.enum(['video/mp4','video/webm','video/quicktime'])}).parse(await jsonBody(request));
    return json(await startVideo(env,body.name,body.size,body.type),201);
  }
  const videoPath = /^\/api\/admin\/videos\/([^/]+)(?:\/(upload|complete))?$/.exec(path);
  if (videoPath) {
    const id = uuid(videoPath[1]);
    if (videoPath[2] === 'upload' && request.method === 'PUT') {await putVideo(env,id,request);return json({ok:true});}
    if (videoPath[2] === 'complete' && request.method === 'POST') {
      const meta = z.object({width:z.number().int().min(1).max(10000).optional(),height:z.number().int().min(1).max(10000).optional(),durationSeconds:z.number().min(0).max(1000000).optional()}).parse(await jsonBody(request));
      return json({item:await completeVideo(env,id,meta)});
    }
    if (!videoPath[2] && request.method === 'DELETE') {await deleteVideo(env,id);return json({ok:true});}
  }
  if (path === '/api/admin/logout' && request.method === 'POST') {
    await logout(env,request); return json({ok:true},200,{'Set-Cookie':sessionCookie('',0)});
  }
  if (path === '/api/admin/bookings' && get) {
    const filter = url.searchParams.get('filter') ?? 'upcoming', search = (url.searchParams.get('search') ?? '').slice(0,120);
    const condition = filter === 'past' ? 'b.ends_at < ?' : filter === 'all' ? '? IS NOT NULL' : 'b.ends_at >= ?';
    return json({bookings:await query(env.DB,`SELECT b.*,s.name AS service_name,m.name AS meeting_method FROM bookings b
      JOIN services s ON s.id = b.service_id LEFT JOIN meeting_methods m ON m.id = b.meeting_method_id
      WHERE ${condition} AND (b.customer_name LIKE ? OR b.customer_email LIKE ? OR b.public_reference LIKE ?) ORDER BY b.starts_at LIMIT 200`,
      Date.now(),`%${search}%`,`%${search}%`,`%${search}%`)});
  }
  if (path === '/api/admin/bookings' && request.method === 'POST') {
    const body = await jsonBody(request); return json(await createD1Booking(env,body,uuid(body.idempotencyKey),'admin'),201);
  }
  const cancel = /^\/api\/admin\/bookings\/([^/]+)\/cancel$/.exec(path);
  if (cancel && request.method === 'POST') {
    const id = uuid(cancel[1]), now = Date.now();
    const booking = await first<{customer_email:string;customer_name:string;booking_date:string;start_time:string;end_time:string;service_name:string}>(env.DB,
      'SELECT b.*,s.name AS service_name FROM bookings b JOIN services s ON s.id = b.service_id WHERE b.id = ?',id);
    if (!booking) throw new ApiError('not_found',404);
    const emailData = {bookingId:id,name:booking.customer_name,email:booking.customer_email,serviceName:booking.service_name,
      date:booking.booking_date,startTime:booking.start_time,endTime:booking.end_time,siteUrl:env.APP_BASE_URL};
    const message = bookingCancellationEmail(emailData,await loadEmailContent(env.DB));
    const notification = bookingCancellationNotificationEmail(emailData);
    const results = await env.DB.batch([
      env.DB.prepare(`UPDATE bookings SET status = 'cancelled',cancelled_at = ?,updated_at = ? WHERE id = ? AND status = 'confirmed' AND starts_at > ?`).bind(now,now,id,now),
      env.DB.prepare(`INSERT INTO email_outbox(id,event_type,entity_type,entity_id,recipient,payload,next_attempt_at,created_at)
        SELECT ?,'booking-cancellation','booking',?,?,?,?,? WHERE changes() = 1`)
        .bind(crypto.randomUUID(),id,booking.customer_email,JSON.stringify({...message,replyTo:env.EMAIL_REPLY_TO}),now,now),
      env.DB.prepare(`INSERT INTO email_outbox(id,event_type,entity_type,entity_id,recipient,payload,next_attempt_at,created_at)
        SELECT ?,'booking-cancellation-admin','booking',?,?,?,?,? WHERE changes() = 1`)
        .bind(crypto.randomUUID(),id,OWNER_RECIPIENT,JSON.stringify({...notification,replyTo:booking.customer_email}),now,now),
      cancelReminders(env.DB,id),
    ]);
    if (!results[0].meta.changes) throw new ApiError('cannot_cancel',409);
    await enqueueEntity(env,id); return json({ok:true});
  }
  if (path === '/api/admin/outbox' && get) return json({jobs:await query(env.DB,
    'SELECT id,event_type,entity_id,status,attempts,last_error,next_attempt_at,sent_at FROM email_outbox ORDER BY created_at DESC LIMIT 100')});
  if (path === '/api/admin/content' && get) return json(await loadContent(env.DB,url.searchParams.get('key') ?? '',true));
  if (path === '/api/admin/content/revisions' && get) return json({revisions:await query(env.DB,
    'SELECT id,action,value,created_at FROM content_revisions WHERE key = ? ORDER BY id DESC LIMIT 30',url.searchParams.get('key') ?? '')});
  if (path === '/api/admin/content' && request.method === 'POST') {
    const body = await jsonBody(request);
    return json(await saveContent(env,String(body.key ?? ''),body.content,Number(body.version),body.publish === true));
  }
  if (path === '/api/admin/media' && get) return json({media:(await query<MediaRow>(env.DB,'SELECT * FROM media ORDER BY created_at DESC')).map(mediaItem)});
  const imagePath = /^\/api\/admin\/media(?:\/([^/]+)(\/replace)?)?$/.exec(path);
  if (imagePath && request.method === 'POST') {
    const bytes = await limitedBody(request,4 * 1024 * 1024 + 16000);
    const form = await new Response(new Uint8Array(bytes).buffer,{headers:{'Content-Type':request.headers.get('content-type') ?? ''}}).formData()
      .catch(() => { throw new ApiError('invalid_request'); });
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError('validation',422);
    const media = await uploadImage(env,new Uint8Array(await file.arrayBuffer()),file.name,file.type,String(form.get('alt') ?? ''),imagePath[1] ? uuid(imagePath[1]) : undefined);
    return json({media,item:media},201);
  }
  if (imagePath?.[1] && request.method === 'DELETE') { await deleteImage(env,uuid(imagePath[1])); return json({ok:true}); }
  if (imagePath?.[1] && request.method === 'PATCH') {
    const body = await jsonBody(request), alt = z.string().max(300).optional().parse(body.alt);
    const x = z.number().int().min(0).max(100).optional().parse(body.focalX), y = z.number().int().min(0).max(100).optional().parse(body.focalY);
    const id = uuid(imagePath[1]);
    await env.DB.prepare('UPDATE media SET alt_text = COALESCE(?,alt_text),focal_x = COALESCE(?,focal_x),focal_y = COALESCE(?,focal_y) WHERE id = ?')
      .bind(alt ?? null,x ?? null,y ?? null,id).run();
    const row = await first<MediaRow>(env.DB,'SELECT * FROM media WHERE id = ?',id);
    if (!row) throw new ApiError('not_found',404);
    return json({ok:true,item:mediaItem(row)});
  }
  if (path === '/api/admin/booking-series' && request.method === 'POST') {
    const body = await jsonBody(request);
    const result = await createBookingSeries(env, body, uuid(body.idempotencyKey), 'admin');
    return json(result, result.replayed ? 200 : 201);
  }
  if (path === '/api/admin/booking-series/preview' && request.method === 'POST') {
    return json(await previewBookingSeries(env, await jsonBody(request)));
  }
  if (path === '/api/admin/booking-groups/preview' && request.method === 'POST') {
    return json(await previewBookingGroup(env, await jsonBody(request)));
  }
  if (path === '/api/admin/availability-block-series/preview' && request.method === 'POST') {
    return json(await previewBlockSeries(env, await jsonBody(request)));
  }
  if (path === '/api/admin/calendar' && get) {
    const from = url.searchParams.get('from') ?? '', to = url.searchParams.get('to') ?? '';
    return json(await calendarRange(env.DB, from, to));
  }
  if (path === '/api/admin/contacts' && get) {
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 50) || 50, 1), 100);
    return json({ contacts: await listContacts(env.DB, limit) });
  }
  // Contact → booking handoff: the admin URL carries only the opaque ID; the
  // details are read here, behind the admin session (never from the URL).
  const contactMatch = /^\/api\/admin\/contacts\/([^/]+)$/.exec(path);
  if (contactMatch && get) {
    const contact = await getContact(env.DB, uuid(contactMatch[1]));
    if (!contact) throw new ApiError('not_found', 404);
    return json({ contact });
  }
  const seriesDetailMatch = /^\/api\/admin\/booking-series\/([^/]+)$/.exec(path);
  if (seriesDetailMatch && get) return json(await seriesDetail(env.DB, uuid(seriesDetailMatch[1])));
  if (path === '/api/admin/booking-groups' && request.method === 'POST') {
    const body = await jsonBody(request);
    const result = await createBookingGroup(env, body, uuid(body.idempotencyKey), 'admin');
    return json(result, result.replayed ? 200 : 201);
  }
  const seriesCancel = /^\/api\/admin\/booking-series\/([^/]+)\/cancel$/.exec(path);
  if (seriesCancel && request.method === 'POST') {
    return json(await cancelSeries(env, uuid(seriesCancel[1]), await jsonBody(request), session.email));
  }
  if (path === '/api/admin/holidays' && get) return json({holidays:await adminHolidays(env.DB)});
  if (path === '/api/admin/holidays' && request.method === 'POST') {
    return json(await mutateHoliday(env,await jsonBody(request),session.email));
  }
  if (path === '/api/admin/availability' && get) return json({
    rules:await query(env.DB,'SELECT * FROM availability_rules ORDER BY weekday,start_time'),
    exceptions:await query(env.DB,'SELECT * FROM availability_exceptions ORDER BY date'),
    blocks:await query(env.DB,'SELECT * FROM availability_blocks ORDER BY date,start_time'),
    blockSeries:await query(env.DB,'SELECT * FROM availability_block_series ORDER BY valid_from,start_time'),
    blockExceptions:await query(env.DB,'SELECT * FROM availability_block_exceptions ORDER BY exception_date'),
    series:await query(env.DB,'SELECT * FROM booking_series ORDER BY start_date DESC LIMIT 100'),
  });
  if (path === '/api/admin/availability' && request.method === 'POST') {
    const body = await jsonBody(request), now = Date.now(), id = body.id ? uuid(body.id) : crypto.randomUUID();
    const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
    const start = body.wholeDay === true || body.delete === true ? null : time.parse(body.start);
    const end = body.wholeDay === true || body.delete === true ? null : time.parse(body.end);
    if (start && end && end <= start) throw new ApiError('validation',422);
    const exception = body.date !== undefined;
    const mutation = body.delete === true
      ? env.DB.prepare(exception ? 'DELETE FROM availability_exceptions WHERE id = ?' : 'DELETE FROM availability_rules WHERE id = ?').bind(uuid(body.id))
      : exception
        ? env.DB.prepare('INSERT INTO availability_exceptions(id,date,kind,start_time,end_time,reason) VALUES(?,?,?,?,?,?)').bind(id,z.iso.date().parse(body.date),z.enum(['open','closed']).parse(body.kind),start,end,z.string().max(200).parse(body.reason ?? ''))
        : env.DB.prepare('INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES(?,?,?,?)').bind(id,z.number().int().min(1).max(7).parse(body.weekday),time.parse(body.start),time.parse(body.end));
    await env.DB.batch([mutation,env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('availability.updated',id,'owner',now)]);
    return json({ok:true});
  }
  if (path === '/api/admin/availability-blocks' && request.method === 'POST') {
    return json(await createAvailabilityBlock(env, await jsonBody(request)), 201);
  }
  const blockDelete = /^\/api\/admin\/availability-blocks\/([^/]+)$/.exec(path);
  if (blockDelete && request.method === 'DELETE') {
    // Deleting a block only ever frees time; the row is config, not history.
    const now = Date.now();
    const result = await env.DB.batch([
      env.DB.prepare('DELETE FROM availability_blocks WHERE id = ?').bind(uuid(blockDelete[1])),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('availability_block.deleted', blockDelete[1], session.email, now),
    ]);
    if (!(result[0].meta as unknown as { changes: number }).changes) throw new ApiError('not_found', 404);
    return json({ ok: true });
  }
  if (path === '/api/admin/availability-block-series' && request.method === 'POST') {
    return json(await createRecurringBlock(env, await jsonBody(request)), 201);
  }
  const blockSkip = /^\/api\/admin\/availability-block-series\/([^/]+)\/skip$/.exec(path);
  if (blockSkip && request.method === 'POST') {
    const body = await jsonBody(request);
    if (!z.iso.date().safeParse(body.date).success) throw new ApiError('validation', 422);
    return json(await skipRecurringBlockDate(env, uuid(blockSkip[1]), String(body.date), String(body.reason ?? '')));
  }
  const blockCancel = /^\/api\/admin\/availability-block-series\/([^/]+)\/cancel$/.exec(path);
  if (blockCancel && request.method === 'POST') return json(await cancelRecurringBlock(env, uuid(blockCancel[1])));
  const blockDetail = /^\/api\/admin\/availability-block-series\/([^/]+)$/.exec(path);
  if (blockDetail && get) {
    const today = localParts(Date.now()).date;
    return json(await blockSeriesDetail(env.DB, uuid(blockDetail[1]), today));
  }
  if (path === '/api/admin/services' && get) {
    // heldBack: switched on for booking, but a published service linking to it
    // is still "coming"/"hidden" on the site, so it cannot be booked yet.
    const [rows,unreleased,methods] = await Promise.all([query<{id:string;slug:string}>(env.DB,'SELECT * FROM services ORDER BY sort_order,name'),unreleasedServices(env.DB),adminMeetingMethods(env.DB)]);
    return json({services:rows.map(s => ({...s,heldBack:unreleased.has(s.slug),
      meetingMethodIds: methods.services.find(service => service.id === s.id)?.meetingMethodIds ?? []}))});
  }
  if (path === '/api/admin/services' && request.method === 'POST') {
    const body = await jsonBody(request);
    const parsed = z.object({id:z.uuid(),name:z.string().min(1).max(120),description:z.string().max(1000),duration:z.number().int().min(5).max(480),active:z.boolean(),
      meetingMethodIds:z.array(z.uuid()).min(1).max(20).optional()}).parse(body);
    await env.DB.batch([
      env.DB.prepare('UPDATE services SET name = ?,description = ?,duration_minutes = ?,active = ?,updated_at = ? WHERE id = ?')
        .bind(parsed.name,parsed.description,parsed.duration,parsed.active ? 1 : 0,Date.now(),parsed.id),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('service.updated',parsed.id,'owner',Date.now()),
    ]);
    if (parsed.meetingMethodIds) await assignServiceMeetingMethods(env,parsed.id,parsed.meetingMethodIds);
    return json({ok:true});
  }
  if (path === '/api/admin/meeting-methods' && get) return json(await adminMeetingMethods(env.DB));
  if (path === '/api/admin/meeting-methods' && request.method === 'POST') {
    const body = z.object({
      id:z.uuid().optional(), name:z.string().trim().min(1).max(80),
      kind:z.enum(['phone','whatsapp','video','in_person','other']),
      active:z.boolean(), sortOrder:z.number().int().min(0).max(10000),
      details:z.string().trim().max(600), location:z.string().trim().max(200),
      link:z.string().trim().max(500).refine(v => v === '' || /^https:\/\/[^\s<>"]+$/.test(v), 'Anna linkki muodossa https://…'),
      caller:z.enum(['us','customer']),
    }).parse(await jsonBody(request)) satisfies MeetingMethodInput;
    return json(await saveMeetingMethod(env,body),201);
  }
  const meetingMethodServices = /^\/api\/admin\/meeting-methods\/([^/]+)\/services$/.exec(path);
  if (meetingMethodServices && request.method === 'POST') {
    const body = z.object({ meetingMethodIds: z.array(z.uuid()).min(1).max(20) }).parse(await jsonBody(request));
    return json(await assignServiceMeetingMethods(env,uuid(meetingMethodServices[1]),body.meetingMethodIds));
  }
  if (path === '/api/admin/settings' && get) return json(await first(env.DB,'SELECT * FROM booking_settings WHERE id = 1'));
  if (path === '/api/admin/settings' && request.method === 'POST') {
    const body = z.object({step:z.number().refine(n => [5,10,15,20,30,60].includes(n)),notice:z.number().int().min(0).max(43200),horizon:z.number().int().min(1).max(365)}).parse(await jsonBody(request));
    await env.DB.batch([
      env.DB.prepare('UPDATE booking_settings SET slot_step_minutes = ?,min_notice_minutes = ?,max_days_ahead = ? WHERE id = 1').bind(body.step,body.notice,body.horizon),
      env.DB.prepare('INSERT INTO audit_log(action,entity_id,actor,created_at) VALUES(?,?,?,?)').bind('settings.updated','booking','owner',Date.now()),
    ]); return json({ok:true});
  }
  throw new ApiError('not_found',404);
}

export async function handleApi(request: Request, env: CloudflareEnv) {
  try { return await route(request,env); }
  catch (error) {
    if (error instanceof ApiError) return json(error.details === undefined ? {error:error.code} : {error:error.code,details:error.details},error.status);
    if (error instanceof z.ZodError) return json({error:'validation'},422);
    // Do not emit D1 errors: they can contain bound customer data.
    return json({error:'unavailable'},503);
  }
}
