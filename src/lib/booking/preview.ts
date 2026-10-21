type Slot={date:string;time:string};

/** Only GETs and the explicitly read-only group preview may be retried. */
export async function fetchBookingRead(input:string,init:RequestInit={}):Promise<Response> {
  const method=(init.method??'GET').toUpperCase();
  if(method!=='GET'&&!(method==='POST'&&input==='/api/booking/group/preview'))throw Error('Booking writes must use their idempotent submission path');
  for(let attempt=0;;attempt++) {
    try{return await fetch(input,init);}catch(error){
      if(attempt!==0||!(error instanceof TypeError))throw error;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
  }
}

/** Read-only recheck: retry one dropped connection, never a booking write. */
export async function previewBookingGroup(service:string,slots:Slot[]):Promise<Slot[]|null> {
    try {
      const response=await fetchBookingRead('/api/booking/group/preview',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({service,slots}),cache:'no-store',
        signal:AbortSignal.timeout(15_000),
      });
      if(!response.ok)return null;
      const data=await response.json() as {conflicts?:Slot[]};
      if(!Array.isArray(data.conflicts)||data.conflicts.some(s=>!s||typeof s.date!=='string'||typeof s.time!=='string'))return null;
      return data.conflicts.map(({date,time})=>({date,time}));
    }catch{return null;}
}
