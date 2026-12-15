// Protocol checks against a loopback HTTP fixture. These are not hosted Auth tests.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {createCloud} from "../assets/lab/cloud.js";

const userId="10000000-0000-4000-8000-000000000001";
const other="10000000-0000-4000-8000-000000000002";
const id="20000000-0000-4000-8000-000000000003";
const name=userId+"/"+id+".media";
const token=(options={})=>"test."+Buffer.from(JSON.stringify({sub:userId,role:"authenticated",...options})).toString("base64url")+".test";
const key="sb_publishable_fixture_for_local_tests";
const snapshot = {schema:1,updatedAt:1,library:{},takes:[]};
const body = new Uint8Array([4,3,2,1]);
const blob = new Blob([body],{type:"audio/webm;codecs=opus"});
async function service(t) {
  const calls=[],queue=[];
  const server = createServer(async (req,res)=>{
    const chunks=[];
    for await(const chunk of req) chunks.push(chunk);
    calls.push({url:req.url,headers:req.headers,method:req.method,body:Buffer.concat(chunks)});
    const [status,data,headers] = queue.shift() || [503,null];
    res.writeHead(status,headers||{"Content-Type":"application/json"});
    res.end(data instanceof Uint8Array?data:JSON.stringify(data));
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const url="http://127.0.0.1:"+server.address().port;
  const params = {url,key,userId,token:token()};
  return {queue,calls,params,cloud:createCloud(params)};
}
test("authenticated snapshot read, CAS and stale revision",async t=>{
  const {queue,calls,cloud}=await service(t);
  queue.push([200,[]],[200,1],[200,[{revision:1,data:snapshot}]],[409,{code:"PT409"}]);
  assert.deepEqual(await cloud.read(),{revision:0,data:null});
  assert.deepEqual(await cloud.write(0,snapshot),{revision:1});
  assert.deepEqual(await cloud.read(),{revision:1,data:snapshot});
  await assert.rejects(cloud.write(0,snapshot),{code:"conflict"});
  assert.equal(calls[0].url,"/rest/v1/studio_snapshots?select=revision,data&owner_id=eq."+userId);
  assert.equal(calls[1].method,"POST");
  assert.equal(calls[1].url,"/rest/v1/rpc/save_studio_snapshot");
  assert.deepEqual(JSON.parse(calls[1].body),{p_owner:userId,p_expected:0,p_data:snapshot});
  for(const call of calls) {
    assert.equal(call.headers.authorization,"Bearer "+token());
    assert.equal(call.headers.apikey,key);
    assert(!call.url.includes(token()));
  }
});
test("no guest, wrong-account, secret, expired, traversal or oversized requests",async t=>{
  const {params,calls,cloud}=await service(t);
  for(const key of ["sb_secret_fixture",token({role:"service_role"}),""])
    assert.throws(()=>createCloud({...params,key}),{code:"invalid"});
  for(const url of ["http://example.org","https://user:password@example.org","https://example.org/?config"])
    assert.throws(()=>createCloud({...params,url}),{code:"invalid"});
  for(const jwt of ["",token({sub:other}),token({role:"anon"}),token({is_anonymous:true}),token({exp:1})])
    await assert.rejects(createCloud({...params,token:jwt}).read(),{code:"auth"});
  for(const bad of ["../../etc","uuid.webm",other+"/file.wav",""]) {
    await assert.rejects(cloud.upload(bad,blob),{code:"invalid"});
    await assert.rejects(cloud.download(bad),{code:"invalid"});
    await assert.rejects(cloud.remove(bad),{code:"invalid"});
  }
  await assert.rejects(cloud.write(1,{...snapshot,library:{title:"量".repeat(700000)}}),{code:"limit"});
  await assert.rejects(cloud.write(1,{...snapshot,takes:[{id,bytes:1,mime:"text/html"}]}),{code:"invalid"});
  await assert.rejects(cloud.upload(id,new Blob(["no"],{type:"text/plain"})),{code:"invalid"});
  assert.equal(calls.length,0);
});
test("immutable upload, retry after lost response, mismatch detection and private download",async t=>{
  const {queue,calls,cloud}=await service(t);
  const bytes=[200,body,{"Content-Type":"audio/webm"}];
  queue.push([200,{Key:"lab-private/"+name}],bytes,[400,{statusCode:"409",error:"Duplicate"}],bytes,
    [409,{code:"KeyAlreadyExists"}],[200,new Uint8Array([1,2,3,4]),{"Content-Type":"audio/webm"}]);
  await cloud.upload(id,blob);
  assert.deepEqual(new Uint8Array(await (await cloud.download(id)).arrayBuffer()),body);
  await cloud.upload(id,blob);
  await assert.rejects(cloud.upload(id,blob),{code:"conflict"});
  assert.equal(calls[0].url,"/storage/v1/object/lab-private/"+name);
  assert.equal(calls[0].headers["content-type"],"audio/webm");
  assert.equal(calls[0].headers["x-upsert"],"false");
  assert.deepEqual(new Uint8Array(calls[0].body),body);
  assert.equal(calls[1].url,"/storage/v1/object/authenticated/lab-private/"+name);
});
test("remove distinguishes missing files from a still-referenced object",async t=>{
  const {queue,calls,cloud}=await service(t);
  queue.push([200,[{name}]],[200,[]],[404,{code:"NoSuchKey"}],[200,[]],[206,new Uint8Array([1])]);
  await cloud.remove(id);
  await cloud.remove(id);
  await assert.rejects(cloud.remove(id),{code:"conflict"});
  assert.equal(calls[0].method,"DELETE");
  assert.equal(calls[0].url,"/storage/v1/object/lab-private");
  assert.deepEqual(JSON.parse(calls[0].body),{prefixes:[name]});
  assert.equal(calls.at(-1).headers.range,"bytes=0-0");
});
test("no redirect forwarding, no backend error leaks, fresh tokens and cancellation",async t=>{
  const {queue,calls,params}=await service(t);
  let current=token();
  const controller=new AbortController();
  const cloud=createCloud({...params,token:async()=>current,signal:controller.signal});
  for(const [status,code] of [[401,"auth"],[429,"limit"],[422,"missing"],[502,"service"]]) {
    queue.push([status,{message:"backend-secret"}]);
    await assert.rejects(cloud.read(),e=>e.code===code && !e.message.includes("backend-secret"));
  }
  current=token({generation:2});
  queue.push([302,{}, {Location:"/must-not-follow"}]);
  await assert.rejects(cloud.read(),{code:"network"});
  assert.equal(calls.at(-1).headers.authorization,"Bearer "+current);
  controller.abort();
  await assert.rejects(cloud.read(),{code:"auth"});
  assert.equal(calls.length,5);
});
