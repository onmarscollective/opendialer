// Built-in, data-only nodes. These never perform network requests or mutate leads.
const own = (value, key) => value != null && Object.hasOwn(value, key);

function fieldValue(item, path) {
  if (typeof path !== 'string' || !path || path.length > 200) throw new Error('Choose a field to check.');
  return path.split('.').reduce((value, key) => own(value, key) ? value[key] : undefined, item);
}

export const dataNodeHandlers = Object.freeze({
  manual: (items) => ({ out: items }),
  set: (items, node) => {
    const values = node.values;
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Set values must be an object.');
    return { out: items.map((item) => ({ ...item, ...values })) };
  },
  split: (items, node) => {
    const out = [];
    for (const item of items) {
      const value = fieldValue(item, node.field);
      if (!Array.isArray(value) || value.some((entry) => !entry || typeof entry !== 'object' || Array.isArray(entry))) throw new Error('The selected field must contain a list of objects.');
      out.push(...value);
      if (out.length > 1000) throw new Error('At most 1,000 items can be processed at once.');
    }
    return { out };
  },
  collect: (items) => ({ out: [{ items }] }),
  map_fields: (items, node) => {
    if (!node.fields || typeof node.fields !== 'object' || Array.isArray(node.fields) || Object.keys(node.fields).length > 40) throw new Error('Field mapping must be an object with up to 40 fields.');
    return { out: items.map((item) => {
      const mapped = {};
      for (const [target, path] of Object.entries(node.fields)) {
        if (!/^[\w -]{1,60}$/.test(target) || ['__proto__', 'constructor', 'prototype'].includes(target)) throw new Error('Invalid destination field.');
        const value = fieldValue(item, path);
        if (value !== undefined) mapped[target] = value;
      }
      return mapped;
    }) };
  },
  filter: (items, node) => {
    if (!['equals', 'notEquals', 'exists'].includes(node.operator)) throw new Error('Choose a supported filter operator.');
    const yes = [], no = [];
    for (const item of items) {
      const value = fieldValue(item, node.field);
      const match = node.operator === 'exists' ? value !== undefined && value !== null : node.operator === 'equals' ? value === node.value : value !== node.value;
      (match ? yes : no).push(item);
    }
    return { yes, no };
  },
});
