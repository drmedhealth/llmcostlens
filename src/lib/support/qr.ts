import QRCode from "qrcode";

/**
 * Renders a QR code as an SVG string, locally and at build time (no network).
 * Solid black on white in both themes, which scanners read most reliably.
 */
export async function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: { dark: "#000000", light: "#ffffff" },
  });
}
