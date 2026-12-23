import assert from "node:assert/strict";
import test from "node:test";
import { initial } from "../src/library.ts";
import { queueBadge, queueTotal, totalLabel } from "../src/upnext.ts";

const ep = {id:"a", show:"Show", showId:"a", title:"A", audio:"https://a.test/", published:0, description:""};

test("a total needs every duration", () => {
  assert.equal(queueTotal([]), null);
  assert.equal(queueTotal([ep, {...ep, duration: 2520}]), null);
  assert.equal(queueTotal([{...ep, duration:2520}, {...ep, duration:1800}]), 4320);
});
test("the total and badge describe the plan including any return", () => {
  assert.equal(totalLabel(2520), "about 42 min in all");
  assert.equal(totalLabel(4320), "about 1 h 12 min in all");
  assert.equal(totalLabel(7200), "about 2 h in all");
  assert.equal(queueBadge({...initial(), current:"a", returning:"b", queue:["c","d"]}), 3);
  assert.equal(queueBadge(initial()), 0);
});
