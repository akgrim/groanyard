/* Remember the last tool on each editor layer when the big PAINT / LOGIC toggle is pressed. */
export type EdLayer = 'paint' | 'logic';
export function swapLayer<T>(layer: EdLayer, tool: T, mem: Record<EdLayer, T>): { layer: EdLayer; tool: T; mem: Record<EdLayer, T> } {
  const next: EdLayer = layer === 'paint' ? 'logic' : 'paint';
  return { layer: next, tool: mem[next], mem: { ...mem, [layer]: tool } };
}
