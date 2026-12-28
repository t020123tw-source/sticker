import { simplifyItemName } from "./packing.js";

// 以估算字寬計算字級，不依賴 DOM 量測：列印用的隱藏清單也能得到與畫面一致的版面。
// 貼紙總高 5cm：上 1/3 給門市與日期，下 2/3 給商品清單。
const CM = 96 / 2.54;
const STICKER_W = 7 * CM;
const STICKER_H = 5 * CM;
const PAD_X = 0.28 * CM;
const HEADER_H = STICKER_H / 3;
const ITEMS_H = (STICKER_H * 2) / 3;
const HEADER_PAD_Y = 0.1 * CM;
const HEADER_BORDER = 2.5;
const ITEMS_PAD_TOP = 0.08 * CM;
const ITEMS_PAD_BOTTOM = 0.16 * CM;
const INNER_W = STICKER_W - PAD_X * 2;
const HEADER_INNER_H = HEADER_H - HEADER_PAD_Y * 2 - HEADER_BORDER;
const ITEMS_INNER_H = ITEMS_H - ITEMS_PAD_TOP - ITEMS_PAD_BOTTOM;
const SAFE = 0.92;
const LINE = 1.1;
const EXPIRY_RATIO = 0.5;
const EXPIRY_LINE = 1.15;
const BLANK_EM = 5.5;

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

export function headerLabel(sticker) {
  return `${sticker.storeShortName || "—"} | ${sticker.deliveryDate || "—"}`;
}

export function itemLabel(item) {
  return `${simplifyItemName(item.name)}*${item.quantity}`;
}

export function itemNameLabel(item) {
  return simplifyItemName(item.name);
}

export function itemQtyLabel(item) {
  return `*${item.quantity}`;
}

export function expiryLabel(item) {
  return item.expiryDate ? `效期: ${item.expiryDate}` : "效期：";
}

function widthCap(text) {
  return (INNER_W * SAFE) / Math.max(1, textEm(text));
}

function expiryWidthCap(items, isTaichung) {
  if (!isTaichung) return Infinity;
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
  const isTaichung = sticker.storeShortName === "台中";
  const items = sticker.items.length ? sticker.items : [{ name: "", quantity: "" }];
  const count = items.length;
  const isSingle = count === 1;

  const header = Math.max(
    12,
    Math.min((HEADER_INNER_H * 0.96) / LINE, widthCap(headerLabel(sticker)))
  );
  const slotH = (ITEMS_INNER_H - Math.max(0, count - 1)) / count;
  const expiryCap = expiryWidthCap(items, isTaichung);

  let stacked = false;
  let item;

  if (isSingle) {
    const entry = items[0];
    const oneLineEm = LINE + (isTaichung ? EXPIRY_RATIO * EXPIRY_LINE : 0);
    const oneLine = Math.min((slotH * 0.96) / oneLineEm, widthCap(itemLabel(entry)), expiryCap);

    const stackedEm = LINE * 2 + (isTaichung ? EXPIRY_RATIO * EXPIRY_LINE : 0);
    const stackedSize = Math.min(
      (slotH * 0.96) / stackedEm,
      widthCap(itemNameLabel(entry)),
      widthCap(itemQtyLabel(entry)),
      expiryCap
    );

    if (stackedSize > oneLine + 0.5) {
      stacked = true;
      item = stackedSize;
    } else {
      item = oneLine;
    }
  } else {
    const perSlotEm = LINE + (isTaichung ? EXPIRY_RATIO * EXPIRY_LINE : 0);
    item = (slotH * 0.9) / perSlotEm;
    for (const entry of items) {
      item = Math.min(item, widthCap(itemLabel(entry)));
    }
    item = Math.min(item, expiryCap);
  }

  item = Math.max(8, item);
  return {
    header: round1(header),
    item: round1(item),
    expiry: round1(Math.max(7, item * EXPIRY_RATIO)),
    stacked,
  };
}
