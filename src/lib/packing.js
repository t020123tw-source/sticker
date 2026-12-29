export const STORE_ORDER = ["松山", "SOGO", "西門", "北車", "101", "桃機", "台中"];

export function foldWidth(text) {
  return String(text || "")
    .replace(/\u3000/g, " ")
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

const SPEC_FREE_SNACK =
  /(雪花餅|綜合濃心捲|花生濃心捲|酥脆肉鬆捲|咖啡牛軋餅|香蔥牛軋餅|椒麻牛軋餅|杏仁千層秒殺酥)([\s\S]*)$/;

function stripSnackSpec(text) {
  return text.replace(SPEC_FREE_SNACK, (_, core, rest) => {
    const kept = rest
      .replace(/[\s\-_/]*\d+\s*[入片](?:\s*\/?\s*盒裝?)?/g, "")
      .replace(/\s*\/\s*盒裝?/g, "");
    return core + kept;
  });
}

export function hasDefectMark(name) {
  return /瑕\s*疵\s*盒/.test(String(name || ""));
}

export function isDefectiveItem(item) {
  return item?.isDefective === true || hasDefectMark(item?.name);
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
  text = text.replace(/牛乳餅/g, "牛軋餅");
  text = text.replace(/瑕\s*疵\s*盒/g, "");
  if (/宮\s*廷\s*寶\s*盒/.test(text)) return "宮廷寶盒";
  if (/人\s*氣\s*餡\s*禮\s*12入/.test(text)) return "人氣餡禮12入";
  text = stripSnackSpec(text);
  text = text.replace(/\s+/g, " ").trim();
  return text || (hasDefectMark(name) ? "瑕疵盒" : text);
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

const SPEC_BOX_SIZE = { 6: 21, 9: 16, 12: 14 };

function specOf(name) {
  const text = cleanItemName(name).replace(/\s+/g, "");
  const match = text.match(/(?:^|[^\d])(6|9|12)入/);
  return match ? Number(match[1]) : 0;
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== "";
}

function firstValue(...values) {
  return values.find(hasValue);
}

function storedBoxSize(source) {
  return parseMinPerBox(source?.minPerBox) || parseMinPerBox(source?.boxSize);
}

// 取出裝箱相關屬性；缺少的欄位依序由後面的來源補上
export function boxMeta(...sources) {
  const list = sources.filter(Boolean);
  const field = (key) => firstValue(...list.map((source) => source[key]));
  const categoryCode = String(firstValue(field("categoryCode"), field("category")) ?? "");
  const minPerBox = list.map(storedBoxSize).find((size) => size > 0) || 0;
  const boxSize = list.map((source) => parseMinPerBox(source.boxSize)).find((size) => size > 0) || minPerBox;
  return {
    categoryCode,
    category: String(firstValue(field("category"), categoryCode) ?? ""),
    minPerBox,
    boxSize,
    mergeGroup: String(firstValue(field("mergeGroup"), categoryCode) ?? ""),
  };
}

const PINEAPPLE_12_BOX_SIZE = 6;

function itemThreshold(item, fallback) {
  const name = cleanItemName(item.name).replace(/\s+/g, "");
  const pineapple = name.includes("鳳梨酥");
  const spec = specOf(name);
  if (pineapple && spec === 12) return PINEAPPLE_12_BOX_SIZE;

  const stored = storedBoxSize(item) || (hasOwnBoxSize(item) ? 0 : fallback);
  if (stored > 0) return stored;

  return pineapple ? 0 : SPEC_BOX_SIZE[spec] || 0;
}

function boxThreshold(items, owner) {
  if (!items.length) return 0;
  const fallback = storedBoxSize(owner);
  return Math.max(0, ...items.map((item) => itemThreshold(item, fallback)));
}

function hasOwnBoxSize(item) {
  return hasValue(item?.minPerBox) || hasValue(item?.boxSize);
}

export function recalculateStickerType(sticker) {
  const items = sticker?.items || [];
  const total = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const threshold = boxThreshold(items, sticker);
  const isFull = threshold > 0 && total >= threshold;
  const type = isFull ? "full" : "loose";
  return { ...sticker, isFull, type, zone: type, boxType: type };
}

function cloneItems(items) {
  return (items || [])
    .map((item, index) => ({
      ...item,
      isDefective: isDefectiveItem(item),
      name: String(item?.name || "").trim(),
      expiryDate: String(item?.expiryDate || ""),
      quantity: Math.max(0, Math.round(Number(item?.quantity) || 0)),
      index,
    }))
    .filter((item) => item.name && item.quantity > 0);
}

function toPlain(item, quantity, meta) {
  const { index, ...rest } = item;
  return {
    ...rest,
    ...boxMeta(rest, meta),
    name: item.name,
    expiryDate: item.expiryDate,
    quantity,
  };
}

export function packGroup(group) {
  const remaining = cloneItems(group?.items);
  if (remaining.length === 0) return [];
  const meta = boxMeta(group, { mergeGroup: group?.categoryCode || group?.id });
  const minPerBox = boxThreshold(remaining, group);
  const plain = (item, quantity) => toPlain(item, quantity, meta);

  if (minPerBox <= 0) {
    return [
      {
        boxType: "loose",
        items: remaining.map((item) => plain(item, item.quantity)),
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
      boxes.push({ boxType: "full", items: [plain(pure, minPerBox)] });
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
      boxItems.push(plain(donor, take));
      donor.quantity -= take;
      need -= take;
    }
    if (need > 0) break;
    boxes.push({ boxType: "full", items: boxItems });
  }

  const looseItems = remaining
    .filter((item) => item.quantity > 0)
    .sort((a, b) => a.index - b.index)
    .map((item) => plain(item, item.quantity));

  if (looseItems.length) boxes.push({ boxType: "loose", items: looseItems });
  return boxes;
}

export function packOrder(order) {
  const stickers = [];
  for (const group of order?.groups || []) {
    const packed = packGroup(group);
    const meta = boxMeta(group, { mergeGroup: group?.categoryCode || group?.id });
    packed.forEach((box, boxIndex) => {
      stickers.push(recalculateStickerType({
        // 散箱每個類別最多一張，id 不帶序號，數量修改後合併關係才不會失效
        id:
          box.boxType === "loose"
            ? `${order.id}:${group.id}:loose`
            : `${order.id}:${group.id}:full:${boxIndex}`,
        orderId: order.id,
        storeShortName: order.storeShortName || "",
        deliveryDate: order.deliveryDate || "",
        ...meta,
        items: box.items,
      }));
    });
  }
  return stickers;
}

const SNACK_KEYWORDS = [
  "鳳梨酥",
  "雪花餅",
  "雪Q餅",
  "綜合濃心捲",
  "花生濃心捲",
  "酥脆肉鬆捲",
  "咖啡牛軋餅",
  "香蔥牛軋餅",
  "椒麻牛軋餅",
  "杏仁千層秒殺酥",
];

export function isSnack(name) {
  // cleanItemName 會把全形 Ｑ 轉成半形 Q，並校正牛乳餅等錯字
  const text = cleanItemName(name).replace(/\s+/g, "").toUpperCase();
  return SNACK_KEYWORDS.some((keyword) => text.includes(keyword));
}

function normalizeStoreName(name) {
  return foldWidth(name).replace(/\s+/g, "").toUpperCase();
}

export function storeRank(name) {
  const index = STORE_ORDER.indexOf(normalizeStoreName(name));
  return index === -1 ? STORE_ORDER.length : index;
}

const nameCollator = new Intl.Collator("zh-Hant");

function compareText(a, b) {
  if (a === b) return 0;
  return nameCollator.compare(a, b) || (a < b ? -1 : 1);
}

function sortKey(sticker, index) {
  const firstName = sticker.items?.[0]?.name || "";
  const store = normalizeStoreName(sticker.storeShortName);
  // 0 零食、1 非零食、2 台中非零食
  const category = isSnack(firstName) ? 0 : store === "台中" ? 2 : 1;
  return {
    sticker,
    index,
    category,
    name: simplifyItemName(firstName),
    store,
    rank: storeRank(store),
  };
}

export function sortStickers(stickers) {
  return stickers
    .map(sortKey)
    .sort(
      (a, b) =>
        a.category - b.category ||
        compareText(a.name, b.name) ||
        a.rank - b.rank ||
        compareText(a.store, b.store) ||
        a.index - b.index
    )
    .map(({ sticker }) => sticker);
}

export function isPineappleCakeSticker(sticker) {
  return (sticker.items || []).some((item) =>
    cleanItemName(item.name).replace(/\s+/g, "").includes("鳳梨酥")
  );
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
