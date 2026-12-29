export const STORE_ORDER = ["松山", "SOGO", "西門", "北車", "三重", "桃機", "101", "台中"];

export function foldWidth(text) {
  return String(text || "")
    .replace(/\u3000/g, " ")
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

export function cleanItemName(name) {
  let text = foldWidth(name).trim();
  let previous = "";
  while (text !== previous) {
    previous = text;
    text = text.replace(/[（(][^）)]*[）)]/g, "");
  }
  text = text.replace(/[（(][\s\S]*$/g, "");
  text = text.replace(/[）)]/g, "");
  text = text.replace(/(\d+)\s*人/g, "$1入");
  text = text.replace(/[糕高]貴館禮/g, "糕貴餡禮");
  text = text.replace(/宮廷[賣實]盒/g, "宮廷寶盒");
  if (/人\s*氣\s*餡\s*禮\s*12入/.test(text)) return "人氣餡禮12入";
  return text.replace(/\s+/g, " ").trim();
}

export function simplifyItemName(name) {
  let text = cleanItemName(name).replace(/\s+/g, "");
  text = text.replace(/流心酥/g, "").replace(/流心/g, "");
  text = text.replace(/^三統好食品/, "").replace(/^三統/, "");
  return text || cleanItemName(name);
}

export function parseMinPerBox(value) {
  if (value === "" || value === null || value === undefined) return 0;
  if (typeof value === "string" && value.includes("無限制")) return 0;
  const match = String(value).match(/\d+/);
  if (!match) return 0;
  const n = Number(match[0]);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

function cloneItems(items) {
  return (items || [])
    .map((item, index) => ({
      name: String(item?.name || "").trim(),
      expiryDate: String(item?.expiryDate || ""),
      quantity: Math.max(0, Math.round(Number(item?.quantity) || 0)),
      index,
    }))
    .filter((item) => item.name && item.quantity > 0);
}

function toPlain(item, quantity) {
  return {
    name: item.name,
    expiryDate: item.expiryDate,
    quantity,
  };
}

export function packGroup(group) {
  const minPerBox = parseMinPerBox(group?.minPerBox);
  const remaining = cloneItems(group?.items);
  if (remaining.length === 0) return [];

  if (minPerBox <= 0) {
    return [
      {
        boxType: "loose",
        items: remaining.map((item) => toPlain(item, item.quantity)),
      },
    ];
  }

  const boxes = [];
  const total = () => remaining.reduce((sum, item) => sum + item.quantity, 0);
  let guard = 0;

  while (total() >= minPerBox && guard < 10000) {
    guard += 1;
    const pure = remaining.find((item) => item.quantity >= minPerBox);
    if (pure) {
      boxes.push({ boxType: "full", items: [toPlain(pure, minPerBox)] });
      pure.quantity -= minPerBox;
      continue;
    }

    const donors = remaining
      .filter((item) => item.quantity > 0)
      .slice()
      .sort((a, b) => b.quantity - a.quantity || a.index - b.index);

    const boxItems = [];
    let need = minPerBox;
    for (const donor of donors) {
      if (need === 0) break;
      const take = Math.min(donor.quantity, need);
      if (take <= 0) continue;
      boxItems.push(toPlain(donor, take));
      donor.quantity -= take;
      need -= take;
    }
    if (need > 0) break;
    boxes.push({ boxType: "full", items: boxItems });
  }

  const looseItems = remaining
    .filter((item) => item.quantity > 0)
    .sort((a, b) => a.index - b.index)
    .map((item) => toPlain(item, item.quantity));

  if (looseItems.length) boxes.push({ boxType: "loose", items: looseItems });
  return boxes;
}

export function packOrder(order) {
  const stickers = [];
  for (const group of order?.groups || []) {
    const packed = packGroup(group);
    packed.forEach((box, boxIndex) => {
      stickers.push({
        // 散箱每個類別最多一張，id 不帶序號，數量修改後合併關係才不會失效
        id:
          box.boxType === "loose"
            ? `${order.id}:${group.id}:loose`
            : `${order.id}:${group.id}:full:${boxIndex}`,
        orderId: order.id,
        storeShortName: order.storeShortName || "",
        deliveryDate: order.deliveryDate || "",
        categoryCode: String(group.categoryCode ?? ""),
        minPerBox: parseMinPerBox(group.minPerBox),
        boxType: box.boxType,
        items: box.items,
      });
    });
  }
  return stickers;
}

function specRank(name) {
  const text = foldWidth(name);
  if (/(^|[^\d])6入/.test(text)) return 0;
  if (/(^|[^\d])9入/.test(text)) return 1;
  if (/(^|[^\d])12入/.test(text)) return 2;
  return 3;
}

function flavorRank(name) {
  const text = foldWidth(name);
  if (text.includes("鳳凰")) return 0;
  if (text.includes("芋") || text.includes("山藥")) return 1;
  if (text.includes("麻糬")) return 2;
  return 3;
}

export function storeRank(name) {
  const index = STORE_ORDER.indexOf(String(name || "").trim());
  return index === -1 ? STORE_ORDER.length : index;
}

export function sortStickers(stickers) {
  return stickers
    .map((sticker, index) => ({ sticker, index }))
    .sort((a, b) => {
      const aName = simplifyItemName(a.sticker.items[0]?.name || "");
      const bName = simplifyItemName(b.sticker.items[0]?.name || "");
      return (
        specRank(aName) - specRank(bName) ||
        flavorRank(aName) - flavorRank(bName) ||
        storeRank(a.sticker.storeShortName) - storeRank(b.sticker.storeShortName) ||
        a.index - b.index
      );
    })
    .map(({ sticker }) => sticker);
}

export function buildBaseStickers(orders) {
  const packed = [];
  for (const order of orders || []) {
    if (order?.pending || order?.error) continue;
    packed.push(...packOrder(order));
  }
  return packed;
}

export function buildStickers(orders) {
  return sortStickers(buildBaseStickers(orders));
}
