import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Identity of the person performing a mutation (Supabase auth user). */
export async function getOperator(): Promise<{ email: string | null }> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return { email: data.user?.email ?? null };
  } catch {
    return { email: null };
  }
}
