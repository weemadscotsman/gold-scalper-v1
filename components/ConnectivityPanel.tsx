import React, { useState } from 'react';

interface Props {
  onConnect: (key: string, secret: string) => void;
  isConnected: boolean;
}

export const ConnectivityPanel: React.FC<Props> = ({ onConnect, isConnected }) => {
  const [apiKey, setApiKey] = useState('**********************');
  const [apiSecret, setApiSecret] = useState('**********************');

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 font-mono text-xs">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-gray-300">EXCHANGE UPLINK</h3>
        <div className={`flex items-center gap-2 ${isConnected ? 'text-emerald-400' : 'text-red-500'}`}>
          <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-red-500'}`}></div>
          {isConnected ? 'SECURE CONNECTION' : 'DISCONNECTED'}
        </div>
      </div>
      
      <div className="space-y-3">
        <div>
          <label className="block text-gray-500 mb-1">API KEY</label>
          <input 
            type="password" 
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            disabled={isConnected}
            className="w-full bg-black border border-gray-800 p-2 text-gray-300 focus:border-yellow-500 outline-none rounded"
          />
        </div>
        <div>
          <label className="block text-gray-500 mb-1">API SECRET</label>
          <input 
            type="password" 
            value={apiSecret}
            onChange={(e) => setApiSecret(e.target.value)}
            disabled={isConnected}
            className="w-full bg-black border border-gray-800 p-2 text-gray-300 focus:border-yellow-500 outline-none rounded"
          />
        </div>
        {!isConnected && (
          <button 
            onClick={() => onConnect(apiKey, apiSecret)}
            className="w-full bg-yellow-600 hover:bg-yellow-500 text-black font-bold py-2 rounded transition-all"
          >
            INITIATE HANDSHAKE
          </button>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-gray-800">
        <h3 className="font-bold text-gray-300 mb-2">WEBHOOK CONFIGURATION</h3>
        <div className="bg-black p-2 rounded border border-gray-800 break-all text-gray-500 select-all">
          https://api.gold-hybrid.terminal/v1/hook/8f92-a1b2
        </div>
        <p className="text-[10px] text-gray-600 mt-1">
          Paste this URL into TradingView Alerts. Ensure JSON payload format matches strict spec.
        </p>
      </div>
    </div>
  );
};