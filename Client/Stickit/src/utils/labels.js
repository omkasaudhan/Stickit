export const LABEL_COLOR_SWATCHES = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#db2777',
  '#0284c7',
];

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getLabelHex(labelName = '', labelPalette = []) {
  const normalized = labelName.trim().toLowerCase();
  const match = (labelPalette || []).find(
    (item) => item.name?.trim().toLowerCase() === normalized
  );
  if (match?.color) return match.color;
  const idx = hashString(normalized) % LABEL_COLOR_SWATCHES.length;
  return LABEL_COLOR_SWATCHES[idx];
}

export function getLabelBadgeStyle(labelName = '', labelPalette = []) {
  const hex = getLabelHex(labelName, labelPalette);
  return {
    backgroundColor: `${hex}18`,
    color: hex,
    borderColor: `${hex}40`,
  };
}
