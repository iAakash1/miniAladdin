/**
 * Limits that both the server and the browser print.
 *
 * Kept out of `usage.ts` on purpose: that file is 'use client', and a plain
 * value imported from a client file reaches a server page as a stand-in
 * function, which then prints as an error message instead of a number.
 */

export const FREE_DAILY_LIMIT = 5
