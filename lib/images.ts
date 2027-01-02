"use client";
import { passcode } from "./brain";

const LONG = 2200; // pixels: enough for small print, small enough to send over a weak signal

/** Redraws a picture smaller, as JPEG. This also drops hidden details such as where a photo was taken. */
async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, LONG / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; // see-through parts would turn black
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
    if (!out) throw new Error();
    return out;
  } catch {
    throw new Error("SB can't open that file. Try a photo or a screenshot.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The words in a picture. Throws with a message for the user. */
export async function readPicture(file: Blob): Promise<string> {
  const body = await shrink(file);
  const code = await passcode();
  if (!code) throw new Error("Add your passcode in Settings first.");
  let res: Response;
  try {
    res = await fetch("/api/read-image", { method: "POST", headers: { "content-type": "image/jpeg", "x-sb-passcode": code }, body });
  } catch {
    throw new Error("Reading a picture needs a connection. Try again when you're online.");
  }
  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? "SB couldn't read that picture.");
  if (!data.text) throw new Error("SB found no text in that picture.");
  return data.text;
}
