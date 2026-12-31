/* Shared document state. Only the live editor owns mutable mask pixels. */
(function () {
  'use strict';
  const copies = new WeakMap();
  const ids = new WeakMap();
  let nextId = 1;

  function snapshotMask(layer) {
    if (!layer.mask) return null;
    let entry = copies.get(layer.mask);
    if (!entry || entry.version !== layer.maskVer) {
      entry = { version: layer.maskVer, pixels: layer.mask.slice() };
      copies.set(layer.mask, entry);
    }
    return entry.pixels;
  }

  function capture(layers) {
    return {
      enabled: layers.enabled, activeId: layers.activeId, nextId: layers.nextId,
      feather: layers.feather, post: structuredClone(layers.post),
      items: layers.items.map(layer => ({
        ...layer, settings: structuredClone(layer.settings), mask: snapshotMask(layer),
      })),
    };
  }

  function copyLayers(snapshot) {
    const live = structuredClone(snapshot);
    live.items.forEach((layer, i) => {
      if (layer.mask) copies.set(layer.mask, { version: layer.maskVer, pixels: snapshot.items[i].mask });
    });
    return live;
  }

  // Selection changes the inspector, not the document. Compare immutable mask
  // identities instead of serialising millions of byte indices per slider tick.
  function key(snap) {
    const { activeId, ...layers } = snap.layers;
    return JSON.stringify([layers, snap.text, layers.enabled ? null : snap.settings], (name, value) => {
      if (name !== 'mask' || !value) return value;
      if (!ids.has(value)) ids.set(value, nextId++);
      return ids.get(value);
    });
  }

  function trim(entries) {
    const masks = new Set();
    let bytes = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
      for (const layer of entries[i].snap.layers.items) {
        if (!layer.mask || masks.has(layer.mask)) continue;
        masks.add(layer.mask);
        bytes += layer.mask.byteLength;
      }
      if (bytes > 96 * 1024 * 1024 && i < entries.length - 2) {
        entries.splice(0, i + 1);
        break;
      }
    }
  }

  // DST1, little-endian metadata length, UTF-8 JSON, RGBA and one byte
  // per mask pixel in stack order. Never expand pixel buffers into JSON.
  const MAGIC = 0x44535431;
  const MAX_BYTES = 128 * 1024 * 1024;
  const MAX_HEADER = 2 * 1024 * 1024;

  function check(condition) {
    if (!condition) throw new Error('Invalid or incomplete Dither Studio project');
  }

  function validate(doc, width, height) {
    const { items, activeId, nextId, enabled, feather, post } = doc.layers;
    check([width, height].every(n => Number.isInteger(n) && n > 0 && n <= 1600));
    check(typeof doc.name === 'string' && doc.name.length <= 1024);
    check(Array.isArray(items) && items.length >= 1 && items.length <= 129);
    check(typeof enabled === 'boolean' && Number.isInteger(feather) && feather >= 0 && feather <= 12);
    check(Number.isSafeInteger(nextId) && nextId > 0);
    check(post.id === 'post' && post.isPost === true && typeof post.visible === 'boolean');
    const seen = new Set(['post']);
    items.forEach((layer, i) => {
      check(typeof layer.id === 'string' && !seen.has(layer.id) && !layer.isPost);
      check(i === 0 ? layer.id === 'base' && layer.isBase === true :
        !layer.isBase && /^obj-[1-9][0-9]*$/.test(layer.id) && Number(layer.id.slice(4)) < nextId);
      check(typeof layer.name === 'string' && typeof layer.visible === 'boolean');
      check(Number.isFinite(layer.opacity) && layer.opacity >= 0 && layer.opacity <= 1);
      check(typeof layer.inverted === 'boolean');
      seen.add(layer.id);
    });
    check(seen.has(activeId));
    check(Array.isArray(doc.palettes) && doc.palettes.length <= items.length + 2);
    return width * height * (4 + items.length - 1);
  }

  function encode(doc, source) {
    const { width, height, data } = source;
    const size = validate(doc, width, height);
    const header = new TextEncoder().encode(JSON.stringify({ width, height, doc },
      (key, value) => key === 'mask' ? undefined : value));
    if (header.length > MAX_HEADER || size + 8 + header.length > MAX_BYTES) {
      throw new Error('Project exceeds the 128 MB file or 2 MB settings limit');
    }
    const bytes = new Uint8Array(8 + header.length + size);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, MAGIC);
    view.setUint32(4, header.length, true);
    bytes.set(header, 8);
    let offset = 8 + header.length;
    check(data.length === width * height * 4);
    bytes.set(data, offset);
    offset += data.length;
    for (const layer of doc.layers.items.slice(1)) {
      check(layer.mask.length === width * height);
      bytes.set(layer.mask, offset);
      offset += layer.mask.length;
    }
    return bytes.buffer;
  }

  function decode(buffer) {
    check(buffer.byteLength >= 8 && buffer.byteLength <= MAX_BYTES);
    const view = new DataView(buffer);
    check(view.getUint32(0) === MAGIC);
    const length = view.getUint32(4, true);
    check(length <= MAX_HEADER && length + 8 <= buffer.byteLength);
    const json = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 8, length));
    const { width, height, doc } = JSON.parse(json);
    let offset = 8 + length;
    check(offset + validate(doc, width, height) === buffer.byteLength);
    const count = width * height;
    const data = new Uint8ClampedArray(buffer, offset, count * 4);
    offset += count * 4;
    doc.layers.items.forEach((layer, i) => {
      layer.mask = i ? new Uint8Array(buffer, offset, count) : null;
      layer.maskW = i ? width : 0;
      layer.maskH = i ? height : 0;
      layer.maskVer = i ? 1 : 0;
      if (i) offset += count;
    });
    const { enabled, activeId, nextId, feather, items, post } = doc.layers;
    doc.layers = { enabled, activeId, nextId, feather, items, post };
    return { doc, source: { width, height, data } };
  }

  const api = { encode, decode, capture, copyLayers, key, trim };
  if (typeof module !== 'undefined') module.exports = api;
  else window.DitherWorkflow = api;
})();
