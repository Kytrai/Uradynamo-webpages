import { CloudflareLogin } from "@/components/admin/CloudflareLogin";

// The form contains no session or private data. Authentication and Turnstile
// remain enforced by the live API; the HTML never needs a per-request render.
export const dynamic = "force-static";
export default function Page() { return <CloudflareLogin />; }
