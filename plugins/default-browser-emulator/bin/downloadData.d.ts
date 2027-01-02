#!/usr/bin/env node
import type { Readable } from 'stream';
export declare function installArchive(input: Readable, destination: string): Promise<void>;
