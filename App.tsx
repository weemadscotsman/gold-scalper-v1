
import React, { useState, useEffect, useRef } from 'react';
import { GoldScalperV1 } from './services/engine';
import { TerminalLog } from './components/TerminalLog';
import { PriceChart } from './components/PriceChart';
import { VisionDashboard } from './components/VisionDashboard';
import { StatsCard } from './components/StatsCard';
import { TradeList } from './components/TradeList';
import { ConnectivityPanel } from './components/ConnectivityPanel';
import { WebhookPayload, StreamData } from './types';

const engine = new GoldScalperV1();

function App() {
  const [isSystemPowered, setSystemPowered] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [tick, setTick] = useState(0); 
  const [manualPrice, setManualPrice] = useState('0.00');
  const [tradeSize, setTradeSize] = useState<string>('0.01'); // Manual Trade Size
  const [chartData, setChartData] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<'CHART' | 'VISION'>('VISION'); 

  // Vision State Lifted to App
  const [streams, setStreams] = useState<StreamData[]>([]);
  const [isAutopilot, setIsAutopilot] = useState(false);

  // REAL DATA FEED: BINANCE PUBLIC API
  useEffect(() => {
    if (!isSystemPowered) return;

    const fetchRealMarketData = async () => {
        try {
            const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT');
            if (res.ok) {
                const data = await res.json();
                const price = parseFloat(data.price);
                setManualPrice(price.toFixed(2));

                // Add real data point to chart
                setChartData(prev => {
                    const newData = [...prev, {
                        timestamp: Date.now(),
                        close: price,
                        open: price, high: price, low: price,
                        signal: 'HOLD',
                        ema_21: price, // Placeholder until full history calc
                        ema_55: price,
                        ema_200: price 
                    }];
                    return newData.slice(-50); // Keep last 50 points
                });
            }
        } catch (e) {
            console.error("Market Feed Error:", e);
        }
    };

    // Initial Fetch
    fetchRealMarketData();

    // Poll every 1s
    const interval = setInterval(() => {
      setTick(t => t + 1);
      fetchRealMarketData();
    }, 1000); 
    
    return () => clearInterval(interval);
  }, [isSystemPowered]);

  const handleConnect = async (key: string, secret: string) => {
    await engine.connectExchange(key, secret);
    setIsConnected(true);
  };

  const handleToggleArm = () => {
    engine.toggleArm();
    setTick(t => t + 1); // Force immediate re-render
  };

  const handleTogglePower = () => {
      if (isSystemPowered) {
          // SHUTDOWN SEQUENCE
          setSystemPowered(false);
          setIsConnected(false);
          setIsAutopilot(false);
          if (engine.account.is_armed) engine.toggleArm();
          // Kill all video streams
          streams.forEach(s => {
              s.stream.getTracks().forEach(track => track.stop());
          });
          setStreams([]);
          setChartData([]);
      } else {
          // BOOT SEQUENCE
          setSystemPowered(true);
      }
  };

  // --- VISION CONTROL HANDLERS ---
  const addScreen = async () => {
    if (streams.length >= 4) {
      alert("MAXIMUM 4 SCREENS ALLOWED");
      return;
    }
    try {
      const mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "always" } as any,
        audio: false
      });
      const newStream: StreamData = {
        id: Math.random().toString(36).substr(2, 9),
        stream: mediaStream,
        label: `OS_FEED_${streams.length + 1}`
      };
      setStreams(prev => [...prev, newStream]);
      mediaStream.getVideoTracks()[0].onended = () => {
        removeStream(newStream.id);
      };
      setViewMode('VISION'); // Auto switch to vision view
    } catch (err) {
      console.error("Screen capture failed:", err);
      alert("SCREEN SHARE FAILED.");
    }
  };

  const removeStream = (id: string) => {
    setStreams(prev => {
      const target = prev.find(s => s.id === id);
      if (target) {
        target.stream.getTracks().forEach(track => track.stop());
      }
      return prev.filter(s => s.id !== id);
    });
  };

  const simulateWebhook = async (signal: 'BUY' | 'SELL', source: 'MANUAL' | 'VISION_MODEL' = 'MANUAL', confidence?: number, pattern?: string) => {
    // Demo Mode Logic: Auto-connect to mock if not connected
    if (!isConnected) {
         await engine.connectExchange('DEMO_KEY', 'DEMO_SECRET');
         setIsConnected(true);
    }
    
    const price = parseFloat(manualPrice);
    const size = parseFloat(tradeSize);

    const payload: WebhookPayload = {
        timestamp: new Date().toISOString(),
        ticker: 'BTCUSDT',
        price: price,
        signal: signal,
        comment: pattern ? `VISION DETECTED: ${pattern}` : 'MANUAL INJECTION',
        source: source,
        confidence: confidence,
        custom_position_size: source === 'MANUAL' ? size : undefined
    };

    await engine.processWebhook(payload);
    
    setChartData(prev => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        last.signal = signal === 'BUY' ? 'BOT_BUY' : 'BOT_SELL';
        return [...prev.slice(0, -1), last];
    });
  };

  const handleVisionSignal = (signal: 'BUY' | 'SELL', confidence: number, pattern: string) => {
      simulateWebhook(signal, 'VISION_MODEL', confidence, pattern);
  };

  // REACTIVE THEME LOGIC
  const isArmed = engine.account.is_armed;
  const isEmergency = engine.account.emergency_stop;
  
  let borderColor = 'border-gray-800';
  let glowColor = '';
  
  if (!isSystemPowered) {
      borderColor = 'border-gray-900';
      glowColor = '';
  } else if (isEmergency) {
      borderColor = 'border-red-600';
      glowColor = 'shadow-[0_0_20px_rgba(220,38,38,0.3)]';
  } else if (isArmed) {
      borderColor = 'border-emerald-600';
      glowColor = 'shadow-[0_0_15px_rgba(16,185,129,0.1)]';
  } else {
      borderColor = 'border-yellow-700'; // Amber/Yellow for disarmed
  }

  return (
    <div className={`h-screen w-full flex flex-col p-4 gap-4 overflow-hidden bg-black text-gray-100 border-2 transition-colors duration-500 ${borderColor} ${glowColor}`}>
      
      {/* HEADER - NOW CONTAINS ALL TOP-LEVEL UI CONTROLS */}
      <div className="flex flex-wrap justify-between items-center border-b border-gray-800 pb-2 gap-2 relative">
        <div className="flex flex-col">
            <div className="flex items-center gap-2">
                <h1 className={`text-2xl font-bold tracking-tighter ${isSystemPowered ? 'glitch-text text-yellow-500' : 'text-gray-700'}`}>GOLD HYBRID // EXECUTION</h1>
                {isSystemPowered && !isArmed && !isEmergency && (
                    <span className="bg-yellow-900/50 text-yellow-500 px-2 py-0.5 rounded text-[10px] font-bold border border-yellow-700 animate-pulse">DISARMED</span>
                )}
                 {isSystemPowered && isArmed && !isEmergency && (
                    <span className="bg-emerald-900/50 text-emerald-400 px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-700">ARMED</span>
                )}
            </div>
            <p className="text-xs text-gray-500 font-mono">VISION-DRIVEN AUTOPILOT TERMINAL</p>
        </div>
        
        {/* CONTROL DECK - Centered/Right */}
        <div className={`flex flex-wrap gap-3 items-center transition-opacity duration-500 ${isSystemPowered ? 'opacity-100' : 'opacity-50 pointer-events-none'}`}>
            
            {/* VIEW MODE */}
            <div className="flex bg-gray-900 rounded p-1 border border-gray-800">
                <button 
                  onClick={() => setViewMode('CHART')}
                  className={`px-3 py-1 text-[10px] font-bold font-mono rounded transition-all ${viewMode === 'CHART' ? 'bg-gray-700 text-white' : 'text-gray-500 hover:text-gray-300'}`}
                >
                  PRICE CHART
                </button>
                <button 
                  onClick={() => setViewMode('VISION')}
                  className={`px-3 py-1 text-[10px] font-bold font-mono rounded transition-all flex items-center gap-2 ${viewMode === 'VISION' ? 'bg-indigo-900/50 text-indigo-300' : 'text-gray-500 hover:text-gray-300'}`}
                >
                  <div className={`w-1.5 h-1.5 rounded-full ${viewMode === 'VISION' ? 'bg-indigo-400 animate-pulse' : 'bg-gray-600'}`}></div>
                  VISION MATRIX
                </button>
            </div>

            {/* VISION CONTROLS */}
            <div className="flex gap-2">
                <button 
                  onClick={addScreen}
                  disabled={!isSystemPowered}
                  className="px-3 py-1 bg-yellow-600/20 hover:bg-yellow-600/40 border border-yellow-600 text-yellow-500 rounded text-xs font-mono font-bold flex items-center gap-2 transition-all"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                  ADD SCREEN
                </button>

                <button 
                  onClick={() => !isEmergency && isArmed && setIsAutopilot(!isAutopilot)}
                  disabled={streams.length === 0 || isEmergency || !isArmed || !isSystemPowered}
                  className={`
                    px-4 py-1 rounded text-xs font-bold font-mono border transition-all flex items-center gap-2
                    ${isAutopilot 
                      ? 'bg-emerald-900/50 border-emerald-500 text-emerald-400 hover:bg-emerald-800' 
                      : 'bg-gray-800 border-gray-600 text-gray-400 hover:bg-gray-700'}
                    ${(streams.length === 0 || isEmergency || !isArmed) ? 'opacity-50 cursor-not-allowed' : ''}
                  `}
                >
                  {isAutopilot ? (
                      <><div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div> STOP DEMO</>
                  ) : (
                      'START DEMO MODE'
                  )}
                </button>
            </div>
            
            {/* MASTER ARM SWITCH */}
            <button 
                onClick={handleToggleArm}
                disabled={isEmergency || !isSystemPowered}
                className={`
                    px-6 py-1.5 rounded font-black font-mono tracking-wider border-2 transition-all relative overflow-hidden group
                    ${isEmergency 
                        ? 'bg-gray-800 border-gray-700 text-gray-500 cursor-not-allowed' 
                        : isArmed 
                            ? 'bg-emerald-900/20 border-emerald-500 text-emerald-400 hover:bg-emerald-500 hover:text-black' 
                            : 'bg-yellow-900/20 border-yellow-600 text-yellow-500 hover:bg-yellow-600 hover:text-black'
                    }
                `}
            >
                {isEmergency ? 'LOCKOUT' : isArmed ? 'DISARM SYSTEM' : 'ARM SYSTEM'}
                <div className="absolute inset-0 opacity-20 bg-[repeating-linear-gradient(45deg,transparent,transparent_10px,rgba(0,0,0,0.5)_10px,rgba(0,0,0,0.5)_20px)] group-hover:opacity-0 transition-opacity"></div>
            </button>

            {isEmergency && (
                <div className="bg-red-600 px-4 py-1 rounded text-white font-bold animate-pulse text-xs tracking-widest border border-red-400">
                    EMERGENCY STOP
                </div>
            )}
        </div>

        {/* POWER BUTTON - ALWAYS ACTIVE */}
        <button 
            onClick={handleTogglePower}
            className={`border px-3 py-1 rounded text-right flex items-center gap-3 transition-all cursor-pointer hover:scale-105 active:scale-95 ${isSystemPowered ? 'bg-gray-900 border-gray-700 hover:bg-gray-800' : 'bg-red-900/20 border-red-800 hover:bg-red-900/40'}`}
        >
            <div className="text-[10px] text-gray-500 uppercase">SYSTEM POWER</div>
            <div className={`font-mono text-xs font-bold flex items-center gap-2 ${isSystemPowered ? 'text-emerald-400' : 'text-red-500'}`}>
                <div className={`w-2 h-2 rounded-full ${isSystemPowered ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-red-500'}`}></div>
                {isSystemPowered ? 'ONLINE' : 'OFFLINE'}
            </div>
        </button>

      </div>

      {/* SYSTEM STATUS BANNER */}
      {isSystemPowered && !isArmed && (
          <div className={`w-full py-1 text-center font-mono text-xs font-bold tracking-[0.2em] uppercase border-y ${isEmergency ? 'bg-red-900/50 border-red-500 text-red-200' : 'bg-yellow-900/20 border-yellow-800 text-yellow-600'}`}>
              {isEmergency ? '!!! CRITICAL FAILURE - SYSTEM LOCKED !!!' : '/// SYSTEM DISARMED - SIGNALS WILL BE IGNORED ///'}
          </div>
      )}

      {/* MAIN GRID */}
      {/* 2-8-2 COLUMN LAYOUT AS REQUESTED */}
      <div className={`flex-1 grid grid-cols-12 gap-4 min-h-0 relative ${isSystemPowered ? '' : 'grayscale opacity-20 pointer-events-none select-none'}`}>
        
        {/* LEFT: CONNECTIONS & CONTROLS (SHRUNK to col-span-2) */}
        <div className="col-span-2 flex flex-col gap-4">
            <ConnectivityPanel onConnect={handleConnect} isConnected={isConnected} />
            
            {/* ADDED min-h-0 TO FIX FLEXBOX OVERFLOW LAYOUT SHIFT */}
            <div className="flex-1 bg-gray-900/50 border border-gray-800 rounded-lg p-3 flex flex-col min-w-0 min-h-0">
                <div className="bg-gray-800/50 p-2 rounded mb-4">
                     <h3 className="font-bold text-gray-300 text-[10px] mb-1 truncate">FEED (BTCUSDT)</h3>
                     <div className="text-lg font-mono text-yellow-500 truncate">${manualPrice}</div>
                </div>

                <div className="mb-2 flex flex-col gap-1">
                    <h3 className="font-bold text-gray-300 text-[10px]">OVERRIDE</h3>
                    <div className="flex flex-col">
                        <label className="text-[9px] text-gray-500 mb-0.5">SIZE (UNITS)</label>
                        <input 
                            type="number" 
                            step="0.001"
                            value={tradeSize}
                            onChange={(e) => setTradeSize(e.target.value)}
                            className="bg-black border border-gray-700 text-right text-xs font-mono text-yellow-500 w-full px-1 py-0.5 rounded focus:border-yellow-500 outline-none"
                        />
                    </div>
                </div>
                
                <div className="grid grid-cols-1 gap-2 mb-4">
                    <button 
                        onClick={() => simulateWebhook('BUY')}
                        disabled={!isArmed || isEmergency}
                        className={`bg-emerald-900/50 border border-emerald-500/50 hover:bg-emerald-500 hover:text-black text-emerald-400 py-2 rounded text-[10px] font-bold transition-all ${(!isArmed || isEmergency) ? 'opacity-50 cursor-not-allowed grayscale' : ''}`}
                    >
                        FORCE BUY
                    </button>
                    <button 
                        onClick={() => simulateWebhook('SELL')}
                        disabled={!isArmed || isEmergency}
                        className={`bg-rose-900/50 border border-rose-500/50 hover:bg-rose-500 hover:text-black text-rose-400 py-2 rounded text-[10px] font-bold transition-all ${(!isArmed || isEmergency) ? 'opacity-50 cursor-not-allowed grayscale' : ''}`}
                    >
                        FORCE SELL
                    </button>
                </div>
                
                <div className="flex-1 overflow-hidden">
                   <TerminalLog logs={engine.logs} />
                </div>
            </div>
        </div>

        {/* MIDDLE: VISUALIZATION (EXPANDED to col-span-8) */}
        <div className="col-span-8 flex flex-col gap-4">
             <div className="grid grid-cols-3 gap-2">
                <StatsCard 
                    label="Wallet Balance" 
                    value={`$${engine.account.account_size.toFixed(2)}`} 
                    trend="neutral"
                />
                <StatsCard 
                    label="Session PnL" 
                    value={`${engine.account.daily_pnl >= 0 ? '+' : ''}${engine.account.daily_pnl.toFixed(2)}`} 
                    trend={engine.account.daily_pnl >= 0 ? 'up' : 'down'}
                />
                <StatsCard label="Cons. Losses" value={`${engine.account.consecutive_losses}/5`} trend={engine.account.consecutive_losses > 2 ? 'down' : 'neutral'} />
            </div>

            <div className="flex-1 min-h-0 relative">
                {viewMode === 'CHART' ? (
                  <PriceChart data={chartData} />
                ) : (
                  <VisionDashboard 
                    streams={streams}
                    onRemoveStream={removeStream}
                    isAutopilot={isAutopilot}
                    onSignal={handleVisionSignal} 
                    isEmergencyStop={engine.account.emergency_stop}
                    isArmed={engine.account.is_armed}
                  />
                )}
            </div>
        </div>

        {/* RIGHT: ACTIVE & HISTORY (SHRUNK to col-span-2) */}
        <div className="col-span-2 flex flex-col gap-4 min-h-0">
            <div className="bg-gray-900/50 border border-gray-800 rounded-lg p-2 min-h-[150px] overflow-y-auto">
                <div className="text-[10px] text-yellow-500 mb-2 uppercase font-bold flex justify-between">
                    <span>Active</span>
                    <span className="text-gray-500 text-[9px]">SAR:ON</span>
                </div>
                {engine.activeTrades.length === 0 ? (
                    <div className="text-[10px] text-gray-600 italic mt-4 text-center">No Active Trades</div>
                ) : (
                    engine.activeTrades.map(t => (
                        <div key={t.id} className="bg-black border border-yellow-600/50 p-2 rounded mb-2">
                            <div className="flex justify-between items-center mb-1">
                                <span className={`text-sm font-bold ${t.signal_type === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {t.signal_type}
                                </span>
                            </div>
                            <div className="space-y-0.5 text-[10px] font-mono text-gray-300">
                                <div className="flex justify-between">
                                    <span>E:</span>
                                    <span>{t.entry_price.toFixed(1)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>S:</span>
                                    <span>{t.position_size}</span>
                                </div>
                                <div className="flex justify-between text-yellow-500/80">
                                    <span>R:</span>
                                    <span>${t.risk_amount.toFixed(1)}</span>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>
            
            <div className="flex-1 min-h-0">
                <TradeList trades={engine.closedTrades} />
            </div>
        </div>
        
        {/* POWER OFF OVERLAY */}
        {!isSystemPowered && (
            <div className="absolute inset-0 flex items-center justify-center z-50 pointer-events-none">
                <div className="bg-black/90 border-2 border-red-900/50 p-8 rounded-xl backdrop-blur-sm text-center shadow-2xl">
                    <div className="text-4xl font-bold text-red-700 tracking-tighter mb-2">SYSTEM OFFLINE</div>
                    <div className="text-gray-500 font-mono text-sm">INITIALIZE POWER SEQUENCE TO BEGIN</div>
                </div>
            </div>
        )}

      </div>
    </div>
  );
}

export default App;
