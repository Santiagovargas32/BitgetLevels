import type { Rule } from './model.ts'

export const day = 86_400_000
export const midnight = (now: number) => Math.floor(now / day) * day
export const date = (time: number) => new Date(time).toISOString().slice(0,10)

export function periods(now: number): Record<Rule,string> {
  const today = midnight(now)
  const monday = today - (new Date(today).getUTCDay() + 6) % 7 * day
  const closed = date(monday === today ? monday - 7 * day : monday)
  const previous = date(monday - 7 * day)
  const yesterday = date(today - day)
  return { PDH:yesterday, PDL:yesterday, DO:date(today), MH:closed, ML:closed,
    MEQ:closed, WO:date(monday), PWH:previous, PWL:previous }
}
