import { redirect } from "next/navigation";

// proxy.ts normally handles "/"; this is the fallback.
export default function Home() {
  redirect("/dashboard");
}
