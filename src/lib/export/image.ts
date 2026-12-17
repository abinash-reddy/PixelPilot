"use client";

import { toBlob } from "html-to-image";
import JSZip from "jszip";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadText(text: string, filename: string, type: string) {
  downloadBlob(new Blob([text], { type: `${type};charset=utf-8` }), filename);
}

/**
 * Rasterise a rendered screen (the live DOM node) to PNG at 2x.
 * Selection outlines are excluded; the canvas zoom transform lives on an
 * ancestor, so the node is captured at its natural size.
 */
export async function screenNodeToPng(node: HTMLElement, pixelRatio = 2): Promise<Blob> {
  await document.fonts?.ready;
  const options = {
    pixelRatio,
    cacheBust: false,
    width: node.offsetWidth,
    height: node.offsetHeight,
    style: { transform: "none", margin: "0" },
    filter: (element: HTMLElement) => !(element instanceof HTMLElement && element.dataset?.exportIgnore === "true"),
  };
  const selected = node.querySelectorAll(".pp-node.is-selected");
  selected.forEach((element) => element.classList.remove("is-selected"));
  try {
    // First pass warms html-to-image's font/image caches (works around blank images in Safari/Firefox).
    await toBlob(node, options).catch(() => null);
    const blob = await toBlob(node, options);
    if (!blob || blob.size < 100) throw new Error("The browser returned an empty image.");
    return blob;
  } finally {
    selected.forEach((element) => element.classList.add("is-selected"));
  }
}

export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const zip = new JSZip();
  for (const file of files) zip.file(file.name, file.blob);
  return zip.generateAsync({ type: "blob" });
}
