import React, { useState, useEffect, useRef } from 'react';
import { StreamData, VisionConfig } from '../types';

interface Props {
  streams: StreamData[];
  onRemoveStream: (id: string) => void;
  isAutopilot: boolean;
  onSignal: (signal: 'BUY' | 'SELL', confidence: number, pattern: string) => void;
  isEmergencyStop: boolean;
  isArmed: boolean;
}

// NATIVE CONSTANTS
const TARGET_COLORS = {
    BUY: { r: 34, g: 197, b: 94 }, 
    SELL: { r: 239, g: 68, b: 68 } 
};
const COLOR_TOLERANCE = 150; 
const PIXEL_SKIP = 10; 
const NATIVE_THRESHOLD_PCT = 0.005;

// DEFAULT CONFIG
const DEFAULT_CONFIG: VisionConfig = {
    mode: 'NATIVE',
    localEndpoint: 'http://localhost:11434/api/generate',
    localModelName: 'llava',
    pollInterval: 3000 // LLMs are slower, poll every 3s
};

export const VisionDashboard: React.FC<Props> = ({ 
  streams, 
  onRemoveStream, 
  isAutopilot, 
  onSignal, 
  isEmergencyStop, 
  isArmed 
}) => {
  const [config, setConfig] = useState<VisionConfig>(DEFAULT_CONFIG);
  const [showSettings, setShowSettings] = useState(false);
  const [analysisLog, setAnalysisLog] = useState<string>('VISION MODEL IDLE. CONNECT SCREEN TO BEGIN.');
  const videoRefs = useRef<{ [key: string]: HTMLVideoElement | null }>({});
  
  // OSR State
  const lastSignalRef = useRef<'BUY' | 'SELL' | null>(null);
  const lastTriggerTimeRef = useRef<number>(0);
  const [detectedPattern, setDetectedPattern] = useState<'BUY' | 'SELL' | null>(null);
  const isProcessingRef = useRef(false);

  useEffect(() => {
    streams.forEach(s => {
      const el = videoRefs.current[s.id];
      if (el && el.srcObject !== s.stream) {
        el.srcObject = s.stream;
      }
    });
  }, [streams]);

  // --- VISION PIPELINE ---
  useEffect(() => {
    if (streams.length === 0 || !isAutopilot || isEmergencyStop || !isArmed) {
        setDetectedPattern(null);
        if (streams.length === 0) setAnalysisLog('VISION MODEL IDLE. CONNECT SCREEN TO BEGIN.');
        else if (isEmergencyStop) setAnalysisLog('SYSTEM LOCKED. VISION DISABLED.');
        else if (!isArmed) setAnalysisLog('SYSTEM DISARMED. VISION STANDBY.');
        else if (!isAutopilot) setAnalysisLog('DEMO MODE OFF. VISION STANDBY.');
        return;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const runAnalysis = async () => {
        if (isProcessingRef.current) return;
        isProcessingRef.current = true;

        const activeStream = streams[0];
        const videoEl = videoRefs.current[activeStream.id];

        if (videoEl && ctx && videoEl.videoWidth > 0) {
            
            // BRANCH 1: NATIVE OSR (Fast Pixel Scan)
            if (config.mode === 'NATIVE') {
                canvas.width = videoEl.videoWidth;
                canvas.height = videoEl.videoHeight;
                ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
                
                const frameData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const data = frameData.data;
                
                let greenScore = 0;
                let redScore = 0;
                let pixelCount = 0;

                for (let i = 0; i < data.length; i += 4 * PIXEL_SKIP) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    
                    const isGreenish = g > r + 20 && g > b + 20;
                    const isReddish = r > g + 20 && r > b + 20;

                    if (isGreenish) greenScore++;
                    if (isReddish) redScore++;
                    pixelCount++;
                }

                const threshold = pixelCount * NATIVE_THRESHOLD_PCT;
                let currentSignal: 'BUY' | 'SELL' | null = null;
                let confidence = 0;

                if (greenScore > threshold && greenScore > redScore * 1.5) {
                    currentSignal = 'BUY';
                    confidence = Math.min((greenScore / threshold) * 50, 99);
                } else if (redScore > threshold && redScore > greenScore * 1.5) {
                    currentSignal = 'SELL';
                    confidence = Math.min((redScore / threshold) * 50, 99);
                }

                handleSignalResult(currentSignal, confidence, 'NATIVE_OSR');
                if (!currentSignal) setAnalysisLog(`[NATIVE] SCANNING... G:${greenScore} R:${redScore}`);
            } 
            
            // BRANCH 2: LOCAL LLM (Ollama/OpenSource)
            else if (config.mode === 'LOCAL_LLM') {
                 // Optimization: Resize for LLM speed (max width 640px)
                 const scale = Math.min(1, 640 / videoEl.videoWidth);
                 canvas.width = videoEl.videoWidth * scale;
                 canvas.height = videoEl.videoHeight * scale;
                 ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
                 
                 const base64Image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
                 setAnalysisLog(`[LOCAL_LLM] SENDING FRAME TO ${config.localModelName.toUpperCase()}...`);

                 try {
                     const response = await fetch(config.localEndpoint, {
                         method: 'POST',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({
                             model: config.localModelName,
                             prompt: "Analyze this trading chart. If there is a clear green 'BUY' or 'LONG' signal visible, output only the word BUY. If there is a clear red 'SELL' or 'SHORT' signal, output only the word SELL. Otherwise output HOLD. Do not provide explanations.",
                             stream: false,
                             images: [base64Image]
                         })
                     });

                     if (response.ok) {
                         const json = await response.json();
                         const text = json.response.trim().toUpperCase();
                         
                         let llmSignal: 'BUY' | 'SELL' | null = null;
                         if (text.includes('BUY')) llmSignal = 'BUY';
                         else if (text.includes('SELL')) llmSignal = 'SELL';
                         
                         setAnalysisLog(`[LOCAL_LLM] RESPONSE: "${text}"`);
                         handleSignalResult(llmSignal, 85, `LLM_${config.localModelName.toUpperCase()}`);
                     } else {
                         setAnalysisLog(`[LOCAL_LLM] ERROR: ${response.statusText}`);
                     }
                 } catch (e) {
                     setAnalysisLog(`[LOCAL_LLM] CONNECTION FAILED. IS OLLAMA RUNNING?`);
                 }
            }

        } else {
            setAnalysisLog("WAITING FOR VIDEO DATA...");
        }

        isProcessingRef.current = false;
    };

    const handleSignalResult = (currentSignal: 'BUY' | 'SELL' | null, confidence: number, patternName: string) => {
        const now = Date.now();
        const cooldown = 5000; 

        if (currentSignal) {
            setDetectedPattern(currentSignal);
            const isFlip = lastSignalRef.current !== currentSignal;
            const isCool = (now - lastTriggerTimeRef.current) > cooldown;

            if (isFlip || isCool) {
                setAnalysisLog(`[EXEC] CONFIRMED: ${currentSignal} (${confidence.toFixed(0)}%)`);
                onSignal(currentSignal, confidence, patternName);
                
                lastSignalRef.current = currentSignal;
                lastTriggerTimeRef.current = now;
            }
        } else {
            setDetectedPattern(null);
        }
    };

    const intervalTime = config.mode === 'LOCAL_LLM' ? config.pollInterval : 500;
    const scanInterval = setInterval(runAnalysis, intervalTime);

    return () => clearInterval(scanInterval);
  }, [streams, isAutopilot, isEmergencyStop, isArmed, onSignal, config]);

  const handleQuickSetup = () => {
      setConfig({
          mode: 'LOCAL_LLM',
          localEndpoint: 'http://localhost:11434/api/generate',
          localModelName: 'llava', // Default standard vision model
          pollInterval: 3000
      });
  };

  return (
    <div className="w-full h-full flex flex-col gap-2 bg-gray-900/30 border border-gray-800 rounded-lg p-2 relative overflow-hidden">
      
      {/* HEADER WITH SETTINGS TOGGLE */}
      <div className="absolute top-2 right-2 z-40">
          <button 
            onClick={() => setShowSettings(!showSettings)}
            className="bg-gray-800 hover:bg-gray-700 border border-gray-600 p-1.5 rounded text-gray-300 transition-all"
            title="Vision Model Settings"
          >
             <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          </button>
      </div>

      {/* SETTINGS MODAL */}
      {showSettings && (
          <div className="absolute inset-0 bg-black/95 z-50 flex flex-col p-4 backdrop-blur-md">
              <div className="flex justify-between items-center mb-4 border-b border-gray-700 pb-2">
                  <h3 className="font-bold text-yellow-500 font-mono">VISION PROTOCOL CONFIG</h3>
                  <button onClick={() => setShowSettings(false)} className="text-gray-500 hover:text-white">✕</button>
              </div>
              
              <div className="space-y-4 flex-1 font-mono text-xs">
                  <div>
                      <label className="block text-gray-500 mb-2">DETECTION ENGINE</label>
                      <div className="flex gap-2">
                          <button 
                            onClick={() => setConfig({ ...config, mode: 'NATIVE' })}
                            className={`flex-1 py-2 border rounded ${config.mode === 'NATIVE' ? 'bg-emerald-900/50 border-emerald-500 text-emerald-400' : 'bg-gray-900 border-gray-700 text-gray-400'}`}
                          >
                              NATIVE OSR (PIXEL)
                          </button>
                          <button 
                             onClick={() => setConfig({ ...config, mode: 'LOCAL_LLM' })}
                             className={`flex-1 py-2 border rounded ${config.mode === 'LOCAL_LLM' ? 'bg-purple-900/50 border-purple-500 text-purple-400' : 'bg-gray-900 border-gray-700 text-gray-400'}`}
                          >
                              LOCAL LLM (OLLAMA)
                          </button>
                      </div>
                  </div>

                  {config.mode === 'LOCAL_LLM' && (
                      <div className="space-y-3 border border-gray-800 p-3 rounded bg-gray-900/30">
                          <div className="flex justify-between items-center">
                              <span className="text-gray-400">ONE-TOUCH SETUP</span>
                              <button 
                                onClick={handleQuickSetup}
                                className="bg-yellow-600/20 text-yellow-500 border border-yellow-600 px-2 py-1 rounded hover:bg-yellow-600 hover:text-black transition-colors"
                              >
                                  QUICK CONNECT: OLLAMA
                              </button>
                          </div>
                          
                          <div>
                              <label className="block text-gray-500 mb-1">API ENDPOINT</label>
                              <input 
                                type="text" 
                                value={config.localEndpoint}
                                onChange={(e) => setConfig({...config, localEndpoint: e.target.value})}
                                className="w-full bg-black border border-gray-700 p-2 text-gray-300 rounded focus:border-purple-500 outline-none"
                              />
                          </div>
                          <div>
                              <label className="block text-gray-500 mb-1">MODEL NAME</label>
                              <input 
                                type="text" 
                                value={config.localModelName}
                                onChange={(e) => setConfig({...config, localModelName: e.target.value})}
                                placeholder="e.g. llava, moondream"
                                className="w-full bg-black border border-gray-700 p-2 text-gray-300 rounded focus:border-purple-500 outline-none"
                              />
                          </div>
                          <p className="text-[10px] text-gray-600 italic">
                              *Ensure Ollama is running with `OLLAMA_ORIGINS="*"` to allow browser requests.
                          </p>
                      </div>
                  )}
              </div>
              
              <button 
                onClick={() => setShowSettings(false)}
                className="w-full bg-gray-800 hover:bg-gray-700 text-white py-2 rounded mt-4 border border-gray-600 font-bold"
              >
                  SAVE & CLOSE
              </button>
          </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 relative bg-black rounded overflow-hidden min-h-[200px] border border-gray-900">
        {streams.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center flex-col gap-2 text-gray-700">
            <svg className="w-16 h-16 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
            <span className="font-mono text-xs">CLICK "ADD SCREEN" IN HEADER TO BEGIN</span>
          </div>
        )}

        <div className={`w-full h-full grid gap-1 ${streams.length <= 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {streams.map(stream => (
            <div key={stream.id} className="relative bg-black border border-gray-800 group overflow-hidden h-full flex items-center justify-center">
              <video
                ref={(el) => { videoRefs.current[stream.id] = el; }}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain opacity-100" 
              />
              
              {/* HUD Overlay */}
              <div className="absolute top-2 left-2 flex flex-col gap-1 z-20">
                 <div className="bg-black/60 px-2 py-0.5 rounded text-[10px] text-emerald-500 font-mono border border-emerald-900/50 backdrop-blur-sm">
                   ● FEED :: {stream.label}
                 </div>
                 {isAutopilot && isArmed && (
                   <div className={`px-2 py-0.5 rounded text-[10px] text-white font-mono border animate-pulse ${config.mode === 'LOCAL_LLM' ? 'bg-purple-900/80 border-purple-500' : 'bg-emerald-900/80 border-emerald-500'}`}>
                     [ {config.mode === 'LOCAL_LLM' ? `LLM: ${config.localModelName}` : 'SCANNING PIXELS'} ]
                   </div>
                 )}
              </div>

              {/* DETECTION OVERLAY */}
              {detectedPattern && isAutopilot && (
                  <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-30">
                      <div className={`px-6 py-2 rounded border-2 font-bold text-xl animate-bounce backdrop-blur-md shadow-2xl ${
                          detectedPattern === 'BUY' 
                            ? 'bg-emerald-900/80 border-emerald-400 text-white' 
                            : 'bg-rose-900/80 border-rose-400 text-white'
                      }`}>
                          DETECTED: {detectedPattern}
                      </div>
                  </div>
              )}
              
              <button 
                onClick={() => onRemoveStream(stream.id)}
                className="absolute top-2 right-2 z-20 bg-red-900/80 hover:bg-red-600 text-white px-2 py-0.5 rounded text-[10px] opacity-0 group-hover:opacity-100 transition-opacity"
              >
                CLOSE
              </button>

              {/* Scanline Effect */}
              <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.1)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] z-10 bg-[length:100%_2px,3px_100%]"></div>
              
              {/* ARM/DISARM STATUS OVERLAY */}
              {!isArmed && (
                  <div className="absolute inset-0 bg-black/60 z-20 flex items-center justify-center backdrop-blur-[1px]">
                     <div className="border-2 border-yellow-600 bg-black/80 px-4 py-2 rounded flex flex-col items-center gap-1">
                        <div className="text-yellow-500 font-bold font-mono tracking-widest text-lg">SYSTEM DISARMED</div>
                        <div className="text-gray-400 text-[10px] font-mono">SAFETY LOCK ENGAGED // OSR DISABLED</div>
                     </div>
                  </div>
              )}

              {/* Reticle */}
              {isAutopilot && isArmed && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-30 z-10">
                      <div className={`w-48 h-32 border-2 rounded flex items-center justify-center relative transition-colors duration-300 ${
                          detectedPattern === 'BUY' ? 'border-emerald-500' :
                          detectedPattern === 'SELL' ? 'border-rose-500' :
                          'border-gray-500'
                      }`}>
                          <div className="w-1 h-1 bg-white opacity-50"></div>
                          <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-white"></div>
                          <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-white"></div>
                          <div className="absolute bottom-0 left-0 w-2 h-2 border-b border-l border-white"></div>
                          <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-white"></div>
                      </div>
                  </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Analysis Footer */}
      <div className="h-8 bg-black border-t border-gray-800 flex items-center px-2">
        <span className={`font-mono text-[10px] animate-pulse mr-2 ${config.mode === 'LOCAL_LLM' ? 'text-purple-400' : 'text-yellow-500'}`}>
            {config.mode === 'LOCAL_LLM' ? '>> LLM_LOG:' : '>> OSR_LOG:'}
        </span>
        <span className="font-mono text-[10px] text-gray-400 uppercase truncate flex-1">{analysisLog}</span>
      </div>

    </div>
  );
};
