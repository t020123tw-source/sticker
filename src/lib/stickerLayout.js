import { isTrialItem, simplifyItemName, snackCategory } from "./packing.js";

// 先用估算字寬給初始字級，再用 DOM 的 scrollWidth / clientWidth 微調，
// 讓預覽與列印都能單行顯示且不溢出。上 1/3 門市日期，下 2/3 商品。
// 高度以列印的 4.95cm 計算（見 index.css 的 .print-sticker），預覽共用同一組字級。
const CM = 96 / 2.54;
export const STICKER_W = 7 * CM;
const STICKER_H = 4.95 * CM;
const PAD_X = 0.28 * CM;
const HEADER_BORDER = 2.5;
const INNER_W = STICKER_W - PAD_X * 2;
// 上下 padding 與高度需與 index.css 一致
const NORMAL_HEIGHTS = {
  header: STICKER_H / 3 - 0.1 * CM * 2 - HEADER_BORDER,
  items: (STICKER_H * 2) / 3 - (0.08 + 0.16) * CM,
};
// 有手寫效期區：頁首 1.2cm + 商品 2.3cm + 效期 1.45cm = 4.95cm
const EXPIRY_ZONE_HEIGHTS = {
  header: (1.2 - 0.05 * 2) * CM - HEADER_BORDER,
  items: (2.3 - 0.06 * 2) * CM,
};
const ZONE_GAP = 0.2 * CM;
const SAFE = 0.92;
const LINE = 1.1;
const EXPIRY_RATIO = 0.5;
const EXPIRY_LINE = 1.15;
const BLANK_EM = 5.5; // 對應 .expiry-blank 的寬度
const DEFECT_RATIO = 0.5;
const DEFECT_LINE = 1.15;
const MIN_DEFECT = 8;
const MIN_HEADER = 10;
const MIN_ITEM = 8;

