
import { Trade, AccountSummary, LogEntry, WebhookPayload, ExchangeConfig } from '../types';
import { ExchangeService } from './exchange';

// FERAL MODE CONSTANTS - IMMUTABLE
const PHI = 1.618033988749895;
const PHI_INV = 0.618033988749895;
const MAX_RISK_PCT = 0.02; // 2%
const GOLDEN_RISK_PCT = MAX_RISK_PCT * PHI_INV; // ~1.236%
const MAX_DAILY_LOSS_PCT = 0.05; // 5%
const MAX_CONSECUTIVE_LOSSES = 5;
const COMMISSION_RATE = 0.0004; // 0.04% per side
const TRADE_COOLDOWN_MS = 30000; // 30s cool-down between non-SAR trades
const BREAK_EVEN_TRIGGER_PCT = 0.5; // Move to BE when price hits 50% of TP1 distance
const DAILY_PROFIT_TRIGGER_PCT = 0.03; // Start protecting profit after +3% gain
const PROFIT_GIVEBACK_LIMIT = 0.25; // Stop if we give back 25% of peak daily profit
const STORAGE_KEY = 'feral_engine_state_v1';

export class GoldScalperV1 {
  public account: AccountSummary = {
    account_size: 10000,
    balance_available: 10000,
    daily_pnl: 0,
    max_daily_pnl: 0,
    open_positions: 0,
    total_open_risk: 0,
    trade_count: 0,
    consecutive_losses: 0,
    emergency_stop: false,
    is_armed: false, // DEFAULT: DISARMED FOR SAFETY
    last_reset_date: new Date().toISOString().split('T')[0],
    last_trade_timestamp: 0
  };
  
  public activeTrades: Trade[] = [];
  public closedTrades: Trade[] = [];
  public logs: LogEntry[] = [];
  public exchange = new ExchangeService();
  public currentPrice: number = 0;
  
  constructor() {
    this.loadState(); // Initial hydration
    this.checkDailyReset(); // Check date boundary on boot
    
    if (this.logs.length === 0) {
        this.addLog('SYSTEM', 'GOLD SCALPER V1 INITIALIZED. FERAL MODE ACTIVE.');
        this.addLog('SYSTEM', 'SAFETY LOCK ENGAGED. ARM SYSTEM TO BEGIN.');
    } else {
        this.addLog('SYSTEM', 'SYSTEM RESTORED FROM LOCAL STORAGE.');
    }
  }

