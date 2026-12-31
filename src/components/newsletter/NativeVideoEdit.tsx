"use client";
import { useEffect, useRef, useState } from "react";

const origin = "https://simplvideo.app";
type Props = {
  src?: string;
  local?: Blob;
  title: string;
  prompt?: string;
  accept: (file: File) => Promise<string>;
  action: string;
  disabled?: boolean;
  label?: string;
  maxBytes?: number;
};
export function NativeVideoEdit({
  src,
  local,
  title,
  prompt = "",
  accept,
  action,
  disabled = false,
  label,
  maxBytes = 500 * 1024 ** 2,
}: Props) {
  const panel = useRef<HTMLDialogElement>(null),
    frame = useRef<HTMLIFrameElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    [draft, set] = useState<File>(),
    [picked, pick] = useState<File>();
  const source = local || picked;
  const limit = Math.min(maxBytes, 500 * 1024 ** 2);
  const max = "Use a video up to " + Math.floor(limit / 1024 ** 2) + " MB.";
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);
  function close() {
    stop.current();
    if (frame.current) frame.current.src = "about:blank";
    panel.current?.close();
    setOpen(false);
    pick(undefined);
    set(undefined);
    say("");
  }
  function launch(file?: Blob) {
    stop.current();
    const dialog = panel.current!,
      editor = frame.current!;
    if (!dialog.open) dialog.showModal();
    setOpen(true);
    set(undefined);
    say("Opening your clip…");
    const id = crypto.randomUUID(),
      controller = new AbortController(),
      channel = new MessageChannel();
    const timeout = setTimeout(() => {
      stop.current();
      say("The editor is taking too long. Close and try again.");
    }, 90000);
    stop.current = () => {
      window.removeEventListener("message", ready);
      clearTimeout(timeout);
      controller.abort();
      channel.port1.close();
    };
    async function ready(e: MessageEvent) {
      if (
        e.origin !== origin ||
        e.source !== editor.contentWindow ||
        e.data?.type !== "simplvideo:ready" ||
        e.data.id !== id
      )
        return;
      window.removeEventListener("message", ready);
      try {
        let blob = file;
        if (!blob) {
          if (!src) throw Error();
          const url = new URL(src, location.href);
          if (url.origin !== location.origin) throw Error();
          const response = await fetch(url, {
            credentials: "same-origin",
            signal: controller.signal,
            referrerPolicy: "no-referrer",
          });
          if (
            !response.ok ||
            Number(response.headers.get("content-length")) > 500 * 1024 ** 2
          )
            throw Error();
          blob = await response.blob();
        }
        if (controller.signal.aborted) return;
        if (
          !blob.type &&
          blob instanceof File &&
          /\.(mp4|mov|webm)$/i.test(blob.name)
        )
          blob = blob.slice(
            0,
            blob.size,
            /\.mov$/i.test(blob.name)
              ? "video/quicktime"
              : /\.webm$/i.test(blob.name)
                ? "video/webm"
                : "video/mp4",
          );
        if (!blob.size || blob.size > 500 * 1024 ** 2 || !blob.type.startsWith("video/"))
          throw Error();
        channel.port1.onmessage = ({ data }) => {
          if (data?.ready) {
            clearTimeout(timeout);
            say("");
            return;
          }

          if (
            data?.file instanceof File &&
            data.file.type === "video/mp4" &&
            data.file.size > 0 &&
            data.file.size <= limit
          ) {
            channel.port1.postMessage({ received: true });
            set(data.file);
            say("Your copy is ready. The original hasn’t changed.");
            stop.current();
          } else {
            say(max);
            channel.port1.postMessage({ received: false });
          }
        };
        const color = getComputedStyle(dialog).color.match(/\d+/g);
        const dark = color ? Number(color[1]) > 150 : false;
        editor.contentWindow!.postMessage(
          { id, file: blob, title, prompt, dark, canReturn: true },
          origin,
          [channel.port2],
        );
      } catch {
        if (!controller.signal.aborted) {
          stop.current();
          say("I couldn’t open this source. Check access. " + max);
        }
      }
    }
    window.addEventListener("message", ready);
    editor.src =
      origin +
      "/embedded-editor#" +
      new URLSearchParams({ origin: location.origin, id });
  }
  return (
    <div style={{ margin: "8px 0", overflowWrap: "anywhere" }}>
      <button
        type="button"
        className="pf-btn pf-btn-secondary"
        style={{
          font: "inherit",
          cursor: "pointer",
          border: "1px solid currentColor",
          borderRadius: 10,
          padding: "8px 12px",
        }}
        disabled={disabled || open}
        onClick={() => {
          if (!src && !source) picker.current?.click();
          else launch(source);
        }}
      >
        {label || "Edit in SimplVideo · " + title}
      </button>
      {!src && !local && (
        <input
          ref={picker}
          type="file"
          hidden
          accept="video/*"
          aria-label="Choose video for your producer"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) {
              pick(f);
              launch(f);
            }
          }}
        />
      )}
      {!open && message && <p role="status">{message}</p>}
      <dialog
        aria-label="SimplVideo producer"
        ref={panel}
        style={{
          margin: "auto",
          width: "min(1080px,96vw)",
          maxWidth: "96vw",
          height: "min(820px,94dvh)",
          maxHeight: "94dvh",
          border: "none",
          borderRadius: 16,
          padding: 0,
          boxShadow: "0 0 0 100vmax #0b102488",
          background: "Canvas",
          color: "CanvasText",
        }}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{ display: "flex", height: "100%", flexDirection: "column" }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 16px",
            }}
          >
            <strong style={{ flex: 1 }}>SimplVideo Producer</strong>
            <button
              type="button"
              disabled={busy}
              onClick={close}
              style={{ cursor: "pointer", color: "inherit" }}
            >
              Close ×
            </button>
          </div>
          <iframe
            ref={frame}
            title="Edit with your producer"
            referrerPolicy="no-referrer"
            allow="language-model https://simplvideo.app"
            style={{ border: 0, width: "100%", flex: 1, minHeight: 0 }}
          />
          {open && (message || draft) && (
            <div style={{ padding: "12px 16px" }}>
              <span role="status">{message}</span>{" "}
              {draft && (
                <button
                  type="button"
                  style={{
                    padding: "10px 16px",
                    borderRadius: 9,
                    color: "#fff",
                    background: "#5145cd",
                    cursor: "pointer",
                  }}
                  disabled={busy || disabled}
                  onClick={async () => {
                    lock(true);
                    say("Saving…");
                    try {
                      const note = await accept(draft);
                      close();
                      say(note);
                    } catch (e) {
                      say(
                        e instanceof Error
                          ? e.message
                          : "Could not save. Try again.",
                      );
                    } finally {
                      lock(false);
                    }
                  }}
                >
                  {action}
                </button>
              )}
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
