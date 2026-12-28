import { useEffect, useMemo, useRef, useState } from "react";
import StickerCard from "./components/StickerCard.jsx";
import StoreBoard from "./components/StoreBoard.jsx";
import { ACCEPT, fileToPayload, isPdfFile, isSupportedFile } from "./lib/imageFile.js";
import { applyMerges, mergeStickers, undoLastMerge } from "./lib/merges.js";
import { hydrateOrder, uid } from "./lib/orders.js";
import { buildBaseStickers, sortStickers } from "./lib/packing.js";

function ordersFromResponse(data) {
  if (Array.isArray(data?.orders)) return data.orders;
  if (data && typeof data === "object" && Array.isArray(data.groups)) return [data];
  return [];
}

export default function App() {
  const [orders, setOrders] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [merges, setMerges] = useState([]);
  const runRef = useRef(0);
  const baseStickers = useMemo(() => buildBaseStickers(orders), [orders]);
  const stickers = useMemo(
    () => sortStickers(applyMerges(baseStickers, merges)),
    [baseStickers, merges]
  );
  const printIndex = useMemo(
    () => new Map(stickers.map((sticker, index) => [sticker.id, index])),
    [stickers]
  );
  const fullCount = stickers.filter((sticker) => sticker.boxType === "full").length;
  const mergedCount = stickers.filter((sticker) => sticker.boxType === "merged").length;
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

  function handleUnmerge(mergeId) {
    const aliveIds = new Set(baseStickers.map((sticker) => sticker.id));
    setMerges((current) => undoLastMerge(current, mergeId, aliveIds));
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

  async function handleFiles(fileList) {
    const files = [...fileList].filter(isSupportedFile);
    if (!files.length || analyzing) return;

    const myRun = ++runRef.current;
    const queued = files.map((file) => ({
      id: uid("pending"),
      fileName: file.name,
      pending: true,
      storeShortName: "",
      deliveryDate: "",
      groups: [],
    }));
    setOrders((current) => [...current, ...queued]);
    setAnalyzing(true);

    try {
      for (let index = 0; index < files.length; index += 1) {
        if (runRef.current !== myRun) return;
        const file = files[index];
        const placeholderId = queued[index].id;
        setProgress({
          current: index + 1,
          total: files.length,
          fileName: file.name,
          isPdf: isPdfFile(file),
        });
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
    } finally {
      if (runRef.current === myRun) {
        setAnalyzing(false);
        setProgress(null);
      }
    }
  }

  function resetAll() {
    runRef.current += 1;
    setAnalyzing(false);
    setProgress(null);
    setMerges([]);
    setOrders([]);
  }

  return (
    <div className="min-h-screen bg-paper text-stone-900">
      <header className="no-print border-b border-stone-200/80 bg-white/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-4 sm:px-6">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-base font-black text-white shadow-sm">
            三統
          </div>
          <div>
            <h1 className="text-xl font-black leading-tight tracking-wide sm:text-2xl">三統好食品</h1>
            <p className="text-sm font-medium text-stone-500">上傳叫貨單，自動產生裝箱貼紙</p>
          </div>
        </div>
      </header>

      <div className="screen-layout mx-auto max-w-6xl px-4 py-5 sm:px-6">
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
                  辨識中... 第 {progress.current} / {progress.total} 個檔案
                </p>
                <p className="mt-1 truncate text-xs font-medium text-stone-500">
                  {progress.fileName}
                  {progress.isPdf ? "（PDF 多頁辨識需要較久）" : ""}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all"
                    style={{ width: `${((progress.current - 0.5) / progress.total) * 100}%` }}
                  />
                </div>
              </div>
            ) : analyzing ? (
              <p className="text-sm font-bold text-stone-600">辨識中...</p>
            ) : readyOrders.length ? (
              <p className="text-sm font-bold text-emerald-700">已成功辨識 {storeCount} 間門市</p>
            ) : failedOrders.length ? (
              <p className="text-sm font-bold text-red-700">辨識失敗，請重新上傳</p>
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
                <p key={order.id} className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                  {order.fileName ? `${order.fileName}：` : ""}
                  {order.error}
                </p>
              ))}
            </div>
          ) : null}
        </section>

        <main className="print-area">
          <div className="card no-print mb-5 flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="mr-auto">
              <p className="text-sm font-bold">
                共 {stickers.length} 張貼紙
                <span className="ml-2 font-medium text-stone-500">
                  滿箱 {fullCount} · 零數 {stickers.length - fullCount}
                  {mergedCount ? `（其中合併 ${mergedCount}）` : ""}
                </span>
              </p>
              <p className="text-xs font-medium text-stone-400">
                標籤 7cm × 5cm · 列印依規格、口味、門市順序排列
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={stickers.length === 0}
              onClick={handlePrint}
            >
              一鍵列印全部門市（已排序）
            </button>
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
              onUnmerge={handleUnmerge}
            />
          )}

          <div className="print-only sticker-grid">
            {stickers.map((sticker) => (
              <StickerCard key={sticker.id} sticker={sticker} />
            ))}
          </div>

          <p className="no-print mt-4 text-xs font-medium text-stone-400">
            每張貼紙印成一頁 7cm × 5cm。列印時請選標籤機、紙張 7×5cm、邊界「無」、縮放 100%，並關閉頁首頁尾。
          </p>
        </main>
      </div>
    </div>
  );
}
