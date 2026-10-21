type Slot={date:string;time:string};

/** Read-only recheck: retry one dropped connection, never a booking write. */
export async function previewBookingGroup(service:string,slots:Slot[]):Promise<Slot[]|null> {
  for(let attempt=0;attempt<2;attempt++) {
    let response:Response;
    try {
      response=await fetch('/api/booking/group/preview',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({service,slots}),cache:'no-store',
        signal:AbortSignal.timeout(15_000),
      });
    }catch(error){
      if(attempt===0&&error instanceof TypeError){
        await new Promise(resolve=>setTimeout(resolve,200));continue;
      }
      return null;
    }
    if(!response.ok)return null;
    try {
      const data=await response.json() as {conflicts?:Slot[]};
      if(!Array.isArray(data.conflicts)||data.conflicts.some(s=>!s||typeof s.date!=='string'||typeof s.time!=='string'))return null;
      return data.conflicts.map(({date,time})=>({date,time}));
    }catch{return null;}
  }
  return null;
}
