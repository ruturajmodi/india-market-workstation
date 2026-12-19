# India Market Intelligence & Trading Workstation (`v1.2.0` — Phase 11 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, paper trading, backtesting, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Current Status:** **Phases 0–11 Complete** (Independent 8-Strategy Multi-Strategy Engine, Explicit 9:30–9:35 IST Opening Range Breakout, Per-Strategy Configuration & Cooldowns, and Full 12-Point Signal Validation & Rejection Audit).
> Phases 12–17 proceed sequentially upon approval.

---

## What Was Added in Phase 11

- **Independent Multi-Strategy Engine (`frontend/src/services/autoTrading/MultiStrategyEngine.ts`):**
  - Simultaneously scans all **8 supported strategy families**:
    1. VWAP Breakout and Rejection
    2. **9:30–9:35 Opening Range Breakout** (explicit IST `09:30–09:35` range extraction skipping `09:15–09:30` opening volatility)
    3. EMA 8/13 Pullback and Reversal
    4. Support and Resistance Breakout
    5. Support and Resistance Rejection
    6. Volume Expansion Breakout
    7. Momentum and Relative Strength
    8. Candlestick Reversal at Important Levels
- **Per-Strategy Configuration UI (`StrategyConfigPanel.tsx`):** Every strategy supports Enable/Disable, Instrument Universe/Custom Symbols, Timeframe, Entry & Confirmation rules, Stop-Loss method (`ATR_STRUCTURE`, `SWING_STRUCTURE`, `VWAP_EMA`, `FIXED_ATR`), Targets (T1/T2/T3 & splits), Min R:R, IST Trading-Session Window, Per-Strategy Max Daily Trades (strictly overridden by Global Daily Trade Limit), Post-Exit Cooldown, and Independent Strategy Risk Caps.
- **12-Point Signal Validator & Rejection Inspector (`SignalValidator.ts`, `EntryExitValidationPanel.tsx`):** Validates Fresh Data, Strategy & Session Conditions, Candle Confirmation, Entry Deviation & Spread/Slippage, Volume & Momentum, Market Structure, Stop-Loss Validity, Min Risk-Reward, Capital & Lot Sizing, Daily Trade Limits & Cooldown, Duplicate Positions, and Exposure & Sector Correlation — recording exact rejection reasons in UI and IndexedDB Execution History.

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase11.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 11: Multi-Strategy Engine & 12-Point Signal Validation` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
