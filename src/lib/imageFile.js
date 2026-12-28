export const ACCEPT = "image/*,application/pdf";

// Vercel Function 請求上限 4.5MB，PDF 不壓縮，base64 後約 4/3 倍
export const MAX_PDF_BYTES = 3 * 1024 * 1024;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("無法讀取檔案"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("無法解碼圖片"));
    image.src = src;
  });
}

export function isPdfFile(file) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

export function isSupportedFile(file) {
  return (
    isPdfFile(file) ||
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name)
  );
}

function splitDataUrl(dataUrl, fallbackMime) {
  const match = dataUrl.match(/^data:([^;]*);base64,(.+)$/);
  return {
    mimeType: match?.[1] || fallbackMime,
    imageBase64: match?.[2] || "",
  };
}

export async function fileToPayload(file) {
  if (isPdfFile(file)) {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error("PDF 超過 3MB，請拆成較少頁數或壓縮後再上傳");
    }
    const { imageBase64 } = splitDataUrl(await readAsDataUrl(file), "application/pdf");
    return { mimeType: "application/pdf", imageBase64 };
  }

  const dataUrl = await readAsDataUrl(file);
  const original = splitDataUrl(dataUrl, file.type || "image/jpeg");

  try {
    const image = await loadImage(dataUrl);
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return splitDataUrl(canvas.toDataURL("image/jpeg", 0.82), "image/jpeg");
  } catch {
    return original;
  }
}
