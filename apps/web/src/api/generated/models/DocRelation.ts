/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * One trailing relation. Edits require the digest from the relations endpoint.
 */
export type DocRelation = {
    id: number;
    target: string;
    role: DocRelation.role;
    label: string;
    kind: DocRelation.kind;
};
export namespace DocRelation {
    export enum role {
        DERIVED_FROM = 'derived_from',
        CITES = 'cites',
        SUPPORTS = 'supports',
        CONTRADICTS = 'contradicts',
        REFERENCES = 'references',
    }
    export enum kind {
        DOCUMENT = 'document',
        REF = 'ref',
        EXTERNAL = 'external',
        MISSING = 'missing',
    }
}

