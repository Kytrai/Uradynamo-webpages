import {expect,it} from 'vitest';
import {Temporal} from '@js-temporal/polyfill';
import {addLocalDays,weekday,localInstant,localParts,TIMEZONE} from '@/lib/cloudflare/time';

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

it('calendar arithmetic matches Temporal across leap years, DST dates and extended-year fallbacks',()=>{
 for(const date of ['0000-01-01','0001-01-01','1900-02-28','2000-02-28','2026-10-25','2027-03-28','2100-02-28','9999-12-31','+010000-01-01']){
  expect(weekday(date)).toBe(Temporal.PlainDate.from(date).dayOfWeek);
  for(const days of [-366,-31,-1,0,1,31,366])expect(addLocalDays(date,days)).toBe(Temporal.PlainDate.from(date).add({days}).toString());
 }
 for(const date of ['2026-02-30','2026-13-01','not-a-date']){
  expect(()=>weekday(date)).toThrow();expect(()=>addLocalDays(date,1)).toThrow();
 }
});

it('retains strict invalid-date rejection and Temporal fallback outside the modern minute-only path', () => {
  for(const [date,time] of [['2026-02-30','10:00'],['2026-13-01','10:00'],['2026-10-20','25:00']])
    expect(() => localInstant(date,time)).toThrow();
  for(const [date,time] of [['1950-01-01','10:00'],['2200-07-01','10:00'],['2026-01-01','10:00:30']]) {
    expect(localInstant(date,time)).toBe(Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(TIMEZONE,{disambiguation:'reject'}).epochMilliseconds);
  }
});

it('matches Temporal for every quarter-hour on ordinary and transition-adjacent Helsinki days',()=>{
 for(const date of ['1970-01-01','1981-03-28','1981-03-29','1981-03-30','1995-09-23','1995-09-24','2026-07-15','2026-10-24','2026-10-25','2026-10-26','2027-03-28','2100-12-31']){
  for(let m=0;m<1440;m+=15){
   const time=`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
   let expected:number;
   try{expected=Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(TIMEZONE,{disambiguation:'reject'}).epochMilliseconds;}
   catch{expect(()=>localInstant(date,time)).toThrow();continue;}
   expect(localInstant(date,time),`${date} ${time}`).toBe(expected);
  }
 }
});
