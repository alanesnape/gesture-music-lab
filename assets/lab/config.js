// Public browser settings only. Never place server credentials here.
// Keep the checked-in defaults empty until a deployment is approved.
const defaults = { url:"", key:"", aiUrl:"" };
const loopback = host => ["localhost","127.0.0.1","[::1]"].includes(host);

function endpoint(value, supabase, local) {
  if (typeof value !== "string" || !value || value.trim() !== value) return "";
  const u = new URL(value);
  // Reject paths, userinfo, query strings, fragments, Unicode aliases and
  // normalization tricks before a token or email can be sent anywhere.
  if (value !== u.origin && value !== u.origin + "/") return "";
  if (loopback(u.hostname)) return local && ["http:","https:"].includes(u.protocol) ? u.origin : "";
  if (u.protocol !== "https:") return "";
  if (supabase && (!/^[a-z0-9]{20}\.supabase\.co$/.test(u.hostname) || u.port)) return "";
  return u.origin;
}

export function publicSettings(input, local=false) {
  const empty = {url:"",key:"",aiUrl:""};
  try {
    const url = endpoint(input?.url, true, local);
    const key = input?.key;
    if (!url || typeof key !== "string" || !/^sb_publishable_[a-zA-Z0-9_-]{16,180}$/.test(key)) return empty;
    const aiUrl = input.aiUrl ? endpoint(input.aiUrl,false,local) : "";
    return {url,key,aiUrl};
  } catch { return empty; }
}

async function load() {
  const local = typeof location !== "undefined" && loopback(location.hostname);
  if (local) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(()=>controller.abort(),1800);
      try {
        const res = await fetch(new URL("./config.local.json",import.meta.url), {
          cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal
        });
        if (res.ok && res.headers.get("Content-Type")?.includes("application/json")) {
          const input = await res.json();
          if (Object.keys(input || {}).length) return publicSettings(input,true);
        }
      } finally { clearTimeout(timeout); }
    } catch { /* An unconfigured local copy still works for guests. */ }
  }
  return publicSettings(defaults,local);
}
export const config = Object.freeze(await load());
