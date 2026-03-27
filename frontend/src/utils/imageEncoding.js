const DEFAULT_IMAGE_MAX_DIMENSION = 1600;
const DEFAULT_JPEG_QUALITY = 0.82;
const DEFAULT_SIGNATURE_MAX_WIDTH = 450;
const DEFAULT_SIGNATURE_MAX_HEIGHT = 160;

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result?.toString() || "");
    reader.onerror = () => reject(new Error("Unable to read file"));
    reader.readAsDataURL(file);
  });

const loadImage = (dataUrl) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to load image"));
    img.src = dataUrl;
  });

const normalizeImageType = (fileType) => {
  if (fileType === "image/jpg") return "image/jpeg";
  return fileType;
};

const replaceExtension = (fileName, extension) => {
  if (!fileName) return fileName;
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot === -1) return `${fileName}.${extension}`;
  return `${fileName.slice(0, lastDot)}.${extension}`;
};

const resizeImageDataUrl = async (dataUrl, options) => {
  const { maxDimension, outputType, quality } = options;
  const image = await loadImage(dataUrl);
  const maxSize = maxDimension || Math.max(image.width, image.height);
  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const targetWidth = Math.max(1, Math.round(image.width * scale));
  const targetHeight = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  if (outputType === "image/jpeg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.drawImage(image, 0, 0, targetWidth, targetHeight);
  if (outputType === "image/jpeg" && typeof quality === "number") {
    return canvas.toDataURL(outputType, quality);
  }
  return canvas.toDataURL(outputType);
};

export const encodeFileToDataUrl = async (file, options = {}) => {
  const fileType = normalizeImageType(file?.type || "application/octet-stream");
  if (!fileType.startsWith("image/")) {
    return {
      dataUrl: await readFileAsDataUrl(file),
      fileName: file?.name || "",
      fileType,
    };
  }

  const outputType = normalizeImageType(
    options.outputType || (fileType === "image/png" || fileType === "image/jpeg" ? fileType : "image/jpeg")
  );
  const maxDimension = options.maxDimension || DEFAULT_IMAGE_MAX_DIMENSION;
  const quality = typeof options.quality === "number" ? options.quality : DEFAULT_JPEG_QUALITY;
  const dataUrl = await resizeImageDataUrl(await readFileAsDataUrl(file), {
    maxDimension,
    outputType,
    quality,
  });
  const extension = outputType === "image/png" ? "png" : "jpg";
  const fileName =
    outputType === fileType ? file?.name || "" : replaceExtension(file?.name || "image", extension);
  return { dataUrl, fileName, fileType: outputType };
};

export const encodeSignatureCanvas = (signatureCanvas, options = {}) => {
  if (!signatureCanvas) return "";
  if (typeof signatureCanvas.isEmpty === "function" && signatureCanvas.isEmpty()) return "";
  const source =
    typeof signatureCanvas.getTrimmedCanvas === "function"
      ? signatureCanvas.getTrimmedCanvas()
      : signatureCanvas.getCanvas?.();
  if (!source) return "";
  const maxWidth = options.maxWidth || DEFAULT_SIGNATURE_MAX_WIDTH;
  const maxHeight = options.maxHeight || DEFAULT_SIGNATURE_MAX_HEIGHT;
  const scale = Math.min(1, maxWidth / source.width, maxHeight / source.height);
  if (scale >= 1) {
    return source.toDataURL("image/png");
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
};
