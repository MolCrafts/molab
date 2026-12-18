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
    experiments?: Array<string>;
    overlay?: (MetricsPanel | null);
    panels?: Array<MetricsPanel>;
    sharedX?: boolean;
    planned?: Array<string>;
};

