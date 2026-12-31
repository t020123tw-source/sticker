const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

const PROMPT = `你是叫貨單辨識器。只根據檔案（照片或 PDF）中「電腦列印」的內容輸出 JSON，不要輸出任何 JSON 以外的文字。

必須嚴格遵守：

0. 拆單規則：
- 檔案可能是單張照片，也可能是多頁 PDF，裡面可能包含多間門市的叫貨單。
- 每一間門市的每一張叫貨單輸出為 orders 陣列中的一筆 order。
- 同一張叫貨單跨頁延續時（同門市、同配送日期、明顯是續頁），合併成同一筆 order，不要重複輸出。
- 依檔案中出現的順序輸出。

1. 完全忽略所有手寫文字、打勾、劃掉、手寫效期或手寫數量修改，只讀取原本「電腦列印」的文字與數字。被劃掉的內容不要讀取。手寫新增或手寫改過的數字一律忽略，數量以電腦列印的原始數量為準。

2. 門市簡稱轉換規則：
- 包含「信義永春」、「信義」或「永春」-> 統一轉為 "松山"
- 包含「SOGO」或「ＳＯＧＯ」-> 統一轉為 "SOGO"
- 包含「西門」-> "西門"
- 包含「北車」-> "北車"
- 包含「三重」-> "三重"
- 包含「桃機」或「桃園機場」-> "桃機"
- 包含「101」-> "101"
- 包含「台中」或「臺中」-> "台中"
- 其他門市則去除代碼（如 S00004）與「門市」兩字。

3. 配送日期格式轉為 "M/D"（例如 2026/12/28 -> 12/28）。月份與日期不要補零。

4. 每個「合併裝箱類別」抓取最少一箱數量 minPerBox：
- 例如「最少21盒(一箱)」-> 21
- 若是「無限制」-> 0
- 若是「單一品項裝箱」-> 抓取右側列印的「每箱X盒」的 X，作為 minPerBox
- categoryCode 填該合併裝箱類別的代碼（例如 "21"）。同一類別的品項放在同一個 group。

5. 效期讀取規則：
- 只有門市為「台中」時，才需要讀取電腦列印的有效日期（例如 "2027/01/24"）。
- 若該品項沒有電腦列印效期，或門市不是台中，請一律回傳空字串 ""，絕對不要填入手寫內容或自行推測日期。

6. 回傳純 JSON，格式如下（即使只有一間門市，也要包在 orders 陣列內）：
{
  "orders": [
    {
      "storeShortName": "台中",
      "deliveryDate": "12/25",
      "groups": [
        {
          "categoryCode": "21",
          "minPerBox": 21,
          "items": [
            { "name": "鳳凰流心酥6入", "expiryDate": "2027/01/24", "quantity": 20 }
          ]
        }
      ]
    }
  ]
}

quantity 與 minPerBox 必須是數字（只有第 7 點的單片裝沒有列印數量時，quantity 可填 null）。不要省略有列印數量的品項。

7. 品項名稱清理規則：
- 例外：若原始品名包含「瑕疵盒」（例如「故宮宮廷寶盒(瑕疵盒)」），請務必保留「瑕疵盒」字樣，在清理後的品名最後加上「(瑕疵盒)」，例如「宮廷寶盒(瑕疵盒)」。不要把瑕疵盒標記刪掉。
- 除了上述「瑕疵盒」之外，移除商品名稱中所有半形括號 (...) 與全形括號 （...） 及其內部文字。
- 若括號未閉合，從第一個括號開始刪到名稱結尾。例如「滿心禮盒9入(鳳凰流心酥*3顆+巧克力流心酥*3顆+芋泥...」只回傳「滿心禮盒9入」。
- 若規格被誤判成「人」，例如 9人、6人、12人，請改成 9入、6入、12入。
- 常見錯字校正：「糕貴館禮」或「高貴館禮」一律改為「糕貴餡禮」；「宮廷賣盒」或「宮廷實盒」一律改為「宮廷寶盒」；「香蔥牛乳餅」一律改為「香蔥牛軋餅」，其他品名中的「牛乳餅」也一律改為「牛軋餅」（例如「咖啡牛乳餅」改為「咖啡牛軋餅」、「椒麻牛乳餅」改為「椒麻牛軋餅」）；「牛嘎」或「牛嘎餅」也一律改為「牛軋餅」（例如「咖啡牛嘎試吃50」改為「咖啡牛軋餅試吃」，50 填入 quantity）。
- 品名包含「宮廷寶盒」時（例如「故宮/101景觀台專用-宮廷寶盒」、「故宮/101觀景台專用-宮廷寶盒」、「故宮宮廷寶盒」，以及錯字校正後的宮廷寶盒），一律只回傳「宮廷寶盒」；若同時有瑕疵盒，回傳「宮廷寶盒(瑕疵盒)」。
- 品名包含「鳳翠」時（例如「故宮鳳翠流金」、「故宮鳳翠金」、「鳳翠金」、「鳳翠流金」，以及任何漏字或多了「故宮」前綴的寫法），一律只回傳「鳳翠流金」。不同門市或不同寫法都必須輸出同一個品名，不可各自保留原文。
- 以下零食請移除品名後面的規格字樣（如「12入」、「22片」、「/盒」）：雪花餅、綜合濃心捲、花生濃心捲、酥脆肉鬆捲、咖啡牛軋餅、香蔥牛軋餅、椒麻牛軋餅、秒殺酥。例如「雪花餅12入」改為「雪花餅」、「綜合濃心捲12入/盒」改為「綜合濃心捲」、「杏仁千層秒殺酥22片/盒」改為「秒殺酥」。
- 「杏仁千層秒殺酥」一律簡化為「秒殺酥」。
- 單片裝改名為試吃：「雪花餅單片」（含「雪花餅單片50」等寫法）一律改為「雪花餅試吃」，「咖啡牛軋餅單片」（含「咖啡牛軋餅單片50」等寫法）一律改為「咖啡牛軋餅試吃」。品名不要附上數字，片數填在 quantity；若該列完全沒有列印數量，quantity 填 null。原本就寫「試吃」的品項（例如「雪花餅試吃50」）也適用同樣規則，務必保留「試吃」字樣，即使寫在括號內（例如「雪花餅(試吃50)」改為「雪花餅試吃」）。單片／試吃與盒裝是不同品項，不可合併。
- 鳳梨酥（如「黃金鳳梨酥8入」、「黃金鳳梨酥12入」）及其他禮盒的「6入」、「9入」、「12入」等規格必須保留，不可刪除。
- 品名包含「人氣餡禮12入」時（例如「人氣餡禮12入年年過年上蓋」、「人氣餡禮12入-羊年過年上蓋」、「人氣餡禮12入-一般上蓋」），一律只回傳「人氣餡禮12入」。

8. 「椒麻」與「香蔥」防呆（這兩個字很容易看錯，請特別仔細）：
- 「椒麻牛軋餅」與「香蔥牛軋餅」是兩個完全不同的商品，絕對不可混為同一品項。
- 辨識品名前兩個字時，務必逐字核對原始字形。看到「椒麻」（「椒」、「麻」）或任何像「椒、麻、辣」的字樣，一律輸出「椒麻牛軋餅」，絕對不要誤讀成「香蔥牛軋餅」。
- 只有前兩個字確實是「香蔥」（「香」、「蔥」）時，才輸出「香蔥牛軋餅」。
- 同一張單據上若同時或分別出現「香蔥牛軋餅」與「椒麻牛軋餅」，必須各自獨立保留、各自輸出數量，禁止合併成同一個品項。`;

