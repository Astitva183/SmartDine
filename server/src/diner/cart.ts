import { randomBytes } from 'node:crypto';
import type { CartLine, CartSummary, MenuItem, OrderLineInput, ParseOperation } from '@smartdine/shared';

export const newLineId = () => `l_${randomBytes(5).toString('hex')}`;

const sameMods = (a: string[], b: string[]) =>
  a.length === b.length && [...a].map((m) => m.toLowerCase()).sort().join('|') === [...b].map((m) => m.toLowerCase()).sort().join('|');

/** The cart in the shape the order parser validates targets against. */
export function cartAsOrderLines(cart: CartLine[]): OrderLineInput[] {
  return cart.map((l) => ({ line_id: l.line_id, menu_item_id: l.menu_item_id, quantity: l.quantity, modifiers: l.modifiers }));
}

/**
 * Applies validated operations to a cart. Targets are a line id or a dish id.
 * Adding a dish that is already in the cart with the same notes raises its quantity.
 */
export function applyCartOperations(cart: CartLine[], ops: ParseOperation[]): CartLine[] {
  let lines = cart.map((l) => ({ ...l, modifiers: [...l.modifiers] }));
  const find = (target: string) => lines.find((l) => l.line_id === target) ?? lines.find((l) => l.menu_item_id === target);

  for (const op of ops) {
    if (op.op === 'add_item') {
      const same = lines.find((l) => l.menu_item_id === op.menu_item_id && sameMods(l.modifiers, op.modifiers));
      if (same) same.quantity = Math.min(50, same.quantity + op.quantity);
      else lines.push({ line_id: newLineId(), menu_item_id: op.menu_item_id, quantity: op.quantity, modifiers: [...op.modifiers] });
    } else if (op.op === 'update_quantity') {
      const line = find(op.target);
      if (line) line.quantity = Math.min(50, op.quantity);
    } else if (op.op === 'remove_item') {
      const line = find(op.target);
      if (line) lines = lines.filter((l) => l !== line);
    } else if (op.op === 'add_modifier') {
      const line = find(op.target);
      if (line && !line.modifiers.some((m) => m.toLowerCase() === op.modifier.toLowerCase())) line.modifiers.push(op.modifier);
    } else if (op.op === 'remove_modifier') {
      const line = find(op.target);
      if (line) line.modifiers = line.modifiers.filter((m) => m.toLowerCase() !== op.modifier.toLowerCase());
    }
  }
  return lines;
}

export function summariseCart(cart: CartLine[], menuById: Map<string, MenuItem>): CartSummary {
  const lines = cart
    .filter((l) => menuById.has(l.menu_item_id))
    .map((l) => {
      const item = menuById.get(l.menu_item_id)!;
      return { ...l, name: item.name, unit_price: item.price, line_total: item.price * l.quantity };
    });
  return {
    lines,
    item_count: lines.reduce((n, l) => n + l.quantity, 0),
    subtotal: lines.reduce((n, l) => n + l.line_total, 0),
  };
}
