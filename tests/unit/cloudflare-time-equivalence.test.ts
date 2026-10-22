import {expect,it} from 'vitest';
import {Temporal} from '@js-temporal/polyfill';
import {localInstant,localParts,addLocalDays,weekday,TIMEZONE} from '@/lib/cloudflare/time';

it('native Helsinki candidates retain Temporal rejection around modern and historical DST transitions', () => {
  // Finland ended summer time in September before 1996. Include those dates
  // and the native fast path's boundary years, as well as 2020–2040.
  const years=[1970,1981,1987,1995,...Array.from({length:21},(_,i)=>2020+i),2099,2100];
  for (const year of years) for (const month of ['03','09','10']) for(let day=22;day<=31;day++) {
    const date=`${year}-${month}-${day}`;
    for (let minute=0;minute<=360;minute+=30) {
      const time=`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
      let expected: number;
      try { expected=Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(TIMEZONE,{disambiguation:'reject'}).epochMilliseconds; }
      catch { expect(() => localInstant(date,time),`${date} ${time}`).toThrow(); continue; }
      expect(localInstant(date,time),`${date} ${time}`).toBe(expected);
      expect(localParts(expected)).toEqual({date,time});
    }
  }
},30_000);

it('retains strict invalid-date rejection and Temporal fallback outside the modern minute-only path', () => {
  for(const [date,time] of [['2026-02-30','10:00'],['2026-13-01','10:00'],['2026-10-20','25:00']])
    expect(() => localInstant(date,time)).toThrow();
  for(const [date,time] of [['1950-01-01','10:00'],['2200-07-01','10:00'],['2026-01-01','10:00:30']]) {
    expect(localInstant(date,time)).toBe(Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(TIMEZONE,{disambiguation:'reject'}).epochMilliseconds);
  }
});

it('calendar day arithmetic and weekdays match Temporal across leap years and DST',()=>{
  for(const date of ['1969-12-31','1970-01-01','2000-02-28','2000-02-29','2026-03-29','2026-10-25','2099-12-31','2100-02-28','2100-12-31','2200-01-01']){
    const plain=Temporal.PlainDate.from(date);expect(weekday(date)).toBe(plain.dayOfWeek);
    for(const days of [-367,-366,-31,-1,0,1,31,366,367])expect(addLocalDays(date,days)).toBe(plain.add({days}).toString());
  }
  for(const date of ['2026-02-30','2026-13-01'])expect(()=>weekday(date)).toThrow();
});
