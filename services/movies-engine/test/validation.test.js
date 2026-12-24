import { test } from "node:test";
import assert from "node:assert/strict";
import { durationMatches, isAlive, scrapeAll } from "../src/providers/index.js";
import { isCircuitOpen } from "../src/core/circuit.js";

test("missing titles do not open the provider circuit", async () => {
  const provider = { id: "test-missing-title", extract: async () => [] };
  for (let id = 1; id <= 3; id++) await scrapeAll("movie", String(id), undefined, undefined, [provider]);
  assert.equal(isCircuitOpen(provider.id), false);
});
test("rejects a complete playlist far shorter or longer than the title", () => {
 const playlist=(seconds, end=true)=>`#EXTM3U\n#EXTINF:${seconds},\nsegment.ts\n${end?'#EXT-X-ENDLIST':''}`;
 assert.equal(durationMatches(playlist(1600),8000),false); assert.equal(durationMatches(playlist(8100),8000),true);
 assert.equal(durationMatches(playlist(1600,false),8000),true); assert.equal(durationMatches(playlist(1600),null),true);
});
test("removes identical sources only after first and midpoint segments agree", async () => {
 const original=globalThis.fetch;
 globalThis.fetch=async (url)=>{
   const u=new URL(url);
   if(u.pathname.endsWith('.m3u8')) return new Response('#EXTM3U\n#EXTINF:10,\nfirst.ts\n#EXTINF:10,\nmid.ts\n#EXT-X-ENDLIST\n');
   const body=Buffer.alloc(40000, u.pathname.includes('mid') && u.hostname==='different.example' ? 4 : 3);
   return new Response(body);
 };
 try {
  const tasks=['a.example','b.example','different.example'].map((host)=>({id:host,extract:async()=>[{type:'hls',url:`https://${host}/media.m3u8`}]}));
  const result=await scrapeAll('movie','1',undefined,undefined,tasks,20);
  assert.equal(result.length,2); assert.equal(new URL(result[1].url).hostname,'different.example');
  assert.ok(result.every((s)=>!('_validation' in s)));
 } finally { globalThis.fetch=original; }
});

test("rejects HLS segments with JPEG or PNG magic bytes while allowing valid MPEG-TS", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith(".m3u8")) {
      return new Response("#EXTM3U\n#EXTINF:6,\nseg0.jpg\n#EXT-X-ENDLIST\n");
    }
    const body = Buffer.alloc(4096, 0x00);
    if (u.hostname === "jpeg.example") {
      body[0] = 0xff; body[1] = 0xd8; body[2] = 0xff; body[3] = 0xe0;
    } else if (u.hostname === "png.example") {
      body[0] = 0x89; body[1] = 0x50; body[2] = 0x4e; body[3] = 0x47;
    } else {
      body[0] = 0x47; body[188] = 0x47;
    }
    return new Response(body, { headers: { "content-type": "image/jpeg" } });
  };
  try {
    assert.equal(await isAlive({ type: "hls", url: "https://jpeg.example/master.m3u8" }), false);
    assert.equal(await isAlive({ type: "hls", url: "https://png.example/master.m3u8" }), false);
    assert.ok(await isAlive({ type: "hls", url: "https://ts.example/master.m3u8" }));
  } finally {
    globalThis.fetch = original;
  }
});
