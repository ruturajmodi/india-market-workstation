# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 6 Complete** (Indian F&O Option Chain with Upstox v2 Backend & BSM-Calibrated DEMO Mode, ATM/ITM/OTM/OI/Volume Highlights, PCR, Exact Max Pain Solver, OI Buildup/Unwinding, Expected Range, 12-Preset Multi-Leg Strategy Builder with Interactive Expiry & T+0 Payoff Graph, and Dual-Chart Option Trade Analysis separating Underlying-Price vs. Option-Premium Signals).
> Phases 7–9 are scheduled sequentially after Phase 6 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker, IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:** Customizable Index Cards, FII/DII flows, 10-timeframe chart with 12 non-reloading indicators, Market Overview, Rule-Based Commentary, Upstox v3 & Yahoo Finance adapters.
- **Phase 2 — Sector & Stock Heatmap:** 12-sector Squarified Treemap, Sector drill-down, 4-mode Stock Heatmap across 7 filters, 7 configurable Top Movers panels.
- **Phase 3 — Stock Scanner & Full Stock Analysis:** 19 predefined technical filters, custom rule builder + saved scans, expandable chart with S/R overlays, Entry/Exit markers, persistent horizontal drawings, indicator settings & risk sizing.
- **Phase 4 — Trading Signal Engine & Strategy Playbook:** 11 independent strategies, higher-timeframe confirmation, 10-pillar transparent quality scoring, 10-gate rejection checklist, ATR + structure ₹0.05-tick SL/T1–T3 planning.
- **Phase 5 — Positions & Paper Trading Terminal:** Paper vs. Live separation, Market/Limit/SL/SL-M order simulation with slippage & NSE charges, risk circuit breakers, Emergency Kill Switch, 11-strategy Auto-Paper runner, Trade Journal & live broker architecture.
- **Phase 6 — Options & Option Chain:**
  - **Option Chain (`OptionChainTable`):** 17 Indian F&O underlyings (NIFTY 50, BANK NIFTY, SENSEX, FINNIFTY, MIDCAP NIFTY + 12 F&O stocks), expiry selection, Calls & Puts LTP, Change, Volume, OI, Change in OI, Bid/Ask, IV, and Greeks (`Delta`, `Gamma`, `Theta`, `Vega`) with highlights for **ATM, ITM, OTM, Highest OI, Highest Change in OI, and Significant Volume**.
  - **Options Analysis (`OptionsAnalysisPanel`):** OI & Volume **PCR**, exact **Max Pain** strike & visual distribution, **OI Buildup & Unwinding** breakdown, Call/Put activity, ATM IV & IV Change, and **Expected Range** (ATM Straddle + 1-SD IV move), with explicit warning not to treat PCR/Max Pain/OI as standalone signals.
  - **Multi-Leg Strategy Builder (`OptionsStrategyBuilder`):** 12 presets (**Long Call, Long Put, Bull Call Spread, Bear Put Spread, Bull Put Spread, Bear Call Spread, Long/Short Straddle, Long/Short Strangle, Iron Condor, Iron Butterfly**) + custom multi-leg editor, Saved Strategies in IndexedDB (`savedOptionStrategies`), Max Profit, Max Loss, Breakevens, Net Premium, Risk/Reward, Net Portfolio Greeks, and an interactive **SVG Payoff Graph** (Expiry + Today T+0 BSM curve).
  - **Option Trade Analysis (`OptionTradeAnalysisPanel`):** Clicking any Call or Put strike displays the **Underlying Chart**, **Option Premium Chart**, Premium Intrinsic/Time Value, Greeks, OI/Volume buildup, and **strictly separated Underlying-Price Signals vs. Option-Premium Signals**.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase6.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 6: Options & Option Chain Workstation` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
