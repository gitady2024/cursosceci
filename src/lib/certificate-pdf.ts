import { jsPDF } from 'jspdf';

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

export function generateCertificatePdfBuffer({
  imageBase64,
  imageFormat,
  textTemplate,
  textYPercent,
  fontSize,
  textColor,
  coverPlaceholder,
  studentName,
  studentDni,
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
}): Buffer {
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

  return Buffer.from(doc.output('arraybuffer'));
}
