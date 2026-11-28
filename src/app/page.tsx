import { redirect } from "next/navigation";
import { LandingPage } from "@/components/LandingPage";

interface HomeProps {
  searchParams: Promise<{
    view?: string;
    gmail?: string;
    gmail_error?: string;
    mcp?: string;
    mcp_name?: string;
    mcp_error?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomeProps) {
  const params = await searchParams;
  if (
    params.view ||
    params.gmail ||
    params.gmail_error ||
    params.mcp ||
    params.mcp_error
  ) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    redirect(`/workspace?${qs.toString()}`);
  }

  return <LandingPage />;
}
