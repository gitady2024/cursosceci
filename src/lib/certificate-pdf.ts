import { randomBytes } from 'crypto';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

export function generateVerificationCode(): string {
  return `CECI-${randomBytes(5).toString('hex').toUpperCase()}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [91, 132, 177]; // #5b84b1
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function renderCertificateText(
  template: string,
  fullName: string,
  dni: string | null | undefined
): string {
  const safeName = (fullName || '').trim();
  const safeDni = (dni || '').trim() || '—';
  return template
    .replace(/<<\s*nombre\s+completo\s*>>/gi, safeName)
    .replace(/<<\s*nombre\s+del\s+alumno\s*>>/gi, safeName)
    .replace(/<<\s*dni\s*>>/gi, safeDni);
}

export async function generateCertificatePdfBuffer({
  imageBase64,
  imageFormat,
  textTemplate,
  textYPercent,
  fontSize,
  textColor,
  coverPlaceholder,
  studentName,
  studentDni,
  verificationCode,
  verifyBaseUrl,
}: {
  imageBase64: string;
  imageFormat: 'PNG' | 'JPEG';
  textTemplate: string;
  textYPercent: number;
  fontSize: number;
  textColor: string;
  coverPlaceholder: boolean;
  studentName: string;
  studentDni: string | null | undefined;
  verificationCode?: string | null;
  verifyBaseUrl?: string;
}): Promise<Buffer> {
  const pageW = 297;
  const pageH = 210;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const dataUri = `data:image/${imageFormat === 'PNG' ? 'png' : 'jpeg'};base64,${imageBase64}`;
  doc.addImage(dataUri, imageFormat, 0, 0, pageW, pageH);

  const clampedY = Math.min(90, Math.max(10, Number(textYPercent) || 44.5));
  const yMm = (clampedY / 100) * pageH;
  const safeFontSize = Math.min(48, Math.max(10, Number(fontSize) || 19));

  if (coverPlaceholder) {
    const boxHeight = Math.max(7.5, safeFontSize * 0.42);
    doc.setFillColor(255, 255, 255);
    doc.rect(35, yMm - boxHeight / 2, pageW - 70, boxHeight, 'F');
  }

  const [r, g, b] = hexToRgb(textColor);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(safeFontSize);
  doc.setTextColor(r, g, b);

  const line = renderCertificateText(textTemplate, studentName, studentDni);
  doc.text(line, pageW / 2, yMm, { align: 'center', baseline: 'middle' });

  if (verificationCode) {
    const base = (verifyBaseUrl || 'https://cursosceci.com').replace(/\/+$/, '');
    const verifyUrl = `${base}/validar/${encodeURIComponent(verificationCode)}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    const boxW = 24;
    const boxH = 29;
    const boxX = pageW - boxW - 10;
    const boxY = pageH - boxH - 34;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, 'FD');

    const qrSize = 19;
    const qrX = boxX + (boxW - qrSize) / 2;
    const qrY = boxY + 1.5;
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5);
    doc.setTextColor(71, 85, 105);
    doc.text('Validar certificado', boxX + boxW / 2, qrY + qrSize + 2.5, {
      align: 'center',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.2);
    doc.setTextColor(15, 23, 42);
    doc.text(verificationCode, boxX + boxW / 2, qrY + qrSize + 5.2, {
      align: 'center',
    });
  }

  return Buffer.from(doc.output('arraybuffer'));
}
