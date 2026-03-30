const PDF_THEME = {
  navy: [15, 23, 42],
  slate900: [15, 23, 42],
  slate800: [30, 41, 59],
  slate700: [51, 65, 85],
  slate500: [100, 116, 139],
  slate300: [203, 213, 225],
  white: [255, 255, 255],
  blue: [37, 99, 235],
  indigo: [79, 70, 229],
  violet: [124, 58, 237],
  emerald: [5, 150, 105],
  amber: [217, 119, 6],
  red: [220, 38, 38],
  roseSoft: [255, 241, 242],
  greenSoft: [236, 253, 245],
  blueSoft: [239, 246, 255],
  paper: [248, 250, 252],
  graphite: [17, 24, 39],
  cyan: [8, 145, 178],
  pink: [190, 24, 93],
};

const KEYWORDS = new Set([
  'def', 'class', 'return', 'if', 'else', 'elif', 'for', 'while', 'try', 'except', 'finally', 'with', 'as', 'import', 'from', 'async', 'await', 'yield', 'lambda', 'true', 'false', 'null', 'none', 'function', 'const', 'let', 'var', 'export', 'default', 'new', 'switch', 'case', 'break', 'continue', 'public', 'private', 'protected', 'static', 'void', 'int', 'float', 'double', 'string', 'bool', 'boolean', 'interface', 'type', 'struct', 'enum', 'package', 'using', 'namespace',
]);

function setColor(doc, rgb) {
  doc.setTextColor(rgb[0], rgb[1], rgb[2]);
}

function drawHeaderBand(doc, pageWidth, accent) {
  doc.setFillColor(PDF_THEME.navy[0], PDF_THEME.navy[1], PDF_THEME.navy[2]);
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.rect(0, 88, pageWidth, 6, 'F');

  doc.setFillColor(35, 49, 74);
  doc.circle(pageWidth - 72, 34, 32, 'F');
  doc.setFillColor(52, 67, 96);
  doc.circle(pageWidth - 26, 72, 22, 'F');
}

function drawFooter(doc, pageWidth, pageHeight, margin, pageNumber, totalPages) {
  doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
  doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  setColor(doc, PDF_THEME.slate500);
  doc.text(`Page ${pageNumber} of ${totalPages}`, pageWidth - margin, pageHeight - 18, { align: 'right' });
}

export function scoreTone(score) {
  if (score >= 75) return PDF_THEME.emerald;
  if (score >= 50) return PDF_THEME.amber;
  return PDF_THEME.red;
}

