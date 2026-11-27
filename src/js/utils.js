'use strict';

window.QD = window.QD || {};

QD.utils = (() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function debounce(fn, delay = 300) {
    let timer = null;
    const wrapped = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
    wrapped.cancel = () => clearTimeout(timer);
    return wrapped;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function rgbToHex(input) {
    if (!input) return null;
    const value = String(input).trim();
    if (value.startsWith('#')) {
      const raw = value.slice(1);
      if (/^[0-9a-f]{3}$/i.test(raw)) return '#' + raw.split('').map((c) => c + c).join('');
      if (/^[0-9a-f]{6}$/i.test(raw)) return '#' + raw;
      return null;
    }
    const match = value.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!match) return null;
    return '#' + match.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  }

  const timeLabel = (date = new Date()) => date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  function plural(label, count) {
    return `${count} ${label}${count > 1 ? 's' : ''}`;
  }

  return { $, $$, clamp, debounce, escapeHtml, plural, rgbToHex, timeLabel };
})();
