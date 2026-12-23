import test from "node:test";
import assert from "node:assert/strict";
import { initial, lineUp } from "../src/library.ts";
import { sequence, advancePlan, plan } from "../src/listening.ts";

const shows = ["a","b","c","d","e"].map(id => ({
  id, showId:id, title:id, show:id, description:"", published:0, audio:"https://example.org/"+id+".mp3"
}));
function fixture() {
  const l = initial();
  for (const e of shows) lineUp(l,e);
  l.current = l.queue.shift()!;
  l.returning = l.queue.shift()!;
  l.positions = {a:12,b:17,c:22};
  l.rates = {b:1.5};
  return l;
}

test("a bounded plan returns to the interrupted episode and reconciles skipped foreground updates", () => {
  const l = fixture();
  const list = sequence(l,shows[0]!);
  assert.deepEqual(list.map(e => e.id), ["a","b","c","d"]);
  const request = plan(l,list,"play");
  assert.match(request.revision,/^[a-f0-9]{32}$/);
  assert.equal(request.items[1]?.position,17);
  assert.equal(request.items[1]?.rate,1.5);
  assert.ok(advancePlan(l,list,0,2));
  assert.deepEqual([l.current,l.returning,l.queue,l.positions],["c",null,["d","e"],{c:22}]);
  assert.equal(advancePlan(l,list,0,2),false);
});

test("a stale plan cannot consume a reordered queue or a replaced enclosure", () => {
  for (const reorder of [true,false]) {
    const l = fixture();
    const list = sequence(l,shows[0]!);
    if (reorder) l.queue.reverse();
    else l.episodes.c = {...shows[2]!, audio:"https://example.org/new.mp3"};
    const before = structuredClone(l);
    assert.equal(advancePlan(l,list,0,2),false);
    assert.deepEqual(l,before);
  }
});
