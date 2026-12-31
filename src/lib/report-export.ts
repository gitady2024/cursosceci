import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ReportTableData {
  fileName: string;
  title: string;
  subtitle: string;
  sheetName: string;
  headers: string[];
  rows: (string | number)[][];
}

export function exportToExcel(report: ReportTableData) {
  const worksheetData = [report.headers, ...report.rows];
  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);

  // Auto-fit column widths based on header & cell lengths
  worksheet['!cols'] = report.headers.map((header, colIdx) => {
    const maxLen = Math.max(
      header.length,
      ...report.rows.map((r) => String(r[colIdx] ?? '').length)
    );
    return { wch: Math.min(Math.max(maxLen + 3, 12), 45) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, report.sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${report.fileName}.xlsx`);
}

export function exportToPdf(report: ReportTableData) {
  const doc = new jsPDF({
    orientation: report.headers.length > 5 ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(report.title, 40, 40);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(report.subtitle, 40, 56);

  autoTable(doc, {
    startY: 70,
    head: [report.headers],
    body: report.rows.map((row) => row.map((cell) => String(cell ?? ''))),
    styles: {
      fontSize: 8,
      cellPadding: 5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: 255,
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 40, right: 40 },
  });

  doc.save(`${report.fileName}.pdf`);
}
