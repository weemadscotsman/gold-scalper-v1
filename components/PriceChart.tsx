import React from 'react';
import { ResponsiveContainer, ComposedChart, XAxis, YAxis, Tooltip, CartesianGrid, Line, Scatter } from 'recharts';
import { Bar, StrategySignal } from '../types';

interface ChartData extends Bar, StrategySignal {}

interface Props {
  data: ChartData[];
}

export const PriceChart: React.FC<Props> = ({ data }) => {
  // Filter data for performance if array is too large
  const displayData = data.slice(-100); 

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-gray-900 border border-gray-700 p-2 rounded text-xs font-mono shadow-xl">
          <p className="text-gray-400">{new Date(d.timestamp).toLocaleTimeString()}</p>
          <p className="text-white">Price: <span className="text-yellow-400">${d.close.toFixed(2)}</span></p>
          <p className="text-emerald-300">EMA21: {d.ema_21?.toFixed(2)}</p>
          <p className="text-blue-300">EMA55: {d.ema_55?.toFixed(2)}</p>
          <p className="text-rose-300">EMA200: {d.ema_200?.toFixed(2)}</p>
          {d.signal !== 'HOLD' && (
             <p className={`font-bold mt-1 ${d.signal === 'BOT_BUY' ? 'text-green-500' : 'text-red-500'}`}>
               SIGNAL: {d.signal}
             </p>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-full bg-gray-900/30 border border-gray-800 rounded-lg p-2 relative min-h-[300px]">
      <div className="absolute top-2 left-4 z-10 text-xs text-gray-500">
        VISUALIZATION // M5 TIMEFRAME // HEIKIN ASHI LOGIC APPLIED
      </div>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={displayData}>
          <CartesianGrid stroke="#222" strokeDasharray="3 3" vertical={false} />
          <XAxis 
            dataKey="timestamp" 
            tickFormatter={(unix) => new Date(unix).toLocaleTimeString()} 
            stroke="#444" 
            tick={{fontSize: 10}}
            minTickGap={30}
          />
          <YAxis 
            domain={['auto', 'auto']} 
            stroke="#444" 
            tick={{fontSize: 10}}
            width={50}
          />
          <Tooltip content={<CustomTooltip />} />
          
          {/* Moving Averages */}
          <Line type="monotone" dataKey="ema_21" stroke="#34d399" strokeWidth={1} dot={false} strokeOpacity={0.7} />
          <Line type="monotone" dataKey="ema_55" stroke="#60a5fa" strokeWidth={1} dot={false} strokeOpacity={0.7} />
          <Line type="monotone" dataKey="ema_200" stroke="#f43f5e" strokeWidth={1} dot={false} strokeOpacity={0.5} />
          
          {/* Price Line (Simulating Candle Close) */}
          <Line type="monotone" dataKey="close" stroke="#ffffff" strokeWidth={2} dot={false} />

          {/* Signals */}
          <Scatter name="Buy" data={displayData.filter(d => d.signal === 'BOT_BUY')} fill="#10b981" shape="triangle" />
          <Scatter name="Sell" data={displayData.filter(d => d.signal === 'BOT_SELL')} fill="#ef4444" shape="triangle" />

        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};