function tokenColor(token) {
  if (!token) return PDF_THEME.slate300;
  if (/^\s+$/.test(token)) return PDF_THEME.slate300;
  if (/^(#|\/\/)/.test(token)) return [134, 239, 172];
  if (/^(['"`]).*\1$/.test(token)) return [253, 224, 71];
  if (/^\d/.test(token)) return [125, 211, 252];
  if (KEYWORDS.has(token.toLowerCase())) return [196, 181, 253];
  return PDF_THEME.slate300;
}

function tokenizeCodeLine(line) {
  const text = String(line || '').replace(/\t/g, '    ');
  const tokens = [];
  const regex = /(#[^\n]*$|\/\/[^\n]*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|\s+|.)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createPdfLayout(doc, { title, subtitle = '', accent = PDF_THEME.blue, brand = 'LangChain Code Review', themeName = 'ocean' }) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = 118;

  const startPage = () => {
    drawHeaderBand(doc, pageWidth, accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const brandWidth = doc.getTextWidth(brand) + 16;
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.roundedRect(margin, 18, brandWidth, 22, 11, 11, 'F');
    setColor(doc, PDF_THEME.white);
    doc.text(brand, margin + 8, 32);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(24);
    setColor(doc, PDF_THEME.white);
    doc.text(title, margin, 58);

    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      setColor(doc, PDF_THEME.slate300);
      const lines = doc.splitTextToSize(subtitle, contentWidth);
      doc.text(lines, margin, 76);
    }

    cursorY = 118;
  };

  startPage();

  const ensureSpace = (needed = 24, nextPageTitle = '') => {
    if (cursorY + needed <= pageHeight - 50) return;
    doc.addPage();
    startPage();
    if (nextPageTitle) {
      sectionTitle(nextPageTitle, true);
    }
  };

  const divider = (gapTop = 4, gapBottom = 12) => {
    cursorY += gapTop;
    ensureSpace(8);
    doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
    doc.line(margin, cursorY, pageWidth - margin, cursorY);
    cursorY += gapBottom;
  };

  const sectionTitle = (text, compact = false) => {
    ensureSpace(compact ? 20 : 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 13 : 15);
    setColor(doc, PDF_THEME.slate800);
    doc.text(text, margin, cursorY);
    cursorY += compact ? 18 : 22;
  };

  const paragraph = (text, options = {}) => {
    const { fontSize = 11, color = PDF_THEME.slate700, gapAfter = 10, indent = 0, font = 'helvetica', style = 'normal' } = options;
    const safe = String(text || '').trim() || '-';
    doc.setFont(font, style);
    doc.setFontSize(fontSize);
    setColor(doc, color);
    const lines = doc.splitTextToSize(safe, contentWidth - indent);
    const lineHeight = fontSize + 4;
    ensureSpace(lines.length * lineHeight + gapAfter);
    doc.text(lines, margin + indent, cursorY);
    cursorY += lines.length * lineHeight + gapAfter;
  };

  const pillRow = (items = []) => {
    let x = margin;
    let rowHeight = 0;
    items.filter(Boolean).forEach((item) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      const text = String(item);
      const width = doc.getTextWidth(text) + 18;
      if (x + width > pageWidth - margin) {
        cursorY += rowHeight + 8;
        x = margin;
        rowHeight = 0;
      }
      ensureSpace(26);
      doc.setFillColor(PDF_THEME.blueSoft[0], PDF_THEME.blueSoft[1], PDF_THEME.blueSoft[2]);
      doc.roundedRect(x, cursorY - 10, width, 20, 10, 10, 'F');
      setColor(doc, PDF_THEME.blue);
      doc.text(text, x + 9, cursorY + 3);
      x += width + 8;
      rowHeight = 20;
    });
    if (rowHeight) cursorY += rowHeight + 10;
  };

  const metricGrid = (metrics = []) => {
    const cols = metrics.length >= 3 ? 3 : 2;
    const cardGap = 12;
    const cardWidth = (contentWidth - cardGap * (cols - 1)) / cols;
    const rows = [];
    for (let index = 0; index < metrics.length; index += cols) {
      rows.push(metrics.slice(index, index + cols));
    }

    rows.forEach((row) => {
      const cardHeight = 66;
      ensureSpace(cardHeight + 8);
      row.forEach((metric, index) => {
        const x = margin + index * (cardWidth + cardGap);
        doc.setFillColor(PDF_THEME.paper[0], PDF_THEME.paper[1], PDF_THEME.paper[2]);
        doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
        doc.roundedRect(x, cursorY, cardWidth, cardHeight, 10, 10, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(18);
        setColor(doc, metric.color || PDF_THEME.slate800);
        doc.text(String(metric.value ?? '-'), x + 14, cursorY + 26);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        setColor(doc, PDF_THEME.slate500);
        doc.text(String(metric.label || ''), x + 14, cursorY + 44);
      });
      cursorY += cardHeight + 12;
    });
  };

  const miniBarChart = (titleText, items = []) => {
    if (!Array.isArray(items) || items.length === 0) return;
    sectionTitle(titleText);
    const chartHeight = 120;
    ensureSpace(chartHeight + 12, titleText);
    const left = margin + 26;
    const top = cursorY + 8;
    const width = contentWidth - 36;
    const height = 92;
    const maxValue = Math.max(1, ...items.map((item) => Number(item.value || 0)));

    doc.setFillColor(PDF_THEME.paper[0], PDF_THEME.paper[1], PDF_THEME.paper[2]);
    doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
    doc.roundedRect(margin, cursorY, contentWidth, chartHeight, 12, 12, 'FD');

    const barGap = 18;
    const barWidth = Math.max(22, (width - barGap * (items.length - 1)) / items.length);
    items.forEach((item, index) => {
      const value = Number(item.value || 0);
      const barHeight = clamp((value / maxValue) * (height - 18), 4, height - 18);
      const x = left + index * (barWidth + barGap);
      const y = top + (height - barHeight);
      const color = item.color || accent;
      doc.setFillColor(color[0], color[1], color[2]);
      doc.roundedRect(x, y, barWidth, barHeight, 6, 6, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      setColor(doc, PDF_THEME.slate700);
      doc.text(String(value), x + barWidth / 2, y - 6, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      setColor(doc, PDF_THEME.slate500);
      doc.text(String(item.label || '').slice(0, 12), x + barWidth / 2, top + height + 10, { align: 'center' });
    });
    cursorY += chartHeight + 12;
  };

  const miniLineChart = (titleText, points = [], options = {}) => {
    if (!Array.isArray(points) || points.length < 2) return;
    sectionTitle(titleText);
    const chartHeight = 140;
    ensureSpace(chartHeight + 12, titleText);

    const left = margin + 26;
    const top = cursorY + 16;
    const width = contentWidth - 42;
    const height = 86;
    const values = points.map((point) => Number(point.value || 0));
    const min = Math.min(...values, Number(options.min ?? Math.min(...values)));
    const max = Math.max(...values, Number(options.max ?? Math.max(...values)));
    const range = Math.max(1, max - min);

    doc.setFillColor(PDF_THEME.paper[0], PDF_THEME.paper[1], PDF_THEME.paper[2]);
    doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
    doc.roundedRect(margin, cursorY, contentWidth, chartHeight, 12, 12, 'FD');

    for (let step = 0; step < 4; step += 1) {
      const y = top + (height / 3) * step;
      doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
      doc.line(left, y, left + width, y);
    }

    const coords = points.map((point, index) => {
      const x = left + (index / Math.max(1, points.length - 1)) * width;
      const y = top + height - ((Number(point.value || 0) - min) / range) * height;
      return { x, y, label: point.label, value: point.value };
    });

    doc.setDrawColor(accent[0], accent[1], accent[2]);
    doc.setLineWidth(2);
    coords.forEach((point, index) => {
      if (index === 0) return;
      const prev = coords[index - 1];
      doc.line(prev.x, prev.y, point.x, point.y);
    });
    coords.forEach((point) => {
      doc.setFillColor(accent[0], accent[1], accent[2]);
      doc.circle(point.x, point.y, 2.8, 'F');
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    setColor(doc, PDF_THEME.slate500);
    coords.forEach((point, index) => {
      if (index % Math.ceil(points.length / 6) !== 0 && index !== points.length - 1) return;
      doc.text(String(point.label || ''), point.x, top + height + 14, { align: 'center' });
    });
    cursorY += chartHeight + 12;
  };

  const infoCard = (titleText, bodyLines = [], options = {}) => {
    const {
      fill = PDF_THEME.paper,
      titleColor = PDF_THEME.slate800,
      textColor = PDF_THEME.slate700,
    } = options;
    const lines = bodyLines.flatMap((line) => doc.splitTextToSize(String(line || ''), contentWidth - 28));
    const height = Math.max(64, 20 + 16 + lines.length * 13 + 12);
    ensureSpace(height + 8, titleText);
    doc.setFillColor(fill[0], fill[1], fill[2]);
    doc.setDrawColor(PDF_THEME.slate300[0], PDF_THEME.slate300[1], PDF_THEME.slate300[2]);
    doc.roundedRect(margin, cursorY, contentWidth, height, 12, 12, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    setColor(doc, titleColor);
    doc.text(titleText, margin + 14, cursorY + 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    setColor(doc, textColor);
    doc.text(lines, margin + 14, cursorY + 38);
    cursorY += height + 12;
  };

  const bulletList = (items = [], options = {}) => {
    items.filter(Boolean).forEach((item) => {
      const safe = String(item).trim();
      if (!safe) return;
      ensureSpace(20);
      doc.setFillColor((options.bulletColor || PDF_THEME.blue)[0], (options.bulletColor || PDF_THEME.blue)[1], (options.bulletColor || PDF_THEME.blue)[2]);
      doc.circle(margin + 4, cursorY - 4, 2, 'F');
      paragraph(safe, { ...options, indent: 14, gapAfter: 8 });
    });
  };

  const labeledParagraph = (label, text, options = {}) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    setColor(doc, PDF_THEME.slate800);
    const prefix = `${label}: `;
    const merged = `${prefix}${String(text || '').trim() || '-'}`;
    paragraph(merged, options);
  };

  const codeBlock = (titleText, codeText, options = {}) => {
    const headerFill = options.headerFill || PDF_THEME.slate800;
    const bodyFill = options.bodyFill || PDF_THEME.slate900;
    const codeColor = options.codeColor || PDF_THEME.slate300;
    const syntaxHighlight = options.syntaxHighlight !== false;
    const lines = String(codeText || '').replace(/\t/g, '    ').split('\n');
    const lineHeight = 11;
    const titleHeight = 28;
    const innerPadding = 12;

    let index = 0;
    let first = true;
    while (index < lines.length || first) {
      const sectionLabel = first ? titleText : `${titleText} (cont.)`;
      const availableHeight = pageHeight - 50 - cursorY;
      const capacity = Math.max(1, Math.floor((availableHeight - titleHeight - innerPadding - 8) / lineHeight));
      const chunk = lines.slice(index, index + capacity);
      const boxHeight = titleHeight + innerPadding + chunk.length * lineHeight + 12;

      ensureSpace(boxHeight + 8, sectionLabel);

      doc.setFillColor(headerFill[0], headerFill[1], headerFill[2]);
      doc.roundedRect(margin, cursorY, contentWidth, titleHeight, 10, 10, 'F');
      doc.rect(margin, cursorY + 10, contentWidth, titleHeight - 10, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      setColor(doc, PDF_THEME.white);
      doc.text(sectionLabel, margin + 12, cursorY + 18);

      doc.setFillColor(bodyFill[0], bodyFill[1], bodyFill[2]);
      doc.setDrawColor(PDF_THEME.slate700[0], PDF_THEME.slate700[1], PDF_THEME.slate700[2]);
      doc.roundedRect(margin, cursorY + titleHeight - 2, contentWidth, boxHeight - titleHeight + 2, 10, 10, 'FD');

      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      chunk.forEach((line, chunkIndex) => {
        const baselineY = cursorY + titleHeight + 12 + chunkIndex * lineHeight;
        const lineNumber = `${String(index + chunkIndex + 1).padStart(3, ' ')}  `;
        setColor(doc, PDF_THEME.slate500);
        doc.text(lineNumber, margin + 12, baselineY);

        let x = margin + 12 + doc.getTextWidth(lineNumber);
        const trimmedLine = String(line || '').slice(0, 110);
        if (!syntaxHighlight) {
          setColor(doc, codeColor);
          doc.text(trimmedLine || ' ', x, baselineY);
          return;
        }

        tokenizeCodeLine(trimmedLine).forEach((token) => {
          setColor(doc, tokenColor(token) || codeColor);
          doc.text(token, x, baselineY);
          x += doc.getTextWidth(token);
        });
      });

      cursorY += boxHeight + 12;
      index += chunk.length;
      first = false;
      if (chunk.length === 0) break;
    }
  };

  const finalize = (filename) => {
    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page += 1) {
      doc.setPage(page);
      drawFooter(doc, pageWidth, pageHeight, margin, page, totalPages);
    }
    doc.save(filename);
  };

  return {
    margin,
    contentWidth,
    divider,
    ensureSpace,
    sectionTitle,
    paragraph,
    pillRow,
    metricGrid,
    miniBarChart,
    miniLineChart,
    infoCard,
    bulletList,
    labeledParagraph,
    codeBlock,
    finalize,
  };
}