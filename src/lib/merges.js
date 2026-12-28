import { uid } from "./orders.js";

// merge = { id, steps: [[目標散箱 id], [第一次併入的 id...], [第二次併入的 id...]] }
// 用 steps 記錄每次拖曳，拆開時只退回最後一次，拉錯時不必整組重來。

export function isMergeable(sticker) {
  return sticker?.boxType === "loose" || sticker?.boxType === "merged";
}

function partsOf(merge) {
  return merge.steps.flat();
}

export function applyMerges(baseStickers, merges) {
  const byId = new Map(baseStickers.map((sticker) => [sticker.id, sticker]));
  const used = new Set();
  const mergedByHead = new Map();

  for (const merge of merges) {
    const parts = partsOf(merge)
      .map((id) => byId.get(id))
      .filter((sticker) => sticker && sticker.boxType === "loose" && !used.has(sticker.id));
    if (parts.length < 2) continue;
    parts.forEach((sticker) => used.add(sticker.id));
    const head = parts[0];
    mergedByHead.set(head.id, {
      ...head,
      id: merge.id,
      boxType: "merged",
      partIds: parts.map((sticker) => sticker.id),
      items: parts.flatMap((sticker) => sticker.items),
    });
  }

  const result = [];
  for (const sticker of baseStickers) {
    if (mergedByHead.has(sticker.id)) result.push(mergedByHead.get(sticker.id));
    else if (!used.has(sticker.id)) result.push(sticker);
  }
  return result;
}

function stripIds(merges, ids) {
  return merges
    .map((merge) => ({
      ...merge,
      steps: merge.steps.map((step) => step.filter((id) => !ids.has(id))).filter((step) => step.length),
    }))
    .filter((merge) => partsOf(merge).length >= 2);
}

export function mergeStickers(merges, sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return merges;
  const sourceMerge = merges.find((merge) => merge.id === sourceId);
  const targetMerge = merges.find((merge) => merge.id === targetId);
  const sourceParts = sourceMerge ? partsOf(sourceMerge) : [sourceId];
  const targetSteps = targetMerge ? targetMerge.steps : [[targetId]];

  const others = stripIds(
    merges.filter((merge) => merge !== sourceMerge && merge !== targetMerge),
    new Set([...sourceParts, ...targetSteps.flat()])
  );
  return [
    ...others,
    { id: targetMerge ? targetMerge.id : uid("merge"), steps: [...targetSteps, sourceParts] },
  ];
}

export function undoLastMerge(merges, mergeId, aliveIds) {
  return merges.flatMap((merge) => {
    if (merge.id !== mergeId) return [merge];
    const steps = merge.steps
      .map((step) => step.filter((id) => aliveIds.has(id)))
      .filter((step) => step.length)
      .slice(0, -1);
    return steps.flat().length >= 2 ? [{ ...merge, steps }] : [];
  });
}
