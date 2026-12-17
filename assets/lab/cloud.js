// Private Studio transport. It never persists credentials, publishes a URL or
// accepts an object path from a downloaded snapshot. RLS and the RPC enforce
// authority on the server. Local claim checks also catch stale account handles.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const mimeTypes = new Set(["audio/wav","audio/x-wav","audio/mpeg","audio/webm",
  "audio/mp4","audio/ogg","video/webm","video/mp4","video/quicktime"]);
const mimeOf = value => typeof value === "string" ? value.split(";")[0].toLowerCase() : "";
const bucket = "lab-private";
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const validId = id => typeof id === "string" && UUID.test(id);
const messages = {
  auth:"Sign in again to open this private Studio.",
  conflict:"Cloud data has changed. Check the latest version before saving again.",
  missing:"A private recording is missing or does not match its saved details.",
  limit:"A storage or request limit was reached. Keep your local copy and try again later.",
  invalid:"This Studio data or file format can’t be synced.",
  network:"Couldn’t reach your cloud Studio. Check the connection and try again.",
  service:"The cloud Studio did not complete this request. Keep your local copy."
};
function fault(code) {
  return Object.assign(new Error(messages[code]),{name:"StudioSyncError",code});
}
function claims(jwt) {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3 || !parts.every(part=>/^[A-Za-z0-9_-]+$/.test(part))) return null;
    const b64 = parts[1].replaceAll("-","+").replaceAll("_","/");
    return JSON.parse(atob(b64));
  } catch { return null; }
}
function checkedOrigin(url) {
  let api;
  try { api = new URL(url); } catch { throw fault("invalid"); }
  const loopback = ["localhost","127.0.0.1","[::1]"].includes(api.hostname);
  if ((api.protocol!=="https:" && !(loopback && api.protocol==="http:")) ||
      api.username || api.password || api.search || api.hash || api.pathname!=="/") throw fault("invalid");
  return api.origin;
}
function snapshot(data) {
  if (!object(data) || data.schema!==1 || !Number.isFinite(data.updatedAt) ||
      !object(data.library) || !Array.isArray(data.takes)) throw fault("invalid");
  if (data.takes.length>2000) throw fault("limit");
  const ids = new Set();
  for (const t of data.takes) {
    if (!object(t) || !validId(t.id) || ids.has(t.id) ||
        !Number.isSafeInteger(t.bytes) || t.bytes<1 || t.bytes>9999999999999 ||
        !mimeTypes.has(mimeOf(t.mime)) || t.mime.length>200) throw fault("invalid");
    ids.add(t.id);
  }
  return data;
}
async function httpError(response, storage) {
  // Never include backend messages, request URLs or tokens in UI errors.
  const err = await response.json().catch(()=>null);
  const code = err?.code || err?.error || "";
  const status = Number(err?.statusCode) || response.status;
  if ([401,403].includes(status) || ["42501","PGRST301","PGRST303","InvalidJWT","AccessDenied"].includes(code)) return fault("auth");
  if ([413,429].includes(status) || ["PT429","54000","EntityTooLarge"].includes(code)) return fault("limit");
  if (storage && ["NoSuchBucket","BucketNotFound"].includes(code)) return fault("service");
  if (storage && (["Duplicate","ResourceAlreadyExists","KeyAlreadyExists"].includes(code) ||
      status===409 || (status===400 && /resource already exists/i.test(err?.message)))) return fault("conflict");
  if (storage && (status===404 || ["NoSuchKey","ObjectNotFound"].includes(code) ||
      (status===400 && /^object not found\.?$/i.test(err?.message)))) return fault("missing");
  if (status===409 || code==="PT409") return fault("conflict");
  if (status===422 || code==="PT422") return fault("missing");
  if (["22023","23514","InvalidMimeType"].includes(code)) return fault("invalid");
  return fault("service");
}
async function identical(a,b) {
  if (a.size!==b.size || mimeOf(a.type)!==mimeOf(b.type)) return false;
  const hash = async blob=>new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()));
  const first = await hash(a), second = await hash(b);
  return first.every((n,i)=>n===second[i]);
}

