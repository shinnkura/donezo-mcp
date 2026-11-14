import { describe, it, expect, vi } from "vitest";
import { extractImageSrcs, collectTaskImages } from "../src/task-images";

describe("extractImageSrcs", () => {
  it("extracts markdown image srcs", () => {
    const md = "text\n![alt](nb1/line1/a.png)\nmore ![](https://ex.com/b.jpg)";
    expect(extractImageSrcs(md)).toEqual([
      "nb1/line1/a.png",
      "https://ex.com/b.jpg",
    ]);
  });

  it("handles angle-bracketed and titled srcs", () => {
    const md = '![a](<nb1/l/c d.png>) ![b](nb1/l/e.png "title")';
    expect(extractImageSrcs(md)).toEqual(["nb1/l/c d.png", "nb1/l/e.png"]);
  });

  it("extracts <img> tags as fallback", () => {
    const md = '<img src="nb1/line1/x.webp" alt="x" />';
    expect(extractImageSrcs(md)).toEqual(["nb1/line1/x.webp"]);
  });

  it("dedupes repeated srcs", () => {
    const md = "![](p/q.png) ![](p/q.png)";
    expect(extractImageSrcs(md)).toEqual(["p/q.png"]);
  });

  it("returns empty for no images / empty input", () => {
    expect(extractImageSrcs("")).toEqual([]);
    expect(extractImageSrcs("just text, no images")).toEqual([]);
  });
});

describe("collectTaskImages", () => {
  it("returns [] and does not touch storage when there are no images", async () => {
    const from = vi.fn();
    const supabase: any = { storage: { from } };
    const blocks = await collectTaskImages(supabase, "plain notes, no images");
    expect(blocks).toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });

  it("downloads storage-path images and base64-encodes them", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const blob = { arrayBuffer: async () => bytes.buffer };
    const download = vi.fn(async () => ({ data: blob, error: null }));
    const supabase: any = { storage: { from: vi.fn(() => ({ download })) } };

    const blocks = await collectTaskImages(supabase, "![s](nb1/line1/a.png)");
    expect(download).toHaveBeenCalledWith("nb1/line1/a.png");
    expect(blocks).toEqual([
      { data: Buffer.from(bytes).toString("base64"), mimeType: "image/png" },
    ]);
  });

  it("skips images that fail to download but keeps the rest", async () => {
    const good = new Uint8Array([9, 9]);
    const goodBlob = { arrayBuffer: async () => good.buffer };
    const download = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: "nope" } })
      .mockResolvedValueOnce({ data: goodBlob, error: null });
    const supabase: any = { storage: { from: vi.fn(() => ({ download })) } };

    const blocks = await collectTaskImages(
      supabase,
      "![a](nb1/l/a.jpg) ![b](nb1/l/b.gif)"
    );
    expect(blocks).toEqual([
      { data: Buffer.from(good).toString("base64"), mimeType: "image/gif" },
    ]);
  });

  it("decodes base64 data: URLs without any storage call", async () => {
    const from = vi.fn();
    const supabase: any = { storage: { from } };
    const data = Buffer.from([7, 8, 9]).toString("base64");
    const blocks = await collectTaskImages(
      supabase,
      `![x](data:image/png;base64,${data})`
    );
    expect(blocks).toEqual([{ data, mimeType: "image/png" }]);
    expect(from).not.toHaveBeenCalled();
  });
});
