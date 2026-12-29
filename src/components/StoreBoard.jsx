import { useState } from "react";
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

export default function StoreBoard({ stickers, printIndex, onMerge, onUnmerge }) {
  const [activeStore, setActiveStore] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);

  const stores = [...new Set(stickers.map(storeKey))].sort(
    (a, b) => storeRank(a) - storeRank(b) || a.localeCompare(b, "zh-Hant")
  );
  const current = stores.includes(activeStore) ? activeStore : stores[0];
  const currentIndex = stores.indexOf(current);
  // stickers 已依列印順序排好
  const inStore = stickers.filter((sticker) => storeKey(sticker) === current);
  const fullStickers = inStore.filter((sticker) => sticker.zone === "full");
  const looseStickers = inStore.filter((sticker) => sticker.zone !== "full");

  function caption(sticker) {
    const index = printIndex.get(sticker.id);
    const printLabel = index === undefined ? "不列印" : `列印第 ${index + 1} 張`;
    return `${boxLabel(sticker)} · 合計 ${sumQty(sticker)} · ${printLabel}`;
  }

  function endDrag() {
    setDragId(null);
    setOverId(null);
  }

  function dropProps(sticker) {
    return {
      draggable: true,
      className: "sticker-wrap cursor-grab select-none active:cursor-grabbing",
      onDoubleClick: canSplit(sticker) ? () => onUnmerge(sticker.id) : undefined,
      onDragStart: (event) => {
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
        onUnmerge={canSplit(sticker) ? () => onUnmerge(sticker.id) : undefined}
        wrapperProps={dropProps(sticker)}
        preview
      />
    );
  }

  if (stores.length === 0) return null;

  return (
    <section className="no-print">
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
                onClick={() => setActiveStore(store)}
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
            onClick={() => setActiveStore(stores[currentIndex - 1])}
          >
            ← 上一間
          </button>
          <button
            type="button"
            className="btn"
            disabled={currentIndex >= stores.length - 1}
            onClick={() => setActiveStore(stores[currentIndex + 1])}
          >
            下一間 →
          </button>
        </div>
      </div>

      <p className="mb-3 text-xs font-medium text-stone-500">
        把任一張貼紙拖到同一間門市的另一張貼紙上放開即可合併，相同品項會自動加總數量。雙擊貼紙或按右上角「拆開」即可拆回。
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
    </section>
  );
}
