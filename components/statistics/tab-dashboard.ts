/** Co záložka ve vzhledu Přehledu hlásí hlavičce Statistik: vybraný den a počty v sekcích. */
export interface TabHeader {
  day: Date | null;
  counts: Record<string, number> | null;
  /** Vlastní název období, když záložka nemá společné období Statistik. */
  title?: string;
}
export interface TabDashboard {
  section: string;
  /** Zvýší se každou volbou období; zruší vybraný den, i když období zůstalo stejné. */
  periodKey: number;
  scopeLabel: string;
  onHeader: (header: TabHeader) => void;
}
