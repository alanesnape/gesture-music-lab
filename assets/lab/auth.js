// Authentication is opt-in. Loading the unconfigured guest app cannot request
// a provider, send email, or initialize a third-party SDK.
import { config } from "./config.js";
import { icon } from "./icons.js";

const storageKey = "gml.auth.v1." + (config.url ? new URL(config.url).host : "guest");
const pending = storageKey + ".pending";
const limited = "Too many attempts. Please wait before trying again.";
const mailLimited = "The email limit has been reached. No new link was sent. Try again later or keep playing as a guest.";
const emailCooldown = storageKey + ".next-email";
const localPreview = typeof location !== "undefined" && ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
const instructions = localPreview
  ? "Open the email link in this browser on this computer. This local preview won’t open on your phone."
  : "Open the email link in this browser on the same device.";
const unavailable = "Sign-in is unavailable right now. Try again or continue as a guest.";
const expired = "This link has expired or was opened in another browser. Request a new email here.";
let loading, active = null, change = ()=>{}, initialized = false, modal, epoch=0;
// Hash routes and an explicit index.html share one registered return URL.
const callbackURL = () => new URL("./", location.href).href;
export const authEnabled = () => Boolean(config.url && config.key && globalThis.isSecureContext && globalThis.crypto?.subtle);

// Pin both the SDK version and its bytes. The SDK is loaded only to restore a
// session, exchange an expected code, or sign in after a user action.
const dist = "@supabase/supabase-js@2.120.1/dist/umd/supabase.js";
const integrity = "sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7";
function loadSdk(base) {
  return new Promise((resolve,reject)=>{
    const script = document.createElement("script");
    const fail = ()=>{ clearTimeout(timer); script.remove(); reject(new Error(unavailable)); };
    const timer = setTimeout(fail,10000);
    script.src=base+dist;
    script.integrity=integrity;
    script.crossOrigin="anonymous";
    script.referrerPolicy="no-referrer";
    script.onerror=fail;
    script.onload=()=>{
      if (!window.supabase?.createClient) return fail();
      clearTimeout(timer);
      resolve(window.supabase.createClient);
    };
    document.head.append(script);
  });
}

async function request(url,options={}) {
  const u = new URL(url);
  if (u.origin !== config.url || !u.pathname.startsWith("/auth/v1/")) throw new Error(unavailable);
  const abort = new AbortController();
  const stop = ()=>abort.abort();
  const timer=setTimeout(stop,13000);
  const signal=options.signal;
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort",stop,{once:true});
  try {
    return await fetch(u,{...options,signal:abort.signal,redirect:"error",credentials:"omit",referrerPolicy:"no-referrer"});
  } finally { clearTimeout(timer); signal?.removeEventListener("abort",stop); }
}

function publish(session) {
  if (active?.access_token===session?.access_token && active?.user.email===session?.user.email) return;
  active=session;
  if (session) {
    try { localStorage.removeItem(emailCooldown); } catch {}
    modal?.close();
  }
  if (initialized) change(session);
}

async function connect() {
  const createClient = await loadSdk("https://cdn.jsdelivr.net/npm/").catch(()=>loadSdk("https://unpkg.com/"));
  const {auth} = createClient(config.url,config.key,{
    auth:{flowType:"pkce",detectSessionInUrl:false,storageKey,persistSession:true,autoRefreshToken:true},
    global:{fetch:request}
  });
  auth.onAuthStateChange(event=>{
    // Leave the SDK's auth lock before calling another auth method.
    if (event==="SIGNED_OUT") { epoch++; publish(null); }
    else if (event==="SIGNED_IN" || event==="TOKEN_REFRESHED" || event==="USER_UPDATED") {
      setTimeout(()=>refresh().catch(()=>{}),0);
    }
  });
  return auth;
}
async function client() {
  if (!authEnabled()) throw new Error(unavailable);
  loading ||= connect().catch(error=>{loading=null; throw error;});
  return loading;
}

async function refresh() {
  const auth = await client();
  const current = epoch;
  const {data,error} = await auth.getSession();
  if (error) throw new Error(unavailable);
  const token = data.session?.access_token;
  if (current!==epoch) return active;
  if (!token) { publish(null); return null; }
  if (token===active?.access_token) return active;
  // Never choose an account's private namespace from unverified localStorage.
  const checked=await auth.getUser(token);
  if (current!==epoch) return active;
  const user=checked.data?.user;
  if (checked.error || !user?.id || user.id!==data.session.user?.id || !user.email) {
    publish(null); throw new Error("Your session couldn’t be verified. Sign in again.");
  }
  const latest=await auth.getSession();
  if (current!==epoch || latest.data.session?.access_token!==token) return active;
  const session={access_token:token,expires_at:data.session.expires_at,user:{id:user.id,email:user.email}};
  publish(session);
  return session;
}
export async function currentSession() {
  if (!authEnabled() || !loading && !stored()) return null;
  return refresh();
}
function stored() {
  try { return Boolean(localStorage.getItem(storageKey)); } catch { return false; }
}

