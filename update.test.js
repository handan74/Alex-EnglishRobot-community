import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";

import {repo,personal,mirror} from "./release-info.js";
process.env.ALEX_PERSONAL_UPDATE_TOKEN="a".repeat(64);
process.env.ALEX_PERSONAL_GITHUB_TOKEN="test-only";
const {rank,verifyRelease,latest,unpack}=await import("./source-update.js");
assert.equal(process.env.ALEX_PERSONAL_GITHUB_TOKEN,undefined);
assert.equal(process.env.ALEX_PERSONAL_UPDATE_TOKEN,undefined);

test("stable and preview ordering rejects invalid or ambiguous versions",()=>{
  assert.ok(rank("1.0.0")>rank("1.0.0-rc.15"));
  assert.ok(rank("1.0.0-rc.15")>rank("1.0.0-rc.9"));
  for(const name of ["1.0.0-rc.0","01.0.1","latest","1.0.0/../bad"])assert.equal(rank(name),-1n);
});
test("signed release binds version, repository and source hash",()=>{
  const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const info={repo,product:"alex-community-win-x64",version:"1.0.0",sourceSize:12,sourceSha256:"A".repeat(64),notes:"release"};
  const data=Buffer.from(JSON.stringify(info));
  const envelope=JSON.stringify({payload:data.toString("base64"),signature:sign("sha256",data,privateKey).toString("base64")});
  assert.deepEqual(verifyRelease(envelope,publicKey),info);
  assert.throws(()=>verifyRelease(envelope),{reason:"releaseInvalid"});
  assert.throws(()=>unpack(Buffer.alloc(12),info),{reason:"releaseInvalid"});
});
test("stable ignores previews and checks refuse redirects outside release hosts",async t=>{

  const mock=t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.equal(opts.redirect,"manual");
    if(url.startsWith(mirror)){
      assert.equal(opts.headers.Authorization,personal?"Bearer "+"a".repeat(64):undefined);
      return new Response(null,{status:503});
    }
    assert.equal(opts.headers.Authorization,personal?"Bearer test-only":undefined);
    if(url.includes("?per_page="))return Response.json([{tag_name:"v2.0.0-rc.1",prerelease:true,
      assets:["alex-update.json","alex-community-2.0.0-rc.1.zip"].map((name,i)=>({id:i+1,name,state:"uploaded"}))}]);
    return Response.redirect("https://example.invalid/wrong");
  });
  assert.equal(await latest("1.0.0"),null);
  await assert.rejects(latest("1.0.0-rc.1"),{reason:"releaseInvalid"});
  assert.equal(mock.mock.callCount(),3);
});

test("empty releases do not claim the installation is current",async t=>{
  t.mock.method(globalThis,"fetch",async url=>url.startsWith(mirror)?new Response(null,{status:404}):Response.json([]));
  await assert.rejects(latest("1.0.0"),{reason:"releaseMissing"});
});
test("signed backup is checked only after GitHub failure",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async url=>url.startsWith(mirror)?Response.json({payload:"bad"}):new Response(null,{status:503}));
  await assert.rejects(latest("1.0.0"),{reason:"releaseInvalid"});
  assert.equal(mock.mock.callCount(),2);
  assert.match(mock.mock.calls[0].arguments[0],/^https:\/\/api\.github\.com\//);
  assert.equal(mock.mock.calls[1].arguments[0],mirror+"stable.json");
});
