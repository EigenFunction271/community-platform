import { defaultConfig } from "../shared/community.ts";
import { supabasePlatform } from "./platform/supabase.ts";
import { App } from "./App.tsx";
const platform = supabasePlatform(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);
export default function ConnectedSupabase() {
  return <App platform={platform} initial={defaultConfig("supabase")} />;
}
