interface IMeasurement {
    seconds: number;
    peakMemoryMb: number;
}
export declare function formatMeasurement(result: IMeasurement): string;
export declare function readMeasurement(output: string): IMeasurement;
export {};