  // --- PERSISTENCE LAYER ---
  public saveState() {
    const state = {
        account: this.account,
        activeTrades: this.activeTrades,
        closedTrades: this.closedTrades.slice(0, 50),
        logs: this.logs.slice(0, 50)
    };

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e: any) {
        // Graceful Failover for Quota Limits
        if (e.name === 'QuotaExceededError' || e.code === 22) {
            console.warn("Storage Quota Exceeded. Attempting emergency trim.");
            try {
                // Trim history aggressively
                state.closedTrades = this.closedTrades.slice(0, 10);
                state.logs = this.logs.slice(0, 10);
                localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
                this.addLog('WARNING', 'STORAGE FULL. HISTORY TRIMMED.', true); // skipSave=true to prevent loop
            } catch (retryError) {
                console.error("Critical Storage Failure: Persistence Lost", retryError);
            }
        } else {
            console.error("Storage Save Failed", e);
        }
    }
  }

  public loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const state = JSON.parse(raw);
            
            // Hydrate properties
            if (state.account) this.account = state.account;
            if (state.activeTrades) this.activeTrades = state.activeTrades;
            if (state.closedTrades) this.closedTrades = state.closedTrades;
            if (state.logs) this.logs = state.logs;

            // Backward Compatibility / Integrity Checks
            if (!this.account.last_trade_timestamp) this.account.last_trade_timestamp = 0;
            if (this.account.max_daily_pnl === undefined) this.account.max_daily_pnl = 0;
            if (this.account.is_armed === undefined) this.account.is_armed = false; 
        }
    } catch (e) {
        this.addLog('ERROR', 'CORRUPT STATE FILE. STARTING FRESH.', true);
    }
  }

  // --- DAILY RESET PROTOCOL ---
  private checkDailyReset() {
      const today = new Date().toISOString().split('T')[0];
      if (this.account.last_reset_date !== today) {
          this.addLog('SYSTEM', `UTC DATE ROLLOVER: ${this.account.last_reset_date} -> ${today}`);
          this.addLog('SYSTEM', `RESETTING DAILY PnL (Final: $${this.account.daily_pnl.toFixed(2)})`);
          
          this.account.daily_pnl = 0;
          this.account.max_daily_pnl = 0;
          this.account.last_reset_date = today;
          this.saveState();
      }
  }
  
  // --- ARMING CONTROLS ---
  public toggleArm() {
      // Prevent arming if Emergency Stop is active
      if (!this.account.is_armed && this.account.emergency_stop) {
          this.addLog('ERROR', 'CANNOT ARM: EMERGENCY STOP IS ACTIVE. HARD RESET REQUIRED.');
          return;
      }

      this.account.is_armed = !this.account.is_armed;
      const status = this.account.is_armed ? 'ARMED' : 'DISARMED';
      const type = this.account.is_armed ? 'SUCCESS' : 'WARNING';
      
      this.addLog(type, `SYSTEM ${status}: ${this.account.is_armed ? 'EXECUTION PROTOCOLS LIVE' : 'SAFETY LOCK ENGAGED'}`);
  }

  public async connectExchange(apiKey: string, apiSecret: string) {
    this.addLog('NETWORK', 'Initiating Handshake with Binance Futures...');
    try {
      await this.exchange.connect({
        id: 'binance',
        name: 'Binance Futures',
        apiKey,
        apiSecret,
        isConnected: false
      });
      this.addLog('SUCCESS', 'Authenticated. UPLINK SECURE.');
    } catch (e) {
      this.addLog('ERROR', 'Connection Failed: Invalid Signature');
    }
  }

  public async processWebhook(payload: WebhookPayload) {
    this.currentPrice = payload.price;
    this.checkDailyReset();

    // 0. SIGNAL AUTHORITY
    const signalTime = new Date(payload.timestamp).getTime();
    const now = Date.now();
    if (now - signalTime > 60000) {
        this.addLog('WARNING', `SIGNAL REJECTED: STALE TIMESTAMP (${Math.round((now - signalTime)/1000)}s lag)`);
        return;
    }

    // 0.1 EMERGENCY CHECK
    if (this.checkEmergency()) {
        this.addLog('ERROR', 'SIGNAL REJECTED: EMERGENCY STOP ACTIVE');
        return;
    }

    // 0.2 ARMING CHECK
    if (!this.account.is_armed) {
        this.addLog('WARNING', `SIGNAL IGNORED: SYSTEM DISARMED (${payload.signal} @ ${payload.price})`);
        return;
    }

    // 0.3 CHECK LOCAL EXITS (SL/TP HIT?)
    await this.checkTradeExits(payload.price);

    // 0.4 MANAGE EXISTING TRADES (RATCHET STOPS)
    await this.manageActiveTrades(payload.price);

    // LOGGING SOURCE
    const sourceTag = payload.source === 'VISION_MODEL' ? '[AI_VISION]' : '[SIGNAL]';
    this.addLog('INFO', `INCOMING ${sourceTag}: ${payload.signal} @ ${payload.price} ${payload.confidence ? `(Conf: ${payload.confidence.toFixed(1)}%)` : ''}`);

    // 1. SAR LOGIC
    // We strictly await this. If we flip, we flip.
    await this.closeOppositePositions(payload.signal, payload.price);

    // 2. OPEN NEW POSITION
    // Check Cool-Down only if we didn't just do a SAR close (SAR implies urgent reversal)
    const justClosed = this.activeTrades.length === 0 && this.closedTrades.length > 0 && (Date.now() - this.closedTrades[0].exit_time! < 1000);
    
    // If we just closed a trade due to SAR, we OPEN immediately.
    // If we are just receiving a signal and flat, we check cool-down.
    // Manual trades bypass cooldown
    if (payload.source !== 'MANUAL' && !justClosed && (Date.now() - this.account.last_trade_timestamp < TRADE_COOLDOWN_MS)) {
         const timeDiff = Date.now() - this.account.last_trade_timestamp;
         if (this.activeTrades.length === 0) {
             this.addLog('WARNING', `SIGNAL REJECTED: COOL-DOWN (${Math.round(timeDiff/1000)}s / ${TRADE_COOLDOWN_MS/1000}s)`);
             return;
         }
    }

    await this.openPosition(payload);
  }

  private checkEmergency(): boolean {
      if (this.account.emergency_stop) return true;

      // 1. Max Loss Check
      const dailyDrawdown = this.account.daily_pnl < -(this.account.account_size * MAX_DAILY_LOSS_PCT);
      
      // 2. Consecutive Loss Check
      const tooManyLosses = this.account.consecutive_losses >= MAX_CONSECUTIVE_LOSSES;
      
      // 3. Critical Equity Check
      const criticalEquity = this.account.account_size < 5000;

      // 4. Daily Profit Protection (Trailing Profit Stop)
      let profitGiveback = false;
      if (this.account.max_daily_pnl > (this.account.account_size * DAILY_PROFIT_TRIGGER_PCT)) {
          if (this.account.daily_pnl < (this.account.max_daily_pnl * (1 - PROFIT_GIVEBACK_LIMIT))) {
              profitGiveback = true;
          }
      }

      if (dailyDrawdown || tooManyLosses || criticalEquity || profitGiveback) {
          this.account.emergency_stop = true;
          // When Emergency Stop triggers, we also DISARM the system
          this.account.is_armed = false;
          
          let reason = '';
          if (dailyDrawdown) reason = 'DAILY DRAWDOWN LIMIT';
          else if (tooManyLosses) reason = 'CONSECUTIVE LOSS LIMIT';
          else if (criticalEquity) reason = 'CRITICAL EQUITY FAILURE';
          else if (profitGiveback) reason = 'PROFIT PROTECTION TRIGGERED';
          
          this.addLog('ERROR', `EMERGENCY STOP TRIGGERED: ${reason}`);
          this.closeAllPositions('EMERGENCY_STOP');
          return true;
      }
      return false;
  }

  private async checkTradeExits(currentPrice: number) {
      for (const trade of this.activeTrades) {
          if (trade.status !== 'OPEN') continue;

          let exitReason = null;
          
          if (trade.signal_type === 'BUY') {
              if (currentPrice <= trade.stop_price) exitReason = 'STOP_LOSS_HIT';
              else if (currentPrice >= trade.take_profit_levels[2]) exitReason = 'MAX_TP_HIT';
          } else { // SELL
              if (currentPrice >= trade.stop_price) exitReason = 'STOP_LOSS_HIT';
              else if (currentPrice <= trade.take_profit_levels[2]) exitReason = 'MAX_TP_HIT';
          }

          if (exitReason) {
              // Lock trade to prevent double execution
              trade.status = 'PENDING';
              await this.closeTrade(trade, currentPrice, exitReason);
          }
      }
      // Clean up closed
      this.activeTrades = this.activeTrades.filter(t => t.status === 'OPEN' || t.status === 'PENDING');
      this.activeTrades = this.activeTrades.filter(t => t.status === 'OPEN');
  }

  private async manageActiveTrades(currentPrice: number) {
      // THE IRON LID: RATCHET STOPS
      let modified = false;

      for (const trade of this.activeTrades) {
          if (trade.status !== 'OPEN') continue;

          // Initialize ratchet level if new
          if (trade.ratchet_level === undefined) trade.ratchet_level = 0;

          const tp1 = trade.take_profit_levels[0];
          const tp2 = trade.take_profit_levels[1];
          const entry = trade.entry_price;
          
          const distToTp1 = Math.abs(tp1 - entry);
          const currentDist = Math.abs(currentPrice - entry);
          const fees = entry * (COMMISSION_RATE * 2.1);
          
          const isBuy = trade.signal_type === 'BUY';
          const isInProfit = isBuy ? currentPrice > entry : currentPrice < entry;
          
          if (!isInProfit) continue;

          let newStop = null;
          let newLevel = trade.ratchet_level;
          let reason = '';

          // LEVEL 1: 50% to TP1 -> Break Even
          if (trade.ratchet_level < 1 && currentDist >= (distToTp1 * BREAK_EVEN_TRIGGER_PCT)) {
              newStop = isBuy ? entry + fees : entry - fees;
              newLevel = 1;
              reason = 'BREAK_EVEN';
          }

          // LEVEL 2: Hit TP1 -> Lock 50% of Profit
          if (trade.ratchet_level < 2 && currentDist >= distToTp1) {
              const profitLock = distToTp1 * 0.5;
              newStop = isBuy ? entry + profitLock : entry - profitLock;
              newLevel = 2;
              reason = 'PROFIT_LOCK_L1';
          }

          // LEVEL 3: Hit TP2 -> Lock TP1
          if (trade.ratchet_level < 3 && ((isBuy && currentPrice >= tp2) || (!isBuy && currentPrice <= tp2))) {
              newStop = tp1; // Lock the first TP level completely
              newLevel = 3;
              reason = 'PROFIT_LOCK_L2';
          }

          if (newStop !== null) {
              trade.stop_price = newStop;
              trade.ratchet_level = newLevel;
              trade.is_break_even = true; // Flag for UI
              modified = true;
              this.addLog('SUCCESS', `RATCHET [${reason}]: Trade #${trade.id} Stop moved to ${newStop.toFixed(2)}`);
          }
      }
      
      if (modified) this.saveState();
  }

  private async closeAllPositions(reason: string) {
      for (const trade of this.activeTrades) {
          trade.status = 'PENDING';
          await this.closeTrade(trade, this.currentPrice, reason);
      }
      this.activeTrades = [];
      this.saveState();
  }

  // --- SAR LOGIC: STRICT ENFORCEMENT ---
  public async closeOppositePositions(incomingSignal: 'BUY' | 'SELL', price: number) {
    const typeToClose = incomingSignal === 'BUY' ? 'SELL' : 'BUY';
    
    // 1. Identify trades to close
    const toClose = this.activeTrades.filter(t => t.signal_type === typeToClose && t.status === 'OPEN');
    
    if (toClose.length > 0) {
      this.addLog('INFO', `SAR PROTOCOL: TERMINATING ${toClose.length} OPPOSING POSITIONS...`);
      
      // 2. Lock them immediately to prevent race conditions
      toClose.forEach(t => t.status = 'PENDING');
      
      // 3. Close sequentially
      for (const trade of toClose) {
        await this.closeTrade(trade, price, `SAR by ${incomingSignal}`);
      }
      
      // 4. Update active trades list
      this.activeTrades = this.activeTrades.filter(t => t.status === 'OPEN');
    }
  }

  private async closeTrade(trade: Trade, price: number, reason: string) {
      this.addLog('NETWORK', `Closing #${trade.id} (${reason})...`);
      await this.exchange.closeOrder(trade.exchange_order_id || 'mock', price);

      trade.status = 'CLOSED';
      trade.exit_price = price;
      trade.exit_time = Date.now();

      const multiplier = trade.signal_type === 'BUY' ? 1 : -1;
      const rawPnl = (price - trade.entry_price) * trade.position_size * multiplier;
      
      const entryComm = (trade.entry_price * trade.position_size) * COMMISSION_RATE;
      const exitComm = (price * trade.position_size) * COMMISSION_RATE;
      const totalComm = entryComm + exitComm;

      trade.commission_paid = totalComm;
      trade.pnl = rawPnl - totalComm;
      trade.pnl_pct = (trade.pnl / this.account.account_size) * 100;
      trade.close_reason = reason;

      this.account.account_size += trade.pnl;
      this.account.daily_pnl += trade.pnl;
      
      // Update Peak Daily PnL
      if (this.account.daily_pnl > this.account.max_daily_pnl) {
          this.account.max_daily_pnl = this.account.daily_pnl;
      }

      this.account.open_positions = Math.max(0, this.account.open_positions - 1);

      if (trade.pnl > 0) {
          this.account.consecutive_losses = 0;
      } else {
          this.account.consecutive_losses++;
      }

      this.closedTrades.unshift(trade);
      
      const logType = trade.pnl >= 0 ? 'SUCCESS' : 'WARNING';
      const resultStr = trade.pnl >= 0 ? 'PROFIT' : 'LOSS';
      this.addLog(logType, `CLOSED [${resultStr}] Net PnL: $${trade.pnl.toFixed(2)} (Fees: $${totalComm.toFixed(2)})`);
      
      this.saveState(); // Ensure state is saved after closure
  }

  private async openPosition(payload: WebhookPayload) {
    const existing = this.activeTrades.find(t => t.signal_type === payload.signal);
    if (existing) {
      this.addLog('WARNING', `PYRAMIDING REJECTED: Already holding ${payload.signal}.`);
      return;
    }

    // Stop Distance Calculation (0.618% of price)
    const stopDistance = payload.price * (PHI_INV / 100); 
    const stopPrice = payload.signal === 'BUY' ? payload.price - stopDistance : payload.price + stopDistance;
    const riskPerUnit = Math.abs(payload.price - stopPrice);

    let size = 0;
    let riskAmount = 0;

    // --- MANUAL OVERRIDE LOGIC ---
    if (payload.custom_position_size && payload.custom_position_size > 0) {
        size = payload.custom_position_size;
        riskAmount = riskPerUnit * size;
        this.addLog('INFO', `MANUAL SIZE OVERRIDE: ${size} Units (Implied Risk: $${riskAmount.toFixed(2)})`);
    } else {
        // STRICT GOLDEN RATIO SIZING (DEFAULT)
        riskAmount = this.account.account_size * GOLDEN_RISK_PCT;
        
        // FEE FILTER CHECK (Only applies to auto-sizing to protect account, Manual override assumes user knows best)
        const expectedTP1Profit = (payload.price * (PHI_INV/100)); // Price * 0.618%
        const estimatedFees = (payload.price * COMMISSION_RATE * 2); // ~0.08%
        
        if (expectedTP1Profit < estimatedFees * 5) {
            this.addLog('WARNING', `TRADE REJECTED: FEE TRAP. Reward/Fee Ratio: ${(expectedTP1Profit/estimatedFees).toFixed(2)} < 5`);
            return;
        }

        size = riskAmount / riskPerUnit;
        size = Math.round(size * 10000) / 10000; 
    }

    // Take Profits
    const tpLevels = [PHI_INV, 1.0, PHI].map(ratio => {
        const dist = riskPerUnit * ratio;
        return payload.signal === 'BUY' ? payload.price + dist : payload.price - dist;
    });

    this.addLog('NETWORK', `Submitting ${payload.signal} Order...`);
    const orderId = await this.exchange.placeOrder(payload.signal, payload.ticker, size, payload.price);
    
    const trade: Trade = {
        id: `T-${Date.now().toString().slice(-6)}`,
        exchange_order_id: orderId,
        timestamp: Date.now(),
        signal_type: payload.signal,
        entry_price: payload.price,
        stop_price: stopPrice,
        take_profit_levels: tpLevels,
        position_size: size,
        risk_amount: riskAmount,
        risk_pct: (riskAmount / this.account.account_size) * 100,
        status: 'OPEN',
        pnl: 0,
        pnl_pct: 0,
        commission_paid: 0,
        is_break_even: false,
        ratchet_level: 0
    };

    this.activeTrades.push(trade);
    this.account.open_positions++;
    this.account.trade_count++;
    this.account.last_trade_timestamp = Date.now();
    
    this.addLog('SUCCESS', `EXECUTED #${orderId} @ ${payload.price} | Target: ${tpLevels[0].toFixed(2)}`);
    
    this.saveState(); // Ensure state is saved after opening
  }

  private addLog(type: LogEntry['type'], message: string, skipSave = false) {
    this.logs.unshift({
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date().toLocaleTimeString(),
      type,
      message
    });
    if (this.logs.length > 50) this.logs.pop();
    
    if (!skipSave) {
        this.saveState();
    }
  }
  
  public hardReset() {
      localStorage.removeItem(STORAGE_KEY);
      window.location.reload();
  }
}
