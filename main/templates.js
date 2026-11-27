'use strict';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function documentCss(options = {}) {
  const font = options.font || 'Calibri, "Segoe UI", Arial, sans-serif';
  const fontSize = options.fontSize || '11pt';
  const lineHeight = options.lineHeight || 1.6;

  return `
    *, *::before, *::after { box-sizing: border-box; }
    html { background: #eef0f4; }
    body {
      margin: 0;
      padding: 32px 16px;
      color: #20242c;
      font-family: ${font};
      font-size: ${fontSize};
      line-height: ${lineHeight};
    }
    .qd-page {
      max-width: 794px;
      min-height: 1123px;
      margin: 0 auto 32px;
      padding: 72px 78px;
      background: #fff;
      box-shadow: 0 12px 40px rgba(20, 24, 34, .12);
      border-radius: 2px;
    }
    .qd-page h1, .qd-page h2, .qd-page h3 { color: #141922; margin: 1.4em 0 .5em; line-height: 1.25; }
    .qd-page h1 { font-size: 2em; }
    .qd-page h2 { font-size: 1.5em; }
    .qd-page h3 { font-size: 1.17em; }
    .qd-page p { margin: 0 0 .8em; }
    .qd-page ul, .qd-page ol { margin: 0 0 .9em; padding-left: 1.6em; }
    .qd-page li { margin: .15em 0; }
    .qd-page blockquote {
      margin: 1em 0;
      padding: .4em 1em;
      border-left: 4px solid #5b7cfa;
      background: #f5f7ff;
      color: #41485a;
    }
    .qd-page a { color: #3559d6; }
    .qd-page img { max-width: 100%; height: auto; display: block; margin: 1em auto; }
    .qd-page hr { border: 0; border-top: 1px solid #c9ced8; margin: 1.8em 0; }
    .qd-page table { width: 100%; border-collapse: collapse; margin: 1em 0; }
    .qd-page th, .qd-page td { border: 1px solid #c9ced8; padding: 7px 10px; text-align: left; vertical-align: top; }
    .qd-page th { background: #f0f3fa; font-weight: 600; }
    .qd-page mark { background: #fff3a3; }
    .qd-page code { font-family: "JetBrains Mono", Consolas, monospace; background: #f2f4f8; padding: 1px 4px; border-radius: 4px; }
    .qd-page pre { background: #f2f4f8; padding: 12px 14px; border-radius: 8px; overflow-x: auto; }
    .qd-page pre code { background: none; padding: 0; }
    .qd-page .page-break { break-after: page; page-break-after: always; }
    .qd-page .align-left { text-align: left; }
    .qd-page .align-center { text-align: center; }
    .qd-page .align-right { text-align: right; }
    .qd-page .align-justify { text-align: justify; }
    @media print {
      html, body { background: #fff; padding: 0; }
      .qd-page { max-width: none; min-height: 0; margin: 0; padding: 0; box-shadow: none; border-radius: 0; }
      .qd-page .page-break { break-after: page; page-break-after: always; }
      a { text-decoration: none; }
    }
  `;
}

function standaloneHtml(html, meta = {}) {
  const title = escapeHtml(meta.title || 'Sans titre');
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>${documentCss(meta)}</style>
</head>
<body>
  <main class="qd-page">${html}</main>
</body>
</html>`;
}

function printHtml(html, meta = {}) {
  const title = escapeHtml(meta.title || 'Sans titre');
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>${documentCss(meta)}</style>
</head>
<body>
  <main class="qd-page">${html}</main>
</body>
</html>`;
}

module.exports = { documentCss, escapeHtml, printHtml, standaloneHtml };