function charEm(ch) {
  if (/[\u2E80-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/.test(ch)) return 1;
  if (/[0-9]/.test(ch)) return 0.6;
  if (/[A-Z]/.test(ch)) return 0.7;
  if (/[a-z]/.test(ch)) return 0.58;
  if (ch === " ") return 0.26;
  if ("*/|:.-".includes(ch)) return 0.45;
  return 0.62;
}

export function textEm(text) {
  let width = 0;
  for (const ch of String(text || "")) width += charEm(ch);
  return width;
}

export function headerParts(sticker) {
  return {
    store: sticker.storeShortName || "—",
    date: sticker.deliveryDate || "—",
  };
}

export function itemLabel(item) {
  const separator = isTrialItem(item.name) ? "" : "*";
  return `${simplifyItemName(item.name)}${separator}${item.quantity}`;
}

export const DEFECT_LABEL = "（瑕疵盒）";

function defectSize(itemSize) {
  return Math.max(MIN_DEFECT, itemSize * DEFECT_RATIO);
}

export function expiryLabel(item) {
  return item.expiryDate ? `效期: ${item.expiryDate}` : "效期：";
}

// 效期欄位置：鳳梨酥、雪花餅在貼紙底部的手寫區；台中其他品項在品名上方
export function expiryPosition(sticker, item) {
  if (snackCategory(item.name)?.showExpiry) return "zone";
  return sticker.storeShortName === "台中" ? "above" : null;
}

// 底部手寫區的欄位；貼紙上不只一種商品時標出品名，每種各一欄
export function expiryZone(sticker) {
  const entries = sticker.items.filter((item) => expiryPosition(sticker, item) === "zone");
  const named = sticker.items.length > 1;
  const cellW = (INNER_W - ZONE_GAP * Math.max(0, entries.length - 1)) / Math.max(1, entries.length);
  return entries.map((item) => {
    const label = named ? `${simplifyItemName(item.name)} 效期：` : "效期：";
    const labelSize = named ? Math.min(0.3 * CM, (cellW * SAFE) / textEm(label)) : 0.42 * CM;
    const dateW = named ? cellW : cellW - labelSize * textEm(label);
    return {
      label,
      named,
      labelSize: round1(labelSize),
      date: item.expiryDate || "",
      dateSize: round1(Math.min(0.62 * CM, (dateW * SAFE) / Math.max(1, textEm(item.expiryDate)))),
    };
  });
}

function widthCap(text) {
  return (INNER_W * SAFE) / Math.max(1, textEm(text));
}

function expiryWidthCap(items) {
  let cap = Infinity;
  for (const entry of items) {
    const expiryEm = textEm(expiryLabel(entry)) + (entry.expiryDate ? 0 : BLANK_EM);
    cap = Math.min(cap, (INNER_W * SAFE) / (expiryEm * EXPIRY_RATIO));
  }
  return cap;
}

function round1(value) {
  return Math.floor(value * 10) / 10;
}

export function computeStickerLayout(sticker) {
  const items = sticker.items.length ? sticker.items : [{ name: "", quantity: "" }];
  const count = items.length;
  const isSingle = count === 1;

  const hasZone = items.some((entry) => expiryPosition(sticker, entry) === "zone");
  const heights = hasZone ? EXPIRY_ZONE_HEIGHTS : NORMAL_HEIGHTS;

  const { store, date } = headerParts(sticker);
  // 三欄 1fr auto 1fr：兩側各佔較寬那一側的字寬，中間分隔線佔 0.5em
  const sideEm = Math.max(1, textEm(store), textEm(date));
  const header = Math.max(
    MIN_HEADER,
    Math.min((heights.header * 0.96) / LINE, (INNER_W * SAFE) / (sideEm * 2 + 0.5))
  );
  const slotH = (heights.items - Math.max(0, count - 1)) / count;
  const withExpiry = items.filter((entry) => expiryPosition(sticker, entry) === "above");
  const hasDefect = items.some((entry) => entry.isDefective);
  const perSlotEm =
    LINE + (withExpiry.length ? EXPIRY_RATIO * EXPIRY_LINE : 0) + (hasDefect ? DEFECT_RATIO * DEFECT_LINE : 0);
  let item = (slotH * (isSingle ? 0.96 : 0.9)) / perSlotEm;

  for (const entry of items) {
    item = Math.min(item, widthCap(itemLabel(entry)));
  }
  item = Math.min(item, expiryWidthCap(withExpiry));
  item = Math.max(MIN_ITEM, item);

  return {
    header: round1(header),
    item: round1(item),
    expiry: round1(Math.max(7, item * EXPIRY_RATIO)),
    defect: round1(defectSize(item)),
  };
}

function lineOverflows(line) {
  return line.scrollWidth > line.clientWidth + 0.5;
}

function headerOverflows(headerEl) {
  return [...headerEl.querySelectorAll(".header-cell")].some((cell) => {
    const text = cell.firstElementChild;
    return text && text.offsetWidth > cell.clientWidth;
  });
}

function applyItemSize(article, size) {
  const expiry = Math.max(7, size * EXPIRY_RATIO);
  article.querySelectorAll(".item-line").forEach((line) => {
    line.style.fontSize = `${size}px`;
  });
  article.querySelectorAll(".expiry-line").forEach((line) => {
    line.style.fontSize = `${expiry}px`;
  });
  article.querySelectorAll(".defect-line").forEach((line) => {
    line.style.fontSize = `${defectSize(size)}px`;
  });
}

function blockOverflows(block) {
  const content = [...block.children].reduce((sum, child) => sum + child.offsetHeight, 0);
  return content > block.clientHeight + 0.5;
}

export function fitStickerFonts(article, layout) {
  if (!article || article.clientWidth === 0) return layout;

  const headerEl = article.querySelector(".store-line");
  let header = layout.header;
  if (headerEl) {
    headerEl.style.fontSize = `${header}px`;
    while (header > MIN_HEADER && headerOverflows(headerEl)) {
      header -= 0.4;
      headerEl.style.fontSize = `${header}px`;
    }
  }

  let item = layout.item;
  applyItemSize(article, item);
  const contentLines = [...article.querySelectorAll(".item-line, .expiry-line, .defect-line")];
  const stackedBlocks = [...article.querySelectorAll(".defect-line, .expiry-line")].map(
    (line) => line.parentElement
  );
  while (
    item > MIN_ITEM &&
    (contentLines.some(lineOverflows) || stackedBlocks.some(blockOverflows))
  ) {
    item -= 0.4;
    applyItemSize(article, item);
  }

  return {
    header: round1(header),
    item: round1(item),
    expiry: round1(Math.max(7, item * EXPIRY_RATIO)),
    defect: round1(defectSize(item)),
  };
}
