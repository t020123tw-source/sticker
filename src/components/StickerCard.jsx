import { useLayoutEffect, useRef, useState } from "react";
import {
  DEFECT_LABEL,
  STICKER_W,
  computeStickerLayout,
  expiryLabel,
  expiryPosition,
  expiryZone,
  fitStickerFonts,
  headerParts,
  itemLabel,
} from "../lib/stickerLayout.js";

function ExpiryLine({ item, fontSize }) {
  return (
    <div className="expiry-line" style={{ fontSize }}>
      {expiryLabel(item)}
      {item.expiryDate ? null : <span className="expiry-blank" />}
    </div>
  );
}

// 貼紙底部的手寫效期區；台中已辨識到日期時直接印出
function ExpiryZone({ cells }) {
  return (
    <div className="expiry-zone">
      {cells.map((cell, index) => (
        <div key={index} className={`expiry-cell${cell.named ? " expiry-cell-named" : ""}`}>
          <span className="expiry-label" style={{ fontSize: cell.labelSize }}>
            {cell.label}
          </span>
          <span className="expiry-write" style={{ fontSize: cell.dateSize }}>
            {cell.date}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function StickerCard({
  sticker,
  caption,
  highlight = false,
  dimmed = false,
  onUnmerge,
  wrapperProps,
  preview = false,
  selected = false,
}) {
  const header = headerParts(sticker);
  const zoneCells = expiryZone(sticker);
  const articleRef = useRef(null);
  const estimated = computeStickerLayout(sticker);
  const [layout, setLayout] = useState(estimated);
  const frameRef = useRef(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!preview || !frame) return undefined;
    const update = () => {
      const width = frame.clientWidth;
      if (width > 0) setScale(Math.min(1, width / STICKER_W));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [preview]);

  useLayoutEffect(() => {
    setLayout(estimated);
    const article = articleRef.current;
    if (!article) return undefined;

    let cancelled = false;
    const fit = () => {
      if (cancelled || !articleRef.current) return;
      setLayout(fitStickerFonts(articleRef.current, computeStickerLayout(sticker)));
    };

    fit();
    const fontsReady = document.fonts?.ready;
    if (fontsReady) fontsReady.then(fit).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sticker, estimated.header, estimated.item, estimated.expiry]);

  return (
    <figure className={preview ? "sticker-wrap" : "print-sticker"} {...wrapperProps}>
      {caption ? (
        <figcaption className="no-print mb-1.5 flex min-h-[1.75rem] flex-1 items-end text-[11px] font-bold leading-snug text-stone-500">
          {caption}
        </figcaption>
      ) : null}
      <div
        ref={frameRef}
        className={
          preview
            ? `preview-frame relative rounded-[12px] transition duration-150 ${
                highlight
                  ? "z-10 scale-105 ring-4 ring-amber-400 ring-offset-2 ring-offset-white"
                  : selected
                    ? "ring-4 ring-blue-600 ring-offset-2 ring-offset-white"
                    : ""
              } ${dimmed ? "opacity-40" : ""}`
            : undefined
        }
      >
        <article
          ref={articleRef}
          className={`sticker${sticker.items.length === 1 ? " sticker-single" : ""}${zoneCells.length ? " has-expiry-zone" : ""}`}
          style={preview ? { transform: `scale(${scale})`, transformOrigin: "top left" } : undefined}
        >
          <div className="store-line" style={{ fontSize: layout.header }}>
            <div className="header-cell">
              <span>{header.store}</span>
            </div>
            <span className="header-divider" aria-hidden="true" />
            <div className="header-cell">
              <span>{header.date}</span>
            </div>
          </div>
          <div className="items">
            {sticker.items.map((item, itemIndex) => {
              const expiryAt = expiryPosition(sticker, item);
              return (
                <div className="item-block" key={`${item.name}-${itemIndex}`}>
                  {expiryAt === "above" ? <ExpiryLine item={item} fontSize={layout.expiry} /> : null}
                  <div className="item-line" style={{ fontSize: layout.item }}>
                    {itemLabel(item)}
                  </div>
                  {item.isDefective ? (
                    <div className="defect-line" style={{ fontSize: layout.defect }}>
                      {DEFECT_LABEL}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          {zoneCells.length ? <ExpiryZone cells={zoneCells} /> : null}
        </article>
        {selected ? (
          <span
            aria-hidden="true"
            className="select-check no-print pointer-events-none absolute -right-2 -top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-sm font-black text-white shadow ring-2 ring-white"
          >
            ✓
          </span>
        ) : null}
        {onUnmerge ? (
          <button
            type="button"
            title={sticker.items.length > 1 ? "拆成一個商品一張貼紙" : "還原成合併前的貼紙"}
            className="btn btn-sm split-btn no-print absolute bottom-full right-0 z-10 mb-1"
            onClick={(event) => {
              event.stopPropagation();
              onUnmerge();
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            拆開
          </button>
        ) : null}
      </div>
    </figure>
  );
}