const ALLOWED_MIME = /^(image\/(png|jpe?g|webp|heic|heif)|application\/pdf)$/i;

function send(res, status, data) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8") || "{}");
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  if (req.body && typeof req.body === "object") return req.body;
  return {};
}

function foldWidth(text) {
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

// 單片 / 試吃裝：品名統一成「○○試吃」，與前端 packing.js 的規則一致
const TRIAL_PACK = /(雪花餅|雪Q餅|咖啡牛軋餅)[\s\S]*?(?:單片|試吃)[\s\S]*$/i;
// 「試吃」寫在品名前面的寫法，例如 試吃雪花餅50
const TRIAL_PREFIX = /(?:單片|試吃)裝?[\s\-_/*:]*([\s\S]*?)(雪花餅|雪Q餅|咖啡牛軋餅)[\s\S]*$/i;
const DEFAULT_TRIAL_QUANTITY = 50;

function cleanItemName(name) {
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
  return text || (/瑕\s*疵\s*盒/.test(String(name || "")) ? "瑕疵盒" : text);
}


function normalizeStore(raw) {
  const name = foldWidth(raw).replace(/\s+/g, "");
  if (!name) return "";
  if (name.includes("信義永春") || name.includes("信義") || name.includes("永春")) return "松山";
  if (name.toUpperCase().includes("SOGO")) return "SOGO";
  if (name.includes("西門")) return "西門";
  if (name.includes("北車")) return "北車";
  if (name.includes("三重")) return "三重";
  if (name.includes("桃機") || name.includes("桃園機場")) return "桃機";
  if (name.includes("101")) return "101";
  if (name.includes("台中") || name.includes("臺中")) return "台中";
  return name.replace(/S\d+/gi, "").replace(/門市/g, "").trim();
}

function normalizeDeliveryDate(raw) {
  const text = foldWidth(raw).trim();
  const full = text.match(/(\d{4})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
  if (full) return `${Number(full[2])}/${Number(full[3])}`;
  const monthDay = text.match(/(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
  if (monthDay) return `${Number(monthDay[1])}/${Number(monthDay[2])}`;
  return text;
}

function normalizeExpiry(store, raw) {
  if (store !== "台中") return "";
  const text = foldWidth(raw).trim();
  if (!text) return "";
  const match = text.match(/(\d{4})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
  if (!match) return "";
  return `${match[1]}/${match[2].padStart(2, "0")}/${match[3].padStart(2, "0")}`;
}

function normalizeMinPerBox(raw) {
  if (typeof raw === "string" && raw.includes("無限制")) return 0;
  const match = String(raw ?? "").match(/\d+/);
  if (!match) return 0;
  return Number(match[0]);
}

function normalizeQuantity(raw) {
  const n = Number(String(raw ?? "").replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}

function itemQuantity(item) {
  const raw = item?.quantity;
  const missing = raw === null || raw === undefined || raw === "";
  if (missing && TRIAL_PACK.test(cleanItemName(item?.name))) {
    const match = foldWidth(item.name).match(/(?:單片|試吃)\D{0,8}(\d+)/);
    return match ? Number(match[1]) : DEFAULT_TRIAL_QUANTITY;
  }
  return normalizeQuantity(raw);
}

function normalizeOrder(source) {
  const storeShortName = normalizeStore(source.storeShortName);
  const groups = Array.isArray(source.groups) ? source.groups : [];
  return {
    storeShortName,
    deliveryDate: normalizeDeliveryDate(source.deliveryDate),
    groups: groups.map((group) => ({
      categoryCode: String(group?.categoryCode ?? "").trim(),
      minPerBox: normalizeMinPerBox(group?.minPerBox),
      items: (Array.isArray(group?.items) ? group.items : []).map((item) => ({
        isDefective: item?.isDefective === true || /瑕\s*疵\s*盒/.test(String(item?.name || "")),
        name: cleanItemName(item?.name),
        expiryDate: normalizeExpiry(storeShortName, item?.expiryDate),
        quantity: itemQuantity(item),
      })),
    })),
  };
}

function normalizeOrders(parsed) {
  let list;
  if (Array.isArray(parsed?.orders)) list = parsed.orders;
  else if (Array.isArray(parsed)) list = parsed;
  else if (parsed && typeof parsed === "object") list = [parsed];
  else list = [];

  return list
    .filter((order) => order && typeof order === "object")
    .map(normalizeOrder)
    .filter((order) => order.storeShortName || order.groups.some((group) => group.items.length));
}

function parseModelJson(text) {
  const trimmed = String(text || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}

function scrub(text) {
  return String(text || "")
    .replace(/key=[^&\s"]+/gi, "key=***")
    .slice(0, 500);
}

const RETRY_DELAYS_MS = [1500, 3000, 5000];
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(status, detail) {
  if (RETRYABLE_STATUS.has(status)) return true;
  return status >= 500 && /high demand|overloaded|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(detail);
}

async function callGemini(apiKey, body) {
  for (let attempt = 0; ; attempt += 1) {
    const canRetry = attempt < RETRY_DELAYS_MS.length;
    let response;
    try {
      response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
      });
    } catch (error) {
      if (!canRetry) throw error;
      await wait(RETRY_DELAYS_MS[attempt]);
      continue;
    }

    if (response.ok) return { ok: true, data: await response.json() };

    const detail = await response.text().catch(() => "");
    if (!canRetry || !isRetryable(response.status, detail)) {
      return { ok: false, status: response.status, detail };
    }
    await wait(RETRY_DELAYS_MS[attempt]);
  }
}

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "4.5mb",
    },
  },
};

export const maxDuration = 60;

export default async function handler(req, res) {
  if (req.method === "GET") {
    send(res, 200, { ok: true });
    return;
  }

  if (req.method !== "POST") {
    send(res, 405, { error: "只接受 POST" });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      send(res, 500, { error: "尚未設定環境變數 GEMINI_API_KEY" });
      return;
    }

    const body = readJsonBody(req);
    const mimeType = String(body.mimeType || "image/jpeg").toLowerCase();
    const imageBase64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "");
    if (!imageBase64) {
      send(res, 400, { error: "缺少檔案內容" });
      return;
    }
    if (!ALLOWED_MIME.test(mimeType)) {
      send(res, 415, { error: `不支援的檔案格式：${mimeType}（請上傳圖片或 PDF）` });
      return;
    }
    // Vercel Function 請求上限 4.5MB，base64 會膨脹約 4/3
    if (imageBase64.length > 4_300_000) {
      send(res, 413, { error: "檔案太大（上限約 3MB），請拆成較少頁數的 PDF 或壓縮後再上傳。" });
      return;
    }

    // 規格中的 response_mime_type；Gemini REST 的 JSON 欄位名稱是 responseMimeType。
    const requestedGenerationConfig = {
      response_mime_type: "application/json",
      temperature: 0.1,
    };
    const generationConfig = {
      responseMimeType: requestedGenerationConfig.response_mime_type,
      temperature: requestedGenerationConfig.temperature,
    };

    const result = await callGemini(
      apiKey,
      JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: PROMPT },
              { inlineData: { mimeType, data: imageBase64 } },
            ],
          },
        ],
        generationConfig,
      })
    );

    if (!result.ok) {
      send(res, 502, {
        error: `Gemini 辨識失敗（${result.status}）`,
        detail: scrub(result.detail),
      });
      return;
    }

    const data = result.data;
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || "")
      .join("")
      .trim();
    if (!text) {
      const reason =
        data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || "沒有回傳內容";
      send(res, 502, { error: `沒有辨識結果（${reason}）` });
      return;
    }

    let parsed;
    try {
      parsed = parseModelJson(text);
    } catch {
      send(res, 502, { error: "辨識結果不是有效的 JSON", detail: scrub(text) });
      return;
    }

    const orders = normalizeOrders(parsed);
    if (!orders.length) {
      send(res, 422, { error: "檔案中找不到可辨識的叫貨單" });
      return;
    }
    send(res, 200, { orders });
  } catch (error) {
    send(res, 500, { error: error.message || "辨識服務發生錯誤" });
  }
}
