const QR_CODE_MODULE_URL = "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm";

/**
 * Generate the TOTP QR code in the browser. The otpauth URI is never sent to
 * the QR library's CDN; only the library source is downloaded.
 */
export async function createTotpQrDataUrl(otpauthUrl) {
  if (typeof otpauthUrl !== "string" || !otpauthUrl.startsWith("otpauth://")) {
    throw new Error("Invalid authenticator setup URI");
  }

  const qrModule = await import(/* @vite-ignore */ QR_CODE_MODULE_URL);
  const qrCode = qrModule.default ?? qrModule;
  const toDataURL = qrCode.toDataURL ?? qrModule.toDataURL;
  if (typeof toDataURL !== "function") {
    throw new Error("QR code generator is unavailable");
  }

  return toDataURL(otpauthUrl, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 220,
  });
}
