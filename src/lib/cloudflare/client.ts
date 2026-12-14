"use client";
let csrf = '';
export const setCsrfToken = (value: string) => { csrf = value; };
export const csrfToken = () => csrf;
/** API failure with the machine-readable code and structured details preserved. */
export class AdminApiError extends Error {
  constructor(message: string, public code: string, public status: number, public details?: unknown) { super(message); }
}
const finnishMessage = (code?: string) => code === 'content_conflict' ? 'Sisältö muuttui toisessa ikkunassa. Lataa sivu uudelleen.'
  : code === 'in_use' ? 'Kuvaa käytetään sivulla. Vaihda kuva ensin sivulta.'
  : code === 'holiday_exists' ? 'Päivä on jo poissuljettu.'
  : code === 'slot_not_open' ? 'Valittu aika ei ole enää varattavissa.'
  : 'Tallennus epäonnistui. Tarkista tiedot ja yritä uudelleen.';
export async function adminApi<T>(path: string,body?: unknown,method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const response = await fetch(path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
    body:body === undefined ? undefined : JSON.stringify(body)});
  const value = await response.json() as T & {error?:string;details?:unknown};
  if (response.status === 401) { window.location.assign(new URL('/admin/login',window.location.origin).href); throw new AdminApiError('Kirjaudu uudelleen.','unauthorized',401); }
  if (response.status === 403 && value.error === 'password_change_required') { window.location.assign(new URL('/admin/tili',window.location.origin).href); throw new AdminApiError('Vaihda salasana ensin.','password_change_required',403); }
  if (!response.ok) throw new AdminApiError(finnishMessage(value.error),value.error ?? 'unavailable',response.status,value.details);
  return value;
}
