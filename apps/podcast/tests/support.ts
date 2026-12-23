import { podcastSample } from "../../../gallery/podcast-sample.mjs";
import { installPodcastHost } from "../../../gallery/podcast-host.js";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

export const data = await podcastSample();
export async function open(
  page: Page, setup = "", saved: string | null = null,
  build: "release" | "fixture" = "release",
  sample?: typeof data,
) {
  const directory = build === "fixture" ? "dist-fixture" : "dist";
  const html = readFileSync(new URL(`../${directory}/index.html`, import.meta.url), "utf8");
  const script =
    "(" +
    installPodcastHost.toString() +
    ")(" +
    JSON.stringify(sample ?? data).replaceAll("<", "\\u003c") +
    ");" +
    (saved
      ? 'window.napplet.storage.setItem("podcast.library.v1",' +
        JSON.stringify(saved).replaceAll("<", "\\u003c") +
        ");"
      : "") +
    (sample ? "" : "delete window.napplet.identity;") +
    setup;
  const inside = html.replace(
    "<head>",
    () =>
      '<head><meta http-equiv="Content-Security-Policy" content="default-src ' +
      "'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; media-src blob:; form-action 'none'" +
      '"><script>' +
      script +
      "</script>",
  );
  await page.setContent(
    '<iframe title="Podcast" sandbox="allow-scripts" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>',
  );
  await page.locator("iframe").evaluate((el: HTMLIFrameElement, src) => {
    el.srcdoc = src;
  }, inside);
  return page.frameLocator("iframe");
}
export const controlled = `
 const media=window.napplet.media;let n=0,cur,st=new Map(),caps=new Map(),ends=new Map();
 window.commands=[];window.opens=[];
 media.createSession=async opts=>{cur="s"+ ++n;window.opens.push(opts);return {sessionId:cur,owner:"shell"}};
 media.onState=(id,fn)=>{st.set(id,fn);return {close(){st.delete(id)}}};
 media.onCapabilities=(id,fn)=>{caps.set(id,fn);fn(["play","pause","seek","stop"]);return {close(){caps.delete(id)}}};
 media.onEnded=(id,fn)=>{ends.set(id,fn);return {close(){ends.delete(id)}}};
 media.sendCommand=(id,action,value)=>{window.commands.push({id,action,value});if(action==="play" || action==="seek")st.get(id)?.({status:"playing",position:action==="seek"?value:0,duration:4700});if(action==="pause")st.get(id)?.({status:"paused",duration:4700})};
 media.destroySession=(id)=>ends.get(id)?.({sessionId:id,reason:"destroyed"});
 window.tick=(position)=>st.get(cur)?.({status:"playing",position,duration:4700});
 window.errorSample=()=>st.get(cur)?.({status:"stopped",position:0,reason:"error"});
 window.finish=()=>st.get(cur)?.({status:"stopped",position:4700,duration:4700,reason:"ended"});
 window.retire=(reason)=>ends.get(cur)?.({sessionId:cur,reason});
`;
