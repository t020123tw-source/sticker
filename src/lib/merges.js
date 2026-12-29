import { simplifyItemName } from "./packing.js";

// 以操作紀錄（合併 / 拆開）重播在原始貼紙上，補辨識進來的新貼紙會自動加入。
// 每張貼紙記錄 parts：每一份是原始貼紙裡的一個品項，拆開時用來還原來源。

function itemKey(store, item) {
  const expiry = store === "台中" ? String(item.expiryDate || "") : "";
  return `${simplifyItemName(item.name)}\u0000${expiry}`;
}

function sumItems(store, parts) {
  const byKey = new Map();
  for (const part of parts) {
    const key = itemKey(store, part.item);
    const existing = byKey.get(key);
    if (existing) existing.quantity += Number(part.item.quantity || 0);
    else byKey.set(key, { ...part.item, quantity: Number(part.item.quantity || 0) });
  }
  return [...byKey.values()];
}

function baseZone(sticker) {
  return sticker.boxType === "full" ? "full" : "loose";
}

function fromBase(sticker) {
  const parts = sticker.items.map((item, index) => ({
    id: `${sticker.id}#${index}`,
    base: sticker,
    item,
  }));
  return { ...sticker, zone: baseZone(sticker), parts, merged: false };
}

function build(id, head, parts, { zone, merged }) {
  const items = merged ? sumItems(head.storeShortName, parts) : parts.map((part) => part.item);
  return {
    ...head,
    id,
    items,
    parts,
    zone,
    merged,
    boxType: merged ? "merged" : zone === "full" ? "full" : "loose",
    partIds: [...new Set(parts.map((part) => part.base.id))],
  };
}

function restored(parts) {
  const head = parts[0].base;
  if (parts.length > 1) {
    return build(parts.map((part) => part.id).join("+"), head, parts, {
      zone: parts.some((part) => part.base.boxType === "full") ? "full" : "loose",
      merged: true,
    });
  }
  const whole = head.items.length === 1;
  return build(whole ? head.id : parts[0].id, head, parts, {
    zone: whole ? baseZone(head) : "loose",
    merged: false,
  });
}

export function canSplit(sticker) {
  return sticker.items.length > 1 || (sticker.merged && sticker.parts.length > 1);
}

function splitParts(sticker) {
  if (sticker.items.length <= 1) return sticker.parts.map((part) => [part]);
  const groups = new Map();
  for (const part of sticker.parts) {
    const key = itemKey(sticker.storeShortName, part.item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(part);
  }
  return [...groups.values()];
}

function applyOperation(stickers, op) {
  if (op.type === "merge") {
    const source = stickers.find((sticker) => sticker.id === op.sourceId);
    const target = stickers.find((sticker) => sticker.id === op.targetId);
    if (!source || !target || source === target) return stickers;
    if ((source.storeShortName || "") !== (target.storeShortName || "")) return stickers;
    const merged = build(op.id, target, [...target.parts, ...source.parts], {
      zone: target.zone,
      merged: true,
    });
    return stickers
      .filter((sticker) => sticker !== source)
      .map((sticker) => (sticker === target ? merged : sticker));
  }

  const target = stickers.find((sticker) => sticker.id === op.id);
  if (!target || !canSplit(target)) return stickers;
  const groups = splitParts(target);
  const pieces = groups.length > 1 ? groups : target.parts.map((part) => [part]);
  return stickers.flatMap((sticker) => (sticker === target ? pieces.map(restored) : [sticker]));
}

export function applyMerges(baseStickers, operations) {
  return operations.reduce(applyOperation, baseStickers.map(fromBase));
}

export function mergeStickers(operations, sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return operations;
  return [...operations, { type: "merge", id: `merge-${operations.length}-${targetId}`, sourceId, targetId }];
}

export function splitSticker(operations, id) {
  return [...operations, { type: "split", id }];
}
