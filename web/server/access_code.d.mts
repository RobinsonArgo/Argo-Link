// Types for access_code.mjs, for the Argo-Link Web server.
import type { KeyObject } from "node:crypto";
export interface Status { ok: boolean; owner: boolean; warn: boolean; month?: string; expires?: string; daysLeft?: number; reason?: string }
export interface Checked { ok: boolean; month?: string; expires?: Date | null; reason?: string; keep?: string }
export const GRACE_DAYS: number;
export const WARN_DAYS: number;
export function userDir(): string;
export function publicKey(files?: string[]): KeyObject | null;
export function encode(data: Uint8Array): string;
export function message(month: string): Buffer;
export function parse(code: string): { month: string; signature: Buffer } | null;
export function parseForever(code: string): { number: string; signature: Buffer } | null;
export function expires(month: string): Date;
export function secret(files?: string[]): Buffer | null;
export function shortCode(key: Buffer, when: number): string;
export function unlockRecord(key: Buffer, month: string): string;
export function check(code: string, key: KeyObject, now?: Date, sec?: Buffer | null): Checked;
export function isOwner(key: KeyObject): boolean;
export function status(opts?: { now?: Date; key?: KeyObject | null; dir?: string; sec?: Buffer | null }): Status;
export function save(code: string, opts?: { now?: Date; key?: KeyObject | null; dir?: string; sec?: Buffer | null }): Checked;
