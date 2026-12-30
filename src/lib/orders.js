import { cleanItemName, isDefectiveItem, itemQuantity } from "./packing.js";

let seq = 0;

export function uid(prefix = "id") {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}`;
}

export function blankItem() {
  return { id: uid("item"), name: "", expiryDate: "", quantity: 1 };
}

export function blankGroup() {
  return {
    id: uid("group"),
    categoryCode: "",
    minPerBox: 0,
    items: [blankItem()],
  };
}

export function blankOrder() {
  return {
    id: uid("order"),
    fileName: "手動建立",
    storeShortName: "",
    deliveryDate: "",
    groups: [blankGroup()],
  };
}

export function hydrateOrder(data, fileName, id = uid("order")) {
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  return {
    id,
    fileName,
    storeShortName: String(data?.storeShortName || ""),
    deliveryDate: String(data?.deliveryDate || ""),
    groups: (groups.length ? groups : [{}]).map((group) => ({
      id: uid("group"),
      categoryCode: String(group?.categoryCode ?? ""),
      minPerBox: Number(group?.minPerBox) || 0,
      ...(group?.category != null ? { category: group.category } : {}),
      ...(group?.boxSize != null ? { boxSize: group.boxSize } : {}),
      ...(group?.mergeGroup != null ? { mergeGroup: group.mergeGroup } : {}),
      items: (Array.isArray(group?.items) && group.items.length ? group.items : [{}]).map((item) => ({
        id: uid("item"),
        isDefective: isDefectiveItem(item),
        name: cleanItemName(item?.name),
        expiryDate: String(item?.expiryDate || ""),
        quantity: itemQuantity(item),
      })),
    })),
  };
}

export function createDemoOrders() {
  return [
    {
      id: "demo-songshan",
      fileName: "範例-松山",
      storeShortName: "松山",
      deliveryDate: "12/25",
      groups: [
        {
          id: "demo-songshan-g",
          categoryCode: "不限",
          minPerBox: 0,
          items: [
            { id: "demo-songshan-1", name: "鳳凰流心酥6入", expiryDate: "", quantity: 4 },
          ],
        },
        {
          id: "demo-songshan-g2",
          categoryCode: "21",
          minPerBox: 21,
          items: [
            { id: "demo-songshan-2", name: "山藥流心酥6入", expiryDate: "", quantity: 2 },
          ],
        },
      ],
    },
    {
      id: "demo-sanchong",
      fileName: "範例-三重",
      storeShortName: "三重",
      deliveryDate: "12/25",
      groups: [
        {
          id: "demo-sanchong-g",
          categoryCode: "21",
          minPerBox: 21,
          items: [
            { id: "demo-sanchong-1", name: "鳳凰流心酥6入", expiryDate: "", quantity: 20 },
            { id: "demo-sanchong-2", name: "芋頭流心酥6入", expiryDate: "", quantity: 2 },
          ],
        },
        {
          id: "demo-sanchong-g2",
          categoryCode: "12",
          minPerBox: 12,
          items: [
            { id: "demo-sanchong-3", name: "麻糬流心酥9入", expiryDate: "", quantity: 5 },
          ],
        },
      ],
    },
    {
      id: "demo-taichung",
      fileName: "範例-台中",
      storeShortName: "台中",
      deliveryDate: "12/25",
      groups: [
        {
          id: "demo-taichung-g",
          categoryCode: "21",
          minPerBox: 21,
          items: [
            {
              id: "demo-taichung-1",
              name: "鳳凰流心酥6入",
              expiryDate: "2027/01/24",
              quantity: 20,
            },
            { id: "demo-taichung-2", name: "麻糬流心酥9入", expiryDate: "", quantity: 5 },
          ],
        },
      ],
    },
    {
      id: "demo-sogo",
      fileName: "範例-SOGO",
      storeShortName: "SOGO",
      deliveryDate: "12/28",
      groups: [
        {
          id: "demo-sogo-g",
          categoryCode: "12",
          minPerBox: 0,
          items: [
            { id: "demo-sogo-1", name: "鳳凰流心酥12入", expiryDate: "", quantity: 3 },
          ],
        },
      ],
    },
  ];
}
