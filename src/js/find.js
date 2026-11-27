'use strict';

window.QD = window.QD || {};

QD.FindReplace = class FindReplace {
  constructor(editor) {
    this.editor = editor;
    this.segments = [];
    this.text = '';
    this.lastEnd = 0;
    this.index();
  }

  index() {
    this.segments = [];
    this.text = '';
    const walker = document.createTreeWalker(this.editor, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        if (!node.textContent) return NodeFilter.FILTER_REJECT;
        if (node.parentElement?.closest('script, style')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node = walker.nextNode();
    while (node) {
      this.segments.push({ node, start: this.text.length, end: this.text.length + node.textContent.length });
      this.text += node.textContent;
      node = walker.nextNode();
    }
  }

  locate(offset) {
    for (let i = 0; i < this.segments.length; i += 1) {
      const segment = this.segments[i];
      if (offset >= segment.start && offset <= segment.end) {
        return { node: segment.node, offset: Math.min(offset - segment.start, segment.node.textContent.length) };
      }
    }
    return null;
  }

  caretOffset() {
    const selection = window.getSelection();
    if (!selection?.focusNode) return 0;
    const segment = this.segments.find((s) => s.node === selection.focusNode);
    if (!segment) return this.lastEnd;
    return segment.start + selection.focusOffset;
  }

  allMatches(query) {
    this.index();
    const needle = String(query || '').toLocaleLowerCase();
    if (!needle) return [];
    const haystack = this.text.toLocaleLowerCase();
    const matches = [];
    let from = 0;
    let index = haystack.indexOf(needle, from);
    while (index !== -1) {
      matches.push({ start: index, end: index + needle.length });
      from = index + needle.length;
      index = haystack.indexOf(needle, from);
    }
    return matches;
  }

  count(query) {
    return this.allMatches(query).length;
  }

  find(query, forward = true, from = this.caretOffset()) {
    const needle = String(query || '').toLocaleLowerCase();
    if (!needle) return null;
    this.index();
    const haystack = this.text.toLocaleLowerCase();

    let index;
    if (forward) {
      index = haystack.indexOf(needle, from);
      if (index === -1) index = haystack.indexOf(needle);
    } else {
      index = haystack.lastIndexOf(needle, Math.max(0, from - 1));
      if (index !== -1 && index + needle.length > from) index = haystack.lastIndexOf(needle, index - 1);
      if (index === -1) {
        const last = haystack.lastIndexOf(needle);
        index = last;
      }
    }
    if (index === -1) return null;
    const match = { start: index, end: index + needle.length };
    this.select(match);
    this.lastEnd = match.end;
    return match;
  }

  select(match) {
    const start = this.locate(match.start);
    const end = this.locate(match.end);
    if (!start || !end) return false;

    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    const target = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
    target?.scrollIntoView({ block: 'center', inline: 'nearest' });
    return true;
  }

  replace(replacement) {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return false;
    this.editor.focus();
    document.execCommand('insertText', false, String(replacement ?? ''));
    this.lastEnd = 0;
    this.index();
    return true;
  }

  replaceAll(query, replacement) {
    const matches = this.allMatches(query);
    if (!matches.length) return 0;

    for (let i = matches.length - 1; i >= 0; i -= 1) {
      if (this.select(matches[i])) {
        this.editor.focus();
        document.execCommand('insertText', false, String(replacement ?? ''));
      }
    }
    this.lastEnd = 0;
    this.index();
    return matches.length;
  }

  clear() {
    const selection = window.getSelection();
    if (selection?.rangeCount) selection.removeAllRanges();
    this.lastEnd = 0;
  }
};
