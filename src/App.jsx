import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import StickerCard from "./components/StickerCard.jsx";
import StoreBoard from "./components/StoreBoard.jsx";
import { ACCEPT, fileToPayload, isPdfFile, isSupportedFile } from "./lib/imageFile.js";
import { applyMerges, mergeManyStickers, mergeStickers, splitSticker } from "./lib/merges.js";
import { hydrateOrder, uid } from "./lib/orders.js";
import {
  SNACK_CATEGORIES,
  buildBaseStickers,
  defaultSnackPrint,
  shouldPrintSticker,
  sortStickers,
} from "./lib/packing.js";

function ordersFromResponse(data) {
  if (Array.isArray(data?.orders)) return data.orders;
  if (data && typeof data === "object" && Array.isArray(data.groups)) return [data];
  return [];
}

const MAX_CONCURRENT = 2;

function createQueue() {
  return { waiting: [], active: new Map(), done: 0, total: 0 };
}

export default function App() {
  const [orders, setOrders] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [merges, setMerges] = useState([]);
  const [snackPrint, setSnackPrint] = useState(defaultSnackPrint);
  const runRef = useRef(0);
  const queueRef = useRef(createQueue());
  const baseStickers = useMemo(() => buildBaseStickers(orders), [orders]);
  const stickers = useMemo(
    () => sortStickers(applyMerges(baseStickers, merges)),
    [baseStickers, merges]
  );
  const printStickers = useMemo(
    () => stickers.filter((sticker) => shouldPrintSticker(sticker, snackPrint)),
    [stickers, snackPrint]
  );
  const excludedCount = stickers.length - printStickers.length;
  const printIndex = useMemo(
    () => new Map(printStickers.map((sticker, index) => [sticker.id, index])),
    [printStickers]
  );
  const fullCount = stickers.filter((sticker) => sticker.zone === "full").length;
  const mergedCount = stickers.filter((sticker) => sticker.merged).length;
  const readyOrders = orders.filter((order) => !order.pending && !order.error);
  const failedOrders = orders.filter((order) => order.error);
  const storeCount = new Set(readyOrders.map((order) => order.storeShortName || "未填門市")).size;

  useEffect(() => {
    const prevent = (event) => event.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  function handleMerge(sourceId, targetId) {
    setMerges((current) => mergeStickers(current, sourceId, targetId));
  }

  function handleMergeMany(ids) {
    setMerges((current) => mergeManyStickers(current, ids));
  }

  function handleUnmerge(stickerId) {
    setMerges((current) => splitSticker(current, stickerId));
  }

  async function handlePrint() {
    try {
      await document.fonts?.ready;
    } catch {
      // 字型載入失敗時仍以備用字型列印
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.print();
  }

  function syncQueue() {
    const queue = queueRef.current;
    const active = [...queue.active.values()];
    if (!active.length && !queue.waiting.length) {
      queue.done = 0;
      queue.total = 0;
      setAnalyzing(false);
      setProgress(null);
      return;
    }
    const files = active.map((job) => job.file);
    setAnalyzing(true);
    setProgress({
      done: queue.done,
      total: queue.total,
      fileName: files.map((file) => file.name).join("、"),
      isPdf: files.some(isPdfFile),
    });
  }

  async function analyzeJob(job, myRun) {
    const { id: placeholderId, file } = job;
    try {
      const payload = await fileToPayload(file);
      const response = await fetch("/api/analyze-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = data.detail ? `：${data.detail}` : "";
        throw new Error(`${data.error || `辨識失敗（${response.status}）`}${detail}`);
      }
      const recognized = ordersFromResponse(data);
      if (!recognized.length) throw new Error("檔案中找不到可辨識的叫貨單");
      if (runRef.current !== myRun) return;
      const hydrated = recognized.map((order, orderIndex) =>
        hydrateOrder(
          order,
          recognized.length > 1 ? `${file.name}（${orderIndex + 1}/${recognized.length}）` : file.name
        )
      );
      setOrders((current) =>
        current.flatMap((order) => (order.id === placeholderId ? hydrated : [order]))
      );
    } catch (error) {
      if (runRef.current !== myRun) return;
      setOrders((current) =>
        current.map((order) =>
          order.id === placeholderId
            ? { ...order, pending: false, error: error.message || "辨識失敗" }
            : order
        )
      );
    }
  }

  function pumpQueue() {
    const queue = queueRef.current;
    const myRun = runRef.current;
    while (queue.active.size < MAX_CONCURRENT && queue.waiting.length) {
      const job = queue.waiting.shift();
      queue.active.set(job.id, job);
      analyzeJob(job, myRun).finally(() => {
        if (runRef.current !== myRun) return;
        queue.active.delete(job.id);
        queue.done += 1;
        pumpQueue();
      });
    }
    syncQueue();
  }

  function enqueue(jobs) {
    const queue = queueRef.current;
    queue.waiting.push(...jobs);
    queue.total += jobs.length;
    pumpQueue();
  }

  function handleFiles(fileList) {
    const files = [...fileList].filter(isSupportedFile);
    if (!files.length || analyzing) return;

    const queued = files.map((file) => ({
      id: uid("pending"),
      fileName: file.name,
      file,
      pending: true,
      storeShortName: "",
      deliveryDate: "",
      groups: [],
    }));
    setOrders((current) => [...current, ...queued]);
    enqueue(queued.map(({ id, file }) => ({ id, file })));
  }

  function retryOrder(order) {
    const queue = queueRef.current;
    if (!order.file || queue.active.has(order.id) || queue.waiting.some((job) => job.id === order.id)) {
      return;
    }
    setOrders((current) =>
      current.map((item) => (item.id === order.id ? { ...item, pending: true, error: "" } : item))
    );
    enqueue([{ id: order.id, file: order.file }]);
  }

  function resetAll() {
    runRef.current += 1;
    queueRef.current = createQueue();
    setAnalyzing(false);
    setProgress(null);
    setMerges([]);
    setOrders([]);
  }

  return (
    <div className="min-h-screen bg-paper text-stone-900">
      <header className="no-print border-b border-stone-200/80 bg-white/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-4 sm:px-6 lg:max-w-[1480px]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-base font-black text-white shadow-sm">
            三統
          </div>
          <div>
            <h1 className="text-xl font-black leading-tight tracking-wide sm:text-2xl">三統好食品</h1>
            <p className="text-sm font-medium text-stone-500">上傳叫貨單，自動產生裝箱貼紙</p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:max-w-[1480px]">
        <section className="no-print mb-6">
          <label
            className={`block cursor-pointer rounded-3xl border-2 border-dashed px-5 py-10 text-center transition sm:py-12 ${
              dragging
                ? "border-amber-400 bg-amber-50"
                : "border-stone-300 bg-white hover:border-stone-400 hover:bg-stone-50"
            } ${analyzing ? "pointer-events-none opacity-60" : ""}`}
            onDragEnter={() => setDragging(true)}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              setDragging(false);
              handleFiles(event.dataTransfer.files);
            }}
          >
            <input
              type="file"
              multiple
              accept={ACCEPT}
              className="sr-only"
              disabled={analyzing}
              onChange={(event) => {
                handleFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-xl text-white">
              ↑
            </span>
            <span className="block text-lg font-black sm:text-xl">拖曳或點擊上傳叫貨單照片或 PDF</span>
            <span className="mt-2 block text-sm font-medium text-stone-500">
              可一次選多個檔案，或多頁多門市 PDF 自動拆單
            </span>
          </label>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            {progress ? (
              <div className="card min-w-0 flex-1 px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-bold">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
                  辨識中... 已完成 {progress.done} / {progress.total} 個檔案
                </p>
                <p className="mt-1 truncate text-xs font-medium text-stone-500">
                  {progress.fileName}
                  {progress.isPdf ? "（PDF 多頁辨識需要較久）" : ""}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all"
                    style={{ width: `${((progress.done + 0.5) / progress.total) * 100}%` }}
                  />
                </div>
              </div>
            ) : analyzing ? (
              <p className="text-sm font-bold text-stone-600">辨識中...</p>
            ) : readyOrders.length ? (
              <p className="text-sm font-bold text-emerald-700">已成功辨識 {storeCount} 間門市</p>
            ) : failedOrders.length ? (
              <p className="text-sm font-bold text-red-700">辨識失敗，請按「重試這張」再試一次</p>
            ) : (
              <p className="text-sm font-medium text-stone-500">上傳後會自動辨識並產生貼紙</p>
            )}

            {orders.length ? (
              <button type="button" className="btn btn-danger ml-auto" onClick={resetAll}>
                清空清單 / 重新上傳
              </button>
            ) : null}
          </div>

          {failedOrders.length ? (
            <div className="mt-3 space-y-2">
              {failedOrders.map((order) => (
                <div key={order.id} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <p className="min-w-0 flex-1 break-words rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                    {order.fileName ? `${order.fileName}：` : ""}
                    {order.error}
                  </p>
                  {order.file ? (
                    <button type="button" className="btn shrink-0" onClick={() => retryOrder(order)}>
                      重試這張
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>

        <main>
          <div className="card no-print mb-5 flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="mr-auto">
              <p className="text-sm font-bold">
                共 {stickers.length} 張貼紙
                <span className="ml-2 font-medium text-stone-500">
                  滿箱 {fullCount} · 零數 {stickers.length - fullCount}
                  {mergedCount ? `（其中合併 ${mergedCount}）` : ""}
                </span>
                {excludedCount ? (
                  <span className="ml-2 font-bold text-amber-700">
                    實際列印 {printStickers.length} 張（未勾選零食 {excludedCount} 張不列印）
                  </span>
                ) : null}
              </p>
              <p className="text-xs font-medium text-stone-400">
                標籤 7cm × 5cm · 列印先排單顆／單片／試吃，再排零食，禮盒依 6入、9入、12入，同品名依門市順序，台中禮盒排最後
              </p>
            </div>
            <div className="no-print flex w-full flex-wrap items-center gap-x-4 gap-y-3 border-t border-stone-100 pt-3">
              <fieldset className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-3 gap-y-2">
                <legend className="sr-only">選擇要列印的零食</legend>
                <span aria-hidden="true" className="text-xs font-bold text-stone-400">
                  列印零食
                </span>
                {SNACK_CATEGORIES.map(({ id, label }) => (
                  <label
                    key={id}
                    className="flex cursor-pointer select-none items-center gap-1.5 whitespace-nowrap text-sm font-bold text-stone-700"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-amber-600"
                      checked={snackPrint[id]}
                      onChange={(event) => {
                        const { checked } = event.target;
                        setSnackPrint((current) => ({ ...current, [id]: checked }));
                      }}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <button
                type="button"
                className="btn btn-primary"
                disabled={printStickers.length === 0}
                onClick={handlePrint}
              >
                一鍵列印全部門市（已排序）
              </button>
            </div>
          </div>

          {stickers.length === 0 ? (
            <p className="no-print rounded-2xl border-2 border-dashed border-stone-300 px-4 py-12 text-center text-sm font-medium text-stone-500">
              {analyzing ? "辨識完成後，貼紙會直接出現在這裡。" : "上傳叫貨單後，貼紙會出現在這裡。"}
            </p>
          ) : (
            <StoreBoard
              stickers={stickers}
              printIndex={printIndex}
              onMerge={handleMerge}
              onMergeMany={handleMergeMany}
              onUnmerge={handleUnmerge}
            />
          )}

          {/* 直接掛在 body 下，列印時不受任何外層容器的邊距、高度或換頁影響 */}
          {createPortal(
            <div className="print-root">
              {printStickers.map((sticker) => (
                <StickerCard key={sticker.id} sticker={sticker} />
              ))}
            </div>,
            document.body
          )}

          <p className="no-print mt-4 text-xs font-medium text-stone-400">
            每張貼紙印成一頁 7cm × 5cm。列印時請選標籤機、紙張 7×5cm、邊界「無」、縮放 100%，並關閉頁首頁尾。
          </p>
        </main>
      </div>
    </div>
  );
}
