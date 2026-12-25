// Kuhn–Munkres in O(rows² × columns), using the shortest augmenting path.
export function hungarian(cost: readonly (readonly number[])[]): number[] {
  const rows = cost.length;
  if (!rows) return [];
  const columns = cost[0].length;
  if (columns < rows || cost.some(row => row.length !== columns || row.some(value => !Number.isFinite(value)))) {
    throw new Error('匹配矩阵必须为有限数值，且候选列不得少于行');
  }
  const u = new Float64Array(rows + 1);
  const v = new Float64Array(columns + 1);
  const matched = new Int32Array(columns + 1);
  const previous = new Int32Array(columns + 1);

  for (let row = 1; row <= rows; row++) {
    matched[0] = row;
    let column = 0;
    const slack = new Float64Array(columns + 1).fill(Infinity);
    const used = new Uint8Array(columns + 1);
    do {
      used[column] = 1;
      const current = matched[column];
      let next = 0;
      let delta = Infinity;
      for (let option = 1; option <= columns; option++) {
        if (used[option]) continue;
        const reduced = cost[current - 1][option - 1] - u[current] - v[option];
        if (reduced < slack[option]) {
          slack[option] = reduced;
          previous[option] = column;
        }
        if (slack[option] < delta) {
          next = option;
          delta = slack[option];
        }
      }
      for (let option = 0; option <= columns; option++) {
        if (used[option]) {
          u[matched[option]] += delta;
          v[option] -= delta;
        } else slack[option] -= delta;
      }
      column = next;
    } while (matched[column] !== 0);
    do {
      const prior = previous[column];
      matched[column] = matched[prior];
      column = prior;
    } while (column !== 0);
  }
  const assignments = new Array<number>(rows).fill(-1);
  for (let column = 1; column <= columns; column++) {
    if (matched[column]) assignments[matched[column] - 1] = column - 1;
  }
  return assignments;
}

export function assignWithUnknown(cost: readonly (readonly number[])[], unknownCost: number): number[] {
  if (!cost.length) return [];
  const realColumns = cost[0].length;
  return hungarian(cost.map(row => [...row, ...Array<number>(cost.length).fill(unknownCost)]))
    .map(column => column < realColumns ? column : -1);
}
