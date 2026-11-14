import type { SupabaseClient } from "@supabase/supabase-js";

// タスク Notes (Markdown) に埋め込まれた画像を MCP の image コンテンツブロックに
// 変換するためのヘルパ。アプリ側 (lib/task-image.ts) の保存規約に合わせている:
//  - Tiptap の画像ノードは src にストレージパス (task-images バケット内の
//    notebookId/lineId/uuid.ext) を持ち、Markdown に ![alt](path) として出る
//  - 外部 URL (http/https) と data: URL はそのまま src に入る
// MCP は署名 URL を発行せず、バケットから直接ダウンロードして base64 化する
// (MCP サーバは認証済みユーザーの supabase クライアントを持つため RLS を通せる)。

/** task-images バケット。アプリ側のアップロード先と一致させること。 */
const TASK_IMAGE_BUCKET = "task-images";

/** MCP に載せる画像の総量上限。大きすぎるとレスポンスが肥大するため絞る。 */
const MAX_TOTAL_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB
/** 1 タスクあたり拾う画像の最大枚数。 */
const MAX_IMAGES = 8;

export interface TaskImageBlock {
  /** base64 エンコード済みの画像データ (data: URL ではなく生の base64)。 */
  data: string;
  /** image/png など。判定できなければ拡張子から推測する。 */
  mimeType: string;
}

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/** src が外部 URL / data: URL か (アプリ側 isExternalImageSrc と同じ判定)。 */
function isExternalImageSrc(src: string): boolean {
  return /^https?:\/\//i.test(src) || src.startsWith("data:");
}

/**
 * Markdown 本文から画像の src を順に抜き出す。
 * 対応: `![alt](src)` 記法と、素の <img src="..."> タグ。
 */
export function extractImageSrcs(markdown: string): string[] {
  if (!markdown) return [];
  const srcs: string[] = [];

  // ![alt](src "title") — src は空白/閉じ括弧の手前まで
  const mdImage = /!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)/g;
  let m: RegExpExecArray | null;
  while ((m = mdImage.exec(markdown)) !== null) {
    let src = m[1].trim();
    if (src.startsWith("<") && src.endsWith(">")) src = src.slice(1, -1);
    if (src) srcs.push(src);
  }

  // <img ... src="..."> 形式のフォールバック
  const htmlImage = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi;
  while ((m = htmlImage.exec(markdown)) !== null) {
    const src = m[1].trim();
    if (src) srcs.push(src);
  }

  // 重複は除く (同じ画像を何度も載せない)
  return Array.from(new Set(srcs));
}

function mimeFromPath(path: string): string {
  const clean = path.split("?")[0];
  const ext = clean.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? "image/png";
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  return Buffer.from(buffer).toString("base64");
}

/** data: URL を {mimeType, data(base64)} に分解する。失敗したら null。 */
function parseDataUrl(src: string): TaskImageBlock | null {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(src);
  if (!match) return null;
  const mimeType = match[1] || "image/png";
  const isBase64 = !!match[2];
  if (!mimeType.startsWith("image/")) return null;
  try {
    const data = isBase64
      ? match[3]
      : Buffer.from(decodeURIComponent(match[3])).toString("base64");
    return { data, mimeType };
  } catch {
    return null;
  }
}

/**
 * タスク Notes の Markdown から画像を集めて MCP の image ブロック配列を返す。
 * ストレージパスはバケットから直接ダウンロードし、外部 URL は fetch、
 * data: URL はその場でデコードする。取得に失敗した画像は黙って飛ばす
 * (画像が 1 枚壊れていても他の情報は返したいため)。
 */
export async function collectTaskImages(
  supabase: SupabaseClient,
  markdown: string | undefined
): Promise<TaskImageBlock[]> {
  const srcs = extractImageSrcs(markdown ?? "");
  if (srcs.length === 0) return [];

  const blocks: TaskImageBlock[] = [];
  let totalBytes = 0;

  for (const src of srcs) {
    if (blocks.length >= MAX_IMAGES) break;

    let block: TaskImageBlock | null = null;
    try {
      if (src.startsWith("data:")) {
        block = parseDataUrl(src);
      } else if (isExternalImageSrc(src)) {
        const res = await fetch(src);
        if (!res.ok) continue;
        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.startsWith("image/")) continue;
        const buf = await res.arrayBuffer();
        block = { data: arrayBufferToBase64(buf), mimeType: contentType.split(";")[0] };
      } else {
        // ストレージパス (task-images バケット)
        const { data, error } = await supabase.storage
          .from(TASK_IMAGE_BUCKET)
          .download(src);
        if (error || !data) continue;
        const buf = await data.arrayBuffer();
        block = { data: arrayBufferToBase64(buf), mimeType: mimeFromPath(src) };
      }
    } catch {
      continue;
    }

    if (!block) continue;

    // base64 長 ≒ バイト数 * 4/3。概算で総量を抑える
    const approxBytes = Math.floor((block.data.length * 3) / 4);
    if (totalBytes + approxBytes > MAX_TOTAL_IMAGE_BYTES) break;
    totalBytes += approxBytes;
    blocks.push(block);
  }

  return blocks;
}
