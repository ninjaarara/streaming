import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const providerRequire = createRequire(import.meta.resolve("@p-stream/providers"))

test("provider HTML selectors and cookies remain compatible with dependency overrides", () => {
    const { load } = providerRequire("cheerio")
    const { parse, serialize } = providerRequire("cookie")
    const $ = load('<div class="item" data-id="1"><a href="/a">A</a></div><div class="item"><a href="/b">B</a></div>')
    assert.equal($(".item").length, 2)
    assert.equal($('.item[data-id="1"] > a').attr("href"), "/a")
    assert.equal($('div:has(a[href^="/"])').length, 2)
    assert.equal(parse(serialize("session", "abc")).session, "abc")
})
