import { LiveBooking } from '@/components/booking/LiveBooking';
import { bookingTexts } from '@/content/booking';
import { pageMetadata } from '@/lib/seo';
export const metadata = pageMetadata({title:bookingTexts.meta.title,description:bookingTexts.meta.description,path:'/ajanvaraus'});
// No availability, service status or customer data is frozen into this shell.
export default function BookingPage() {
  return <div className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
    <header className="max-w-3xl"><p className="eyebrow">Ajanvaraus</p><h1 className="mt-5 text-headline">{bookingTexts.heading}</h1></header>
    <div className="mt-12 lg:mt-16"><LiveBooking /></div>
  </div>;
}
