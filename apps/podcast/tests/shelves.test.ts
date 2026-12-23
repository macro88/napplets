import assert from "node:assert/strict";
import test from "node:test";
import { outbox, type NostrEvent, type NostrFilter } from "@napplet/sdk";
import { loadFollowedNew, loadProfiles, loadShared } from "../src/shelves.ts";

const key = (i: number) => i.toString(16).padStart(64, "0");
const now = Math.floor(Date.now() / 1000);
const event = (kind: number, id: number, author = 1): NostrEvent => ({
  kind, id: key(id), pubkey: key(author), content: "", created_at: now - id, tags: [], sig: "",
});
const ep = (id: number, author = 1) => ({ ...event(54, id, author),
  tags: [["audio", "https://show.example/" + id + ".mp3"], ["title", "Item " + id]] });
const result = (...events: NostrEvent[]) => ({events: events.map(event => ({event}))});

test("profile lookup batches 48 authors, keeps newest names and rejects unrelated results", async t => {
  const requests: number[] = [];
  t.mock.method(outbox, "query", async ([filter]: NostrFilter[]) => {
    requests.push(filter!.authors!.length);
    return result(
      {...event(0, 1), content:'{"display_name":"Ada","name":"X","picture":"https://img.test/a"}'},
      {...event(0, 2), content:'{"name":"Old Ada"}'},
      {...event(0, 1, 2), content:'{"name":"Theo","picture":"javascript:alert()"}'},
      {...event(0, 1, 3), content:"malformed"},
      {...event(0, 1, 99), content:'{"name":"Stranger"}'},
    );
  });
  const profiles = await loadProfiles(Array.from({length:49}, (_,i) => key(i + 1)));
  assert.deepEqual(requests,[48,1]);
  assert.equal(profiles.size,2);
  assert.equal(profiles.get(key(1))?.name,"Ada");
  assert.equal(profiles.get(key(1))?.picture,"https://img.test/a");
  assert.equal(profiles.get(key(2))?.name,"Theo");
  assert.equal(profiles.get(key(2))?.picture,undefined);
});

test("Shared accepts only recent followed posts and resolves references before the post limit", async t => {
  const people = Array.from({length:33}, (_,i) => key(i + 1));
  const authorBatches: number[] = [];
  const idBatches: number[] = [];
  const posts = Array.from({length:52}, (_,i) => ({
    ...event(1, i+1), content:"Start at 12:04", tags:[["q",key(i+1)]],
  }));
  t.mock.method(outbox, "query", async ([filter]: NostrFilter[]) => {
    switch (filter!.kinds![0]) {
      case 1:
        authorBatches.push(filter!.authors!.length);
        assert.equal(filter!.limit,80);
        assert.ok(Math.abs(filter!.since! - now + 14*86400) < 5);
        return result(...posts.reverse(), {...posts[0]!, id:key(61), pubkey:key(99)},
          {...posts[1]!, id:key(62), created_at:1});
      case 54:
        idBatches.push(filter!.ids!.length);
        return result(...filter!.ids!.map(id => parseInt(id,16)).filter(n => n > 1).map(n => ep(n, 4)));
      case 10154:
        return result({...event(10154, 9, 4),tags:[["title","Good show"]]});
      default:
        return result({...event(0, 7),content:'{"name":"Ada"}'});
    }
  });
  const data = await loadShared(people, []);
  assert.deepEqual(authorBatches, [32,1]);
  assert.deepEqual(idBatches, [50,2]);
  assert.equal(data.posts.length, 40);
  assert.equal(data.posts[0]?.id,key(2));
  assert.equal(data.posts[0]?.startAt,724);
  assert.equal(data.posts.at(-1)?.id,key(41));
  assert.ok(data.episodes.every(item => item.show === "Good show"));
  assert.equal(data.profiles.get(key(1))?.name,"Ada");
});

test("Shared resolves RSS GUIDs locally, without sending any library data", async t => {
  const known = {id: "episode-abc", showId:"rss:https://feed.example/", title:"Title",
    audio:"https://audio.test/a", description:"", show:"Show", published:1, itemGuid:"abc"};
  t.mock.method(outbox, "query", async ([filter]: NostrFilter[]) => {
    assert.ok(!JSON.stringify(filter).includes("abc"));
    assert.ok([1,0].includes(filter!.kinds![0]!));
    return result({...event(1, 3), tags:[["i","podcast:item:guid:abc"]]});
  });
  const data = await loadShared([key(1)], [known]);
  assert.equal(data.posts[0]?.episodeId, "episode-abc");
  assert.equal((await loadShared([], [known])).posts.length, 0);
});

test("new episodes are deduplicated by ID and exclude started episodes before the 50 item cap", async t => {
  const shows = Array.from({length:33}, (_,i) => "nostr:" + key(i + 1));
  const requests: number[] = [];
  t.mock.method(outbox, "query", async ([filter]: NostrFilter[]) => {
    if (filter!.kinds![0] !== 54) return result();
    requests.push(filter!.authors!.length);
    assert.equal(filter!.limit,80);
    return result(ep(0,99), ...Array.from({length:56},(_,i) => ep(i+1)).reverse());
  });
  const data = await loadFollowedNew(shows, [], id => id === "nostr:" + key(1));
  assert.deepEqual(requests, [32,1]);
  assert.equal(data.length,50);
  assert.equal(data[0]?.id,"nostr:" + key(2));
  assert.equal(data.at(-1)?.id,"nostr:" + key(51));
});
