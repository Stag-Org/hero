"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Page code. `tableCells(row, selector, spans)` lists a table row's cells by column, including the cells of earlier
 * rows that span down into it. Pass the same `spans` array for every row of a table, in order.
 */
exports.default = `
  function tableCells(row, selector, spans) {
    const own = [...row.querySelectorAll(selector)];
    const cells = [];
    for (let column = 0; own.length || column < spans.length; column += 1) {
      const span = spans[column];
      if (span) {
        cells[column] = span.cell;
        span.rows -= 1;
        if (!span.rows) delete spans[column];
      } else if (own.length) {
        const cell = own.shift();
        cells[column] = cell;
        if (cell.rowSpan > 1) spans[column] = { cell, rows: cell.rowSpan - 1 };
      }
    }
    return cells;
  }
`;
//# sourceMappingURL=tableCells.js.map