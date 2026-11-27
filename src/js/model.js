'use strict';

window.QD = window.QD || {};

QD.model = (() => {
  const { rgbToHex } = QD.utils;

  const ALLOWED_TAGS = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'LI',
    'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'SUB', 'SUP',
    'BR', 'A', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
    'HR', 'DIV', 'SPAN', 'PRE', 'CODE', 'FIGCAPTION',
  ]);

  const ALLOWED_CLASSES = new Set([
    'align-left', 'align-center', 'align-right', 'align-justify',
    'image-block', 'page-break', 'qd-table', 'search-hit',
  ]);

  const ALLOWED_STYLE_PROPS = new Set([
    'color', 'background-color', 'font-family', 'font-size',
    'text-align', 'font-weight', 'font-style', 'text-decoration',
  ]);

  const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE', 'HR', 'PRE', 'DIV']);

  function safeUrl(value, allowImage) {
    const url = String(value || '').trim();
    if (allowImage && /^data:image\/(png|jpeg|jpg|gif|bmp|webp|svg\+xml);base64,/i.test(url)) return url;
    if (/^https?:\/\//i.test(url) || url.startsWith('mailto:') || (allowImage && url.startsWith('data:image/'))) return url;
    if (url.startsWith('/') || url.startsWith('./')) return url;
    return null;
  }

  function cleanStyle(node) {
    const raw = node.getAttribute('style');
    if (!raw) return;
    const kept = [];
    for (const declaration of raw.split(';')) {
      const [prop, ...rest] = declaration.split(':');
      const value = rest.join(':').trim();
      const name = prop.trim().toLowerCase();
      if (!ALLOWED_STYLE_PROPS.has(name) || !value) continue;
      if (/url\(|expression\(|javascript:/i.test(value)) continue;
      kept.push(`${name}: ${value}`);
    }
    if (kept.length) node.setAttribute('style', kept.join('; '));
    else node.removeAttribute('style');
  }

  function sanitizeNode(node) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType !== Node.ELEMENT_NODE) {
        child.remove();
        continue;
      }

      if (!ALLOWED_TAGS.has(child.tagName)) {
        sanitizeNode(child);
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        child.remove();
        continue;
      }

      sanitizeNode(child);

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (name === 'class') {
          const classes = attr.value.split(/\s+/).filter((c) => ALLOWED_CLASSES.has(c));
          if (classes.length) child.setAttribute('class', classes.join(' '));
          else child.removeAttribute(attr.name);
          continue;
        }
        if (name === 'style') {
          cleanStyle(child);
          continue;
        }
        if (name === 'href') {
          const safe = safeUrl(attr.value, false);
          if (safe) child.setAttribute('href', safe);
          else child.removeAttribute('href');
          continue;
        }
        if (name === 'src') {
          const safe = safeUrl(attr.value, true);
          if (safe) child.setAttribute('src', safe);
          else child.removeAttribute('src');
          continue;
        }
        if (name === 'alt' || name === 'title' || name === 'width' || name === 'height' || name === 'colspan' || name === 'rowspan') continue;
        child.removeAttribute(attr.name);
      }
    }
  }

  function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    sanitizeNode(doc.body);
    return doc.body.innerHTML;
  }

  function htmlToPlainText(html) {
    const div = document.createElement('div');
    div.innerHTML = sanitizeHtml(html);
    return div.innerText.replace(/\n{3,}/g, '\n\n').trim();
  }

  function getAlignment(node) {
    const cls = Array.from(node.classList || []).find((c) => c.startsWith('align-'));
    if (cls) return cls.slice(6);
    const align = node.style?.textAlign;
    if (['left', 'center', 'right', 'justify'].includes(align)) return align;
    return 'left';
  }

  function getLevel(node, root) {
    let level = 0;
    let parent = node.parentElement;
    while (parent && parent !== root) {
      if (parent.tagName === 'UL' || parent.tagName === 'OL') level += 1;
      parent = parent.parentElement;
    }
    return Math.min(level, 4);
  }

  function styleForTag(tag) {
    return { H1: 'Heading1', H2: 'Heading2', H3: 'Heading3', H4: 'Heading3', BLOCKQUOTE: 'Quote' }[tag] || 'Normal';
  }

  function sameStyle(a, b) {
    const keys = ['text', 'break', 'bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'color', 'highlight', 'font', 'size', 'link'];
    return keys.every((key) => a[key] === b[key]);
  }

  function pushRun(out, run) {
    if (run.break) {
      const last = out[out.length - 1];
      if (last?.break) return;
      out.push({ break: true, text: '\n' });
      return;
    }
    if (!run.text) return;
    const previous = out[out.length - 1];
    if (previous && !previous.break && sameStyle(previous, run)) {
      previous.text += run.text;
      return;
    }
    out.push(run);
  }

  function collectRuns(node, inherited, out) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.replace(/\s*\n\s*/g, ' ');
      if (text) pushRun(out, { ...inherited, text });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName;
    const style = { ...inherited };

    if (tag === 'BR') {
      pushRun(out, { break: true });
      return;
    }
    if (tag === 'B' || tag === 'STRONG' || node.style?.fontWeight === 'bold' || Number(node.style?.fontWeight) >= 600) style.bold = true;
    if (tag === 'I' || tag === 'EM' || node.style?.fontStyle === 'italic') style.italic = true;
    if (tag === 'U' || (node.style?.textDecoration || '').includes('underline')) style.underline = true;
    if (['S', 'STRIKE', 'DEL'].includes(tag) || (node.style?.textDecoration || '').includes('line-through')) style.strike = true;
    if (tag === 'SUP') style.sup = true;
    if (tag === 'SUB') style.sub = true;
    if (tag === 'A' && node.getAttribute('href')) style.link = node.getAttribute('href');

    const color = rgbToHex(node.style?.color);
    if (color) style.color = color.replace('#', '');
    const highlight = rgbToHex(node.style?.backgroundColor);
    if (highlight) style.highlight = highlight;
    if (node.style?.fontFamily) style.font = node.style.fontFamily.replace(/["']/g, '').split(',')[0].trim();
    if (node.style?.fontSize) {
      const px = parseFloat(node.style.fontSize);
      if (!Number.isNaN(px)) style.size = Math.round(px * 1.5); // px -> half-points
    }

    for (const child of Array.from(node.childNodes)) collectRuns(child, style, out);
  }

  function paragraphFrom(node, root, style = 'Normal', numbering = null) {
    const runs = [];
    collectRuns(node, {}, runs);
    return {
      type: 'paragraph',
      style,
      numbering,
      level: numbering ? getLevel(node, root) : 0,
      alignment: getAlignment(node),
      runs,
    };
  }

  function imageFrom(img) {
    const src = img.getAttribute('src') || '';
    const match = src.match(/^data:image\/(png|jpeg|jpg|gif|bmp);base64,(.+)$/i);
    const type = match ? (match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase()) : 'png';
    return {
      type: 'image',
      data: match ? src : '',
      typeFormat: type,
      width: Number(img.getAttribute('width')) || img.naturalWidth || 480,
      height: Number(img.getAttribute('height')) || img.naturalHeight || 320,
      alt: img.getAttribute('alt') || 'Image',
    };
  }

  function tableFrom(table) {
    const rows = Array.from(table.rows).map((row) => ({
      cells: Array.from(row.cells).map((cell) => {
        const runs = [];
        collectRuns(cell, {}, runs);
        return { runs, alignment: getAlignment(cell) };
      }),
    }));
    return { type: 'table', rows, headerRow: Boolean(table.querySelector('th')) };
  }

  function collectBlocks(node, blocks, root) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent.trim()) {
          const wrapper = document.createElement('p');
          wrapper.appendChild(child.cloneNode(true));
          blocks.push(paragraphFrom(wrapper, root));
        }
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = child.tagName;
      if (child.classList?.contains('page-break')) {
        blocks.push({ type: 'pageBreak' });
        continue;
      }
      if (tag === 'HR') {
        blocks.push({ type: 'hr' });
        continue;
      }
      if (tag === 'TABLE') {
        blocks.push(tableFrom(child));
        continue;
      }
      if (tag === 'UL' || tag === 'OL') {
        const numbering = tag === 'UL' ? 'bullet' : 'decimal';
        for (const li of Array.from(child.children)) {
          if (li.tagName !== 'LI') continue;
          const plainLi = li.cloneNode(true);
          plainLi.querySelectorAll('ul, ol').forEach((list) => list.remove());
          blocks.push(paragraphFrom(plainLi, root, 'Normal', numbering));
          const nested = Array.from(li.children).filter((el) => el.tagName === 'UL' || el.tagName === 'OL');
          for (const list of nested) {
            for (const nestedLi of Array.from(list.children)) {
              if (nestedLi.tagName === 'LI') {
                blocks.push(paragraphFrom(nestedLi, root, 'Normal', list.tagName === 'UL' ? 'bullet' : 'decimal'));
              }
            }
          }
        }
        continue;
      }

      const images = Array.from(child.querySelectorAll('img'));
      if (tag === 'IMG') {
        blocks.push(imageFrom(child));
        continue;
      }
      if (images.length && !child.querySelector('table')) {
        for (const img of images) blocks.push(imageFrom(img));
        const textDiv = child.cloneNode(true);
        textDiv.querySelectorAll('img').forEach((img) => img.remove());
        if (textDiv.textContent.trim()) blocks.push(paragraphFrom(textDiv, root));
        continue;
      }

      if (tag === 'DIV' && Array.from(child.children).some((el) => BLOCK_TAGS.has(el.tagName))) {
        collectBlocks(child, blocks, root);
        continue;
      }

      blocks.push(paragraphFrom(child, root, styleForTag(tag)));
    }
  }

  function buildDocumentModel(root) {
    const blocks = [];
    collectBlocks(root, blocks, root);
    return { blocks };
  }

  return { buildDocumentModel, htmlToPlainText, sanitizeHtml };
})();
