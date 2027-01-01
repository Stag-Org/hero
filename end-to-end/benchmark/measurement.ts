interface IMeasurement {
  seconds: number;
  peakMemoryMb: number;
}

// Only mark reports requested by the parent. A direct single-mode run still prints plain JSON.
const prefix = 'HERO_BENCHMARK_RESULT ';

export function formatMeasurement(result: IMeasurement): string {
  return prefix + JSON.stringify(result);
}

export function readMeasurement(output: string): IMeasurement {
  const reports = output.split(/\r?\n/).filter(line => line.startsWith(prefix));
  if (reports.length !== 1)
    throw new Error('Expected one benchmark measurement, received ' + reports.length);
  const result = JSON.parse(reports[0].slice(prefix.length));
  if (!Number.isFinite(result?.seconds) || !Number.isFinite(result?.peakMemoryMb)) {
    throw new Error('Invalid benchmark measurement');
  }
  return result;
}
