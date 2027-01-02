/**
 * Page code. `tableCells(row, selector, spans)` lists a table row's cells by column, including the cells of earlier
 * rows that span down into it. Pass the same `spans` array for every row of a table, in order.
 */
declare const _default = "\n  function tableCells(row, selector, spans) {\n    const own = [...row.querySelectorAll(selector)];\n    const cells = [];\n    for (let column = 0; own.length || column < spans.length; column += 1) {\n      const span = spans[column];\n      if (span) {\n        cells[column] = span.cell;\n        span.rows -= 1;\n        if (!span.rows) delete spans[column];\n      } else if (own.length) {\n        const cell = own.shift();\n        cells[column] = cell;\n        if (cell.rowSpan > 1) spans[column] = { cell, rows: cell.rowSpan - 1 };\n      }\n    }\n    return cells;\n  }\n";
export default _default;
