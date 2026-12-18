/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { MetricsPanel } from './MetricsPanel';
/**
 * One saved project Metrics view: rows by a parameter, a panel per metric.
 */
export type MetricsView = {
    name: string;
    rowsBy: string;
    overlay?: (string | null);
    panels?: Array<MetricsPanel>;
    sharedX?: boolean;
    planned?: Array<string>;
};

