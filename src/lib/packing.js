export const STORE_ORDER = ["松山", "SOGO", "西門", "北車", "101", "桃機", "台中"];

export function foldWidth(text) {
  return String(text || "")
    .replace(/\u3000/g, " ")
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

const SPEC_FREE_SNACK =
  /(雪花餅|綜合濃心捲|花生濃心捲|酥脆肉鬆捲|咖啡牛軋餅|香蔥牛軋餅|椒麻牛軋餅|秒殺酥)([\s\S]*)$/;

function stripSnackSpec(text) {
  return text.replace(SPEC_FREE_SNACK, (_, core, rest) => {
    const kept = rest
      .replace(/[\s\-_/]*\d+\s*[入片](?:\s*\/?\s*盒裝?)?/g, "")
      .replace(/\s*\/\s*盒裝?/g, "");
    return core + kept;
  });
}

// 單片 / 試吃裝：品名統一成「○○試吃」，貼紙上直接接數量（例如 雪花餅試吃50）
const TRIAL_PACK = /(雪花餅|雪Q餅|咖啡牛軋餅)[\s\S]*?(?:單片|試吃)[\s\S]*$/i;
// 「試吃」寫在品名前面的寫法，例如 試吃雪花餅50
const TRIAL_PREFIX = /(?:單片|試吃)裝?[\s\-_/*:]*([\s\S]*?)(雪花餅|雪Q餅|咖啡牛軋餅)[\s\S]*$/i;
const DEFAULT_TRIAL_QUANTITY = 50;

export function isTrialItem(name) {
  return TRIAL_PACK.test(cleanItemName(name));
}

// 數量欄有值就用數量欄；沒有時取品名裡的數字（單片50），再沒有就預設 50
export function itemQuantity(item) {
  const raw = item?.quantity;
  if ((raw === null || raw === undefined || raw === "") && isTrialItem(item?.name)) {
    const match = foldWidth(item.name).match(/(?:單片|試吃)\D{0,8}(\d+)/);
    return match ? Number(match[1]) : DEFAULT_TRIAL_QUANTITY;
  }
  return Math.max(0, Math.round(Number(raw) || 0));
}

export function hasDefectMark(name) {
  return /瑕\s*疵\s*盒/.test(String(name || ""));
}

export function isDefectiveItem(item) {
  return item?.isDefective === true || hasDefectMark(item?.name);
}

export function cleanItemName(name) {
  let text = foldWidth(name).trim();
  // 括號內容會被移除，先記住裡面是否標示試吃，例如 雪花餅(試吃50)
  const trialInBrackets = /[（(][^）)]*試吃/.test(text);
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
  // 牛嘎、牛嘎餅、漏字的牛軋 → 牛軋餅（牛軋糖除外）
  text = text.replace(/牛[嘎軋](?!\s*糖)(?:\s*餅)?/g, "牛軋餅");
  text = text.replace(/杏仁千層\s*秒殺酥/g, "秒殺酥");
  text = text.replace(/瑕\s*疵\s*盒/g, "");
  if (/宮\s*廷\s*寶\s*盒/.test(text)) return "宮廷寶盒";
  // 故宮鳳翠流金、故宮鳳翠金、鳳翠金等漏字或加字，一律統一成鳳翠流金
  if (/鳳\s*翠/.test(text)) return "鳳翠流金";
  if (/人\s*氣\s*餡\s*禮\s*12入/.test(text)) return "人氣餡禮12入";
  text = stripSnackSpec(text);
  if (trialInBrackets) text = text.replace(/(雪花餅|雪Q餅|咖啡牛軋餅)/i, "$1試吃");
  text = TRIAL_PACK.test(text)
    ? text.replace(TRIAL_PACK, "$1試吃")
    : text.replace(TRIAL_PREFIX, "$1$2試吃");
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
const COFFEE_NOUGAT_BOX_SIZE = 24;

// 咖啡牛軋餅盒裝（不含單片 / 試吃）
function isCoffeeNougatBox(name) {
  return cleanItemName(name).replace(/\s+/g, "").includes("咖啡牛軋餅") && !isTrialItem(name);
}

function itemThreshold(item, fallback) {
  // 試吃裝不裝箱；咖啡牛軋餅固定 24，兩者都不採用辨識到的箱入數
  if (isTrialItem(item.name)) return 0;
  if (isCoffeeNougatBox(item.name)) return COFFEE_NOUGAT_BOX_SIZE;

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
  // 試吃片數不算進滿箱盒數
  const total = items.reduce(
    (sum, item) => sum + (isTrialItem(item.name) ? 0 : Number(item.quantity) || 0),
    0
  );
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
      quantity: itemQuantity(item),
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

// 咖啡牛軋餅與試吃裝各自成組，不與同類別的其他品項混裝，也不影響其他品項的箱入數
function splitSpecialGroups(group) {
  const rest = [];
  const coffee = [];
  const trials = [];
  for (const item of group?.items || []) {
    if (isTrialItem(item?.name)) trials.push(item);
    else if (isCoffeeNougatBox(item?.name)) coffee.push(item);
    else rest.push(item);
  }
  const part = (suffix, items, size) => ({
    ...group,
    id: `${group.id}:${suffix}`,
    items,
    minPerBox: size,
    boxSize: size,
  });
  return [
    ...(rest.length ? [{ ...group, items: rest }] : []),
    ...(coffee.length ? [part("coffee", coffee, COFFEE_NOUGAT_BOX_SIZE)] : []),
    ...trials.map((item, index) => part(`trial${index}`, [item], 0)),
  ];
}

export function packOrder(order) {
  const stickers = [];
  for (const group of (order?.groups || []).flatMap(splitSpecialGroups)) {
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

// 零食白名單，同時也是列印勾選框的清單；defaultPrint 為開啟網頁時的預設勾選，
// trial 為試吃裝專用，與同名盒裝各自獨立
export const SNACK_CATEGORIES = [
  { id: "pineapple", label: "鳳梨酥", keywords: ["鳳梨酥"], defaultPrint: false, showExpiry: true },
  { id: "snowflake", label: "雪花餅", keywords: ["雪花餅", "雪Q餅"], defaultPrint: false, showExpiry: true },
  { id: "coffee-nougat-trial", label: "咖啡牛軋餅試吃50", keywords: ["咖啡牛軋餅"], trial: true, defaultPrint: false },
  { id: "snowflake-trial", label: "雪花餅試吃50", keywords: ["雪花餅", "雪Q餅"], trial: true, defaultPrint: false, showExpiry: true },
  { id: "mixed-roll", label: "綜合濃心捲", keywords: ["綜合濃心捲"], defaultPrint: true },
  { id: "peanut-roll", label: "花生濃心捲", keywords: ["花生濃心捲"], defaultPrint: true },
  { id: "floss-roll", label: "酥脆肉鬆捲", keywords: ["酥脆肉鬆捲"], defaultPrint: true },
  { id: "coffee-nougat", label: "咖啡牛軋餅", keywords: ["咖啡牛軋餅"], defaultPrint: true },
  { id: "scallion-nougat", label: "香蔥牛軋餅", keywords: ["香蔥牛軋餅"], defaultPrint: true },
  { id: "pepper-nougat", label: "椒麻牛軋餅", keywords: ["椒麻牛軋餅"], defaultPrint: true },
  { id: "almond-crisp", label: "秒殺酥", keywords: ["秒殺酥"], defaultPrint: true },
];

export function snackCategory(name) {
  // cleanItemName 會把全形 Ｑ 轉成半形 Q，並校正牛乳餅等錯字
  const text = cleanItemName(name).replace(/\s+/g, "").toUpperCase();
  // 先判斷是否為試吃，試吃只比對試吃勾選框，盒裝只比對盒裝勾選框
  const isTrial = isTrialItem(name);
  return SNACK_CATEGORIES.find(
    ({ keywords, trial = false }) =>
      trial === isTrial && keywords.some((keyword) => text.includes(keyword))
  );
}

// 零食分類：勾選框品項，加上宮廷寶盒、鳳翠流金（這兩項沒有勾選框，一律列印）
const EXTRA_SNACK = ["宮廷寶盒", "鳳翠流金"];

export function isSnack(name) {
  if (snackCategory(name)) return true;
  const text = cleanItemName(name).replace(/\s+/g, "");
  return EXTRA_SNACK.some((keyword) => text.includes(keyword));
}

export function defaultSnackPrint() {
  return Object.fromEntries(SNACK_CATEGORIES.map(({ id, defaultPrint }) => [id, defaultPrint]));
}

// 貼紙內只要有任一零食未勾選，整張就不列印
export function shouldPrintSticker(sticker, snackPrint) {
  return (sticker.items || []).every((item) => {
    const category = snackCategory(item.name);
    return !category || snackPrint[category.id];
  });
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

// 排序用品名：去掉數量與殘留的「/盒」，同名商品才會歸成一組。
// 6入／9入／12入會保留，因為那是不同品項。
function sortItemName(name) {
  return simplifyItemName(name)
    .replace(/[*×xX]\d+$/g, "")
    .replace(/[/／]盒裝?$/g, "");
}

// 禮盒子分類：所有 6入 排完才排 9入，依此類推。零食不使用這一層。
function giftSpecRank(name) {
  const text = cleanItemName(name).replace(/\s+/g, "");
  // 糕貴、金羊尊榮、三陽開泰優先於入數，避免「糕貴餡禮9入」被分進 9入
  if (text.includes("糕貴")) return 3;
  if (text.includes("金羊尊榮") || text.includes("三陽開泰")) return 4;
  if (/(?:^|[^\d])6入/.test(text)) return 0;
  if (/(?:^|[^\d])9入/.test(text)) return 1;
  if (/(?:^|[^\d])12入/.test(text)) return 2;
  return 5;
}

// 單顆、單片、試吃：看清理後的品名，也看清理前的原文（括號裡的字樣清理後會消失）
function isPieceItem(name) {
  const raw = foldWidth(name).replace(/\s+/g, "");
  const cleaned = cleanItemName(name).replace(/\s+/g, "");
  return /單顆|單片|試吃/.test(raw) || /單顆|單片|試吃/.test(cleaned);
}

function sortKey(sticker, index) {
  // 合併貼紙一律以第一個品項決定分類與排序
  const firstName = sticker.items?.[0]?.name || "";
  const store = normalizeStoreName(sticker.storeShortName);
  // 0 所有門市的單顆／單片／試吃（含台中）
  // 1 所有門市的零食（含宮廷寶盒、鳳翠流金、台中零食；不含單顆／單片／試吃）
  // 2 非台中門市的餅類／禮盒
  // 3 台中門市的餅類／禮盒
  const category = isPieceItem(firstName) ? 0 : isSnack(firstName) ? 1 : store === "台中" ? 3 : 2;
  return {
    sticker,
    index,
    category,
    spec: category < 2 ? 0 : giftSpecRank(firstName),
    name: sortItemName(firstName),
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
        a.spec - b.spec ||
        compareText(a.name, b.name) ||
        a.rank - b.rank ||
        compareText(a.store, b.store) ||
        a.index - b.index
    )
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
