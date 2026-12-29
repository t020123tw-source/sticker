import { useEffect, useRef, useState } from "react";
import StickerCard from "./StickerCard.jsx";
import { canSplit } from "../lib/merges.js";
import { storeRank } from "../lib/packing.js";

function storeKey(sticker) {
  return sticker.storeShortName || "未填門市";
}

function boxLabel(sticker) {
  const label = sticker.zone === "full" ? "滿箱" : "零數";
  return sticker.merged ? `${label}（合併）` : label;
}

function sumQty(sticker) {
  return sticker.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
}

const CLICK_DELAY = 220;

export default function StoreBoard({ stickers, printIndex, onMerge, onMergeMany, onUnmerge }) {
  const [activeStore, setActiveStore] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [selectedStickerIds, setSelectedStickerIds] = useState([]);
  const pendingClicks = useRef(new Map());
  const justDragged = useRef(false);
  const lastToggle = useRef(null);

  useEffect(() => {
    const pending = pendingClicks.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  const stores = [...new Set(stickers.map(storeKey))].sort(
    (a, b) => storeRank(a) - storeRank(b) || a.localeCompare(b, "zh-Hant")
  );
  const current = stores.includes(activeStore) ? activeStore : stores[0];
  const currentIndex = stores.indexOf(current);
  // stickers 已依列印順序排好
  const inStore = stickers.filter((sticker) => storeKey(sticker) === current);
  const fullStickers = inStore.filter((sticker) => sticker.zone === "full");
  const looseStickers = inStore.filter((sticker) => sticker.zone !== "full");
  const inStoreIds = new Set(inStore.map((sticker) => sticker.id));
  const selectedIds = selectedStickerIds.filter((id) => inStoreIds.has(id));

  useEffect(() => {
    clearSelection();
  }, [current]);

  useEffect(() => {
    setSelectedStickerIds((ids) => {
      const alive = ids.filter((id) =>
        stickers.some((sticker) => sticker.id === id && storeKey(sticker) === current)
      );
      return alive.length === ids.length ? ids : alive;
    });
  }, [stickers, current]);

  function cancelClick(id) {
    clearTimeout(pendingClicks.current.get(id));
    pendingClicks.current.delete(id);
  }

  function clearSelection() {
    pendingClicks.current.forEach(clearTimeout);
    pendingClicks.current.clear();
    lastToggle.current = null;
    setSelectedStickerIds([]);
  }

  function switchStore(store) {
    if (store !== current) clearSelection();
    setActiveStore(store);
  }

  function toggleSelect(id) {
    setSelectedStickerIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  function handleClick(event, sticker) {
    if (justDragged.current) return;
    const id = sticker.id;
    if (!canSplit(sticker)) {
      toggleSelect(id);
      return;
    }
    // 可拆開的貼紙稍等一下，避免雙擊拆開時誤觸勾選
    if (event.detail > 1) {
      cancelClick(id);
      return;
    }
    cancelClick(id);
    pendingClicks.current.set(
      id,
      setTimeout(() => {
        pendingClicks.current.delete(id);
        lastToggle.current = { id, at: Date.now() };
        toggleSelect(id);
      }, CLICK_DELAY)
    );
  }

  function handleSplit(id) {
    cancelClick(id);
    onUnmerge(id);
  }

  function handleDoubleClick(id) {
    const last = lastToggle.current;
    // 雙擊間隔較長時，還原第一下已套用的勾選
    if (last?.id === id && Date.now() - last.at < 600) toggleSelect(id);
    lastToggle.current = null;
    handleSplit(id);
  }

  function mergeSelected() {
    if (selectedIds.length < 2) return;
    onMergeMany(selectedIds);
    clearSelection();
  }

  function caption(sticker) {
    const index = printIndex.get(sticker.id);
    const printLabel = index === undefined ? "不列印" : `列印第 ${index + 1} 張`;
    return `${boxLabel(sticker)} · 合計 ${sumQty(sticker)} · ${printLabel}`;
  }

  function endDrag() {
    setDragId(null);
    setOverId(null);
    setTimeout(() => {
      justDragged.current = false;
    }, 0);
  }

  function dropProps(sticker) {
    return {
      draggable: true,
      className: "sticker-wrap cursor-grab select-none active:cursor-grabbing",
      "data-selected": selectedIds.includes(sticker.id) ? "true" : undefined,
      onClick: (event) => handleClick(event, sticker),
      onDoubleClick: canSplit(sticker) ? () => handleDoubleClick(sticker.id) : undefined,
      onDragStart: (event) => {
        cancelClick(sticker.id);
        justDragged.current = true;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", sticker.id);
        setDragId(sticker.id);
      },
      onDragEnd: endDrag,
      onDragOver: (event) => {
        if (!dragId || dragId === sticker.id) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        if (overId !== sticker.id) setOverId(sticker.id);
      },
      onDragLeave: (event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (overId === sticker.id) setOverId(null);
      },
      onDrop: (event) => {
        event.preventDefault();
        event.stopPropagation();
        const sourceId = dragId;
        endDrag();
        if (sourceId && sourceId !== sticker.id) onMerge(sourceId, sticker.id);
      },
    };
  }

  function renderSticker(sticker) {
    return (
      <StickerCard
        key={sticker.id}
        sticker={sticker}
        caption={caption(sticker)}
        highlight={overId === sticker.id && dragId !== sticker.id}
        dimmed={dragId === sticker.id}
        onUnmerge={canSplit(sticker) ? () => handleSplit(sticker.id) : undefined}
        wrapperProps={dropProps(sticker)}
        preview
        selected={selectedIds.includes(sticker.id)}
      />
    );
  }

  if (stores.length === 0) return null;

  return (
    <section className={`no-print${selectedIds.length >= 2 ? " pb-20" : ""}`}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div
          className="flex flex-wrap gap-1 rounded-2xl bg-stone-200/60 p-1"
          role="tablist"
          aria-label="依門市分頁檢視"
        >
          {stores.map((store) => {
            const all = stickers.filter((sticker) => storeKey(sticker) === store);
            const full = all.filter((sticker) => sticker.zone === "full").length;
            const active = store === current;
            return (
              <button
                key={store}
                type="button"
                role="tab"
                aria-selected={active}
                className={`rounded-xl px-3.5 py-2 text-sm font-bold transition ${
                  active ? "bg-white text-stone-900 shadow-sm" : "text-stone-600 hover:bg-white/60"
                }`}
                onClick={() => switchStore(store)}
              >
                {store}
                <span className="ml-2 text-xs font-medium text-stone-400">
                  滿{full}・零{all.length - full}
                </span>
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            className="btn"
            disabled={currentIndex <= 0}
            onClick={() => switchStore(stores[currentIndex - 1])}
          >
            ← 上一間
          </button>
          <button
            type="button"
            className="btn"
            disabled={currentIndex >= stores.length - 1}
            onClick={() => switchStore(stores[currentIndex + 1])}
          >
            下一間 →
          </button>
        </div>
      </div>

      <p className="mb-3 text-xs font-medium text-stone-500">
        單擊貼紙可勾選，勾選 2 張以上後按下方按鈕即可合併；也可以把貼紙拖到同一間門市的另一張貼紙上合併。相同品項會自動加總數量。雙擊貼紙或按右上角「拆開」即可拆回。
      </p>

      <div className="card mb-4 p-3 sm:p-4">
        <h2 className="mb-3 text-base font-black text-stone-900">
          {current}・滿箱貼紙
          <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
            共 {fullStickers.length} 箱
          </span>
        </h2>
        {fullStickers.length ? (
          <div className="preview-grid">
            {fullStickers.map(renderSticker)}
          </div>
        ) : (
          <p className="text-sm font-medium text-stone-400">這間門市沒有滿箱貼紙。</p>
        )}
      </div>

      <div className="rounded-2xl border-2 border-dashed border-stone-300 bg-white/50 p-3 sm:p-4">
        <h2 className="mb-4 text-base font-black text-stone-900">
          {current}・零數 / 未滿箱貼紙區
          <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
            共 {looseStickers.length} 張
          </span>
        </h2>
        {looseStickers.length ? (
          <div className="preview-grid">
            {looseStickers.map(renderSticker)}
          </div>
        ) : (
          <p className="text-sm font-medium text-stone-400">這間門市沒有零數貼紙。</p>
        )}
      </div>

      {selectedIds.length >= 2 ? (
        <div
          role="toolbar"
          aria-label="選取貼紙操作"
          className="no-print fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-2xl bg-white p-2 shadow-xl ring-1 ring-stone-300"
        >
          <button
            type="button"
            className="btn whitespace-nowrap bg-blue-600 text-white ring-blue-600 hover:bg-blue-700 hover:ring-blue-700"
            onClick={mergeSelected}
          >
            合併選取的 {selectedIds.length} 張貼紙
          </button>
          <button type="button" className="btn btn-sm whitespace-nowrap" onClick={clearSelection}>
            取消選取
          </button>
        </div>
      ) : null}
    </section>
  );
}
