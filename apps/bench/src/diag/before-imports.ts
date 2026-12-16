// TEMPORARY Safari diagnostic (fix/safari-export).
(globalThis as unknown as { __probe?: (t: string) => void }).__probe?.('before-imports');
export {};
