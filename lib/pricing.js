// lib/pricing.js
// Bulk prices ("price breaks"): from a quantity, each unit costs less — e.g. 10+ m of velvet at 750.
// The same rule runs at the till, in quotations and on the server so the price never disagrees.

function cleanBreaks(value) {
  if (value === undefined) return { breaks: undefined };
  if (value === null || value === '') return { breaks: [] };
  if (!Array.isArray(value)) return { error: 'Bulk prices are not valid.' };
  const out = [];
  for (const b of value.slice(0, 5)) {
    const min = Number(b?.min), price = Number(b?.price);
    if (!(min > 1) || min > 100000 || !(price >= 0)) return { error: 'Each bulk price needs a quantity above 1 and a price.' };
    out.push({ min: Math.round(min * 100) / 100, price: Math.round(price * 100) / 100 });
  }
  out.sort((a, b) => a.min - b.min);
  if (out.some((b, i) => i && b.min === out[i - 1].min)) return { error: 'Two bulk prices have the same quantity.' };
  return { breaks: out };
}

// The bulk price for this quantity, or null. Never below the buying price, never above the normal one.
function breakPrice(product, qty, listPrice) {
  const breaks = Array.isArray(product?.price_breaks) ? product.price_breaks : [];
  const hit = breaks.filter(b => Number(qty) >= Number(b.min)).sort((a, b) => b.min - a.min)[0];
  if (!hit) return null;
  const price = Number(hit.price);
  if (!(price < Number(listPrice))) return null;
  if (Number(product.cost_price) > 0 && price < Number(product.cost_price)) return null;
  return price;
}

module.exports = { cleanBreaks, breakPrice };
