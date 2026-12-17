/** Custom fork (UX-30): what a terminal's host knows about typing into it; absent on official hosts. */
export type IdleInputAttention = {
  /** Last keyboard or paste input from any client, pointer and focus reports excluded. */
  typedInputAt?: number | null
  /** Last `/clear` submitted on an empty line. */
  clearedAt?: number | null
  /** Watched since the process started, so a null typedInputAt means nobody typed. */
  inputHistoryComplete?: boolean
}
