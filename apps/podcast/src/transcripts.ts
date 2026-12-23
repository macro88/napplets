import { storage } from "@napplet/sdk";
import { parsePassages, type Episode } from "./catalog.ts";
import { button, escape, heading } from "./presentation.ts";

const key = "podcast.transcripts.v1";
let saved = new Map<string,{title:string; text:string}>();
let available = false;

export async function loadTranscripts() {
  const raw = await storage.getItem(key);
  const entries: unknown = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(entries) || !entries.every(row =>
    Array.isArray(row) && [2,3].includes(row.length) && row.every(v => typeof v === "string")
  )) throw Error("Could not read saved transcripts.");
  saved = new Map(entries.map(([id,text,title]) => [id,{text,title:title || "Saved transcript"}]));
  available = true;
}

export function localTranscript(id: string) {
  return saved.get(id)?.text;
}

export async function storeTranscript(id: string, raw?: string, title?: string) {
  if (!available) throw Error("Reopen Podcast to retry private transcript storage.");
  const copy = new Map(saved);
  if (raw === undefined) copy.delete(id);
  else {
    const text = raw.trim();
    if (text.length > 245760) throw Error("Paste a shorter transcript excerpt.");
    if (!text || !parsePassages(text,"transcript").length)
      throw Error("Paste WebVTT, SRT or plain text to continue.");
    copy.set(id,{text,title:title || saved.get(id)?.title || "Saved transcript"});
  }
  const next = JSON.stringify([...copy].map(([id,{text,title}]) => [id,text,title]));
  if (new TextEncoder().encode(next).length > 245760)
    throw Error("Transcript storage is full. Remove another saved transcript or paste a shorter excerpt.");
  try {
    await storage.setItem(key,next);
  } catch {
    throw Error("Could not save this change. Your previous transcripts are unchanged.");
  }
  saved = copy;
}

export function savedTexts() {
  return [...saved].map(([id,entry]) => ({id,title: entry.title}));
}

export function transcriptForm(id: string, ep?: Episode) {
  const existing = localTranscript(id);
  return heading(existing ? "Edit transcript" : "Add transcript", "", true) +
    '<h2>'+escape(ep?.title || saved.get(id)?.title)+'</h2><label for="localText">Transcript text</label>' +
    '<p class="sub" id="textHint">Paste WebVTT, SRT or plain text. Saved privately on this device.</p>' +
    '<textarea id="localText" rows="6" aria-describedby="textHint" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">' +
    escape(existing ?? "") + '</textarea><div class="actions">' +
    button("save-text",ep ? "Open transcript" : "Save changes",{id,style:"primary"}) +
    (existing ? button("remove-text","Remove saved text",{id}) : "") +
    '</div>';
}
