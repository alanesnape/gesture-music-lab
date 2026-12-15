// Write only public connection metadata to the ignored localhost override.
import { writeFile, rm } from "node:fs/promises";
import { publicSettings } from "../assets/lab/config.js";

const file = new URL("../assets/lab/config.local.json",import.meta.url);
if (process.argv[2]==="--clear") {
  await rm(file,{force:true});
  console.log("Removed the local public settings.");
} else {
  const { GML_SUPABASE_URL:url, GML_SUPABASE_PUBLISHABLE_KEY:key, GML_AI_URL:aiUrl="" } = process.env;
  const settings = publicSettings({url,key,aiUrl},true);
  if (!settings.url || (aiUrl && !settings.aiUrl)) {
    console.error("Use GML_SUPABASE_URL (Supabase project origin), GML_SUPABASE_PUBLISHABLE_KEY (sb_publishable_…) and optionally GML_AI_URL (an HTTPS or local origin).");
    process.exitCode=2;
  } else {
    await writeFile(file,JSON.stringify(settings,null,2)+"\n",{mode:0o600});
    console.log("Local public settings ready. Reload Gesture Music Lab on localhost.");
  }
}