export function createCloud({url,key,token,userId,signal}) {
  const base = checkedOrigin(url);
  if (!validId(userId) || typeof key!=="string" ||
      (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key) && claims(key)?.role!=="anon")) throw fault("invalid");

  async function request(path,{method="GET",body,headers={},result="json"}={}) {
    const jwt = typeof token==="function" ? await token() : token;
    const parsed = claims(jwt);
    if (parsed?.role!=="authenticated" || parsed.sub!==userId || parsed.is_anonymous ||
        (Number.isFinite(parsed.exp) && parsed.exp*1000<=Date.now())) throw fault("auth");
    const storage = path.startsWith("/storage/");
    const controller = new AbortController();
    const stop = ()=>controller.abort();
    if (signal?.aborted) throw fault("auth");
    signal?.addEventListener("abort",stop,{once:true});
    const timeout = setTimeout(stop,storage?240000:20000);
    try {
      const response = await fetch(base+path,{
        method,body,headers:{...headers,apikey:key,Authorization:"Bearer "+jwt},
        credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-store",signal:controller.signal
      });
      if (!response.ok) throw await httpError(response,storage);
      if (result==="blob") return await response.blob();
      if (result==="headers") { await response.body?.cancel(); return response; }
      return await response.json();
    } catch (error) {
      if (error.name==="StudioSyncError") throw error;
      if (signal?.aborted) throw fault("auth");
      throw fault(error instanceof SyntaxError ? "service" : "network");
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort",stop);
    }
  }
  function relative(id) {
    if (!validId(id)) throw fault("invalid");
    return userId+"/"+id+".media";
  }
  const downloadPath = id => "/storage/v1/object/authenticated/"+bucket+"/"+relative(id);
  async function download(id) {
    const blob = await request(downloadPath(id),{result:"blob"});
    if (!blob.size || !mimeTypes.has(mimeOf(blob.type))) throw fault("invalid");
    return blob;
  }
  return {
    async read() {
      const rows = await request("/rest/v1/studio_snapshots?select=revision,data&owner_id=eq."+userId);
      if (!Array.isArray(rows) || rows.length>1) throw fault("service");
      if (!rows.length) return {revision:0,data:null};
      const row = rows[0];
      if (!Number.isSafeInteger(row?.revision) || row.revision<1) throw fault("invalid");
      return {revision:row.revision,data:snapshot(row.data)};
    },
    async write(expectedRevision,data) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision<0 || expectedRevision>=2147483647) throw fault("invalid");
      let body;
      try {
        body = JSON.stringify({p_owner:userId,p_expected:expectedRevision,p_data:snapshot(data)});
      } catch (error) {
        if (error.name==="StudioSyncError") throw error;
        throw fault("invalid");
      }
      if (new TextEncoder().encode(body).length>2*1024*1024) throw fault("limit");
      const revision = await request("/rest/v1/rpc/save_studio_snapshot",{
        method:"POST",body,headers:{"Content-Type":"application/json"}
      });
      if (revision!==expectedRevision+1) throw fault("service");
      return {revision};
    },
    async upload(id,blob) {
      const mime = mimeOf(blob?.type);
      if (!(blob instanceof Blob) || !blob.size || !mimeTypes.has(mime)) throw fault("invalid");
      const path = bucket+"/"+relative(id);
      try {
        const result = await request("/storage/v1/object/"+path,{
          method:"POST",body:blob,headers:{"Content-Type":mime,"x-upsert":"false"}
        });
        if (result?.Key!==path) throw fault("service");
      } catch (error) {
        // A lost response can leave an uploaded file without its metadata.
        // Only an immutable, byte-for-byte equivalent retry is a success.
        if (error.code!=="conflict" || !await identical(blob,await download(id))) throw error;
      }
    },
    download,
    // A saved snapshot can outlive its object. Recheck availability without
    // transferring whole recordings. Full downloads still verify the SHA-256.
    async probe(id,take) {
      const response = await request(downloadPath(id),{headers:{Range:"bytes=0-0"},result:"headers"});
      const range = response.headers.get("Content-Range");
      const length = response.headers.get("Content-Length");
      const type = response.headers.get("Content-Type");
      if (![200,206].includes(response.status) || mimeOf(type)!==mimeOf(take.mime) ||
          (length!==null && Number(length)!==(response.status===206?1:take.bytes)) ||
          (range!==null && range!=="bytes 0-0/"+take.bytes)) throw fault("missing");
    },
    async remove(id) {
      const path = relative(id);
      const result = await request("/storage/v1/object/"+bucket,{
        method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefixes:[path]})
      });
      if (!Array.isArray(result)) throw fault("service");
      if (result.some(file=>file.name===path)) return;
      // Storage may return an empty array for both a no-op and a denied delete.
      // Verify absence before treating an already-deleted retry as successful.
      try { await request(downloadPath(id),{headers:{Range:"bytes=0-0"},result:"headers"}); }
      catch (error) { if (error.code==="missing") return; throw error; }
      throw fault("conflict");
    }
  };
}
