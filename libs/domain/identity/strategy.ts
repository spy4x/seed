/** Completed UTC period, inclusive dates. Provider starts include trials. */
export interface StrategyCounts {
  start: string
  end: string
  signUps: number
  started: number | null
  ended: number | null
}

/** No customer records, issue titles or free text cross the operator boundary. */
export interface StrategyReport extends StrategyCounts {
  cadence: "daily" | "weekly"
  previous: StrategyCounts | null
  action: "lost" | "drop" | "stalled" | "none"
  issues: number[]
}
