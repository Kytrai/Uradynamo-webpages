import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchBookingRead,previewBookingGroup} from '@/lib/booking/preview';
afterEach(()=>vi.unstubAllGlobals());
const slots=[{date:'2026-11-25',time:'14:00'}];
describe('read-only booking preview recovery',()=>{
  it('recovers a dropped availability read and refuses booking writes',async()=>{
    const fetcher=vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(Response.json({days:[]}));vi.stubGlobal('fetch',fetcher);
    expect((await fetchBookingRead('/api/booking/availability?service=fysioterapia')).status).toBe(200);expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(fetchBookingRead('/api/booking/group',{method:'POST'})).rejects.toThrow('Booking writes');expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('rechecks once after a dropped connection and preserves server conflicts',async()=>{
    const fetcher=vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(Response.json({conflicts:slots}));vi.stubGlobal('fetch',fetcher);
    expect(await previewBookingGroup('fysioterapia',slots)).toEqual(slots);expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(call=>call[0]==='/api/booking/group/preview')).toBe(true);
  });
  it('bounds persistent network failure to two read-only requests',async()=>{
    const fetcher=vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));vi.stubGlobal('fetch',fetcher);
    expect(await previewBookingGroup('fysioterapia',slots)).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('does not retry timeouts or rejected HTTP responses',async()=>{
    for(const response of [()=>Promise.reject(new DOMException('Timeout','TimeoutError')),()=>Promise.resolve(new Response(null,{status:429}))]){
      const fetcher=vi.fn(response);vi.stubGlobal('fetch',fetcher);expect(await previewBookingGroup('fysioterapia',slots)).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });
  it('fails closed on an invalid conflict response',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({conflicts:[{}]})));expect(await previewBookingGroup('fysioterapia',slots)).toBeNull();
  });
});
