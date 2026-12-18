/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { UnreadableFile } from './UnreadableFile';
/**
 * A dry run of one reader over the files it matches; nothing is written.
 */
export type MetricReaderTestResponse = {
    name: string;
    format?: (string | null);
    matched?: number;
    read?: number;
    unreadable?: number;
    unreadableExample?: (UnreadableFile | null);
    records?: number;
    series?: Array<string>;
    error?: (string | null);
};

