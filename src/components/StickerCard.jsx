import { useLayoutEffect, useRef, useState } from "react";
import {
  computeStickerLayout,
  expiryLabel,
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

export default function StickerCard({
  sticker,
  caption,
  highlight = false,
  dimmed = false,
  onUnmerge,
  wrapperProps,
}) {
  const isTaichung = sticker.storeShortName === "台中";
  const header = headerParts(sticker);
  const articleRef = useRef(null);
  const estimated = computeStickerLayout(sticker);
  const [layout, setLayout] = useState(estimated);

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
    <figure className="sticker-wrap" {...wrapperProps}>
      {caption ? (
        <figcaption className="no-print mb-1.5 flex min-h-[1.75rem] items-center pr-16 text-xs font-bold text-stone-500">
          {caption}
        </figcaption>
      ) : null}
      <div
        className={`relative rounded-[12px] transition duration-150 ${
          highlight ? "z-10 scale-105 ring-4 ring-amber-400 ring-offset-2 ring-offset-white" : ""
        } ${dimmed ? "opacity-40" : ""}`}
      >
        <article ref={articleRef} className={`sticker${sticker.items.length === 1 ? " sticker-single" : ""}`}>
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
            {sticker.items.map((item, itemIndex) => (
              <div className="item-block" key={`${item.name}-${itemIndex}`}>
                {isTaichung ? <ExpiryLine item={item} fontSize={layout.expiry} /> : null}
                <div className="item-line" style={{ fontSize: layout.item }}>
                  {itemLabel(item)}
                </div>
              </div>
            ))}
          </div>
        </article>
        {onUnmerge ? (
          <button
            type="button"
            title={sticker.items.length > 1 ? "拆成一個商品一張貼紙" : "還原成合併前的貼紙"}
            className="btn btn-sm split-btn no-print absolute bottom-full right-0 mb-1.5"
            onClick={onUnmerge}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            拆開
          </button>
        ) : null}
      </div>
    </figure>
  );
}
