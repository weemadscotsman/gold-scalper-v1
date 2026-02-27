import React from 'react';

interface Props {
  label: string;
  value: string;
  subValue?: string;
  trend?: 'up' | 'down' | 'neutral';
}

export const StatsCard: React.FC<Props> = ({ label, value, subValue, trend }) => {
  const trendColor = trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-rose-500' : 'text-gray-400';
  
  return (
    <div className="bg-gray-900/50 border border-gray-800 p-3 rounded-lg backdrop-blur-sm">
      <div className="text-gray-500 text-xs uppercase tracking-wider mb-1">{label}</div>
      <div className={`text-xl font-bold font-mono ${trendColor}`}>{value}</div>
      {subValue && <div className="text-xs text-gray-500 mt-1">{subValue}</div>}
    </div>
  );
};