function callback() {
  const url = new URL(location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const code=url.searchParams.get("code");
  const bad=hash.has("access_token") || hash.has("error") || url.searchParams.has("error");
  if (!code && !bad) return null;
  // Only the documented PKCE code flow is accepted. Remove authorization
  // material before making any other request and never show raw URL errors.
  history.replaceState(history.state,"",url.pathname);
  let time=0;
  try { time=Number(localStorage.getItem(pending)); } catch {}
  if (bad || !time || time>Date.now() || Date.now()-time>3600000 ||
      !/^[A-Za-z0-9._-]{12,1024}$/.test(code)) return {error:true};
  return {code};
}

export async function initAuth(onChange) {
  change=onChange || (()=>{});
  const attempt=callback();
  if (!authEnabled()) return null;
  window.addEventListener("storage",e=>{
    if (e.key!==storageKey && e.key!==null) return;
    if (!e.newValue) { epoch++; publish(null); }
    else refresh().catch(()=>{});
  });
  let notice="";
  try {
    if (attempt?.code) {
      const auth=await client();
      const {error} = await auth.exchangeCodeForSession(attempt.code);
      if (error) notice=expired;
      else localStorage.removeItem(pending);
    } else if (attempt) notice=expired;
    if (stored() || loading) await refresh();
  } catch { notice=unavailable; }
  initialized=true;
  if (notice && !active) setTimeout(()=>openSheet(notice),0);
  return active;
}
export async function signOut() {
  if (authEnabled() && (loading || stored())) {
    const auth=await client();
    const {error}=await auth.signOut({scope:"local"});
    if (error) throw new Error("Couldn’t sign out. Check your connection and try again.");
  }
  epoch++;
  try { localStorage.removeItem(pending); } catch {}
  publish(null);
}

function humanError(error,action) {
  if (error?.status===429 || /rate_limit/.test(error?.code || "")) {
    return action==="send" ? mailLimited : limited;
  }
  if (action==="verify" && (error?.status===403 || error?.status===400 || error?.code==="otp_expired")) {
    return "That code is invalid or has expired. Check your email or request a new code.";
  }
  if (action==="send") return "Couldn’t send a sign-in email. Check the address and try again.";
  return unavailable;
}
function markPending() {
  try { localStorage.setItem(pending,String(Date.now())); }
  catch { throw new Error("Allow website data in this browser to sign in."); }
}
// Google Identity's approved Android + Web SVG mark, from signin-assets.zip.
// The supplied 20px mark keeps its original paths, mask, filters and colors.
function googleMark() {
  return `<svg width="20" height="20" viewBox="10 10 20 20" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<mask id="mask0_1298_12507" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="10" y="10" width="20" height="20">
<path d="M29.3987 18.1814H19.9849V22.0445H25.3598C25.1286 23.294 24.4294 24.3596 23.3676 25.0712C22.4746 25.6716 21.3266 26.0211 19.9849 26.0211C17.3864 26.0211 15.1823 24.2666 14.3947 21.9004C14.1952 21.2989 14.0853 20.6599 14.0853 19.9983C14.0853 19.3367 14.1952 18.6966 14.3947 18.0962C15.1823 15.7311 17.3864 13.9755 19.9849 13.9755C21.4524 13.9755 22.767 14.4816 23.8039 15.4713L26.6653 12.6057C24.936 10.9908 22.6786 10 19.9849 10C16.0832 10 12.705 12.2414 11.0618 15.5076C10.383 16.8592 10 18.3834 10 19.9994C10 21.6155 10.383 23.1396 11.0618 24.4913C12.705 27.7597 16.0832 30 19.9849 30C22.6797 30 24.9485 29.1137 26.6018 27.5861C28.4887 25.8452 29.5732 23.2702 29.5732 20.2275C29.5732 19.5182 29.5131 18.835 29.3987 18.1825V18.1814Z" fill="#E94FFF"/>
</mask>
<g mask="url(#mask0_1298_12507)">
<g filter="url(#filter0_f_1298_12507)">
<g clip-path="url(#paint0_angular_1298_12507_clip_path)" data-figma-skip-parse="true"><g transform="matrix(0.00804129 -0.00805186 0.00804128 0.00805186 19.6819 19.7927)"><foreignObject x="-2105.64" y="-2105.64" width="4211.29" height="4211.29"><div xmlns="http://www.w3.org/1999/xhtml" style="background:conic-gradient(from 90deg,rgba(255, 70, 65, 1) 0deg,rgba(255, 70, 65, 1) 4.14555deg,rgba(49, 134, 255, 1) 39.154deg,rgba(49, 134, 255, 1) 72.0044deg,rgba(0, 165, 183, 1) 96.7463deg,rgba(14, 188, 95, 1) 120.897deg,rgba(14, 188, 95, 1) 154.722deg,rgba(108, 196, 0, 1) 179.136deg,rgba(255, 204, 0, 1) 203.588deg,rgba(255, 211, 20, 1) 226.915deg,rgba(255, 204, 0, 1) 251.688deg,rgba(255, 106, 43, 1) 273.129deg,rgba(253, 70, 65, 1) 289.305deg,rgba(255, 70, 65, 1) 359.593deg,rgba(255, 70, 65, 1) 360deg);height:100%;width:100%;opacity:1"></div></foreignObject></g></g><path d="M7.25922 19.7927C7.25922 12.6759 13.0209 6.90668 20.1283 6.90668C27.2357 6.90668 32.9973 12.6759 32.9973 19.7927C32.9973 26.9094 27.2357 32.6786 20.1283 32.6786C13.0209 32.6786 7.25921 26.9094 7.25922 19.7927Z" data-figma-gradient-fill="{&#34;type&#34;:&#34;GRADIENT_ANGULAR&#34;,&#34;stops&#34;:[{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.27450981736183167,&#34;b&#34;:0.25490197539329529,&#34;a&#34;:1.0},&#34;position&#34;:0.011515417136251926},{&#34;color&#34;:{&#34;r&#34;:0.19215686619281769,&#34;g&#34;:0.52549022436141968,&#34;b&#34;:1.0,&#34;a&#34;:1.0},&#34;position&#34;:0.10876122117042542},{&#34;color&#34;:{&#34;r&#34;:0.19215686619281769,&#34;g&#34;:0.52549022436141968,&#34;b&#34;:1.0,&#34;a&#34;:1.0},&#34;position&#34;:0.20001229643821716},{&#34;color&#34;:{&#34;r&#34;:0.0,&#34;g&#34;:0.64705884456634521,&#34;b&#34;:0.71764707565307617,&#34;a&#34;:1.0},&#34;position&#34;:0.26873961091041565},{&#34;color&#34;:{&#34;r&#34;:0.054901961237192154,&#34;g&#34;:0.73725491762161255,&#34;b&#34;:0.37254902720451355,&#34;a&#34;:1.0},&#34;position&#34;:0.33582508563995361},{&#34;color&#34;:{&#34;r&#34;:0.054901961237192154,&#34;g&#34;:0.73725491762161255,&#34;b&#34;:0.37254902720451355,&#34;a&#34;:1.0},&#34;position&#34;:0.42978334426879883},{&#34;color&#34;:{&#34;r&#34;:0.42528781294822693,&#34;g&#34;:0.77231442928314209,&#34;b&#34;:0.0,&#34;a&#34;:1.0},&#34;position&#34;:0.49760133028030396},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.80000001192092896,&#34;b&#34;:0.0,&#34;a&#34;:1.0},&#34;position&#34;:0.56552332639694214},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.82745099067687988,&#34;b&#34;:0.078431375324726105,&#34;a&#34;:1.0},&#34;position&#34;:0.63031959533691406},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.80000001192092896,&#34;b&#34;:0.0,&#34;a&#34;:1.0},&#34;position&#34;:0.69913208484649658},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.41842123866081238,&#34;b&#34;:0.16917318105697632,&#34;a&#34;:1.0},&#34;position&#34;:0.75869029760360718},{&#34;color&#34;:{&#34;r&#34;:0.99215686321258545,&#34;g&#34;:0.27450981736183167,&#34;b&#34;:0.25490197539329529,&#34;a&#34;:1.0},&#34;position&#34;:0.80362409353256226},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.27450981736183167,&#34;b&#34;:0.25490197539329529,&#34;a&#34;:1.0},&#34;position&#34;:0.99887031316757202}],&#34;stopsVar&#34;:[{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.27450981736183167,&#34;b&#34;:0.25490197539329529,&#34;a&#34;:1.0},&#34;position&#34;:0.011515417136251926},{&#34;color&#34;:{&#34;r&#34;:0.19215686619281769,&#34;g&#34;:0.52549022436141968,&#34;b&#34;:1.0,&#34;a&#34;:1.0},&#34;position&#34;:0.10876122117042542},{&#34;color&#34;:{&#34;r&#34;:0.19215686619281769,&#34;g&#34;:0.52549022436141968,&#34;b&#34;:1.0,&#34;a&#34;:1.0},&#34;position&#34;:0.20001229643821716},{&#34;color&#34;:{&#34;r&#34;:0.0,&#34;g&#34;:0.64705884456634521,&#34;b&#34;:0.71764707565307617,&#34;a&#34;:1.0},&#34;position&#34;:0.26873961091041565},{&#34;color&#34;:{&#34;r&#34;:0.054901961237192154,&#34;g&#34;:0.73725491762161255,&#34;b&#34;:0.37254902720451355,&#34;a&#34;:1.0},&#34;position&#34;:0.33582508563995361},{&#34;color&#34;:{&#34;r&#34;:0.054901961237192154,&#34;g&#34;:0.73725491762161255,&#34;b&#34;:0.37254902720451355,&#34;a&#34;:1.0},&#34;position&#34;:0.42978334426879883},{&#34;color&#34;:{&#34;r&#34;:0.42528781294822693,&#34;g&#34;:0.77231442928314209,&#34;b&#34;:0.0,&#34;a&#34;:1.0},&#34;position&#34;:0.49760133028030396},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.80000001192092896,&#34;b&#34;:0.0,&#34;a&#34;:1.0},&#34;position&#34;:0.56552332639694214},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.82745099067687988,&#34;b&#34;:0.078431375324726105,&#34;a&#34;:1.0},&#34;position&#34;:0.63031959533691406},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.80000001192092896,&#34;b&#34;:0.0,&#34;a&#34;:1.0},&#34;position&#34;:0.69913208484649658},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.41842123866081238,&#34;b&#34;:0.16917318105697632,&#34;a&#34;:1.0},&#34;position&#34;:0.75869029760360718},{&#34;color&#34;:{&#34;r&#34;:0.99215686321258545,&#34;g&#34;:0.27450981736183167,&#34;b&#34;:0.25490197539329529,&#34;a&#34;:1.0},&#34;position&#34;:0.80362409353256226},{&#34;color&#34;:{&#34;r&#34;:1.0,&#34;g&#34;:0.27450981736183167,&#34;b&#34;:0.25490197539329529,&#34;a&#34;:1.0},&#34;position&#34;:0.99887031316757202}],&#34;transform&#34;:{&#34;m00&#34;:16.082571029663086,&#34;m01&#34;:16.082569122314453,&#34;m02&#34;:3.5993347167968750,&#34;m10&#34;:-16.103721618652344,&#34;m11&#34;:16.103721618652344,&#34;m12&#34;:19.792665481567383},&#34;opacity&#34;:1.0,&#34;blendMode&#34;:&#34;NORMAL&#34;,&#34;visible&#34;:true}"/>
</g>
<g filter="url(#filter1_f_1298_12507)">
<ellipse cx="20.0496" cy="20.2413" rx="5.39634" ry="2.83537" transform="rotate(24.4473 20.0496 20.2413)" fill="#3186FF"/>
</g>
<g filter="url(#filter2_f_1298_12507)">
<ellipse cx="33.3538" cy="18.2155" rx="7.43918" ry="3.09357" fill="#3186FF"/>
</g>
<g filter="url(#filter3_f_1298_12507)">
<ellipse cx="25.2744" cy="16.2195" rx="7.40854" ry="2.37805" fill="#FF4641"/>
</g>
<g filter="url(#filter4_f_1298_12507)">
<ellipse cx="29.5427" cy="12.9268" rx="7.40854" ry="2.37805" fill="#FF5B8B"/>
</g>
<g filter="url(#filter5_f_1298_12507)">
<ellipse cx="24.4817" cy="19.878" rx="8.5061" ry="3.10976" fill="#3186FF"/>
</g>
<g filter="url(#filter6_f_1298_12507)">
<ellipse cx="25.1842" cy="14.0197" rx="4.53882" ry="2.37805" transform="rotate(-28.6599 25.1842 14.0197)" fill="#FF4641"/>
</g>
</g>
<defs>
<filter id="filter0_f_1298_12507" x="5.25922" y="4.90668" width="29.7381" height="29.772" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
<clipPath id="paint0_angular_1298_12507_clip_path"><path d="M7.25922 19.7927C7.25922 12.6759 13.0209 6.90668 20.1283 6.90668C27.2357 6.90668 32.9973 12.6759 32.9973 19.7927C32.9973 26.9094 27.2357 32.6786 20.1283 32.6786C13.0209 32.6786 7.25921 26.9094 7.25922 19.7927Z"/></clipPath><filter id="filter1_f_1298_12507" x="12.9977" y="14.828" width="14.1038" height="10.8265" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
<filter id="filter2_f_1298_12507" x="23.9146" y="13.1219" width="18.8784" height="10.1871" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
<filter id="filter3_f_1298_12507" x="15.8659" y="11.8415" width="18.8171" height="8.7561" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
<filter id="filter4_f_1298_12507" x="20.1341" y="8.54878" width="18.8171" height="8.7561" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
<filter id="filter5_f_1298_12507" x="13.9756" y="14.7683" width="21.0122" height="10.2195" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
<filter id="filter6_f_1298_12507" x="19.0404" y="9.0042" width="12.2878" height="10.0309" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
<feGaussianBlur stdDeviation="1" result="effect1_foregroundBlur_1298_12507"/>
</filter>
</defs>
</svg>`;
}
function openSheet(notice="") {
  if (!authEnabled() || modal?.open || active) return false;
  const d=document.createElement("dialog");
  modal=d;
  d.className="auth-sheet";
  d.setAttribute("aria-labelledby","auth-title");
  d.innerHTML=`
    <div class="dialog-head">
      <img src="./favicon.svg?v=45c088d4f15b" width="42" height="42" alt="">
      <button class="round" type="button" aria-label="Close">${icon("X",19)}</button>
    </div>
    <h2 id="auth-title" tabindex="-1">Sign in</h2>
    <p id="auth-intro">${localPreview ? instructions : config.teamEmailOnly
      ? "Email sign-in is limited to project team members. Everyone can play, record and save music in this browser as a guest."
      : "Open your private studio on another device. You choose what to bring from this browser."}</p>
    <div id="auth-options" hidden>
      <button class="btn" id="auth-google" hidden>Continue with Google</button>
      <div id="auth-divider" hidden>or</div>
      <form id="auth-email" hidden>
        <label for="auth-address">Email address</label>
        <input id="auth-address" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="254" required placeholder="name@example.com">
        <button class="btn primary" type="submit">Continue with Email</button>
        <small>New here? Signing in creates your account.</small>
      </form>
    </div>
    <form id="auth-verify" hidden>
      <label for="auth-code">Email code, if provided</label>
      <input id="auth-code" inputmode="numeric" autocomplete="one-time-code" type="text"
        maxlength="10" pattern="[0-9]{4,10}" required aria-describedby="auth-intro" placeholder="Enter your code">
      <button class="btn primary" type="submit">Verify Code</button>
      <div class="auth-links"><button class="link" type="button" id="auth-change">Change Email</button>
      <button class="link" type="button" id="auth-resend">Resend Email</button></div>
    </form>
    <p id="auth-progress" role="status"></p>
    <p id="auth-error" role="alert"></p>
    <button class="link" type="button" id="auth-retry" hidden>Try Again</button>`;
  const $=s=>d.querySelector(s);
  const title=$("#auth-title"), intro=$("#auth-intro"), options=$("#auth-options"), send=$("#auth-email");
  const google=$("#auth-google"), address=$("#auth-address"), verify=$("#auth-verify"), code=$("#auth-code");
  const status=$("#auth-progress"), problem=$("#auth-error"), retry=$("#auth-retry"), resend=$("#auth-resend");
  const prompt=intro.textContent;
  const controller=new AbortController();
  let countdown, busy=false;
  const sendButton=send.querySelector("button");
  function cooldown() {
    // Limit repeated clicks even if the sheet is closed or opened in another tab.
    // This is a minimum interval, not a prediction of the provider’s quota reset.
    try {
      const until=Number(localStorage.getItem(emailCooldown));
      return Number.isFinite(until) && until<=Date.now()+60000 ? Math.max(0,Math.ceil((until-Date.now())/1000)) : 0;
    } catch { return 0; }
  }
  function pauseEmail() {
    try { localStorage.setItem(emailCooldown,String(Date.now()+60000)); } catch {}
    tick();
  }
  const controls=d.querySelectorAll("form button,form input,#auth-google,#auth-retry");
  function lock(text) {
    busy=Boolean(text);
    for (const e of controls) e.disabled=busy;
    status.textContent=text;
    if (busy) problem.textContent="";
    d.setAttribute("aria-busy",String(busy));
    tick();
  }
  function tick() {
    const remaining=cooldown();
    sendButton.disabled=busy || remaining>0;
    sendButton.textContent=remaining ? "Wait "+remaining+"s to retry" : "Continue with Email";
    resend.disabled=busy || remaining>0;
    resend.textContent=remaining ? "Resend in "+remaining+"s" : "Resend Email";
    if (remaining && !countdown) countdown=setInterval(tick,1000);
    if (!remaining) { clearInterval(countdown);countdown=undefined; }
  }
  window.addEventListener("storage",e=>{ if(e.key===emailCooldown) tick(); },{signal:controller.signal});
  const alive=()=>d.open && !controller.signal.aborted;
  d.addEventListener("close",()=>{
    controller.abort(); clearInterval(countdown);d.remove();
    if (modal===d) modal=null;
  },{once:true});
  $(".round").onclick=()=>d.close();
  async function discover() {
    retry.hidden=true; lock("Checking sign-in options…");
    try {
      const res=await request(config.url+"/auth/v1/settings",{headers:{apikey:config.key},signal:controller.signal});
      if (!res.ok) throw new Error(unavailable);
      const {external,disable_signup}=await res.json();
      if (!alive()) return;
      google.hidden=external?.google!==true;
      if (!google.hidden && !google.querySelector("svg")) google.insertAdjacentHTML("afterbegin",googleMark());
      send.querySelector("small").hidden=disable_signup===true || config.teamEmailOnly===true;
      send.hidden=external?.email!==true;
      if (google.hidden && send.hidden) throw new Error(unavailable);
      $("#auth-divider").hidden=google.hidden || send.hidden;
      options.hidden=false;
      problem.textContent=notice;
      notice="";
    } catch {
      if (alive()) {problem.textContent=unavailable; retry.hidden=false;}
    } finally { if (alive()) lock(""); }
  }
  retry.onclick=discover;
  async function run(action) {
    if (busy || (action==="send" && cooldown()>0)) return;
    lock(action==="send" ? "Requesting your email…" : action==="google" ? "Opening Google…" : "Checking your code…");
    try {
      const auth=await client();
      if (!alive()) return;
      if (action==="google") {
        markPending();
        const {data,error}=await auth.signInWithOAuth({provider:"google",options:{redirectTo:callbackURL(),skipBrowserRedirect:true}});
        if (error) throw error;
        const dest=new URL(data.url);
        if (dest.origin!==config.url || dest.pathname!=="/auth/v1/authorize" ||
            dest.searchParams.get("code_challenge_method")?.toLowerCase()!=="s256") throw new Error(unavailable);
        if (alive()) location.assign(dest);
      } else if (action==="send") {
        markPending();
        const {error}=await auth.signInWithOtp({email:address.value.trim(),options:{
          emailRedirectTo:callbackURL(),shouldCreateUser:true
        }});
        if (error) throw error;
        if (!alive()) return;
        options.hidden=true;
        verify.hidden=false;
        title.textContent="Check your email";
        intro.textContent="Check "+address.value.trim()+". "+instructions;
        code.value="";
        pauseEmail();
      } else {
        const {error}=await auth.verifyOtp({email:address.value.trim(),token:code.value.trim(),type:"email"});
        if (error) throw error;
        if (!await refresh()) throw new Error(unavailable);
        try { localStorage.removeItem(pending); } catch {}
      }
    } catch (error) {
      if (alive()) {
        const message=humanError(error,action);
        if (message===mailLimited) pauseEmail();
        problem.textContent=message;
      }
    } finally {
      if (alive()) {lock(""); if (!verify.hidden) code.focus();}
    }
  }
  google.onclick=()=>run("google");
  send.onsubmit=e=>{e.preventDefault();void run("send");};
  verify.onsubmit=e=>{e.preventDefault();void run("verify");};
  resend.onclick=()=>run("send");
  $("#auth-change").onclick=()=>{
    options.hidden=false;verify.hidden=true;tick();
    title.textContent="Sign in"; intro.textContent=prompt;
    code.value="";problem.textContent="";address.focus();
  };
  document.body.append(d);
  d.showModal();
  title.focus();
  void discover();
  return true;
}
export function showSignIn() { return openSheet(); }
