/** Reads `part=2/4` from the command line: the second of four parts, to share the work among four computers. Without it, all is one part. */
export function partOf(args: string[]): { part: number; parts: number } {
  const share = args.map(arg => /^part=(\d+)\/(\d+)$/.exec(arg)).find(Boolean);
  const [part, parts] = share ? [Number(share[1]), Number(share[2])] : [1, 1];
  if (part < 1 || part > parts) throw new Error(`There is no part ${part} of ${parts}`);
  return { part, parts };
}
