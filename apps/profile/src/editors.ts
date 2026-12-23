import type { EventTemplate, NostrEvent } from "@napplet/sdk";
import { action, button, el, failure } from "./dom.ts";
import { host, record, saveRecord } from "./host.ts";
import {
  fields,
  metadata,
  relayChanges,
  relayRows,
  relayTags,
  resourceUrl,
  safeUrl,
  value,
  type Field,
  type Role,
  type RelayRow,
} from "./model.ts";

export async function edit(
  root: HTMLElement,
  author: string,
  kind: 0 | 10002,
  active: () => boolean,
  close: (notice?: string) => void,
) {
  const back = action("Profile", "quiet", "back", () => close());
  const heading = el(
    "h1",
    "screen-title",
    kind === 0 ? "Edit profile" : "Manage relays",
  );
  heading.tabIndex = -1;
  const status = el("p", "message", "Loading current record…");
  status.setAttribute("role", "status");
  const page = el("section", "editor");
  page.append(back, heading, status);
  root.replaceChildren(page);
  heading.focus();
  let before: NostrEvent | undefined;
  try {
    before = await record(author, kind);
    if (!active()) return;
  } catch (e) {
    status.textContent = failure(e);
    page.append(
      button("Retry", "secondary", () => {
        if (active()) void edit(root, author, kind, active, close);
      }),
    );
    return;
  }
  const form = el("form");
  page.append(form);
  status.textContent = "";
  const body = el("fieldset", "editor-fields");
  form.append(body);
  const feedback = el("p", "message");
  feedback.setAttribute("role", "status");
  const save = el(
    "button",
    "primary",
    kind === 0 ? "Save profile" : "Review changes",
  );
  save.type = "button";
  form.append(feedback, save);
  let submit: () => void;
  // Opaque guest frames often disallow native form submission.
  save.onclick = () => {
    if (form.reportValidity()) submit();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    save.click();
  };
  form.onkeydown = (event) => {
    if (
      event.key === "Enter" &&
      event.target instanceof HTMLInputElement &&
      event.target.type !== "file"
    ) {
      event.preventDefault();
      save.click();
    }
  };
  let busy = false;
  async function publish(content: string, tags: string[][]) {
    if (busy || !active()) return;
    busy = true;
    body.disabled = true;
    save.disabled = true;
    feedback.textContent = "Waiting for the shell…";
    try {
      const event: EventTemplate = { kind, content, tags, created_at: 0 };
      await saveRecord(author, before, event, active);
      if (active())
        close(kind === 0 ? "Profile published." : "Relay list published.");
    } catch (e) {
      if (active()) feedback.textContent = "Unsaved changes. " + failure(e);
    } finally {
      busy = false;
      body.disabled = false;
      save.disabled = false;
    }
  }
  if (kind === 0) {
    let base;
    try {
      base = metadata(before);
    } catch (e) {
      form.remove();
      status.textContent = failure(e);
      return;
    }
    const original = base;
    const inputs = new Map<Field, HTMLInputElement | HTMLTextAreaElement>();
    let uploading = 0;
    for (const [key, label] of Object.entries(fields) as [Field, string][]) {
      const wrapper = el("div", "field"),
        caption = el("label", "", label);
      const input = key === "about" ? el("textarea") : el("input");
      input.id = "profile-" + key;
      caption.htmlFor = input.id;
      input.value = value(original, key);
      inputs.set(key, input);
      if (
        input instanceof HTMLInputElement &&
        ["website", "banner", "picture"].includes(key)
      )
        input.type = "url";
      wrapper.append(caption, input);
      if ((key === "banner" || key === "picture") && host()?.upload?.upload) {
        const file = el("input");
        file.type = "file";
        file.accept = "image/*";
        file.id = "file-" + key;
        file.className = "file-input";
        const label = el(
          "label",
          "file-label",
          "Choose " + (key === "banner" ? "banner" : "avatar") + " photo",
        );
        label.htmlFor = file.id;
        file.onchange = async () => {
          const photo = file.files?.[0];
          if (!photo || busy) return;
          uploading++;
          save.disabled = true;
          file.disabled = true;
          feedback.textContent = "Uploading photo…";
          try {
            const api = host()!.upload!;
            let result = await api.upload({
              data: photo,
              filename: photo.name,
              mimeType: photo.type,
            });
            const deadline = Date.now() + 180_000;
            while (
              result.ok &&
              ["pending", "uploading"].includes(result.status) &&
              active()
            ) {
              if (!api.status || Date.now() >= deadline)
                throw Error(
                  "Photo is still uploading. Paste its URL when it is ready.",
                );
              await new Promise((resolve) => setTimeout(resolve, 750));
              if (!active()) return;
              result = await api.status(result.uploadId);
            }
            if (!result.ok || !result.url || !resourceUrl(result.url))
              throw Error("Upload unavailable. Paste a hosted image URL.");
            if (active()) {
              input.value = result.url;
              feedback.textContent = "Photo ready. Save profile to publish it.";
            }
          } catch (e) {
            feedback.textContent = failure(e);
          } finally {
            uploading--;
            save.disabled = uploading > 0;
            file.disabled = false;
          }
        };
        wrapper.append(file, label);
      }
      body.append(wrapper);
    }
    submit = () => {
      if (uploading || busy) return;
      const updated = { ...original };
      for (const [key, input] of inputs) {
        const v = input.value.trim();
        if (v === value(original, key)) continue;
        if (
          v &&
          ((key === "website" && !safeUrl(v)) ||
            ((key === "picture" || key === "banner") && !resourceUrl(v)))
        ) {
          feedback.textContent =
            "Enter a valid " + fields[key].toLowerCase() + ".";
          input.focus();
          return;
        }
        if (v) updated[key] = v;
        else delete updated[key];
      }
      void publish(JSON.stringify(updated), before?.tags ?? []);
    };
    return;
  }
  const original = relayRows(before?.tags ?? []);
  body.append(
    el(
      "p",
      "intro",
      "Read relays are where people send events that mention you. Write relays carry the events you publish.",
    ),
  );
  const list = el("div", "relay-list");
  body.append(list);
  let reviewing = false;
  const review = el("div", "review");
  form.insertBefore(review, feedback);
  function resetReview() {
    reviewing = false;
    review.replaceChildren();
    save.textContent = "Review changes";
  }
  function addRow(row: RelayRow) {
    const group = el("div", "relay");
    const url = el("input");
    url.type = "url";
    url.required = true;
    url.placeholder = "wss://relay.example";
    url.value = row.url;
    url.setAttribute("aria-label", "Relay URL");
    const role = el("select");
    role.setAttribute("aria-label", "Relay role");
    for (const [key, name] of [
      ["both", "Read and write"],
      ["read", "Read"],
      ["write", "Write"],
    ] as const) {
      const option = el("option", "", name);
      option.value = key;
      role.append(option);
    }
    role.value = row.role;
    group.append(
      url,
      role,
      button("Remove", "quiet", () => {
        group.remove();
        resetReview();
      }),
    );
    list.append(group);
    return url;
  }
  original.forEach(addRow);
  body.append(
    action("Add relay", "secondary", "plus", () => {
      addRow({ url: "", role: "both" }).focus();
      resetReview();
    }),
  );
  form.oninput = resetReview;
  submit = () => {
    const rows: RelayRow[] = [];
    for (const row of list.children) {
      const input = row.querySelector("input")!,
        url = safeUrl(input.value.trim(), ["wss:", "ws:"]);
      if (!url || rows.some((r) => r.url === url)) {
        feedback.textContent = url
          ? "Each relay may appear once."
          : "Use a ws:// or wss:// relay URL.";
        input.focus();
        return;
      }
      rows.push({ url, role: row.querySelector("select")!.value as Role });
    }
    if (reviewing) {
      void publish(before?.content ?? "", relayTags(rows, before?.tags ?? []));
      return;
    }
    const changes = relayChanges(original, rows);
    feedback.textContent = "";
    if (!changes.length) {
      feedback.textContent = "Your relay list is unchanged.";
      return;
    }
    const summary = el("ul");
    changes.forEach((c) => summary.append(el("li", "", c)));
    review.replaceChildren(el("h2", "", "Review changes"), summary);
    reviewing = true;
    save.textContent = "Publish relay list";
  };
}
