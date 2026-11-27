'use strict';

const mammoth = require('mammoth');
const {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} = require('docx');

const PAGE_A4 = { width: 11906, height: 16838 };
const PAGE_LETTER = { width: 12240, height: 15840 };
const MARGIN_TWIPS = 1134; // 2 cm

const ALIGNMENTS = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

const HIGHLIGHTS = {
  '#ffff00': 'yellow',
  '#00ff00': 'green',
  '#00ffff': 'cyan',
  '#ff0000': 'red',
  '#ff00ff': 'magenta',
  '#0000ff': 'blue',
  '#ff9900': 'orange',
  '#ffffff': 'white',
};

function normalizeHex(color) {
  if (!color) return undefined;
  const raw = String(color).trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return raw.split('').map((c) => c + c).join('').toUpperCase();
  }
  return undefined;
}

function runToDocx(run) {
  if (!run) return null;
  if (run.break) return new TextRun({ break: 1 });

  const options = {
    text: run.text || '',
    bold: run.bold || undefined,
    italics: run.italic || undefined,
    strike: run.strike || undefined,
    subScript: run.sub || undefined,
    superScript: run.sup || undefined,
    underline: run.underline ? {} : undefined,
    color: normalizeHex(run.color),
    font: run.font || undefined,
  };

  if (run.size) {
    const halfPoints = Math.max(2, Math.min(144, Math.round(Number(run.size))));
    options.size = halfPoints;
  }

  const highlightKey = normalizeHex(run.highlight)?.toLowerCase();
  if (highlightKey) {
    if (HIGHLIGHTS[highlightKey]) options.highlight = HIGHLIGHTS[highlightKey];
    else options.shading = { fill: normalizeHex(run.highlight) };
  }

  const textRun = new TextRun(options);
  if (run.link && /^https?:\/\//i.test(run.link)) {
    return new ExternalHyperlink({ children: [textRun], link: run.link });
  }
  return textRun;
}

function runsToDocx(runs) {
  const converted = (runs || []).map(runToDocx).filter(Boolean);
  return converted.length ? converted : [new TextRun('')];
}

function headingLevel(style) {
  switch (style) {
    case 'Heading1':
    case 'Title':
      return HeadingLevel.HEADING_1;
    case 'Heading2':
      return HeadingLevel.HEADING_2;
    case 'Heading3':
      return HeadingLevel.HEADING_3;
    default:
      return undefined;
  }
}

function paragraphToDocx(block) {
  const options = {
    children: runsToDocx(block.runs),
    alignment: ALIGNMENTS[block.alignment] || AlignmentType.LEFT,
    heading: headingLevel(block.style),
  };

  if (block.numbering === 'bullet' || block.numbering === 'decimal') {
    options.numbering = {
      reference: block.numbering === 'bullet' ? 'quill-bullets' : 'quill-numbers',
      level: Math.min(Math.max(Number(block.level) || 0, 0), 4),
    };
  }

  if (block.style === 'Quote') {
    options.indent = { left: 720 };
    options.spacing = { before: 120, after: 120 };
  }

  if (block.indent) options.indent = { left: Math.max(0, Number(block.indent) || 0) * 360 };

  return new Paragraph(options);
}

function tableToDocx(block) {
  const rowCount = Math.max(1, block.rows?.length || 1);
  const colCount = Math.max(1, ...block.rows.map((r) => r.cells?.length || 1));
  const width = Math.floor(10000 / colCount) / 100;

  const rows = Array.from({ length: rowCount }, (_, rowIndex) => {
    const cells = Array.from({ length: colCount }, (_, colIndex) => {
      const cell = block.rows[rowIndex]?.cells?.[colIndex];
      return new TableCell({
        width: { size: width, type: WidthType.PERCENTAGE },
        children: [
          new Paragraph({
            children: runsToDocx(cell?.runs),
            alignment: ALIGNMENTS[cell?.alignment] || AlignmentType.LEFT,
          }),
        ],
      });
    });
    return new TableRow({ children: cells, tableHeader: rowIndex === 0 && block.headerRow });
  });

  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
}

function imageToDocx(block) {
  const base64 = String(block.data || '').replace(/^data:image\/[^;]+;base64,/, '');
  let data;
  try {
    data = Buffer.from(base64, 'base64');
  } catch {
    return new Paragraph('');
  }

  const candidate = block.typeFormat || block.type;
  const type = ['png', 'jpg', 'gif', 'bmp'].includes(candidate) ? candidate : 'png';
  const width = Math.min(950, Math.max(40, Number(block.width) || 480));
  const height = Math.min(1400, Math.max(40, Number(block.height) || 320));

  return new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [
      new ImageRun({
        data,
        type,
        transformation: { width, height },
        altText: { description: block.alt || 'Image', name: 'Image', title: 'Image' },
      }),
    ],
  });
}

function hrToDocx() {
  return new Paragraph({
    border: { bottom: { color: 'C9CED8', size: 6, style: BorderStyle.SINGLE, space: 1 } },
    children: [],
  });
}

function levelConfig(reference, format, text) {
  return {
    reference,
    levels: [0, 1, 2, 3, 4].map((level) => ({
      level,
      format,
      text: format === LevelFormat.BULLET ? ['\u2022', '\u25E6', '\u25AA', '\u2022', '\u25E6'][level] : `%${level + 1}.`,
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 } } },
    })),
  };
}

async function exportDocx(model, targetPath, meta = {}) {
  const blocks = model?.blocks || [];
  const children = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'paragraph':
        children.push(paragraphToDocx(block));
        break;
      case 'table':
        children.push(tableToDocx(block));
        break;
      case 'image':
        children.push(imageToDocx(block));
        break;
      case 'hr':
        children.push(hrToDocx());
        break;
      case 'pageBreak':
        children.push(new Paragraph({ children: [new PageBreak()] }));
        break;
      default:
        break;
    }
  }

  if (!children.length) children.push(new Paragraph(''));

  const pageSize = meta.pageSize === 'letter' ? PAGE_LETTER : PAGE_A4;
  const document = new Document({
    creator: meta.author || 'QuillDesk',
    title: meta.title || 'Sans titre',
    description: 'Document créé avec QuillDesk',
    styles: {
      default: {
        document: {
          run: { font: meta.font || 'Calibri', size: 22 },
          paragraph: { spacing: { after: 120, line: 276 } },
        },
      },
    },
    numbering: {
      config: [
        levelConfig('quill-bullets', LevelFormat.BULLET, '\u2022'),
        levelConfig('quill-numbers', LevelFormat.DECIMAL, '%1.'),
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: pageSize,
            margin: { top: MARGIN_TWIPS, right: MARGIN_TWIPS, bottom: MARGIN_TWIPS, left: MARGIN_TWIPS },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(document);
}

async function importDocx(filePath) {
  const result = await mammoth.convertToHtml(
    { path: filePath },
    {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Subtitle'] => h2:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Quote'] => blockquote:fresh",
        "p[style-name='Intense Quote'] => blockquote:fresh",
      ],
      convertImage: mammoth.images.imgElement(async (image) => {
        const buffer = await image.read();
        return { src: `data:${image.contentType};base64,${buffer.toString('base64')}` };
      }),
    },
  );
  return result.value;
}

module.exports = { exportDocx, importDocx };
