import {
  computeStickerLayout,
  expiryLabel,
  itemLabel,
  itemNameLabel,
  itemQtyLabel,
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
  const layout = computeStickerLayout(sticker);
  const single = sticker.items.length === 1;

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
        <article className={`sticker${single ? " sticker-single" : ""}`}>
          <div className="store-line" style={{ fontSize: layout.header }}>
            <span className="min-w-0 truncate">{sticker.storeShortName || "—"}</span>
            <span className="shrink-0">| {sticker.deliveryDate || "—"}</span>
          </div>
          <div className="items">
            {sticker.items.map((item, itemIndex) => (
              <div className="item-block" key={`${item.name}-${itemIndex}`}>
                {isTaichung ? <ExpiryLine item={item} fontSize={layout.expiry} /> : null}
                {layout.stacked ? (
                  <>
                    <div className="item-line" style={{ fontSize: layout.item }}>
                      {itemNameLabel(item)}
                    </div>
                    <div className="item-line" style={{ fontSize: layout.item }}>
                      {itemQtyLabel(item)}
                    </div>
                  </>
                ) : (
                  <div className="item-line" style={{ fontSize: layout.item }}>
                    {itemLabel(item)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </article>
        {onUnmerge ? (
          <button
            type="button"
            title="拆出最後一次併入的貼紙"
            className="btn btn-sm no-print absolute bottom-full right-0 mb-1.5"
            onClick={onUnmerge}
          >
            拆開
          </button>
        ) : null}
      </div>
    </figure>
  );
}
