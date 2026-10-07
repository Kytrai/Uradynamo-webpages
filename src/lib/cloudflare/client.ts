"use client";
let csrf = '';
export const setCsrfToken = (value: string) => { csrf = value; };
export const csrfToken = () => csrf;
export async function adminApi<T>(path: string,body?: unknown,method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const response = await fetch(path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
    body:body === undefined ? undefined : JSON.stringify(body)});
  const value = await response.json() as T & {error?:string};
  if (response.status === 401) { window.location.assign(new URL('/admin/login',window.location.origin).href); throw new Error('Kirjaudu uudelleen.'); }
  if (response.status === 403 && value.error === 'password_change_required') { window.location.assign(new URL('/admin/tili',window.location.origin).href); throw new Error('Vaihda salasana ensin.'); }
  if (!response.ok) throw new Error(value.error === 'content_conflict' ? 'Sisältö muuttui toisessa ikkunassa. Lataa sivu uudelleen.' :
    value.error === 'in_use' ? 'Kuvaa käytetään sivulla. Vaihda kuva ensin sivulta.' : 'Tallennus epäonnistui. Tarkista tiedot ja yritä uudelleen.');
  return value;
}
